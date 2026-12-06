"use client";

import {
	RiAddLine,
	RiFileGifLine,
	RiSendPlane2Line,
	RiEmotionLine,
	RiMoneyDollarCircleLine,
	RiVoiceprintFill,
} from "@remixicon/react";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import type { Theme } from "emoji-picker-react";
import dynamic from "next/dynamic";
// The picker is ~300KB and renders only after someone opens it, so the
// chunk waits for that first render. `Theme` is a runtime enum that would
// pull the whole library back in; it is imported as a type and the values
// it holds ("light" / "dark") are written out at the call site.
const EmojiPicker = dynamic(() => import("emoji-picker-react"), {
	ssr: false,
});
import { useTheme } from "next-themes";
import {
	forwardRef,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import { useAtom } from "jotai";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { VividOrb } from "@/components/vivid/VividOrb";
import { vividDmDraftAtom } from "@/store/ui.atom";
import { press, staggerItem } from "@/lib/motion-presets";
import { MINE_FILL, MINE_INK } from "./MessageBubble";
import { ComposerLinkPreview, firstPreviewableUrl } from "./LinkPreview";

/** A touch screen, where the on-screen keyboard and the emoji panel compete. */
const isTouch = () =>
	typeof window !== "undefined" &&
	(window.matchMedia?.("(pointer: coarse)").matches ?? false);

export interface MentionCandidate {
	id: string;
	username?: string;
	name: string;
	avatar?: string;
	/** Vivid in a group (owner 2026-10-16): drawn as her orb, not a photo. */
	orb?: boolean;
}

/** The @token under the caret, if the caret sits inside one. */
function mentionTokenAt(text: string, caret: number) {
	const upto = text.slice(0, caret);
	const m = upto.match(/(^|\s)@([A-Za-z0-9_.]{0,32})$/);
	if (!m) return null;
	return { query: m[2], start: caret - m[2].length - 1 };
}

export interface ComposerInputHandle {
	focus: () => void;
	/** Where the text sits, so a send can animate FROM the field. */
	getRect: () => DOMRect | null;
}

/**
 * The composer pill, with its OWN input state — register item 6.
 *
 * Typing used to set state on the 2,293-line parent, re-rendering every
 * bubble in the thread per keystroke; with long threads the input lagged
 * the finger. Now a keystroke re-renders this pill and nothing else. The
 * parent only hears about a send (and gets the text back if the send
 * fails, so drafts survive errors).
 */
export const ComposerInput = forwardRef<
	ComposerInputHandle,
	{
		disabled: boolean;
		hasAttachment: boolean;
		gifEnabled: boolean;
		onSend: (text: string) => Promise<boolean>;
		onTyping: () => void;
		onStopTyping: () => void;
		onAttach: () => void;
		onMoney: () => void;
		onGif: () => void;
		/** Paste-to-attach (register 75): files from the clipboard. */
		onFiles: (files: File[]) => void;
		/** Mic pressed — carries the pointer so the recorder can track the
		 *  hold gesture (slide to cancel / lock) from where it began. */
		onRecordStart: (start: {
			x: number;
			y: number;
			pointerType: string;
		}) => void;
		/** Group rosters only (register 136): typing @ offers the room. */
		mentionCandidates?: MentionCandidate[];
	}
>(function ComposerInput(
	{
		disabled,
		hasAttachment,
		gifEnabled,
		onSend,
		onTyping,
		onStopTyping,
		onAttach,
		onMoney,
		onGif,
		onFiles,
		onRecordStart,
		mentionCandidates,
	},
	ref,
) {
	const { prefs } = usePreferences();
	const [value, setValue] = useState("");
	// A draft Vivid wrote for this chat ("open my chat with Greg and draft a
	// reply"): the thread's composer takes it once. Threads open by shallow
	// pushState, so the path names the open conversation.
	const [vividDraft, setVividDraft] = useAtom(vividDmDraftAtom);
	useEffect(() => {
		if (!vividDraft || !window.location.pathname.endsWith(`/${vividDraft.conversationId}`)) return;
		setValue(vividDraft.text);
		setVividDraft(null);
	}, [vividDraft, setVividDraft]);
	const draftUrl = firstPreviewableUrl(value);
	const [hiddenUrl, setHiddenUrl] = useState<string | null>(null);
	const [showEmoji, setShowEmoji] = useState(false);
	const [mentionQuery, setMentionQuery] = useState<{
		query: string;
		start: number;
	} | null>(null);
	const inputRef = useRef<HTMLTextAreaElement | null>(null);
	const { resolvedTheme } = useTheme();

	const mentionMatches = useMemo(() => {
		if (!mentionQuery || !mentionCandidates?.length) return [];
		const q = mentionQuery.query.toLowerCase();
		return mentionCandidates
			.filter(
				(c) =>
					!q ||
					(c.username ?? "").toLowerCase().startsWith(q) ||
					c.name.toLowerCase().includes(q),
			)
			.slice(0, 6);
	}, [mentionQuery, mentionCandidates]);

	const insertMention = (c: MentionCandidate) => {
		if (!mentionQuery || !c.username) return;
		const el = inputRef.current;
		const caret = el?.selectionStart ?? value.length;
		const next = `${value.slice(0, mentionQuery.start)}@${c.username} ${value.slice(caret)}`;
		setValue(next);
		setMentionQuery(null);
		requestAnimationFrame(() => {
			const pos = mentionQuery.start + (c.username?.length ?? 0) + 2;
			el?.focus();
			el?.setSelectionRange(pos, pos);
		});
	};

	const refreshMention = (text: string, caret: number) => {
		if (!mentionCandidates?.length) return;
		setMentionQuery(mentionTokenAt(text, caret));
	};

	useImperativeHandle(ref, () => ({
		focus: () => inputRef.current?.focus(),
		getRect: () => inputRef.current?.getBoundingClientRect() ?? null,
	}));

	const send = async () => {
		const text = value.trim();
		if (!text && !hasAttachment) return;
		setValue("");
		setShowEmoji(false);
		onStopTyping();
		const ok = await onSend(text);
		// A failed send must not eat the draft.
		if (!ok && text) setValue((v) => v || text);
	};

	return (
		<div className="flex min-w-0 flex-1 flex-col gap-2">
		{/* The link in the draft, previewed before it is sent (owner
		    2026-10-08). Hidden once dismissed for THIS link. */}
		<AnimatePresence initial={false}>
			{draftUrl && draftUrl !== hiddenUrl && (
				<motion.div
					key={draftUrl}
					initial={{ opacity: 0, height: 0 }}
					animate={{ opacity: 1, height: "auto" }}
					exit={{ opacity: 0, height: 0 }}
					transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
					className="overflow-hidden"
				>
					<ComposerLinkPreview url={draftUrl} onDismiss={() => setHiddenUrl(draftUrl)} />
				</motion.div>
			)}
		</AnimatePresence>
		{/* @mention rail (owner pick: horizontal chips, not a dropdown) —
		    avatar chips above the pill, one tap each. */}
		{mentionQuery && mentionMatches.length > 0 && (
			<div className="flex gap-1.5 overflow-x-auto scrollbar-none animate-pop">
				{mentionMatches.map((c) => (
					<button
						key={c.id}
						type="button"
						onMouseDown={(e) => {
							e.preventDefault();
							insertMention(c);
						}}
						className="chat-chrome-solid flex shrink-0 cursor-pointer items-center gap-1.5 rounded-pill py-1 pl-1 pr-3 font-sans text-[calc(12.5px*var(--ws-fs))] font-medium transition-opacity hover:opacity-90"
					>
						<span className="relative h-5 w-5 overflow-hidden rounded-pill [background:var(--chat-chrome-chip,var(--ws-bg-chip))]">
							{c.orb ? <VividOrb size={20} speed={0.5} /> : <SafeAvatar src={c.avatar} eager />}
						</span>
						{c.name}
					</button>
				))}
			</div>
		)}
		{/* The WorldStreet glass pill (Figma Message Composer): a hairline
		    ring with a lit top edge, + in its own raised disc, and 28px
		    corners so a multi-line draft stays a soft capsule. */}
		<div className="chat-chrome relative flex min-w-0 items-end gap-1 rounded-[28px] p-0.5 md:py-1.5 md:pl-1.5 md:pr-1.5 shadow-[inset_0_1px_0_color-mix(in_srgb,var(--ws-text-primary)_8%,transparent)] ring-1 ring-inset ring-hairline transition-shadow focus-within:ring-primary/20 sm:gap-1.5">
			<motion.button
				type="button"
				{...press}
				onClick={onAttach}
				aria-label="Attach a file"
				className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-primary/10 text-primary transition-colors hover:bg-primary/[0.14]"
			>
				<RiAddLine size={22} />
			</motion.button>
			<textarea
				ref={inputRef}
				value={value}
				// On a phone the emoji panel takes the keyboard's place: tapping
				// back into the text brings the keyboard and folds the panel.
				onFocus={() => {
					if (showEmoji && isTouch()) setShowEmoji(false);
				}}
				onChange={(e) => {
					setValue(e.target.value);
					refreshMention(
						e.target.value,
						e.target.selectionStart ?? e.target.value.length,
					);
					if (e.target.value) onTyping();
					else onStopTyping();
				}}
				onKeyDown={(e) => {
					// While the @ picker is open, Enter takes the top match
					// and Escape dismisses — sending waits its turn.
					if (mentionQuery && mentionMatches.length > 0) {
						if (e.key === "Enter" || e.key === "Tab") {
							e.preventDefault();
							insertMention(mentionMatches[0]);
							return;
						}
						if (e.key === "Escape") {
							e.preventDefault();
							setMentionQuery(null);
							return;
						}
					}
					// Owner setting: Enter can start a new line instead of
					// sending, in which case Ctrl/Cmd+Enter is the send.
					const enterSends = prefs.messaging.enterToSend === "send";
					const metaSend =
						e.key === "Enter" && (e.metaKey || e.ctrlKey);
					if (
						(e.key === "Enter" && !e.shiftKey && enterSends && !metaSend) ||
						(metaSend && !enterSends)
					) {
						e.preventDefault();
						void send();
					}
				}}
				onPaste={(e) => {
					const files = Array.from(e.clipboardData?.files ?? []);
					if (files.length > 0) {
						e.preventDefault();
						onFiles(files);
					}
				}}
				placeholder="Message..."
				className="flex-1 min-w-0 bg-transparent border-none outline-none pl-1 text-[length:max(16px,calc(15px*var(--ws-fs)))] md:text-[calc(15px*var(--ws-fs))] leading-[1.3] md:leading-[1.35] text-primary placeholder:text-muted resize-none max-h-[100px] py-[9px]"
				rows={1}
				style={{ minHeight: "24px" }}
			/>
			<div className="flex items-center shrink-0">
				<motion.button
					type="button"
					{...press}
					onClick={onMoney}
					aria-label="Send money"
					title="Send money"
					// Phones: Send money lives in the + sheet (its last, lit row),
					// so the pill keeps room for the draft (owner 2026-12-05).
					className="hidden md:flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-primary/10 hover:text-primary"
				>
					<RiMoneyDollarCircleLine size={20} />
				</motion.button>
				{gifEnabled && (
					<motion.button
						type="button"
						{...press}
						onClick={onGif}
						aria-label="Send a GIF"
						className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-primary/10 hover:text-primary"
					>
						<RiFileGifLine size={20} />
					</motion.button>
				)}
				<motion.button
					type="button"
					{...press}
					onClick={() => {
						// Keyboard and panel never stack (2026-10-07 recordings): the
						// panel opens with the keyboard put away, and closing it
						// brings the keyboard back to the same caret.
						const next = !showEmoji;
						if (isTouch()) {
							if (next) inputRef.current?.blur();
							else inputRef.current?.focus();
						}
						setShowEmoji(next);
					}}
					aria-label="Insert emoji"
					aria-expanded={showEmoji}
					className={clsx(
						"flex h-10 w-10 items-center justify-center rounded-pill transition-colors cursor-pointer",
						showEmoji
							? "bg-primary/10 text-primary"
							: "text-muted hover:text-primary hover:bg-primary/5",
					)}
				>
					<RiEmotionLine size={21} />
				</motion.button>
				{value.trim() || hasAttachment ? (
					// iMessage grammar (owner pick): the up-arrow lives inside the
					// pill's right edge, in the mic's cell, so nothing jumps.
					// The BUTTON is the 40px target; the disc inside it is the 28px
					// glyph. It used to be the other way round: a 28px button in an
					// inert 36px span.
					<motion.button
						type="button"
						{...press}
						onClick={() => void send()}
						disabled={disabled}
						aria-label="Send message"
						className="flex h-10 w-10 cursor-pointer items-center justify-center disabled:opacity-50"
					>
						{/* The entrance moved onto a wrapper: animate-pop holds its
						    end state, and on the button that pinned the transform
						    the press needs. Typing swaps mic and arrow a hundred
						    times a day, so the entrance stays this quiet. */}
						<span className="flex animate-pop">
							<span
								className="flex h-10 w-10 items-center justify-center rounded-pill transition-opacity hover:opacity-90"
								style={{ background: MINE_FILL, color: MINE_INK }}
							>
								<RiSendPlane2Line size={19} />
							</span>
						</span>
					</motion.button>
				) : (
					<button
						type="button"
						onPointerDown={(e) => {
							// Touch holds to record (slide left cancels, up
							// locks); a mouse click starts locked. The recorder
							// tracks the rest on window listeners.
							e.preventDefault();
							onRecordStart({
								x: e.clientX,
								y: e.clientY,
								pointerType: e.pointerType,
							});
						}}
						aria-label="Record a voice message"
						className="flex h-10 w-10 touch-none items-center justify-center rounded-pill text-primary hover:bg-primary/5 transition-colors cursor-pointer animate-pop"
					>
						<RiVoiceprintFill size={21} />
					</button>
				)}
			</div>
		</div>
		{/* Keyboard-slot emoji panel (owner pick): opens BELOW the pill in the
		    keyboard's place, native-app style, instead of a floating popover.
		    It rises in and fades out before it goes. Transform and opacity
		    only, on purpose: the panel is in flow above a bottom-pinned
		    virtualised thread, and a height tween would resize that list every
		    frame and make it chase its own bottom. The slot itself still
		    opens and closes in one step. */}
		<AnimatePresence>
		{showEmoji && (
			<motion.div
				key="emoji"
				variants={staggerItem}
				initial="hidden"
				animate="show"
				exit="exit"
				className="overflow-hidden rounded-2xl bg-surface/80 shadow-pop backdrop-blur-2xl backdrop-saturate-150 ws-emoji-picker"
			>
				<EmojiPicker
					skinTonesDisabled
					previewConfig={{ showPreview: false }}
					theme={resolvedTheme === "light" ? ("light" as Theme) : ("dark" as Theme)}
					width="100%"
					height={300}
					lazyLoadEmojis={true}
					onEmojiClick={(e) => {
						// At the caret, which a blurred textarea still remembers,
						// not always at the end.
						const el = inputRef.current;
						const start = el?.selectionStart ?? value.length;
						const end = el?.selectionEnd ?? start;
						setValue((p) => p.slice(0, start) + e.emoji + p.slice(end));
						const caret = start + e.emoji.length;
						requestAnimationFrame(() => {
							if (el) el.setSelectionRange(caret, caret);
						});
					}}
				/>
			</motion.div>
		)}
		</AnimatePresence>
		</div>
	);
});
