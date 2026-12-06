"use client";

import { usePreferences } from "@/components/providers/PreferencesProvider";

import { useCallback, useEffect, useRef, useState } from "react";
import { RiPauseFill, RiPlayFill } from "@remixicon/react";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { pop, press, swap } from "@/lib/motion-presets";

interface VoiceMessageProps {
	src: string;
	isMe: boolean;
	/** Wire-format waveform recorded at send time (register 91). When present
	 *  the audio is never fetched just to draw bars. */
	peaks?: number[];
	/** Recorder-counted length — seeds the clock before metadata loads. */
	durationSec?: number;
	/** Stable id for position memory, autoplay chaining and the mini player. */
	messageId?: string;
	/** The next voice note downthread; a finished note plays it (register 87). */
	autoplayNextId?: string;
}

const BAR_COUNT = 44;
const BAR_MAX_HEIGHT = 28;
const BAR_MIN_HEIGHT = 3;

// Static placeholder silhouette shown while decoding — no shimmer loop.
const PLACEHOLDER_PEAKS = Array.from(
	{ length: BAR_COUNT },
	(_, i) => 0.25 + 0.45 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.35)),
);

type DecodedWave = { peaks: number[]; duration: number };

/** Stretch or squeeze a peak series to `n` bars, keeping each bar's max. */
function resample(src: number[], n: number): number[] {
	if (src.length === 0) return PLACEHOLDER_PEAKS;
	if (src.length === n) return src;
	const out: number[] = [];
	for (let i = 0; i < n; i++) {
		const start = Math.floor((i * src.length) / n);
		const end = Math.max(start + 1, Math.floor(((i + 1) * src.length) / n));
		let peak = 0;
		for (let j = start; j < end && j < src.length; j++)
			if (src[j] > peak) peak = src[j];
		out.push(peak);
	}
	return out;
}

// Module-level caches: decoding is per-src, not per-mount, so re-renders,
// re-mounts and duplicate messages never re-fetch or re-decode.
const waveCache = new Map<string, DecodedWave>();
const wavePending = new Map<string, Promise<DecodedWave>>();
const waveFailed = new Set<string>();

// Only one voice note plays at a time.
let activeAudio: HTMLAudioElement | null = null;

// ── Voice-run plumbing, all module-level ──────────────────────────────────
// Playback speed is sticky ACROSS notes (register 85): set 1.5× once and the
// whole run honors it, the WhatsApp behavior.
let stickyRate = 1;
/**
 * The saved defaults, mirrored at module scope because the playback
 * registry and the ended-handler both run outside React. `prefApplied`
 * keeps a person's per-run speed change (cycleRate) from being stomped on
 * every render - only an actual preference change rewrites stickyRate.
 */
let prefApplied: number | null = null;
let chainOn = true;
const RATES = [1, 1.5, 2];
// Autoplay registry: a note that ends looks up the next one and plays it.
const playRegistry = new Map<string, () => void>();

/** What the mini player above the composer renders from (register 88). */
export interface VoicePlaybackState {
	id: string | null;
	playing: boolean;
	time: number;
	duration: number;
	/** The exact fraction the bubble's track painted this frame, so the
	 *  mini player above the composer draws the same head, not its own
	 *  arithmetic over a different length. */
	frac: number;
}
let playbackState: VoicePlaybackState = {
	id: null,
	playing: false,
	time: 0,
	duration: 0,
	frac: 0,
};
const playbackListeners = new Set<(s: VoicePlaybackState) => void>();
function publishPlayback(next: Partial<VoicePlaybackState>) {
	playbackState = { ...playbackState, ...next };
	for (const l of playbackListeners) l(playbackState);
}
export function subscribeVoicePlayback(cb: (s: VoicePlaybackState) => void) {
	playbackListeners.add(cb);
	cb(playbackState);
	return () => {
		playbackListeners.delete(cb);
	};
}
/** Pause/resume whatever note is current — the mini player's one control. */
export function toggleVoicePlayback() {
	const a = activeAudio;
	if (!a) return;
	if (a.paused) void a.play().catch(() => {});
	else a.pause();
}

