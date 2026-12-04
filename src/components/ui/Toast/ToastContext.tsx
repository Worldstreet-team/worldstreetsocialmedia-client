"use client";

import type React from "react";
import type { ReactNode } from "react";
import {
	createContext,
	useCallback,
	useContext,
	useMemo,
	useRef,
	useState,
} from "react";
import { PULSE_MS, ToastContainer } from "./ToastContainer";

export type ToastType = "success" | "error" | "info" | "warning";


/** Lives in ToastContainer (which this file imports) so the two never
 *  import each other's values. */
export { PULSE_MS };
/**
 * Kept so every existing call site still type-checks. Since the Pulse
 * (owner 2026-12-03, prototype port) every toast lands in the one pill at
 * the top of the column, whatever position it asked for.
 */
export type ToastPosition =
	| "top-left"
	| "top-center"
	| "top-right"
	| "bottom-left"
	| "bottom-center"
	| "bottom-right";

/** A text action on a toast ("Undo", "View"). One or two at most. */
export interface ToastAction {
	label: string;
	onClick: () => void;
	/** The one gold action (prototype `.pbtn.pri`: "Align back"). Unset is
	 *  the neutral wash pill ("View", "Undo"). */
	primary?: boolean;
	/** A glyph before the label ("✓ Aligned"). */
	icon?: ReactNode;
	disabled?: boolean;
	/** The action answers the message in place (the pill updates itself)
	 *  instead of dismissing it. */
	keepOpen?: boolean;
}

export interface Toast {
	id: string;
	message: string;
	type: ToastType;
	duration?: number;
	position?: ToastPosition;
	actions?: ToastAction[];
}

interface ToastOptions {
	type?: ToastType;
	duration?: number;
	/** Accepted and ignored: the Pulse has one place. */
	position?: ToastPosition;
	actions?: ToastAction[];
}

interface ToastContextType {
	toast: (message: string, options?: ToastOptions) => void;
	removeToast: (id: string) => void;
}

/**
 * One thing the Pulse can say. Toasts become these; other sources (the
 * notification island, the feed's "N new posts") hand them in through
 * `usePulse().show`.
 */
export interface PulseEntry {
	/** Stable per source. Showing the same key again updates it in place
	 *  (the pill morphs), never stacks a second one. */
	key: string;
	/** The sentence as plain text: what a screen reader hears, and what the
	 *  pill shows unless `content` draws it richer. */
	text: string;
	content?: ReactNode;
	/** The DS tone disc on the right. */
	tone?: ToastType;
	/** A leading avatar, avatar stack or glyph. */
	lead?: ReactNode;
	actions?: ToastAction[];
	/** Makes the lead and the sentence one button. */
	onPress?: () => void;
	busy?: boolean;
	/** A tap on the words dismisses it. (No pill draws an X since owner
	 *  2026-12-04; Escape dismisses any pill.) */
	dismissible?: boolean;
	/** Kept so call sites type-check: there is no X to hide any more
	 *  (owner 2026-12-04). */
	hideClose?: boolean;
	/** Auto-dismiss after this many ms of being SHOWN (hover and focus hold
	 *  it). 0 or unset: `PULSE_MS`. Only an open `card` or a `busy` pill
	 *  waits (owner 2026-12-04: everything else times out). */
	duration?: number;
	/** Called when the person dismisses it or its time runs out (not on a
	 *  plain `clear`). */
	onDismiss?: () => void;
	/** When set the pill grows into this card instead of the one line. */
	card?: ReactNode;
	/** Escape or a click outside folds the card back. */
	onCollapse?: () => void;
	/** Announced assertively (errors). */
	urgent?: boolean;
}

/**
 * - "message": a one-off receipt. Messages queue in arrival order and each
 *   takes the pill in turn.
 * - "state": something that stays true for a while (posts waiting, new
 *   notifications, an error waiting for the person). States show when no
 *   message is queued; the most recently changed one wins.
 */
export type PulseKind = "message" | "state";

