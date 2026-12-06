"use client";

import { useAtomValue, useSetAtom } from "jotai";
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { PULSE_MS, usePulse, usePulseCurrent } from "@/components/ui/Toast/ToastContext";
import {
	EqBars,
	firstNameOf,
	hostName,
	type SpaceRow,
	spaceListenerCount,
	spaceStage,
} from "@/components/voice/SpaceCard";
import { useT } from "@/i18n/client";
import { useAppPathname } from "@/i18n/useAppPathname";
import { formatCompact } from "@/lib/utils";
import { spacesLiveAtom } from "@/store/spaces.atom";
import { voiceSessionAtom } from "@/store/voice.atom";

/**
 * A live room announces itself in the Pulse (owner 2026-12-03, prototype
 * port, Round 2: "no live strip above the composer; a live room shows as a
 * Pulse pop-up instead"). Prototype `pulseLive` + `liveCardHTML`.
 *
 * Once per room per session (sessionStorage), only while the Pulse is idle
 * (anything already showing outranks it), never for the room you are in or
 * host, and not on /voice, where the rooms are the page. The pill stays
 * PULSE_MS (3.5s, owner 2026-12-04; it was 8s);
 * a tap grows it into the card with "Not now" and "Join quietly". Join is
 * SpaceLiveBar's own path: it sets `voiceSessionAtom`, and VoiceRoomHost
 * does the rest. A click outside the card puts it away.
 *
 * Reads the directory SpacesLiveSync already keeps fresh; no request.
 */

const PULSE_KEY = "space-live";
const SEEN_KEY = "ws-live-pulse-seen";
const SHOW_MS = PULSE_MS;
/** Let the app settle (and a boot-time receipt land) before a room speaks. */
const SETTLE_MS = 2500;

function readSeen(): Set<string> {
	try {
		const raw = window.sessionStorage.getItem(SEEN_KEY);
		const list = raw ? (JSON.parse(raw) as unknown) : [];
		return new Set(Array.isArray(list) ? list.map(String) : []);
	} catch {
		return new Set();
	}
}

function writeSeen(seen: Set<string>) {
	try {
		window.sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-50)));
	} catch {
		/* private mode: the in-memory set still holds for this tab */
	}
}

const LIVE_DOT = <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-pill bg-danger" />;