async function decodeWave(src: string): Promise<DecodedWave> {
	// Legacy notes only (register 95): messages sent since peaks shipped carry
	// their waveform and never reach this. The R2 public bucket serves the
	// file but no CORS headers, so a direct read falls back to the gateway's
	// authenticated proxy, which is CORS-open.
	let bytes: ArrayBuffer;
	try {
		const res = await fetch(src);
		if (!res.ok) throw new Error(`waveform fetch failed: ${res.status}`);
		bytes = await res.arrayBuffer();
	} catch {
		const token = await (window as any).Clerk?.session?.getToken();
		if (!token) throw new Error("no session for media proxy");
		const proxied = await fetch(
			`${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/messages/media?src=${encodeURIComponent(src)}`,
			{ headers: { Authorization: `Bearer ${token}` } },
		);
		if (!proxied.ok)
			throw new Error(`media proxy failed: ${proxied.status}`);
		bytes = await proxied.arrayBuffer();
	}
	const Ctor =
		window.AudioContext ??
		(window as unknown as { webkitAudioContext?: typeof AudioContext })
			.webkitAudioContext;
	if (!Ctor) throw new Error("WebAudio unavailable");
	const ctx = new Ctor();
	try {
		const buffer = await ctx.decodeAudioData(bytes);
		const channel = buffer.getChannelData(0);
		const block = Math.max(1, Math.floor(channel.length / BAR_COUNT));
		const peaks: number[] = [];
		for (let i = 0; i < BAR_COUNT; i++) {
			const start = i * block;
			const end = Math.min(start + block, channel.length);
			// Sample a stride within each block — a peak read of every Nth
			// sample is indistinguishable at 2px and much cheaper.
			const stride = Math.max(1, Math.floor((end - start) / 96));
			let peak = 0;
			for (let j = start; j < end; j += stride) {
				const v = Math.abs(channel[j]);
				if (v > peak) peak = v;
			}
			peaks.push(peak);
		}
		const max = Math.max(...peaks, 0.001);
		return { peaks: peaks.map((p) => p / max), duration: buffer.duration };
	} finally {
		ctx.close().catch(() => {});
	}
}