interface PulseContextType {
	show: (entry: PulseEntry, kind?: PulseKind) => void;
	clear: (key: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);
const PulseContext = createContext<PulseContextType | undefined>(undefined);
/** The key the Pulse is showing now, or null. Its own context so sources
 *  that only show and clear (the feed) never re-render when it moves. */
const PulseCurrentContext = createContext<string | null>(null);

type Store = { queue: PulseEntry[]; states: PulseEntry[] };

function upsert(list: PulseEntry[], entry: PulseEntry, toEnd: boolean) {
	const i = list.findIndex((e) => e.key === entry.key);
	if (i < 0) return [...list, entry];
	if (!toEnd) {
		const next = [...list];
		next[i] = entry;
		return next;
	}
	return [...list.slice(0, i), ...list.slice(i + 1), entry];
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
	const [store, setStore] = useState<Store>({ queue: [], states: [] });
	// A mirror for reading an entry's callbacks outside a state updater.
	const storeRef = useRef(store);
	storeRef.current = store;

	const show = useCallback((entry: PulseEntry, kind: PulseKind = "message") => {
		setStore((s) =>
			kind === "message"
				? { ...s, queue: upsert(s.queue, entry, false) }
				: // A state that changes moves to the front of the states.
					{ ...s, states: upsert(s.states, entry, true) },
		);
	}, []);

	const clear = useCallback((key: string) => {
		setStore((s) => {
			const queue = s.queue.filter((e) => e.key !== key);
			const states = s.states.filter((e) => e.key !== key);
			return queue.length === s.queue.length && states.length === s.states.length
				? s
				: { queue, states };
		});
	}, []);

	/** The person dismissed it, or its time ran out. */
	const dismiss = useCallback(
		(key: string) => {
			const { queue, states } = storeRef.current;
			const entry = queue.find((e) => e.key === key) ?? states.find((e) => e.key === key);
			clear(key);
			entry?.onDismiss?.();
		},
		[clear],
	);

	const toast = useCallback(
		(message: string, options: ToastOptions = {}) => {
			const id = Math.random().toString(36).substring(2, 9);
			const { type = "info" } = options;
			// Every toast times out, errors included (owner 2026-12-04: "the
			// timer does the work"; 04-components once had Danger wait for the
			// user). Callers can still pass an explicit duration.
			const duration =
				options.duration && options.duration > 0 ? options.duration : PULSE_MS;
			show(
				{
					key: id,
					text: message,
					tone: type,
					actions: options.actions,
					dismissible: true,
					duration,
					urgent: type === "error",
				},
				"message",
			);
		},
		[show],
	);

	const toastValue = useMemo(() => ({ toast, removeToast: clear }), [toast, clear]);
	const pulseValue = useMemo(() => ({ show, clear }), [show, clear]);

	const current = store.queue[0] ?? store.states[store.states.length - 1] ?? null;

	return (
		<ToastContext.Provider value={toastValue}>
			<PulseContext.Provider value={pulseValue}>
				<PulseCurrentContext.Provider value={current?.key ?? null}>
					{children}
				</PulseCurrentContext.Provider>
				<ToastContainer
					current={current}
					waiting={store.queue.length > 1}
					onDismiss={dismiss}
				/>
			</PulseContext.Provider>
		</ToastContext.Provider>
	);
}

export function useToast() {
	const context = useContext(ToastContext);
	if (!context) {
		throw new Error("useToast must be used within a ToastProvider");
	}
	return context;
}

/** For sources that are not one-off toasts: they keep one keyed entry in
 *  the Pulse up to date and clear it when it stops being true. */
export function usePulse() {
	const context = useContext(PulseContext);
	if (!context) {
		throw new Error("usePulse must be used within a ToastProvider");
	}
	return context;
}

/** What the Pulse is showing right now (its key), or null when it is idle.
 *  For a source that should only speak when nothing else is (a live room). */
export function usePulseCurrent() {
	return useContext(PulseCurrentContext);
}
