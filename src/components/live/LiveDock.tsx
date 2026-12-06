"use client";

import { formatCompact } from "@/lib/utils";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import clsx from "clsx";
import {
	ArrowSquareOut,
	ArrowsInSimple,
	ArrowsOutSimple,
	Microphone,
	MicrophoneSlash,
	StopCircle,
	VideoCamera,
	VideoCameraSlash,
} from "@phosphor-icons/react";
import { useAtom } from "jotai";
import { useRealtime } from "@/components/providers/RealtimeProvider";
import { liveSessionAtom } from "@/store/live.atom";
import {
	endStreamAction,
	getMyActiveStreamAction,
	getViewerTokenAction,
} from "@/lib/live.actions";
import { XSTREAM_WEB_URL } from "@/const";
import { useT } from "@/i18n/client";
import { useToast } from "@/components/ui/Toast/ToastContext";
import { LiveChatPanel } from "@/components/live/LiveChatPanel";
import { useAtomValue } from "jotai";
import { DUR, EASE, press, reveal, swap } from "@/lib/motion-presets";
import { userAtom } from "@/store/user.atom";
import { navCollapsedAtom } from "@/components/MobileBottomNav";
import {
	fabShownAtom,
	navShownAtom,
	phoneDock,
	roomPillShownAtom,
} from "@/lib/phone-dock";
import type { Room } from "livekit-client";

/**
 * The floating broadcast dock: while a native go-live session is active,
 * socials IS the studio. A draggable glass card pins the local preview with
 * LIVE badge, elapsed clock and viewer count; expandable into a larger
 * panel with the full control row. Publishing runs here — LiveKit connects
 * on mount, camera/mic (or screen) tracks publish from this page, and End
 * tears everything down on both sides. No redirect anywhere.
 */