export function LivePulse() {
	const t = useT();
	const pathname = useAppPathname();
	const live = useAtomValue(spacesLiveAtom);
	const session = useAtomValue(voiceSessionAtom);
	const setSession = useSetAtom(voiceSessionAtom);
	const { show, clear } = usePulse();
	const current = usePulseCurrent();

	const seen = useRef<Set<string> | null>(null);
	/** The room the Pulse is announcing, and whether it is the open card. */
	const [room, setRoom] = useState<SpaceRow | null>(null);
	const [expanded, setExpanded] = useState(false);

	// Quiet on Space Voice (the rooms are the page) and on The Space, a
	// full-screen viewer whose own header the pill would sit on.
	const onVoice =
		pathname.startsWith("/voice") ||
		pathname === "/live" ||
		pathname.startsWith("/live/");
	const inRoomId = session?.row.id ?? null;

	// Pick the next room to announce, once the Pulse is idle.
	useEffect(() => {
		if (room || current !== null || onVoice) return;
		if (seen.current === null) seen.current = readSeen();
		const next = live.find(
			(r) => !seen.current?.has(r.id) && r.id !== inRoomId && !r.isHost,
		);
		if (!next) return;
		const id = window.setTimeout(() => {
			seen.current?.add(next.id);
			if (seen.current) writeSeen(seen.current);
			setExpanded(false);
			setRoom(next);
		}, SETTLE_MS);
		return () => window.clearTimeout(id);
	}, [live, current, room, onVoice, inRoomId]);

	const done = useCallback(() => {
		clear(PULSE_KEY);
		setRoom(null);
		setExpanded(false);
	}, [clear]);

	// Keep the announced row fresh (listener count), and let go of it when
	// the room ends or the person is now in it.
	const fresh = room ? live.find((r) => r.id === room.id) : undefined;
	useEffect(() => {
		if (!room) return;
		if (!fresh || inRoomId === room.id) done();
	}, [room, fresh, inRoomId, done]);

	// The Pulse dropped it (time ran out, Escape, replaced): forget it too.
	const shown = useRef(false);
	useEffect(() => {
		if (!room) {
			shown.current = false;
			return;
		}
		if (current === PULSE_KEY) shown.current = true;
		else if (shown.current && current !== PULSE_KEY) {
			shown.current = false;
			setRoom(null);
			setExpanded(false);
		}
	}, [current, room]);

	useEffect(() => {
		const row = fresh ?? room;
		if (!row) return;

		const count = formatCompact(spaceListenerCount(row));
		const listening = t("pulse.live.listening").replace("{n}", count);

		const join = () => {
			// SpaceLiveBar's Join, exactly.
			setSession({ row, minimized: false });
			done();
		};

		let card: ReactNode;
		if (expanded) {
			const host = hostName(row.host);
			const others = spaceStage(row, 4)
				.faces.filter((f) => f.role !== "host" && f.username !== row.host.username)
				.map((f) => firstNameOf(f))
				.filter(Boolean)
				.slice(0, 3);
			const withNames =
				others.length <= 1
					? others.join("")
					: `${others.slice(0, -1).join(", ")} ${t("notif.and")} ${others[others.length - 1]}`;
			const started = row.startedAt ? Date.parse(row.startedAt) : Number.NaN;
			const mins = Number.isFinite(started)
				? Math.max(0, Math.floor((Date.now() - started) / 60000))
				: null;
			const startedText =
				mins === null
					? null
					: mins < 1
						? t("pulse.live.startedNow")
						: mins < 60
							? t("pulse.live.startedMin").replace("{n}", String(mins))
							: t("pulse.live.startedHr").replace("{n}", String(Math.floor(mins / 60)));

			card = (
				<div className="flex w-[min(340px,calc(100vw-32px))] flex-col gap-2.5 p-4 font-sans text-[calc(14px*var(--ws-fs))]">
					<div className="flex items-center gap-2 font-semibold text-danger">
						{LIVE_DOT}
						{t("pulse.live.kicker")}
					</div>
					<div className="text-[calc(16px*var(--ws-fs))] font-semibold leading-snug text-primary md:text-[calc(18px*var(--ws-fs))] md:font-bold md:tracking-[-0.01em]">
						{row.title}
					</div>
					<div className="flex items-center gap-2 text-muted">
						<span className="relative block h-8 w-8 shrink-0 overflow-hidden rounded-pill bg-raised">
							<SafeAvatar src={row.host.avatar} className="object-cover" sizes="32px" />
						</span>
						<span className="min-w-0">
							<span className="font-semibold text-primary">{host}</span>{" "}
							{withNames
								? t("pulse.live.hostingWith").replace("{names}", withNames)
								: t("pulse.live.hosting")}
						</span>
					</div>
					<div className="flex items-center gap-2 text-muted tabular-nums">
						<EqBars className="h-3.5 shrink-0 text-danger" />
						<span>
							{listening}
							{startedText ? ` · ${startedText}` : ""}
						</span>
					</div>
					<div className="mt-1 flex gap-2">
						<button
							type="button"
							onClick={done}
							className="h-10 flex-1 cursor-pointer rounded-pill bg-primary/5 font-semibold text-primary transition-colors hover:bg-primary/10"
						>
							{t("pulse.live.notNow")}
						</button>
						<button
							type="button"
							onClick={join}
							className="h-10 flex-1 cursor-pointer rounded-pill bg-brand font-semibold text-brand-on transition-colors hover:bg-brand-active"
						>
							{t("pulse.live.join")}
						</button>
					</div>
				</div>
			);
		}

		show({
			key: PULSE_KEY,
			text: `${t("pulse.live")}: ${row.title}, ${listening}`,
			lead: <span className="flex pl-2.5">{LIVE_DOT}</span>,
			content: (
				<span className="flex min-w-0 items-center gap-2">
					<span className="font-semibold">{t("pulse.live")}</span>
					<span className="min-w-0 truncate text-muted">
						{row.title} · <span className="tabular-nums">{count}</span>
					</span>
					<EqBars className="h-3.5 shrink-0 text-danger" />
				</span>
			),
			onPress: () => setExpanded(true),
			dismissible: true,
			// The open card waits on its own; the pill times out.
			duration: SHOW_MS,
			onDismiss: () => {
				setRoom(null);
				setExpanded(false);
			},
			card,
			// Prototype: a click outside the open card puts the Pulse away.
			onCollapse: done,
		});
	}, [room, fresh, expanded, t, show, setSession, done]);

	useEffect(() => () => clear(PULSE_KEY), [clear]);

	return null;
}