export const VoiceMessage = ({
	src,
	isMe,
	peaks: sentPeaks,
	durationSec,
	messageId,
	autoplayNextId,
}: VoiceMessageProps) => {
	const hasSentPeaks = !!sentPeaks && sentPeaks.length >= 8;
	const [isPlaying, setIsPlaying] = useState(false);
	const [duration, setDuration] = useState(durationSec ?? 0);
	const [currentTime, setCurrentTime] = useState(0);
	const { prefs } = usePreferences();
	const [rate, setRate] = useState(stickyRate);
	// The saved speed and chaining become the module defaults. Only a real
	// preference change writes stickyRate, so the speed button stays a
	// per-run override.
	useEffect(() => {
		chainOn = prefs.messaging.voiceAutoplayNext;
		if (prefApplied !== prefs.messaging.voiceSpeed) {
			prefApplied = prefs.messaging.voiceSpeed;
			stickyRate = prefs.messaging.voiceSpeed;
			setRate(prefs.messaging.voiceSpeed);
		}
	}, [prefs.messaging.voiceSpeed, prefs.messaging.voiceAutoplayNext]);
	const [peaks, setPeaks] = useState<number[] | null>(() =>
		hasSentPeaks ? sentPeaks! : (waveCache.get(src)?.peaks ?? null),
	);
	const [decodeFailed, setDecodeFailed] = useState(() => waveFailed.has(src));

	const audioRef = useRef<HTMLAudioElement>(null);
	const barsRef = useRef<HTMLDivElement>(null);
	const requestRef = useRef<number | undefined>(undefined);
	const draggingRef = useRef(false);
	// Progress paints by direct style writes from the rAF loop, never by
	// React state: the played layer is a copy of the bars clipped to the
	// played fraction, so the head moves continuously instead of stepping a
	// bar at a time, and a three-minute note no longer re-renders 44 spans
	// sixty times a second (owner 2026-09-15: "not going smoothly"). State
	// carries whole seconds only, for the label and the fallback slider.
	const playedRef = useRef<HTMLDivElement>(null);
	const durationRef = useRef(duration);
	durationRef.current = duration;
	const probedRef = useRef(false);
	// The head's clock (owner 2026-09-17, "the progress isn't going properly
	// though the audio is playing"). `audio.currentTime` is not a smooth
	// signal on every engine: iOS Safari and some Android builds advance it
	// in audio-buffer steps, so a head painted straight from it stutters
	// while the sound is continuous. The head runs on performance.now()
	// from an anchor instead, and only re-syncs to currentTime when the two
	// disagree by more than a beat (a seek, a stall, a rate change). While
	// the element is buffering it holds still rather than racing ahead.
	const anchorRef = useRef<{ t: number; at: number }>({ t: 0, at: 0 });
	// The last currentTime the engine reported, and when it changed. Between
	// steps the sound is at `value + elapsed`, not at `value`.
	const sampleRef = useRef<{ v: number; at: number }>({ v: 0, at: 0 });
	const lastHeadRef = useRef(0);
	const reanchor = useCallback(() => {
		const a = audioRef.current;
		const t = a?.currentTime ?? 0;
		const at = performance.now();
		anchorRef.current = { t, at };
		sampleRef.current = { v: t, at };
		lastHeadRef.current = t;
	}, []);
	/** The length the head is measured against. The element's own number
	 *  wins whenever the browser knows it; the recorder's count stands in
	 *  only while it does not (a webm from MediaRecorder reports Infinity).
	 *  Never shorter than where playback already is, so the head cannot
	 *  pin at the end while the sound is still going. */
	const lengthNow = useCallback((t: number) => {
		const a = audioRef.current;
		const real = a && Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 0;
		return Math.max(real || durationRef.current, t, 0.001);
	}, []);
	const paintProgress = useCallback((frac: number) => {
		const el = playedRef.current;
		if (!el) return;
		const pct = Math.max(0, 100 - Math.min(1, Math.max(0, frac)) * 100);
		el.style.clipPath = `inset(0 ${pct}% 0 0)`;
	}, []);

	// Decode the waveform — ONLY when the message didn't ship one. Any
	// failure (CORS, codec) falls back to the progress bar.
	useEffect(() => {
		if (hasSentPeaks) return;
		const cached = waveCache.get(src);
		if (cached) {
			setPeaks(cached.peaks);
			setDecodeFailed(false);
			setDuration((d) => (d > 0 && Number.isFinite(d) ? d : cached.duration));
			return;
		}
		if (waveFailed.has(src)) {
			setPeaks(null);
			setDecodeFailed(true);
			return;
		}
		setPeaks(null);
		setDecodeFailed(false);
		let cancelled = false;
		let pending = wavePending.get(src);
		if (!pending) {
			pending = decodeWave(src);
			wavePending.set(src, pending);
			pending
				.then((wave) => {
					waveCache.set(src, wave);
				})
				.catch(() => {
					waveFailed.add(src);
				})
				.finally(() => {
					wavePending.delete(src);
				});
		}
		pending
			.then((wave) => {
				if (cancelled) return;
				setPeaks(wave.peaks);
				// MediaRecorder blobs can report Infinity from the element;
				// the decoded buffer always knows the real duration.
				setDuration((d) => (d > 0 && Number.isFinite(d) ? d : wave.duration));
			})
			.catch(() => {
				if (!cancelled) setDecodeFailed(true);
			});
		return () => {
			cancelled = true;
		};
	}, [src, hasSentPeaks]);

	// Autoplay registry entry (register 87): a finished note upthread can
	// start this one by id.
	useEffect(() => {
		if (!messageId) return;
		playRegistry.set(messageId, () => {
			const audio = audioRef.current;
			if (!audio) return;
			if (activeAudio && activeAudio !== audio) activeAudio.pause();
			activeAudio = audio;
			audio.playbackRate = stickyRate;
			void audio.play().catch(() => {});
		});
		return () => {
			playRegistry.delete(messageId);
		};
	}, [messageId]);

	const animate = useCallback(() => {
		const audio = audioRef.current;
		if (!audio) return;
		const actual = audio.currentTime;
		const now = performance.now();
		const rate = audio.playbackRate || 1;
		if (actual !== sampleRef.current.v) sampleRef.current = { v: actual, at: now };
		let t = actual;
		if (!audio.paused && audio.readyState >= 3) {
			// Where the sound must be now: the last reported position plus the
			// time since it was reported. Steering toward the stale value
			// instead slid the head backwards 17 times in 6s when currentTime
			// stepped every 250ms (harness, 2026-09-17).
			const s = sampleRef.current;
			const estimate = s.v + ((now - s.at) / 1000) * rate;
			const a = anchorRef.current;
			const predicted = a.t + ((now - a.at) / 1000) * rate;
			if (Math.abs(predicted - estimate) > 0.35) {
				// A seek or a stall the events missed: go where the sound is.
				t = estimate;
			} else {
				// A fifth of the way toward the estimate each frame, and never
				// backwards: smooth on stepping engines, cannot run ahead.
				t = Math.max(lastHeadRef.current, predicted + (estimate - predicted) * 0.2);
			}
			anchorRef.current = { t, at: now };
		} else {
			// Buffering or paused: hold where the sound is.
			anchorRef.current = { t: actual, at: now };
			sampleRef.current = { v: actual, at: now };
		}
		lastHeadRef.current = t;
		const len = lengthNow(t);
		const frac = Math.min(1, t / len);
		paintProgress(frac);
		// Only a new whole second is worth a render.
		setCurrentTime((prev) => (Math.floor(prev) === Math.floor(t) ? prev : t));
		if (messageId && playbackState.id === messageId) {
			publishPlayback({ time: t, duration: len, frac });
		}
		requestRef.current = requestAnimationFrame(animate);
	}, [messageId, paintProgress, lengthNow]);

	useEffect(() => {
		if (isPlaying) {
			requestRef.current = requestAnimationFrame(animate);
		} else if (requestRef.current !== undefined) {
			cancelAnimationFrame(requestRef.current);
		}
		return () => {
			if (requestRef.current !== undefined) {
				cancelAnimationFrame(requestRef.current);
			}
		};
	}, [isPlaying, animate]);

	// Release the module-level slot if this instance unmounts mid-play, and
	// remember where the listener left off (register 86).
	useEffect(() => {
		const audio = audioRef.current;
		return () => {
			if (activeAudio === audio) {
				activeAudio = null;
				if (messageId && playbackState.id === messageId)
					publishPlayback({ playing: false });
			}
		};
	}, [messageId]);

	const togglePlay = () => {
		const audio = audioRef.current;
		if (!audio) return;
		if (audio.paused) {
			if (activeAudio && activeAudio !== audio) activeAudio.pause();
			activeAudio = audio;
			audio.playbackRate = stickyRate;
			// Owner 2026-09-07: a note ALWAYS starts at 0:00 — the resume
			// memory read as "why is it starting from one min".
			audio.play().catch(() => {});
		} else {
			audio.pause();
		}
	};

	const cycleRate = () => {
		const next = RATES[(RATES.indexOf(stickyRate) + 1) % RATES.length];
		stickyRate = next;
		setRate(next);
		const audio = audioRef.current;
		if (audio) audio.playbackRate = next;
		reanchor();
	};

	const handlePlay = () => {
		reanchor();
		setIsPlaying(true);
		if (messageId)
			publishPlayback({
				id: messageId,
				playing: true,
				frac: playbackState.id === messageId ? playbackState.frac : 0,
				time: audioRef.current?.currentTime ?? 0,
				duration:
					duration ||
					(Number.isFinite(audioRef.current?.duration)
						? (audioRef.current?.duration ?? 0)
						: 0),
			});
	};

	const handlePause = () => {
		setIsPlaying(false);
		const audio = audioRef.current;
		if (audio) {
			setCurrentTime(audio.currentTime);
			paintProgress(audio.currentTime / lengthNow(audio.currentTime));
		}
		if (messageId && playbackState.id === messageId)
			publishPlayback({ playing: false });
	};

	const handleEnded = () => {
		if (audioRef.current) audioRef.current.currentTime = 0;
		lastHeadRef.current = 0;
		setCurrentTime(0);
		paintProgress(0);
		if (messageId && playbackState.id === messageId)
			publishPlayback({ playing: false, time: 0, frac: 0 });
		// Consecutive notes play through as a run (register 87).
		if (chainOn && autoplayNextId) playRegistry.get(autoplayNextId)?.();
	};

	const handleLoadedMetadata = () => {
		const audio = audioRef.current;
		if (!audio) return;
		if (Number.isFinite(audio.duration) && audio.duration > 0) {
			setDuration(audio.duration);
			return;
		}
		// MediaRecorder's webm carries no length in its header, so Chrome
		// reports Infinity and the recorder's whole-second count stood in
		// for it, which is why the head drifted from the sound. Seeking to
		// the end makes the browser scan the file and report the real
		// length on durationchange; then rewind. Only while paused: a note
		// that has started playing keeps the count and takes the real
		// length when the browser reaches the end on its own.
		if (probedRef.current || !audio.paused) return;
		probedRef.current = true;
		const onDur = () => {
			if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
			audio.removeEventListener("durationchange", onDur);
			setDuration(audio.duration);
			if (audio.paused) audio.currentTime = 0;
		};
		audio.addEventListener("durationchange", onDur);
		audio.currentTime = 1e101;
	};
	// The real length can also arrive mid-play (webm, at the end of the
	// first pass); take it whenever it does.
	const handleDurationChange = () => {
		const audio = audioRef.current;
		if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
		setDuration(audio.duration);
	};

	const formatTime = (time: number) => {
		if (!Number.isFinite(time) || Number.isNaN(time)) return "0:00";
		const minutes = Math.floor(time / 60);
		const seconds = Math.floor(time % 60);
		return `${minutes}:${seconds.toString().padStart(2, "0")}`;
	};

	const seekToClientX = (clientX: number) => {
		const el = barsRef.current;
		const audio = audioRef.current;
		if (!el || !audio || !duration) return;
		const rect = el.getBoundingClientRect();
		if (rect.width === 0) return;
		const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
		const time = frac * lengthNow(0);
		audio.currentTime = time;
		anchorRef.current = { t: time, at: performance.now() };
		sampleRef.current = { v: time, at: performance.now() };
		lastHeadRef.current = time;
		setCurrentTime(time);
		paintProgress(frac);
	};

	const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
		draggingRef.current = true;
		e.currentTarget.setPointerCapture(e.pointerId);
		seekToClientX(e.clientX);
	};

	const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
		if (draggingRef.current) seekToClientX(e.clientX);
	};

	const endDrag = () => {
		draggingRef.current = false;
	};

	// Fallback progress-bar seek (decode failed).
	const handleRangeSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
		const audio = audioRef.current;
		if (!audio || !duration) return;
		const time = (Number(e.target.value) / 100) * lengthNow(0);
		audio.currentTime = time;
		anchorRef.current = { t: time, at: performance.now() };
		sampleRef.current = { v: time, at: performance.now() };
		lastHeadRef.current = time;
		setCurrentTime(time);
		paintProgress(Number(e.target.value) / 100);
	};

	const progress = duration > 0 ? currentTime / duration : 0;
	const decoding = !hasSentPeaks && peaks === null && !decodeFailed;
	// The wire carries 8..64 peaks depending on how long the note ran; the
	// bubble always draws BAR_COUNT bars, so a short note filled a third of
	// its row and a long one overflowed it. Resample to the fixed count.
	const shownPeaks = resample(peaks ?? PLACEHOLDER_PEAKS, BAR_COUNT);

	return (
		<div
			className={clsx(
				// No colour of its own: the bars are `bg-current`, so the note
				// wears the ink of the bubble it sits in (white on the gradient,
				// dark on a pale themed fill). `text-primary` here was dark ink on
				// a dark bubble in light mode and invisible on themed fills.
				"flex items-center gap-2 p-1 rounded-xl w-full min-w-0 select-none",
				isMe && "sm:gap-3",
			)}
		>
			<button
				type="button"
				onClick={togglePlay}
				aria-label={isPlaying ? "Pause voice message" : "Play voice message"}
				// relative: the outgoing glyph is lifted out of flow against it.
				// Figma Voice Note: a solid disc of the bubble's ink with the
				// glyph cut in the bubble's own colour (the accent on mine,
				// their fill on theirs, both always plain colours).
				className="relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-current outline-none focus-visible:ring-2 focus-visible:ring-current/40"
			>
				{/* The glyph answers the tap. initial={false}: a note scrolled
				    back into the virtualised thread paints at rest. */}
				<AnimatePresence mode="popLayout" initial={false}>
					<motion.span
						key={isPlaying ? "pause" : "play"}
						className="flex"
						style={{
							color: isMe
								? "var(--chat-accent, var(--ws-brand-primary))"
								: "var(--chat-theirs, var(--ws-bg-raised))",
						}}
						{...pop}
					>
						{isPlaying ? <RiPauseFill size={19} /> : <RiPlayFill size={19} />}
					</motion.span>
				</AnimatePresence>
			</button>

			{decodeFailed ? (
				<div className="flex h-10 min-w-0 flex-1 flex-col justify-center">
					<input
						type="range"
						min="0"
						max="100"
						value={progress * 100}
						onChange={handleRangeSeek}
						aria-label="Seek"
						className="w-full h-1 py-3 box-content bg-current/20 rounded-lg appearance-none cursor-pointer accent-current touch-none"
					/>
				</div>
			) : (
				<div
					ref={barsRef}
					role="slider"
					aria-label="Seek"
					aria-valuemin={0}
					aria-valuemax={Math.round(duration) || 0}
					aria-valuenow={Math.round(currentTime)}
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={endDrag}
					onPointerCancel={endDrag}
					// justify-between, not a fixed gap: the played layer is clipped by a
					// percentage of THIS row, so the bars must span the row or the
					// highlight runs ahead of the sound (owner 2026-09-17: 44 bars filled
					// ~174px of a wider row).
					className="relative flex h-10 min-w-0 flex-1 cursor-pointer touch-none items-center justify-between overflow-hidden"
				>
					{shownPeaks.map((peak, i) => (
						<span
							// biome-ignore lint/suspicious/noArrayIndexKey: bars are positional by definition
							key={i}
							className="w-[2px] shrink-0 rounded-full bg-current"
							style={{
								height: Math.max(BAR_MIN_HEIGHT, Math.round(peak * BAR_MAX_HEIGHT)),
								opacity: decoding ? 0.25 : 0.35,
							}}
						/>
					))}
					{/* The played layer: the same bars at full ink, clipped from the
					    right by the rAF loop. Same flex, same gap, so it lands
					    exactly over the base. The initial clip is a constant, so
					    React never rewrites what the loop painted. */}
					{!decoding && (
						<div
							ref={playedRef}
							aria-hidden
							className="pointer-events-none absolute inset-0 flex items-center justify-between"
							// Theirs fills with the accent as it reads on their
							// bubble (Figma: the waveform fills with brand); mine
							// keeps the bubble's ink.
							style={{
								clipPath: "inset(0 100% 0 0)",
								...(isMe ? {} : { color: "var(--chat-link-theirs, var(--ws-brand-gold-text))" }),
							}}
						>
							{shownPeaks.map((peak, i) => (
								<span
									// biome-ignore lint/suspicious/noArrayIndexKey: bars are positional by definition
									key={i}
									className="w-[2px] shrink-0 rounded-full bg-current"
									style={{ height: Math.max(BAR_MIN_HEIGHT, Math.round(peak * BAR_MAX_HEIGHT)) }}
								/>
							))}
						</div>
					)}
				</div>
			)}

			{/* Mid-note → the speed chip joins the countdown (register 85);
			    idle → just the length. tabular-nums does the fixed digits.
			    The chip lands when the note starts and leaves when it ends;
			    initial={false} keeps a half-played note that scrolls back into
			    view at rest. */}
			<AnimatePresence initial={false}>
			{(isPlaying || (currentTime > 0 && currentTime < duration)) && (
				<motion.button
					key="rate"
					type="button"
					{...pop}
					{...press}
					onClick={cycleRate}
					aria-label={`Playback speed ${rate}x`}
					className="group/rate shrink-0 cursor-pointer rounded-pill"
				>
					{/* The wash sits on an inner pill: the pop leaves an inline
					    opacity on the button, which would mute the hover dim. It
					    is relative and clipped so the rate can roll inside it. */}
					<span
						className="relative flex overflow-hidden rounded-pill px-2 py-0.5 font-sans text-[calc(12px*var(--ws-fs))] font-semibold tabular-nums transition-opacity group-hover/rate:opacity-80"
						// A wash of the bubble's own ink, like the mention chip: reads
						// on any fill instead of a page-toned chip inside a coloured
						// bubble. The fallbacks are mixed from the ink and the brand
						// token, not a fixed black and a literal cyan.
						style={{
							background: isMe
								? "var(--chat-on-mine, color-mix(in srgb, currentColor 22%, transparent))"
								: "var(--chat-accent-18, color-mix(in srgb, var(--ws-brand-primary) 18%, transparent))",
						}}
					>
						<AnimatePresence mode="popLayout" initial={false}>
							<motion.span key={rate} className="inline-block" {...swap}>
								{rate}×
							</motion.span>
						</AnimatePresence>
					</span>
				</motion.button>
			)}
			</AnimatePresence>
			<span className="font-sans text-[calc(12px*var(--ws-fs))] tabular-nums opacity-80 shrink-0 min-w-[32px] text-right">
				{formatTime(
					isPlaying ? Math.max(0, duration - currentTime) : duration,
				)}
			</span>

			<audio
				ref={audioRef}
				src={src}
				// A note that shipped its length needs nothing until it is played:
				// with "metadata", every note the virtualised thread mounted on the
				// way past opened the file and started a decoder, a dozen times per
				// flick. Legacy notes without a duration still ask for it.
				preload={durationSec && durationSec > 0 ? "none" : "metadata"}
				onLoadedMetadata={handleLoadedMetadata}
				onDurationChange={handleDurationChange}
				onPlay={handlePlay}
				onPlaying={reanchor}
				onSeeked={reanchor}
				onRateChange={reanchor}
				onPause={handlePause}
				onEnded={handleEnded}
				className="hidden"
			/>
		</div>
	);
};