export function LiveDock() {
	const t = useT();
	const { toast } = useToast();
	const [session, setSession] = useAtom(liveSessionAtom);
	const me = useAtomValue(userAtom);
	const { client: ably } = useRealtime();
	const [liveRoom, setLiveRoom] = useState<Room | null>(null);
	const [expanded, setExpanded] = useState(false);
	const [micOn, setMicOn] = useState(true);
	const [camOn, setCamOn] = useState(true);
	const [viewers, setViewers] = useState(0);
	const [elapsed, setElapsed] = useState(0);
	const [connecting, setConnecting] = useState(true);
	const [publishError, setPublishError] = useState<string | null>(null);
	const [ending, setEnding] = useState(false);
	// Offset from bottom-right. Never branched on `window` in the initial
	// state (a different inline style on server and client is a hydration
	// mismatch); the phone case is resolved after mount.
	const [pos, setPos] = useState({ x: 24, y: 24 });
	const [phone, setPhone] = useState(false);
	useEffect(() => {
		const mq = window.matchMedia("(max-width: 767px)");
		const sync = () => setPhone(mq.matches);
		sync();
		mq.addEventListener("change", sync);
		return () => mq.removeEventListener("change", sync);
	}, []);
	// On a phone, until it is dragged, the dock parks 12px above the whole
	// bottom stack (owner 2026-12-05: nothing overlaps): the tab bar or its
	// folded circle, the minimised voice room and the + (lib/phone-dock),
	// following them as the bar folds and opens.
	const [dragged, setDragged] = useState(false);
	const dockStack = phoneDock({
		navShown: useAtomValue(navShownAtom),
		folded: useAtomValue(navCollapsedAtom),
		fab: useAtomValue(fabShownAtom),
		room: useAtomValue(roomPillShownAtom),
	});
	const parked = phone && !dragged;
	const parkedY = Math.max(dockStack.stackTop, 12) + 12;
	const roomRef = useRef<Room | null>(null);
	const videoRef = useRef<HTMLVideoElement>(null);
	// Reclaim: a page reload wipes client state, but the stream stays live on
	// Xstream. If this account owns an active stream and no session exists,
	// rebuild one. The token route grants the owner publish rights, so the
	// dock reconnects, republishes, and End works again.
	const recoveringRef = useRef(false);
	useEffect(() => {
		if (session || recoveringRef.current) return;
		recoveringRef.current = true;
		(async () => {
			try {
				const mine = await getMyActiveStreamAction();
				if (!mine.success || !mine.stream) return;
				const tok = await getViewerTokenAction(mine.stream.id);
				if (!tok.success || !tok.token) return;
				setSession({
					streamId: mine.stream.id,
					roomName: mine.stream.roomName,
					token: tok.token,
					url: tok.livekitUrl,
					title: mine.stream.title,
					category: mine.stream.category,
					source: mine.stream.source,
				});
			} finally {
				recoveringRef.current = false;
			}
		})();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [session]);

	// Heartbeat: every 30s confirm the stream is still live on the server.
	// Ably is the fast path, this is the guarantee. Without it a dropped
	// realtime connection leaves a dock claiming to be live forever.
	useEffect(() => {
		if (!session) return;
		const beat = setInterval(async () => {
			const mine = await getMyActiveStreamAction();
			if (!mine.success) return; // network blip, keep the dock
			if (!mine.stream || mine.stream.id !== session.streamId) {
				roomRef.current?.disconnect();
				setSession(null);
			}
		}, 30_000);
		return () => clearInterval(beat);
	}, [session, setSession]);

	// Ending in one tab must end it everywhere. The gateway publishes to the
	// Ably "live" channel, so any other window holding this session drops it
	// instead of showing a dock that can never be ended.
	useEffect(() => {
		if (!ably || !session) return;
		const channel = ably.channels.get("live");
		const onEnded = (msg: { data?: { streamId?: string } }) => {
			if (msg?.data?.streamId === session.streamId) {
				roomRef.current?.disconnect();
				setSession(null);
			}
		};
		void channel.subscribe("ended", onEnded).catch(() => {});
		return () => channel.unsubscribe("ended", onEnded);
	}, [ably, session, setSession]);

	const dragRef = useRef<{
		startX: number;
		startY: number;
		baseX: number;
		baseY: number;
	} | null>(null);

	// ── LiveKit connect + publish, once per session ───────────────────────
	useEffect(() => {
		if (!session) return;
		let cancelled = false;
		let room: Room | null = null;

		(async () => {
			try {
			const { Room: LKRoom, RoomEvent, Track } = await import(
				"livekit-client"
			);
			room = new LKRoom({ adaptiveStream: true, dynacast: true });
			roomRef.current = room;

			const syncViewers = () => {
				// Everyone in the room minus the broadcaster.
				setViewers(room ? room.remoteParticipants.size : 0);
			};
			room.on(RoomEvent.ParticipantConnected, syncViewers);
			room.on(RoomEvent.ParticipantDisconnected, syncViewers);
			// A publisher whose peer connection dies keeps the dock looking
			// live while the server reconciles the stream to ended and viewers
			// stare at "waiting for the broadcaster". Say it out loud instead.
			room.on(RoomEvent.Disconnected, () => {
				if (!cancelled) setPublishError(t("dock.disconnected"));
			});
			room.on(RoomEvent.Reconnecting, () => {
				if (!cancelled) setPublishError(t("dock.reconnecting"));
			});
			room.on(RoomEvent.Reconnected, () => {
				if (!cancelled) setPublishError(null);
			});
			room.on(RoomEvent.LocalTrackPublished, (pub) => {
				if (
					pub.source === Track.Source.Camera ||
					pub.source === Track.Source.ScreenShare
				) {
					const el = videoRef.current;
					if (el && pub.track) pub.track.attach(el);
				}
			});

			// Relay-only ICE: direct UDP to LiveKit dies on some networks and
			// took the publisher down mid-stream; TURN over TLS 443 holds.
			await room.connect(session.url, session.token, { rtcConfig: { iceTransportPolicy: "relay" } });
			if (cancelled) return;

			// Publish, then CONFIRM. A silent publish failure used to leave the
			// dock looking live while the server, seeing no broadcaster in the
			// room, reconciled the stream to ended — viewers just saw a black
			// player. Verify a video track actually went out.
			if (session.source === "screen") {
				await room.localParticipant.setScreenShareEnabled(true);
			} else {
				await room.localParticipant.setCameraEnabled(true);
			}
			await room.localParticipant.setMicrophoneEnabled(true);

			const published = room.localParticipant.videoTrackPublications.size;
			if (published === 0) {
				throw new Error("No video track was published");
			}

			syncViewers();
			setConnecting(false);
			setPublishError(null);
			setLiveRoom(room);
			} catch (err) {
				// Surface it: the import, the connect and the publish can all
				// fail, and every one of them used to fail invisibly.
				console.error("[LiveDock] broadcast failed:", err);
				if (!cancelled) {
					setPublishError(
						err instanceof Error ? err.message : "Broadcast failed",
					);
					setConnecting(false);
					toast(t("dock.connectFailed"), { type: "error" });
				}
			}
		})();

		const clock = setInterval(() => setElapsed((v) => v + 1), 1000);
		return () => {
			cancelled = true;
			clearInterval(clock);
			room?.disconnect();
			roomRef.current = null;
			setLiveRoom(null);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [session?.streamId]);

	// ── drag (from the header handle) ─────────────────────────────────────
	const onDragStart = (e: React.PointerEvent) => {
		// Picking it up from its parked place on a phone: the drag starts
		// from where it is drawn, and from then on it stays where it is put.
		const baseX = parked ? 16 : pos.x;
		const baseY = parked ? parkedY : pos.y;
		if (parked) {
			setPos({ x: baseX, y: baseY });
			setDragged(true);
		}
		dragRef.current = {
			startX: e.clientX,
			startY: e.clientY,
			baseX,
			baseY,
		};
		(e.target as HTMLElement).setPointerCapture(e.pointerId);
	};
	const onDragMove = (e: React.PointerEvent) => {
		const d = dragRef.current;
		if (!d) return;
		// Anchored bottom-right: dragging left/up increases the offsets. The x
		// clamp keys off the dock's own 264px width so a phone still gets the
		// full track (the old innerWidth-200 left ~175px of travel at 375px).
		setPos({
			x: Math.max(
				8,
				Math.min(
					Math.max(8, window.innerWidth - 272),
					d.baseX + (d.startX - e.clientX),
				),
			),
			y: Math.max(
				8,
				Math.min(window.innerHeight - 120, d.baseY + (d.startY - e.clientY)),
			),
		});
	};
	const onDragEnd = () => {
		dragRef.current = null;
	};

	const toggleMic = async () => {
		const room = roomRef.current;
		if (!room) return;
		const next = !micOn;
		await room.localParticipant.setMicrophoneEnabled(next);
		setMicOn(next);
	};
	const toggleCam = async () => {
		const room = roomRef.current;
		if (!room || session?.source !== "camera") return;
		const next = !camOn;
		await room.localParticipant.setCameraEnabled(next);
		setCamOn(next);
	};

	const endStream = async () => {
		if (!session || ending) return;
		setEnding(true);
		try {
			// The end call is the cross-platform handshake: Xstream flips the
			// stream off and relays "ended" to the gateway. If it fails the
			// stream stays live over there, so failure keeps the dock open
			// with a retry instead of pretending it worked.
			let res = await endStreamAction(session.streamId);
			if (!res.success) res = await endStreamAction(session.streamId);
			if (!res.success) {
				setPublishError(t("dock.endFailed"));
				toast(res.message ?? t("dock.endFailed"), { type: "error" });
				return;
			}
			roomRef.current?.disconnect();
			setSession(null);
			setExpanded(false);
			setElapsed(0);
			setMicOn(true);
			setCamOn(true);
			setConnecting(true);
			toast(t("dock.ended"), { type: "success" });
		} finally {
			setEnding(false);
		}
	};

	if (!session || typeof document === "undefined") return null;

	const mins = Math.floor(elapsed / 60);
	const clockLabel = `${String(mins).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

	return createPortal(
		<AnimatePresence>
			<motion.div
				initial={{ opacity: 0, y: 16, scale: 0.96 }}
				animate={{ opacity: 1, y: 0, scale: 1 }}
				exit={{ opacity: 0, y: 16, scale: 0.96 }}
				transition={{ duration: DUR.base, ease: EASE }}
				// Menus keep clear of it on a phone (lib/dropdown-place).
				data-ws-dock={phone ? "" : undefined}
				// And on a desktop, as a floating piece (lib/dropdown-place).
				data-ws-float={phone ? undefined : ""}
				className={clsx(
					"fixed z-toast rounded-2xl bg-surface ring-1 ring-hairline shadow-sheet overflow-hidden select-none",
					expanded ? "w-[720px] max-w-[94vw]" : "w-[264px]",
					parked && "transition-[bottom] duration-[var(--ws-motion-base,240ms)] ease-[var(--ws-ease)]",
				)}
				style={
					parked
						? { right: 16, bottom: `calc(${parkedY}px + var(--ws-safe-bottom))` }
						: { right: pos.x, bottom: pos.y }
				}
			>
				{/* drag handle header */}
				<div
					onPointerDown={onDragStart}
					onPointerMove={onDragMove}
					onPointerUp={onDragEnd}
					className="flex items-center gap-2 px-3 h-11 cursor-grab active:cursor-grabbing touch-none border-b border-hairline"
				>
					<span className="flex items-center gap-1.5 rounded-sm bg-danger px-1.5 h-[22px] text-[calc(11px*var(--ws-fs))] font-semibold text-white font-sans">
						<span className="relative flex h-1.5 w-1.5">
							<span className="absolute inline-flex h-full w-full rounded-pill bg-white opacity-70 animate-ping" />
							<span className="relative inline-flex h-1.5 w-1.5 rounded-pill bg-white" />
						</span>
						LIVE
					</span>
					<span className="text-muted font-sans text-[calc(13px*var(--ws-fs))] tabular-nums">
						{clockLabel}
					</span>
					<span className="text-muted font-sans text-[calc(13px*var(--ws-fs))] tabular-nums">
						·{" "}
						{/* The audience moving is other people's doing: it rolls. */}
						<AnimatePresence mode="wait" initial={false}>
							<motion.span
								key={formatCompact(viewers)}
								{...swap}
								className="inline-block"
							>
								{formatCompact(viewers)}
							</motion.span>
						</AnimatePresence>{" "}
						{t("dock.watching")}
					</span>
					<motion.button
						{...press}
						type="button"
						onClick={() => setExpanded((v) => !v)}
						aria-label={expanded ? t("dock.collapse") : t("dock.expand")}
						className="ml-auto flex h-8 w-8 items-center justify-center rounded-pill bg-primary/5 ring-1 ring-inset ring-hairline text-primary transition-colors hover:bg-primary/10 cursor-pointer"
					>
						{expanded ? (
							<ArrowsInSimple size={15} />
						) : (
							<ArrowsOutSimple size={15} />
						)}
					</motion.button>
				</div>

				<div
					className={clsx(
						expanded &&
							"grid grid-cols-1 sm:grid-cols-[1fr_280px] sm:grid-rows-[auto_1fr]",
					)}
				>
				<div className="min-w-0">
				{/* preview */}
				<div className="relative bg-black aspect-video">
					{/* eslint-disable-next-line jsx-a11y/media-has-caption */}
					<video
						ref={videoRef}
						autoPlay
						playsInline
						muted
						className={clsx(
							"absolute inset-0 w-full h-full object-cover",
							session.source === "camera" && "[transform:scaleX(-1)]",
						)}
					/>
					<AnimatePresence initial={false}>
						{connecting && !publishError && (
							<motion.div
								key="connecting"
								{...swap}
								className="absolute inset-0 flex items-center justify-center gap-2 glass-ink-dim font-sans text-[calc(12px*var(--ws-fs))]"
							>
								<span className="h-3 w-3 rounded-pill border-2 border-white/25 border-t-white/80 animate-spin" />
								{t("dock.connecting")}
							</motion.div>
						)}
						{publishError && (
							<motion.div
								key="failed"
								{...swap}
								className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-4 text-center"
							>
								<span className="font-sans text-[calc(12px*var(--ws-fs))] font-semibold text-danger">
									{t("dock.connectFailed")}
								</span>
								<span className="font-sans text-[calc(10.5px*var(--ws-fs))] glass-ink-faint">
									{publishError}
								</span>
							</motion.div>
						)}
						{!camOn && session.source === "camera" && !connecting && (
							<motion.div
								key="cam-off"
								{...swap}
								className="absolute inset-0 flex items-center justify-center glass-ink-dim"
							>
								<VideoCameraSlash size={22} />
							</motion.div>
						)}
					</AnimatePresence>
				</div>

				{/* expanded details */}
				{expanded && (
					<motion.div {...reveal()} className="px-3.5 pt-3 pb-1">
						<p className="text-primary font-sans text-[calc(15px*var(--ws-fs))] font-semibold truncate">
							{session.title}
						</p>
						<p className="text-muted font-sans text-[calc(13px*var(--ws-fs))] truncate">
							{session.category}
						</p>
					</motion.div>
				)}

				{/* controls */}
				<div className="flex items-center gap-2 p-2.5">
					<motion.button
						{...press}
						type="button"
						onClick={toggleMic}
						aria-label={t("dock.mic")}
						className={clsx(
							"flex h-10 w-10 items-center justify-center rounded-pill cursor-pointer transition-colors",
							micOn
								? "bg-primary/5 ring-1 ring-inset ring-hairline text-primary hover:bg-primary/10"
								: "bg-danger text-white",
						)}
					>
						{micOn ? (
							<Microphone size={17} />
						) : (
							<MicrophoneSlash size={17} weight="fill" />
						)}
					</motion.button>
					{session.source === "camera" && (
						<motion.button
							{...press}
							type="button"
							onClick={toggleCam}
							aria-label={t("dock.cam")}
							className={clsx(
								"flex h-10 w-10 items-center justify-center rounded-pill cursor-pointer transition-colors",
								camOn
									? "bg-primary/5 ring-1 ring-inset ring-hairline text-primary hover:bg-primary/10"
									: "bg-danger text-white",
							)}
						>
							{camOn ? (
								<VideoCamera size={17} />
							) : (
								<VideoCameraSlash size={17} weight="fill" />
							)}
						</motion.button>
					)}
					<a
						href={`/live?tab=live&s=${session.streamId}`}
						target="_blank"
						rel="noopener noreferrer"
						aria-label={t("golive.obs.open")}
						className="flex h-10 w-10 items-center justify-center rounded-pill bg-primary/5 ring-1 ring-inset ring-hairline text-primary hover:bg-primary/10 transition-colors"
					>
						<ArrowSquareOut size={17} />
					</a>
					<motion.button
						{...press}
						type="button"
						onClick={endStream}
						disabled={ending}
						className="ml-auto flex items-center gap-1.5 h-10 px-4 rounded-pill bg-danger text-white font-sans text-[calc(14px*var(--ws-fs))] font-semibold hover:brightness-110 transition-[filter] cursor-pointer disabled:opacity-50"
					>
						<StopCircle size={15} weight="fill" />
						{ending ? t("golive.starting") : t("dock.end")}
					</motion.button>
				</div>
				</div>

				{expanded && (
					<LiveChatPanel
						streamId={session.streamId}
						room={liveRoom}
						me={
							me?.username
								? { username: me.username, avatar: me.avatar ?? "" }
								: null
						}
						className="hidden sm:flex sm:border-l sm:border-hairline overflow-hidden max-h-[430px]"
					/>
				)}
				</div>
			</motion.div>
		</AnimatePresence>,
		document.body,
	);
}
