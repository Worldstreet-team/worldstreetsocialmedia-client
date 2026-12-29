"use client";

import { AlertTriangle, Check } from "@/components/ui/icons";
import { imageMeta, videoMeta } from "@/lib/media-meta";

import dynamic from "next/dynamic";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import Image from "next/image";
// Remix on the composer row (locked plan of record 2026-09-02), same set as
// the post action row and the chat surfaces.
import {
	CaretDown as PhCaretDown,
	Check as PhCheck,
	CurrencyCircleDollar as PhCurrencyCircleDollar,
	FileText as PhFileText,
	Image as PhImage,
	Link as PhLink,
	ListChecks as PhListChecks,
	Lock as PhLock,
	Microphone as PhMicrophone,
	MusicNotes as PhMusicNotes,
	PencilSimple as PhPencilSimple,
	Plus as PhPlus,
	Smiley as PhSmiley,
	X as PhX,
} from "@phosphor-icons/react";
import { VanishingPlaceholder } from "@/components/ui/VanishingPlaceholder";
import { useT } from "@/i18n/client";
import { useUser } from "@clerk/nextjs";
import { createPostAction, deletePostAction } from "@/lib/post.actions";
import { useOpenPost } from "@/components/feed/PostLayer";
import { postFormDirect } from "@/lib/upload-direct";
import { getSubscriptionAction } from "@/lib/subscription.actions";
import { getCommunitiesAction } from "@/lib/community.actions";
import {
	AudienceLock,
	AudiencePicker,
	type AudienceCommunity,
} from "@/components/community/AudiencePicker";
import { usePulse, useToast } from "@/components/ui/Toast/ToastContext";
import { compressImage } from "@/lib/image-compress";
import { analyzeAudioFile } from "@/lib/audio-analyze";
import { cutAudioPreview, makeTinyThumb } from "@/lib/sale-teasers";
import { useAtomValue } from "jotai";
import { userAtom } from "@/store/user.atom";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { RecordVoiceSheet } from "@/components/feed/RecordVoiceSheet";
import { useAtom, useSetAtom } from "jotai";
import {
	draftsAtom,
	draftsOpenAtom,
	pendingDraftAtom,
} from "@/store/drafts.atom";
import type { EmojiClickData, Theme } from "emoji-picker-react";
// The picker is ~300KB and renders only after someone opens it, so the
// chunk waits for that first render. `Theme` is a runtime enum that would
// pull the whole library back in; it is imported as a type and the values
// it holds ("light" / "dark") are written out at the call site.
const EmojiPicker = dynamic(() => import("emoji-picker-react"), {
	ssr: false,
});
import { useTheme } from "next-themes";
import clsx from "clsx";
import {
	AnimatePresence,
	motion,
	useReducedMotionConfig,
} from "framer-motion";
import {
	collapse,
	menu,
	menuStagger,
	pop,
	press,
	staggerItem,
	staggerParent,
	swap,
	unfold,
	unfoldTransition,
} from "@/lib/motion-presets";
// Loaded on first open, not on page load: the editors are the heaviest
// client code in the app and they render only when someone opens one. The
// host renders them conditionally, so next/dynamic defers the chunk until
// that first render.
const MediaEditor = dynamic(
	() => import("@/components/editor/MediaEditor"),
	{ ssr: false },
);
const VideoEditor = dynamic(
	() => import("@/components/editor/VideoEditor"),
	{ ssr: false },
);
import type { EditDocument } from "@/lib/editor/document";
import { suggestCategories } from "@/lib/categories";
import { POST_CHAR_BUDGET } from "@/const";
import {
	MentionAutocomplete,
	type MentionUser,
} from "@/components/feed/MentionAutocomplete";
import {
	MentionInput,
	type MentionInputHandle,
} from "@/components/feed/MentionInput";

interface PostComposerProps {
	onPostSuccess?: (post?: any) => void;
	/** "Posted · Undo" deleted the post again; the host drops its row. */
	onPostUndone?: (id: string) => void;
	onPostStart?: () => void;
	/**
	 * Rendered inside a community: the audience is fixed to it and the picker
	 * becomes a static "Posting in <name>" line.
	 */
	community?: AudienceCommunity;
	/**
	 * Show every piece of chrome from the start. The ComposeSheet is a
	 * composer someone already reached for, so it never rests as one line.
	 */
	alwaysOpen?: boolean;
}

interface MediaItem {
	url: string;
	file: File;
	type: "image" | "video" | "audio";
	// Editor state: `file` is what gets posted; the untouched original plus
	// the edit document stay behind so re-opening the editor is non-destructive.
	originalFile?: File;
	editDoc?: EditDocument;
}

// The FREE tier's limit — the floor, not the law. Paid tiers buy longer
// posts (postCharBudget: 280 / 1000 / 2000 / 2500), and the gateway
// enforces the real number; the ring below reads it from the same shared
// entitlements fetch the video and audio caps ride.
const MAX_LENGTH = POST_CHAR_BUDGET;

// `collapse` for a region that holds a popover. It clips only while it
// moves, so the poll's duration menu can still rise out of the block at rest.
const collapseUnclipped = {
	initial: { ...collapse.initial, overflow: "hidden" },
	animate: { ...collapse.animate, transitionEnd: { overflow: "visible" } },
	exit: { ...collapse.exit, overflow: "hidden" },
};

// The poll duration vocabulary - label is display, hours cross the wire.
const POLL_DURATIONS = [
	{ hours: 1, label: "1 hour" },
	{ hours: 6, label: "6 hours" },
	{ hours: 24, label: "24 hours" },
	{ hours: 72, label: "3 days" },
	{ hours: 168, label: "7 days" },
];

/**
 * Character-budget ring: gold while comfortable, status/warning inside the
 * last 10%, status/danger at/over the limit. Count (tabular) appears only
 * once the warning tier starts — quiet until it matters.
 */
const CharacterRing = ({
	length,
	budget,
}: {
	length: number;
	budget: number;
}) => {
	const remaining = budget - length;
	const pct = Math.min(length / budget, 1);
	const radius = 8;
	const circumference = 2 * Math.PI * radius;
	const tone =
		remaining < 0
			? "text-danger"
			: remaining <= 28
				? "text-warning"
				: "text-gold";

	// pct clamps at 1, so at-limit and over-limit draw an identical full arc
	// and only the hue separated them - and deuteranopia renders warning and
	// danger as one brown. Over-limit gets a glyph.
	const over = remaining < 0;

	if (length === 0) return null;

	return (
		<div className="flex items-center gap-2">
			{/* Both land ONCE, at the threshold. The digits then change with
			    every keystroke and stay still: typing gets no flourish. */}
			<AnimatePresence initial={false}>
				{over && (
					<motion.span key="over" {...pop} className="flex shrink-0">
						<AlertTriangle size={14} aria-hidden className={tone} />
					</motion.span>
				)}
				{remaining <= 28 && (
					<motion.span
						key="remaining"
						{...pop}
						className={clsx(
							"font-sans text-[calc(13px*var(--ws-fs))] font-medium tabular-nums",
							tone,
						)}
						aria-live="polite"
					>
						{remaining}
					</motion.span>
				)}
			</AnimatePresence>
			<svg
				width="20"
				height="20"
				viewBox="0 0 20 20"
				aria-hidden="true"
				className={clsx("-rotate-90", tone)}
			>
				<circle
					cx="10"
					cy="10"
					r={radius}
					fill="none"
					strokeWidth="2"
					stroke="var(--ws-bg-track)"
				/>
				<circle
					cx="10"
					cy="10"
					r={radius}
					fill="none"
					strokeWidth="2"
					stroke="currentColor"
					strokeLinecap="round"
					strokeDasharray={circumference}
					strokeDashoffset={circumference * (1 - pct)}
					className="transition-[stroke-dashoffset]"
				/>
			</svg>
		</div>
	);
};

/**
 * Whether the signed-in member may sell posts (Gold only), fetched once per
 * session. UX-only — the gateway 403s a non-Gold sale regardless; this just
 * keeps the toggle out of composers it would only disappoint.
 */
/**
 * Duration of a picked video, from the metadata the browser already reads.
 *
 * Resolves null when the browser cannot parse the container — HEVC off an
 * iPhone is the everyday case — and the caller must treat that as "unknown",
 * never as a reason to block the post. It also resolves null on a deadline:
 * neither `loadedmetadata` nor `error` is guaranteed to fire, and without this
 * the promise simply never settled.
 */
function readVideoDuration(file: File): Promise<number | null> {
	return new Promise((resolve) => {
		const url = URL.createObjectURL(file);
		const el = document.createElement("video");
		let settled = false;
		const done = (value: number | null) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			URL.revokeObjectURL(url);
			resolve(value);
		};
		const timer = setTimeout(() => done(null), 5_000);
		el.preload = "metadata";
		el.onloadedmetadata = () =>
			done(Number.isFinite(el.duration) ? el.duration : null);
		el.onerror = () => done(null);
		el.src = url;
	});
}

/** The composer's slice of this account's entitlements. One request per page
 *  load, shared by every composer instance. */
let limitsPromise: Promise<{
	canSell: boolean;
	videoMaxSeconds: number | null;
	audioMaxSeconds: number | null;
	charBudget: number;
}> | null = null;
function fetchComposerLimits() {
	limitsPromise ??= getSubscriptionAction()
		.then((res) =>
			res.success
				? {
						canSell: Boolean(res.data.entitlements?.canSellPosts),
						videoMaxSeconds:
							res.data.entitlements?.videoMaxSeconds ?? null,
						audioMaxSeconds:
							res.data.entitlements?.audioPostMaxSeconds ?? 60,
						charBudget:
							res.data.entitlements?.postCharBudget ?? MAX_LENGTH,
					}
				: {
						canSell: false,
						videoMaxSeconds: null,
						audioMaxSeconds: 60,
						charBudget: MAX_LENGTH,
					},
		)
		.catch(() => ({
			canSell: false,
			videoMaxSeconds: null,
			audioMaxSeconds: 60,
			charBudget: MAX_LENGTH,
		}));
	return limitsPromise;
}

export const PostComposer = ({
	onPostSuccess,
	onPostUndone,
	onPostStart,
	community,
	alwaysOpen = false,
}: PostComposerProps) => {
	const t = useT();
	// The rotating prompt is painted on a canvas, which cannot read a CSS
	// variable: it gets the hashed family next/font gave Manrope, read once
	// from <html>, so it draws in the same face and size as the editor.
	const [placeholderFont, setPlaceholderFont] = useState(
		"400 17px Manrope, sans-serif",
	);
	useEffect(() => {
		const family = getComputedStyle(document.documentElement)
			.getPropertyValue("--font-manrope")
			.trim();
		// The placeholder is drawn on a canvas, so it takes the editor's size
		// by hand: 16px on a phone, 17px from md (TYPE-SPEC "Phones").
		const px = window.matchMedia("(max-width: 767px)").matches ? 16 : 17;
		if (family) setPlaceholderFont(`400 ${px}px ${family}, sans-serif`);
	}, []);
	// Marketing psychology: the prompt rotates so the empty box keeps asking
	// a different question. Rotation pauses once the person starts typing.
	const PROMPTS = [
		"composer.prompt1",
		"composer.prompt2",
		"composer.prompt3",
		"composer.prompt4",
	];
	const { user } = useUser();
	// The composer wears the APP profile's picture — the same shared userAtom
	// every other surface reads — with Clerk's image only as the pre-hydration
	// fallback. It used to read Clerk's imageUrl directly, so an avatar set in
	// Edit profile never showed here.
	const profileUser = useAtomValue(userAtom);
	const [content, setContent] = useState("");
	// Where this post goes. null = the public timeline.
	const [audience, setAudience] = useState<AudienceCommunity | null>(
		community ?? null,
	);
	const [myCommunities, setMyCommunities] = useState<AudienceCommunity[]>([]);
	// Paid post: the author's asking price, in dollars as typed. Kept as a
	// string so "5." survives mid-keystroke; parsed once at submit. The 50¢
	// floor and $1,000 ceiling are enforced by the gateway — the UI only
	// keeps the button honest.
	const [selling, setSelling] = useState(false);
	const [canSell, setCanSell] = useState(false);
	const [videoSeconds, setVideoSeconds] = useState<number | null>(null);
	// The clip's width/height (and a thumbhash), measured while the browser
	// already has the file open, and sent with the post so every feed can
	// size the frame before any metadata loads (2026-09-16).
	const [videoGeom, setVideoGeom] = useState<{
		width?: number;
		height?: number;
		thumbhash?: string;
	} | null>(null);
	const [videoLimit, setVideoLimit] = useState<number | null>(null);
	// Voice-note attachment: measured once at attach; blur is the poster's
	// call and defaults on (plan artifact spec).
	const [audioMeta, setAudioMeta] = useState<{
		durationSec: number;
		peaks: number[];
	} | null>(null);
	const [audioBlurBg, setAudioBlurBg] = useState(true);
	const [audioLimit, setAudioLimit] = useState<number>(60);
	const [charBudget, setCharBudget] = useState<number>(MAX_LENGTH);
	const [recordOpen, setRecordOpen] = useState(false);
	// A file picked from disk enters the same finishing sheet the recorder
	// ends in — background choice and listen-back happen THERE, in view,
	// not on a chip after the modal is gone.
	const [pendingAudioFile, setPendingAudioFile] = useState<File | null>(null);

	useEffect(() => {
		let cancelled = false;
		fetchComposerLimits().then((limits) => {
			if (cancelled) return;
			setCanSell(limits.canSell);
			setVideoLimit(limits.videoMaxSeconds);
			setAudioLimit(limits.audioMaxSeconds ?? 60);
			setCharBudget(limits.charBudget ?? MAX_LENGTH);
		});
		return () => {
			cancelled = true;
		};
	}, []);
	const [salePrice, setSalePrice] = useState("");
	// The storefront title — what non-buyers see instead of "Paid post".
	// Required when selling; the gateway refuses a titleless listing too.
	const [saleTitle, setSaleTitle] = useState("");
	const [saleHidePreview, setSaleHidePreview] = useState(false);
	const salePriceMinor = selling
		? Math.round(Number.parseFloat(salePrice || "0") * 100)
		: 0;
	const saleInvalid =
		selling && (salePriceMinor < 50 || salePriceMinor > 100_000);
	const saleTitleMissing = selling && !saleTitle.trim();

	useEffect(() => {
		setAudience(community ?? null);
	}, [community]);

	useEffect(() => {
		// Only the free composer needs the list; a locked one already knows.
		if (community) return;
		let cancelled = false;
		void getCommunitiesAction().then((res) => {
			if (cancelled || !res.success) return;
			setMyCommunities(
				(res.communities ?? [])
					.filter((c: any) => c.joined)
					.map((c: any) => ({
						id: String(c.id),
						name: c.name,
						slug: c.slug,
						avatar: c.avatar || undefined,
					})),
			);
		});
		return () => {
			cancelled = true;
		};
	}, [community]);
	// The @token the caret is sitting in, if any: drives the mention typeahead.
	const [mention, setMention] = useState<{
		query: string;
		start: number;
		end: number;
	} | null>(null);

	// Everyone picked from the typeahead, kept so a badge can be rebuilt from a
	// restored draft. Who is actually tagged is DERIVED from the text below.
	const [taggedUserPool, setTaggedUserPool] = useState<MentionUser[]>([]);

	// The editor turns the @token into an atomic inline badge and serializes it
	// back to `@username`, so `content` stays a plain string for everything
	// downstream (drafts, char budget, link preview, the post payload).
	const insertMention = (user: MentionUser) => {
		editorRef.current?.insertMention(user);
		setMention(null);
		setTaggedUserPool((prev) =>
			prev.some((u) => u._id === user._id) ? prev : [...prev, user],
		);
	};
	const [isPosting, setIsPosting] = useState(false);
	const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
	// Poll authoring (owner-ratified 2026-09-03): 2-4 options + a duration.
	// null = no poll. A poll is the post's content — media and selling are
	// disabled while one is attached, and vice versa.
	const [poll, setPoll] = useState<{
		options: string[];
		durationHours: number;
	} | null>(null);
	const [pollDurOpen, setPollDurOpen] = useState(false);
	const [editingIndex, setEditingIndex] = useState<number | null>(null);
	const [showEmojiPicker, setShowEmojiPicker] = useState(false);

	// A picked user counts as tagged only while their @handle is still in the
	// draft. Usernames are [A-Za-z0-9_] so they need no regex escaping.
	const taggedUsers = useMemo(
		() =>
			taggedUserPool.filter((u) =>
				new RegExp(`(^|\\s)@${u.username}\\b`, "i").test(content),
			),
		[taggedUserPool, content],
	);

	// Link Preview State
	const [linkPreview, setLinkPreview] = useState<any>(null);
	const [isFetchingPreview, setIsFetchingPreview] = useState(false);
	const lastCheckedUrl = useRef<string | null>(null);

	const fileInputRef = useRef<HTMLInputElement>(null);
	const emojiPickerRef = useRef<HTMLDivElement>(null);
	const editorRef = useRef<MentionInputHandle>(null);
	const { toast } = useToast();
	const { show: showPulse } = usePulse();
	const openPost = useOpenPost();
	// One door for audio, whether it came from the picker or the recorder:
	// validate, decode for duration + peaks, become THE attachment.
	const attachAudioFile = useCallback(
		async (audioFile: File): Promise<boolean> => {
			if (audioFile.size > 15 * 1024 * 1024) {
				toast("Voice notes are capped at 15MB", { type: "error" });
				return false;
			}
			const meta = await analyzeAudioFile(audioFile);
			if (!meta) {
				toast("Couldn't read that audio file", { type: "error" });
				return false;
			}
			if (meta.durationSec > audioLimit + 1) {
				toast(
					`Your plan allows voice posts up to ${audioLimit}s — this one is ${meta.durationSec}s`,
					{ type: "error" },
				);
				return false;
			}
			setMediaItems((prev) => {
				prev.forEach((m) => URL.revokeObjectURL(m.url));
				return [
					{
						url: URL.createObjectURL(audioFile),
						file: audioFile,
						type: "audio",
					},
				];
			});
			setAudioMeta(meta);
			return true;
		},
		[audioLimit, toast],
	);

	// Picker follows the app theme instead of hardcoding dark.
	const { resolvedTheme } = useTheme();

	/**
	 * Topics this post will be filed under.
	 *
	 * Derived, not stored: the suggestion list is recomputed from the debounced
	 * draft and `removedTopics` is the only state, so a topic the author
	 * dismissed can never re-appear as they keep typing. The ids ride along on
	 * the post and are what the feed ranker matches against each reader's
	 * interests — without them the interest boost has nothing to match, which
	 * is exactly the state this composer was in.
	 */
	const [debouncedDraft, setDebouncedDraft] = useState("");
	const [removedTopics, setRemovedTopics] = useState<string[]>([]);
	useEffect(() => {
		const timer = setTimeout(() => setDebouncedDraft(content), 250);
		return () => clearTimeout(timer);
	}, [content]);
	const suggestedTopics = useMemo(
		() =>
			debouncedDraft.trim().length < 3
				? []
				: suggestCategories(debouncedDraft, { limit: 3 }).filter(
						(c) => !removedTopics.includes(c.id),
					),
		[debouncedDraft, removedTopics],
	);

	// Detect links in content
	useEffect(() => {
		if (mediaItems.length > 0) {
			setLinkPreview(null);
			return;
		}

		const urlRegex = /(https?:\/\/[^\s]+)/g;
		const match = content.match(urlRegex);

		if (match && match[0]) {
			const url = match[0];
			if (url !== lastCheckedUrl.current) {
				lastCheckedUrl.current = url;
				fetchPreview(url);
			}
		} else {
			setLinkPreview(null);
			lastCheckedUrl.current = null;
		}
	}, [content, mediaItems.length]);

	const fetchPreview = async (url: string) => {
		setIsFetchingPreview(true);
		try {
			// Dynamically import action to avoid server-client issues if not handled
			const { getLinkPreviewAction } = await import("@/lib/post.actions");
			const res = await getLinkPreviewAction(url);
			if (res.success && res.data.title) {
				setLinkPreview(res.data);
			}
		} catch (error) {
			console.error("Failed to fetch preview", error);
		} finally {
			setIsFetchingPreview(false);
		}
	};

	// Close emoji picker when clicking outside
	useEffect(() => {
		function handleClickOutside(event: MouseEvent) {
			if (
				emojiPickerRef.current &&
				!emojiPickerRef.current.contains(event.target as Node)
			) {
				setShowEmojiPicker(false);
			}
		}
		document.addEventListener("mousedown", handleClickOutside);
		return () => {
			document.removeEventListener("mousedown", handleClickOutside);
		};
	}, []);

	// Draft persistence — a refresh or accidental navigation shouldn't eat a
	// half-written post. Text only; object URLs can't survive a reload.
	// The clear branch is gated on having SEEN content, so the effect's
	// initial empty-content run (and StrictMode's double-run) can never
	// delete a stored draft before the restore lands.
	const DRAFT_KEY = "ws-social-draft";
	// The people, stored next to the text: a draft restores `@handle` strings,
	// and without their avatars those can only come back as plain text.
	const DRAFT_MENTIONS_KEY = "ws-social-draft-mentions";
	const draftHadContentRef = useRef(false);
	useEffect(() => {
		try {
			const saved = localStorage.getItem(DRAFT_KEY);
			if (!saved) return;
			let known: MentionUser[] = [];
			try {
				const raw = localStorage.getItem(DRAFT_MENTIONS_KEY);
				if (raw) known = JSON.parse(raw);
			} catch {}
			setContent((prev) => prev || saved);
			setTaggedUserPool(known);
			editorRef.current?.setText(saved, known);
		} catch {}
	}, []);
	useEffect(() => {
		try {
			if (content) {
				draftHadContentRef.current = true;
				localStorage.setItem(DRAFT_KEY, content);
				localStorage.setItem(
					DRAFT_MENTIONS_KEY,
					JSON.stringify(taggedUserPool),
				);
			} else if (draftHadContentRef.current) {
				localStorage.removeItem(DRAFT_KEY);
				localStorage.removeItem(DRAFT_MENTIONS_KEY);
			}
		} catch {}
	}, [content, taggedUserPool]);

	// Named drafts — the autosave above is crash recovery for ONE in-flight
	// post; these are the ones you deliberately keep.
	const [drafts, setDrafts] = useAtom(draftsAtom);
	const [draftsOpen, setDraftsOpen] = useAtom(draftsOpenAtom);
	const [pendingDraft, setPendingDraft] = useAtom(pendingDraftAtom);

	useEffect(() => {
		if (pendingDraft === null) return;
		setContent(pendingDraft);
		editorRef.current?.setText(pendingDraft, taggedUserPool);
		setPendingDraft(null);
		setTimeout(() => editorRef.current?.focus(), 0);
	}, [pendingDraft, setPendingDraft]);

	const saveDraft = () => {
		const text = content.trim();
		if (!text) return;
		setDrafts((prev) =>
			[
				{
					id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
					content: text,
					updatedAt: Date.now(),
				},
				...prev,
			].slice(0, 50),
		);
		setContent("");
		editorRef.current?.setText("");
		setTaggedUserPool([]);
		try {
			localStorage.removeItem(DRAFT_KEY);
			localStorage.removeItem(DRAFT_MENTIONS_KEY);
		} catch {}
		toast(t("drafts.saved"), { type: "success" });
	};

	// Blob URLs never survived unmount (navigating away leaked every preview).
	// Mirror the current URLs in a ref so the unmount sweep sees the live set.
	const mediaUrlsRef = useRef<string[]>([]);
	useEffect(() => {
		mediaUrlsRef.current = mediaItems.map((item) => item.url);
	}, [mediaItems]);
	useEffect(
		() => () => {
			mediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
		},
		[],
	);

	// Mirror of the gateway's multer/controller caps (post.routes.ts /
	// createPost). Checked here so an oversized pick fails in one frame with
	// a clear message instead of after uploading 95MB to earn a 413.
	const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
	// The gateway's post route takes 95MB (post.routes.ts); keep them equal.
	const MAX_VIDEO_BYTES = 95 * 1024 * 1024;

	const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
		// Disable if link preview exists
		if (linkPreview) return;

		if (e.target.files) {
			const files = Array.from(e.target.files);
			// One voice note max, exclusive like video: a post is one thing.
			const audioFile = files.find((f) => f.type.startsWith("audio/"));
			if (audioFile) {
				setPendingAudioFile(audioFile);
				setRecordOpen(true);
				if (fileInputRef.current) fileInputRef.current.value = "";
				return;
			}
			// One video max, never mixed with images: a picked video replaces
			// everything; once a video is attached, further picks are ignored.
			const video = files.find((f) => f.type.startsWith("video/"));
			if (mediaItems.some((m) => m.type === "video")) {
				if (fileInputRef.current) fileInputRef.current.value = "";
				return;
			}
			if (video) {
				if (video.size > MAX_VIDEO_BYTES) {
					toast("Videos can be up to 95MB", { type: "error" });
					if (fileInputRef.current) fileInputRef.current.value = "";
					return;
				}
				// Video length is a tier perk, so the gateway has to be told how
				// long this clip is. Measured here because the browser already
				// decodes the metadata for the preview; the failure path leaves
				// it undefined and the gateway rejects rather than guesses.
				void videoMeta(video)
				.then((m) => setVideoGeom(m))
				.catch(() => setVideoGeom(null));
			void readVideoDuration(video).then((secs) => {
					setVideoSeconds(secs);
					if (secs && videoLimit && secs > videoLimit) {
						toast(
							`Your plan allows videos up to ${videoLimit}s — this one is ${Math.round(secs)}s`,
							{ type: "error" },
						);
					}
				});
				setMediaItems([
					{
						url: URL.createObjectURL(video),
						file: video,
						type: "video",
					},
				]);
				if (fileInputRef.current) fileInputRef.current.value = "";
				return;
			}
			const oversized = files.filter(
				(f) =>
					!f.type.startsWith("video/") && f.size > MAX_IMAGE_BYTES,
			);
			if (oversized.length > 0) {
				toast("Images are capped at 8MB each", { type: "error" });
			}
			const remainingSlots = 4 - mediaItems.length;
			const filesToProcess = files
				.filter((f) => f.size <= MAX_IMAGE_BYTES)
				.slice(0, remainingSlots);

			// Compress before anything else sees the file: the preview, the
			// draft and the eventual upload all ride the light version.
			const prepared = await Promise.all(
				filesToProcess.map(async (file) =>
					file.type.startsWith("video/")
						? file
						: await compressImage(file),
				),
			);
			const newItems: MediaItem[] = prepared.map((file) => ({
				url: URL.createObjectURL(file),
				file: file,
				type: file.type.startsWith("video/") ? "video" : "image",
			}));

			setMediaItems((prev) => [...prev, ...newItems]);
			if (fileInputRef.current) fileInputRef.current.value = "";
		}
	};

	// Paste an image (screenshot, copied file) straight into the composer.
	const handlePaste = async (e: React.ClipboardEvent) => {
		const pasted = Array.from(e.clipboardData.files).filter((f) =>
			f.type.startsWith("image/"),
		);
		if (pasted.length === 0 || linkPreview) return;
		e.preventDefault();
		const files = pasted.filter((f) => f.size <= MAX_IMAGE_BYTES);
		if (files.length < pasted.length) {
			toast("Images are capped at 8MB each", { type: "error" });
			if (files.length === 0) return;
		}
		const remainingSlots = 4 - mediaItems.length;
		const compressed = await Promise.all(
			files.slice(0, remainingSlots).map((f) => compressImage(f)),
		);
		const newItems: MediaItem[] = compressed.map((file) => ({
			url: URL.createObjectURL(file),
			file,
			type: "image",
		}));
		if (newItems.length > 0) {
			setMediaItems((prev) => [...prev, ...newItems]);
			toast(newItems.length > 1 ? "Images attached" : "Image attached", {
				type: "success",
			});
		}
	};

	const removeMedia = (index: number) => {
		setMediaItems((prev) => {
			const newItems = [...prev];
			URL.revokeObjectURL(newItems[index].url);
			newItems.splice(index, 1);
			return newItems;
		});
	};

	const removeLinkPreview = () => {
		setLinkPreview(null);
		lastCheckedUrl.current = "IGNORE"; // Helper to prevent re-fetching immediately if URL is still there
	};

	const onEmojiClick = (emojiData: EmojiClickData) => {
		editorRef.current?.insertText(emojiData.emoji);
	};

	const isOverLimit = content.length > charBudget;

	// Calm at rest (owner 2026-12-03, prototype port): until someone reaches
	// for it the composer is one line, avatar, prompt, tools and a quiet
	// Post. Focus unfolds the rest (handle, audience, the bigger writing
	// room, drafts, the hairline). It folds back only when focus has left
	// AND there is nothing to lose or nothing open: any text, attachment,
	// poll, sale, link card, a chosen audience, or a menu, picker, sheet or
	// editor the composer opened keeps it unfolded.
	const rootRef = useRef<HTMLDivElement>(null);
	const [focusInside, setFocusInside] = useState(false);
	// A click on something that cannot take focus (Safari does not focus a
	// clicked button) blurs with no relatedTarget, so blur alone cannot say
	// "left". A pointer going down outside the composer can.
	useEffect(() => {
		if (!focusInside) return;
		const onDown = (e: PointerEvent) => {
			if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
				setFocusInside(false);
			}
		};
		document.addEventListener("pointerdown", onDown);
		return () => document.removeEventListener("pointerdown", onDown);
	}, [focusInside]);
	const reducedMotion = useReducedMotionConfig() ?? false;
	const [wideComposer, setWideComposer] = useState(false);
	useEffect(() => {
		const mq = window.matchMedia("(min-width: 640px)");
		const sync = () => setWideComposer(mq.matches);
		sync();
		mq.addEventListener("change", sync);
		return () => mq.removeEventListener("change", sync);
	}, []);
	const unfolded =
		alwaysOpen ||
		focusInside ||
		content.length > 0 ||
		mediaItems.length > 0 ||
		!!poll ||
		selling ||
		!!linkPreview ||
		isFetchingPreview ||
		isPosting ||
		showEmojiPicker ||
		recordOpen ||
		editingIndex !== null ||
		pollDurOpen ||
		!!mention ||
		draftsOpen ||
		(!community && audience !== null);

	// A poll posts when at least two options carry text; a half-filled one
	// blocks the Post button rather than silently dropping options.
	const pollFilled = poll
		? poll.options.filter((o) => o.trim()).length
		: 0;
	const pollReady = !!poll && pollFilled >= 2;
	const pollBlocking = !!poll && pollFilled < 2;

	const handleSubmit = async () => {
		if ((!content.trim() && mediaItems.length === 0 && !pollReady) || isPosting)
			return;
		if (isOverLimit || pollBlocking) return;

		onPostStart?.();
		setIsPosting(true);
		try {
			const formData = new FormData();
			formData.append("content", content);

			if (pollReady && poll) {
				formData.append(
					"poll",
					JSON.stringify({
						options: poll.options
							.map((o) => o.trim())
							.filter(Boolean)
							.slice(0, 4),
						durationHours: poll.durationHours,
					}),
				);
			}

			// The gateway verifies membership before accepting this.
			if (audience) formData.append("community", audience.id);
			if (selling && !saleInvalid) {
				formData.append("salePriceUsdMinor", String(salePriceMinor));
				formData.append("saleTitle", saleTitle.trim().slice(0, 80));
				if (saleHidePreview) formData.append("saleHideTeaser", "true");
				// Teaser assets, cut HERE in the seller's browser: a 24px thumb
				// of the first visual (real colours, unrecoverable detail) and
				// the first 15s of a voice post. The paywall then never has to
				// ship a real asset to tease with.
				const firstVisual = saleHidePreview
					? undefined
					: mediaItems.find(
							(m) => m.type === "image" || m.type === "video",
						);
				if (firstVisual) {
					const thumb = await makeTinyThumb(firstVisual.file);
					if (thumb) formData.append("salePreviewThumb", thumb);
				}
				const voiceItem = saleHidePreview
					? undefined
					: mediaItems.find((m) => m.type === "audio");
				if (voiceItem) {
					const preview = await cutAudioPreview(voiceItem.file, 15);
					if (preview) formData.append("salePreviewAudio", preview);
				}
			}

			mediaItems.forEach((item) => {
				if (item.type === "audio") {
					formData.append("audio", item.file);
					if (audioMeta) {
						formData.append(
							"audioDurationSeconds",
							String(audioMeta.durationSec),
						);
						formData.append("audioPeaks", JSON.stringify(audioMeta.peaks));
					}
					formData.append("audioBlurBg", audioBlurBg ? "true" : "false");
				} else if (item.type === "video") {
					formData.append("video", item.file);
					if (videoSeconds) {
						formData.append("videoDurationSeconds", String(Math.round(videoSeconds)));
					}
					if (videoGeom?.width && videoGeom?.height) {
						formData.append(
							"videoMeta",
							JSON.stringify({
								width: videoGeom.width,
								height: videoGeom.height,
								thumbhash: videoGeom.thumbhash,
							}),
						);
					}
				} else {
					formData.append("images", item.file);
				}
			});
			// Each photo's preview blur, in upload order. The gateway measures
			// the size itself (imageMeta, 2026-10-11); this only adds the
			// thumbhash a feed paints before the photo arrives.
			const photoFiles = mediaItems
				.filter((item) => item.type !== "audio" && item.type !== "video")
				.map((item) => item.file);
			if (photoFiles.length > 0) {
				const metas = await Promise.all(
					photoFiles.map((f) => imageMeta(f).catch(() => ({}))),
				);
				formData.append("imageMeta", JSON.stringify(metas));
			}

			// Alt text from the editor's Alt tab. The gateway ignores unknown
			// body fields today (post images are bare URL strings), so this is
			// the forward-compatible seam: when the post model grows media
			// metadata, the transport is already here.
			if (mediaItems.some((item) => item.editDoc?.alt)) {
				formData.append(
					"imageAlts",
					JSON.stringify(mediaItems.map((item) => item.editDoc?.alt ?? "")),
				);
			}

			if (linkPreview && mediaItems.length === 0) {
				formData.append("linkPreview", JSON.stringify(linkPreview));
			}

			// Taxonomy ids for the ranker. The gateway sanitizes and caps these
			// server-side; this is the signal that lets the feed match a post
			// to a reader's interests at all.
			if (suggestedTopics.length > 0) {
				formData.append(
					"categories",
					JSON.stringify(suggestedTopics.map((c) => c.id)),
				);
			}

			// Tagged users, resolved to ids client-side so the gateway does not
			// have to re-parse @handles out of the body to know who to notify
			// (in-app + email). Username rides along because the gateway's
			// notification payload addresses people by handle.
			if (taggedUsers.length > 0) {
				formData.append(
					"mentions",
					JSON.stringify(
						taggedUsers.map((u) => ({
							userId: u._id,
							username: u.username,
						})),
					),
				);
			}

			// Media rides direct to the gateway (one upload, no function
			// timeout); a text-only post keeps the server-action path.
			const result =
				mediaItems.length > 0
					? await postFormDirect("/api/posts", formData)
					: await createPostAction(formData);

			if (result.success) {
				setContent("");
				setDebouncedDraft("");
				setRemovedTopics([]);
				editorRef.current?.setText("");
				// Revoke AFTER React commits the cleared state — a synchronous
				// revoke leaves the still-mounted preview tiles pointing at
				// dead blob: URLs for a frame (broken-image flash).
				const postedUrls = mediaItems.map((item) => item.url);
				setTimeout(() => {
					postedUrls.forEach((url) => URL.revokeObjectURL(url));
				}, 1000);
				setMediaItems([]);
				setPoll(null);
				setSelling(false);
				setSalePrice("");
				setTaggedUserPool([]);
				setLinkPreview(null);
				lastCheckedUrl.current = null;
				setShowEmojiPicker(false);
				// Prototype "✓ Posted · View · Undo" (owner 2026-12-03, Round 2).
				// Undo is the post menu's own delete; nothing new on the gateway.
				const postedId: string | undefined = result.data?._id;
				if (postedId) {
					const pulseKey = `posted:${postedId}`;
					showPulse({
						key: pulseKey,
						text: t("pulse.posted"),
						lead: (
							<span className="flex pl-2.5">
								<Check className="h-[17px] w-[17px] text-primary" strokeWidth={2.4} />
							</span>
						),
						actions: [
							{ label: t("pulse.view"), onClick: () => openPost(postedId) },
							{
								label: t("pulse.undo"),
								onClick: async () => {
									const res = await deletePostAction(postedId);
									if (res.success) {
										onPostUndone?.(postedId);
										showPulse({
											key: `${pulseKey}:undone`,
											text: t("pulse.postRemoved"),
											dismissible: true,
											hideClose: true,
											duration: 1600,
										});
									} else {
										toast("Failed to delete post", { type: "error" });
									}
								},
							},
						],
						dismissible: true,
						hideClose: true,
						duration: 3500,
					});
				} else {
					toast("Post published!", { type: "success" });
				}
				onPostSuccess?.(result.data);
			} else {
				toast(result.message || "Failed to post", { type: "error" });
			}
		} catch (error) {
			toast("Something went wrong", { type: "error" });
		} finally {
			setIsPosting(false);
		}
	};

	// Same padding rhythm as PostCard, so the composer reads as the first row
	// of the feed rather than a separate panel.
	return (
		// The composer is one card on the page (Figma 02, composer
		// foundations): a DS wash with 20px corners, inset by the gutter
		// the cards below it use.
		<div
			ref={rootRef}
			className="relative px-3 pt-2 pb-1"
			onFocus={() => setFocusInside(true)}
			onBlur={(e) => {
				const next = e.relatedTarget as Node | null;
				if (next && !e.currentTarget.contains(next)) setFocusInside(false);
			}}
		>
			<RecordVoiceSheet
				open={recordOpen}
				maxSeconds={audioLimit}
				avatar={(profileUser as any)?.avatar || user?.imageUrl}
				initialFile={pendingAudioFile}
				onClose={() => {
					setRecordOpen(false);
					setPendingAudioFile(null);
				}}
				onDone={(f, opts) => {
					setAudioBlurBg(opts.blurBg);
					void attachAudioFile(f);
				}}
			/>
			<div className="ws-card p-4">
				{/* Identity row (Figma 02), calmed (owner 2026-12-03, prototype
				    port): the face sits beside the words, and the handle and the
				    audience unfold above them once someone reaches for the
				    composer. At rest it is one line: face, prompt. */}
				<div className="flex items-start gap-3">
					<div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-pill bg-raised">
						<SafeAvatar
							src={(profileUser as any)?.avatar || user?.imageUrl}
							alt={(profileUser as any)?.username || "You"}
							eager
						/>
					</div>
					<div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
						<AnimatePresence initial={false}>
							{unfolded &&
								(profileUser?.username ||
									community ||
									myCommunities.length > 0) && (
									<motion.div
										key="composer-identity"
										{...unfold(reducedMotion)}
										className="overflow-hidden"
									>
										<div className="flex min-w-0 flex-col items-start gap-1 pb-2">
											{profileUser?.username && (
												<span className="max-w-full truncate font-sans text-[calc(15px*var(--ws-fs))] font-medium text-primary">
													@{profileUser.username}
												</span>
											)}
											{(community || myCommunities.length > 0) && (
												<div className="flex items-center">
													{community ? (
														<AudienceLock community={community} />
													) : (
														<AudiencePicker
															communities={myCommunities}
															value={audience}
															onChange={setAudience}
														/>
													)}
												</div>
											)}
										</div>
									</motion.div>
								)}
						</AnimatePresence>
						{/* The writing room grows from one line to its full height
						    with the unfold; the editor inherits the animated floor
						    so the whole room stays a click target. */}
						<motion.div
							className="relative"
							initial={false}
							animate={{
								minHeight: unfolded ? (wideComposer ? 84 : 60) : 30,
							}}
							transition={unfoldTransition(reducedMotion)}
						>
						{!content && (
							<span className="pointer-events-none absolute left-0 top-0 h-[30px] w-full">
								<VanishingPlaceholder
									texts={PROMPTS.map((k) => t(k))}
									font={placeholderFont}
								/>
							</span>
						)}
						<MentionInput
							id="post-composer-input"
							ref={editorRef}
							ariaLabel="Write a post"
							onChange={setContent}
							onQueryChange={setMention}
							onPaste={handlePaste}
							// Phones: 16px and never below it, or iOS Safari zooms the page
							// on focus (TYPE-SPEC "Phones", owner 2026-12-04).
							className="w-full bg-transparent text-[length:max(16px,calc(16px*var(--ws-fs)))] md:text-[calc(17px*var(--ws-fs))] leading-[1.75] text-primary caret-[var(--ws-brand-primary)] outline-none min-h-[inherit] font-sans whitespace-pre-wrap break-words"
						/>
						{mention && (
							<MentionAutocomplete
								query={mention.query}
								onPick={insertMention}
								onDismiss={() => setMention(null)}
							/>
						)}
						</motion.div>
					</div>
				</div>
				{/* Everything the draft grows (attachments, topics, sale, poll)
				    and the toolbar line up under the words from sm up; a phone
				    gives them the card's full width. */}
				<div className="min-w-0 sm:pl-14">

					{/* Media Preview Grid. The region opens instead of snapping the
					    composer taller; the first tile rides that, later ones rise.
					    popLayout: a removed or re-edited tile leaves the flow at
					    once, so the grid never holds a ghost cell while it fades. */}
					<AnimatePresence initial={false}>
					{mediaItems.length > 0 && (
						<motion.div
							key="media-preview"
							{...collapse}
							className="overflow-hidden"
						>
						<div
							className={clsx(
								// mb-1 sm:mb-0, not mb-2: the clipping wrapper stops this
								// margin collapsing into the next row's mt, so the old
								// mb-2 would now stack on it and add 8px under the grid.
								"grid gap-1.5 mt-3 mb-1 sm:mb-0 relative",
								// Photos always get the 2-up grid so the add-more
								// tile can ride alongside; only a lone video goes
								// full-width.
								mediaItems[0].type === "video"
									? "grid-cols-1"
									: "grid-cols-2",
							)}
						>
							<AnimatePresence mode="popLayout" initial={false}>
							{mediaItems.map((item, index) => (
								<motion.div
									key={item.url}
									variants={staggerItem}
									initial="hidden"
									animate="show"
									exit="exit"
									className={clsx(
										"relative overflow-hidden rounded-xl bg-raised ring-1 ring-inset ring-hairline",
										item.type === "video" &&
											mediaItems.length === 1
											? "aspect-video"
											: "aspect-square",
									)}
								>
									{item.type === "audio" ? (
										// biome-ignore lint/a11y/useKeyWithClickEvents: the X beside it is the keyboard path
										<div
											className="absolute inset-0 flex cursor-pointer items-center gap-2.5 bg-primary/5 px-3"
											onClick={() => {
												setPendingAudioFile(item.file);
												setRecordOpen(true);
											}}
											title="Edit voice note"
										>
											<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-primary text-page">
												<PhMusicNotes weight="fill" size={14} />
											</span>
											<span className="flex h-8 flex-1 items-center gap-[2px]">
												{(audioMeta?.peaks ?? []).slice(0, 32).map((v, i) => (
													<span
														key={i}
														className="w-full flex-1 rounded-pill bg-muted/60"
														style={{ height: `${Math.max(12, (v / 127) * 100)}%` }}
													/>
												))}
											</span>
											<span className="shrink-0 font-sans text-[calc(11px*var(--ws-fs))] tabular-nums text-muted">
												{audioMeta
													? `${Math.floor(audioMeta.durationSec / 60)}:${String(audioMeta.durationSec % 60).padStart(2, "0")}`
													: ""}
											</span>
											<span
												className={clsx(
													"shrink-0 rounded-pill px-2 py-0.5 font-sans text-[calc(10.5px*var(--ws-fs))] font-semibold",
													audioBlurBg
														? "bg-brand/15 text-gold"
														: "bg-raised text-muted",
												)}
											>
												{audioBlurBg ? "Blurred" : "Flat"}
											</span>
										</div>
									) : item.type === "video" ? (
										// eslint-disable-next-line jsx-a11y/media-has-caption
										<video
											src={item.url}
											className="absolute inset-0 w-full h-full object-cover"
											muted
											playsInline
										/>
									) : (
										<Image
											src={item.url}
											alt="Preview"
											fill
											className="object-cover"
										/>
									)}
									<div className="absolute top-1.5 right-1.5 flex gap-1.5">
										{/* MIME decides which editor mounts below 
										    images get the Studio sheet, videos the
										    trim sheet. */}
										<button
											type="button"
											onClick={() => setEditingIndex(index)}
											aria-label={
												item.file.type.startsWith("video/")
													? "Edit video"
													: "Edit image"
											}
											className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-pill bg-page/60 text-primary backdrop-blur-md transition-colors hover:bg-page/80"
										>
											<PhPencilSimple size={16} />
										</button>
										<button
											type="button"
											onClick={() => removeMedia(index)}
											aria-label="Remove attachment"
											className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-pill bg-page/60 text-primary backdrop-blur-md transition-colors hover:bg-page/80"
										>
											<PhX size={24} className="w-4 h-4" />
										</button>
									</div>
								</motion.div>
							))}
							</AnimatePresence>
							{/* Chain photos: an explicit add tile, not a hunt
							    for the toolbar icon. 4 slots total. */}
							{mediaItems[0].type !== "video" &&
								mediaItems.length < 4 && (
									<button
										type="button"
										onClick={() =>
											fileInputRef.current?.click()
										}
										disabled={isPosting}
										aria-label="Add more photos"
										className="relative aspect-square rounded-xl border border-dashed border-[var(--cx-field-border)] bg-primary/5 hover:bg-primary/10 flex flex-col items-center justify-center gap-1.5 text-muted hover:text-primary transition-colors cursor-pointer"
									>
										<PhPlus size={24} className="w-6 h-6" />
										<span className="text-[calc(12px*var(--ws-fs))] font-sans font-medium tabular-nums">
											Add photos · {4 - mediaItems.length}{" "}
											left
										</span>
									</button>
								)}
						</div>
						</motion.div>
					)}
					</AnimatePresence>

					{/* Link Preview Card. It lands after a fetch, mid-draft, so the
					    composer opens to fit it instead of jumping a card's height
					    under the person's cursor. */}
					<AnimatePresence initial={false}>
					{linkPreview && mediaItems.length === 0 && (
						<motion.div
							key="link-preview"
							{...collapse}
							className="overflow-hidden"
						>
						<div className="mt-3 mb-1 sm:mb-0 rounded-2xl overflow-hidden bg-primary/5 ring-1 ring-inset ring-hairline relative group">
							{/* Reveal-on-hover is unreachable on touch there is no
							    hover state to enter. Always visible below sm. */}
							<button
								type="button"
								onClick={removeLinkPreview}
								aria-label="Remove link preview"
								className="absolute top-2 right-2 flex h-9 w-9 cursor-pointer items-center justify-center rounded-pill bg-page/60 text-primary backdrop-blur-md transition-colors hover:bg-page/80 z-10"
							>
								<PhX size={24} className="w-4 h-4" />
							</button>
							{linkPreview.image && (
								<div className="aspect-video relative w-full bg-sunken">
									<img
										src={linkPreview.image}
										alt={linkPreview.title}
										className="absolute inset-0 w-full h-full object-cover"
										onError={(e) => {
											e.currentTarget.style.display = "none";
										}}
									/>
								</div>
							)}
							<div className="p-4">
								<h3 className="text-[calc(15px*var(--ws-fs))] font-semibold text-primary line-clamp-2 font-sans mb-1">
									{linkPreview.title}
								</h3>
								<p className="text-[calc(13px*var(--ws-fs))] text-muted line-clamp-2 font-sans mb-1">
									{linkPreview.description}
								</p>
								<div className="flex items-center gap-1.5 text-[calc(12px*var(--ws-fs))] text-muted font-sans">
									<PhLink size={14} className="shrink-0 text-gold" />
									<span>{linkPreview.domain}</span>
								</div>
							</div>
						</div>
						</motion.div>
					)}
					</AnimatePresence>

					{/* The waiting row folds away as the card above opens. */}
					<AnimatePresence initial={false}>
					{isFetchingPreview && (
						<motion.div
							key="link-fetching"
							{...collapse}
							className="overflow-hidden"
						>
						<div className="mt-3 mb-1 sm:mb-0 p-4 rounded-2xl bg-primary/5 flex items-center justify-center gap-2 text-muted font-sans text-[calc(13px*var(--ws-fs))]">
							<div className="w-3.5 h-3.5 border-2 border-primary/15 border-t-gold rounded-full animate-spin" />
							Fetching preview...
						</div>
						</motion.div>
					)}
					</AnimatePresence>


					{/* Topics, derived from the draft. Removable — dismissing one
					    records it in removedTopics so re-typing can't bring it
					    back. These ids are what the ranker matches against each
					    reader's interests. */}
					{/* The row opens under the draft instead of shoving the toolbar
					    down a line mid-sentence. The chips it opens with ride that;
					    one recognised later lands, and a dismissed one (the
					    person's own tap) gets to leave. No `layout` on the chips:
					    this component re-renders on every keystroke, and a layout
					    prop would measure them each time. */}
					<AnimatePresence initial={false}>
					{suggestedTopics.length > 0 && (
						<motion.div
							key="topics"
							{...collapse}
							className="overflow-hidden"
						>
						<div className="mt-2 flex flex-wrap items-center gap-1.5">
							<span className="font-sans text-[calc(12px*var(--ws-fs))] font-medium text-muted">
								Topics
							</span>
							<AnimatePresence initial={false}>
							{suggestedTopics.map((topic) => (
								<motion.span
									key={topic.id}
									{...pop}
									className="inline-flex h-7 items-center gap-1 rounded-pill bg-primary/5 pl-3 pr-1 font-sans text-[calc(12px*var(--ws-fs))] font-medium text-primary/85 ring-1 ring-inset ring-hairline"
								>
									{topic.label}
									<button
										type="button"
										onClick={() =>
											setRemovedTopics((prev) => [...prev, topic.id])
										}
										aria-label={`Remove ${topic.label}`}
										className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-primary/10 hover:text-primary"
									>
										<PhX size={11} />
									</button>
								</motion.span>
							))}
							</AnimatePresence>
						</div>
						</motion.div>
					)}
					</AnimatePresence>

					{/* Sell this post: a quiet row until armed, then the price field
					    appears inline with the split spelled out — the 60/40 is shown
					    to the SELLER here, never to the buyer on the paywall. */}
					{/* Selling is one calm panel under the words (post flow, state 05);
					    the switch lives in the toolbar as the dollar chip. */}
					<AnimatePresence initial={false}>
					{canSell && selling && (
					<motion.div key="sell-panel" {...collapse} className="overflow-hidden">
					<div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-primary/5 p-3 ring-1 ring-inset ring-hairline">
						<div className="flex w-full basis-full items-center gap-2 pb-0.5">
							<span className="flex h-7 w-7 items-center justify-center rounded-pill bg-credit/[0.14] text-credit">
								<PhLock weight="fill" size={13} />
							</span>
							<span className="min-w-0 flex-1 truncate font-sans text-[calc(13.5px*var(--ws-fs))] font-semibold text-primary">
								{t("composer.sellingOn")}
							</span>
							<button
								type="button"
								onClick={() => setSelling(false)}
								aria-label={t("common.close")}
								className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-primary/5 text-muted transition-colors hover:bg-primary/10 hover:text-primary"
							>
								<PhX size={14} />
							</button>
						</div>
						{/* The fields are flex siblings of the toggle, so a clipping
						    `collapse` wrapper would change how the row wraps. They
						    cascade instead: `contents` keeps this parent out of the
						    layout, it only conducts the stagger. */}
						<AnimatePresence>
						{selling && (
							<motion.div
								key="sell-fields"
								variants={staggerParent}
								initial="hidden"
								animate="show"
								exit="exit"
								className="contents"
							>
								<motion.input
									variants={staggerItem}
									type="text"
									value={saleTitle}
									onChange={(e) => setSaleTitle(e.target.value.slice(0, 80))}
									placeholder="Title buyers will see"
									aria-label="Paid post title"
									// A 50%-opacity red border was the only sign the
									// title was required, and in achromatopsia it is
									// within a hair of border-hairline. The invalid
									// state is announced, and the hint below says so.
									aria-invalid={Boolean(saleTitleMissing && salePrice)}
									className={clsx(
										"h-10 w-full min-w-0 flex-1 basis-full rounded-pill border bg-[var(--cx-field)] px-4 font-sans text-[length:max(16px,calc(16px*var(--ws-fs)))] md:text-[calc(13px*var(--ws-fs))] text-primary outline-none transition-colors placeholder:text-subtle sm:basis-auto",
										saleTitleMissing && salePrice
											? "border-danger/50"
											: "border-[var(--cx-field-border)] focus:border-credit/60",
									)}
								/>
								<motion.label
									variants={staggerItem}
									className="flex h-10 items-center gap-1 rounded-pill bg-[var(--cx-field)] border border-[var(--cx-field-border)] px-3.5 font-sans text-[length:max(16px,calc(16px*var(--ws-fs)))] md:text-[calc(13px*var(--ws-fs))] text-primary focus-within:border-credit/60 transition-colors"
								>
									<span className="text-muted">$</span>
									<input
										type="text"
										inputMode="decimal"
										value={salePrice}
										onChange={(e) =>
											setSalePrice(
												e.target.value.replace(/[^0-9.]/g, ""),
											)
										}
										placeholder="5.00"
										aria-label={t("composer.sellPrice")}
										className="w-16 bg-transparent outline-none placeholder:text-subtle tabular-nums"
									/>
								</motion.label>
								<motion.span
									variants={staggerItem}
									className={clsx(
										"font-sans text-[calc(11.5px*var(--ws-fs))]",
										(saleInvalid || saleTitleMissing) && salePrice
											? "text-danger"
											: "text-subtle",
									)}
								>
									{saleTitleMissing && salePrice
										? "Add a title buyers will see"
										: saleInvalid && salePrice
											? t("composer.sellBounds")
											: t("composer.sellSplit")}
								</motion.span>
								{/* Some sellers don't want a taste out there at all
								    (owner ask): title + honest counts only. */}
								<motion.button
									variants={staggerItem}
									{...press}
									type="button"
									onClick={() => setSaleHidePreview((v) => !v)}
									aria-pressed={saleHidePreview}
									className={clsx(
										"flex h-9 cursor-pointer items-center gap-1.5 rounded-pill px-3 font-sans text-[calc(12px*var(--ws-fs))] font-medium transition-colors",
										saleHidePreview
											? "bg-credit/[0.14] text-credit"
											: "bg-primary/5 text-muted hover:bg-primary/10 hover:text-primary",
									)}
								>
									{saleHidePreview ? <PhLock weight="fill" size={12} /> : <PhLock size={12} />}
									{saleHidePreview ? "Preview hidden" : "Hide preview"}
								</motion.button>
							</motion.div>
						)}
						</AnimatePresence>
					</div>
					</motion.div>
					)}
					</AnimatePresence>

					{/* Poll editor (owner-ratified): 2-4 outline-pill option inputs,
					    a duration select, one remove affordance. Lives where media
					    previews live — a poll IS the post's attachment. */}
					<AnimatePresence initial={false}>
					{poll && (
						<motion.div key="poll-editor" {...collapseUnclipped}>
						<div className="mt-3">
							<div className="flex flex-col gap-2">
								{poll.options.map((opt, i) => (
									<motion.div
										// biome-ignore lint/suspicious/noArrayIndexKey: positional inputs
										key={i}
										// An added option rises into its slot; the two
										// the editor opens with ride the block. Removal
										// is a cut: the keys are positional, so an exit
										// would play on the wrong row.
										variants={staggerItem}
										initial={i >= 2 ? "hidden" : false}
										animate="show"
										className="flex items-center gap-2"
									>
										<input
											value={opt}
											onChange={(e) =>
												setPoll((p) =>
													p
														? {
																...p,
																options: p.options.map(
																	(o, j) =>
																		j === i
																			? e.target.value.slice(0, 40)
																			: o,
																),
															}
														: p,
												)
											}
											placeholder={`${t("poll.option")} ${i + 1}${i >= 2 ? ` (${t("poll.optional")})` : ""}`}
											className="h-12 min-w-0 flex-1 rounded-xl border border-[var(--cx-field-border)] bg-[var(--cx-field)] px-4 font-sans text-[length:max(16px,calc(16px*var(--ws-fs)))] text-primary outline-none transition-[border-color,box-shadow] placeholder:text-subtle focus:border-[var(--cx-focus-border)] focus:shadow-[var(--cx-focus-halo)] md:text-[calc(15px*var(--ws-fs))]"
										/>
										{i >= 2 && (
											<button
												type="button"
												onClick={() =>
													setPoll((p) =>
														p
															? {
																	...p,
																	options: p.options.filter(
																		(_, j) => j !== i,
																	),
																}
															: p,
													)
												}
												aria-label={t("poll.removeOption")}
												className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-danger/10 hover:text-danger"
											>
												<PhX size={16} />
											</button>
										)}
									</motion.div>
								))}
								{poll.options.length < 4 && (
									<button
										type="button"
										onClick={() =>
											setPoll((p) =>
												p
													? { ...p, options: [...p.options, ""] }
													: p,
											)
										}
										className="flex h-12 w-full cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[var(--cx-field-border)] px-4 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-muted transition-colors hover:bg-primary/5 hover:text-primary"
									>
										<PhPlus size={16} />
										{t("poll.addOption")}
									</button>
								)}
							</div>
							<div className="mt-3 flex items-center justify-between gap-2">
								<div className="flex items-center gap-2">
									<span className="font-sans text-[calc(13px*var(--ws-fs))] text-muted">
										{t("poll.duration")}
									</span>
									{/* Custom duration menu (owner 2026-09-03: never
									    the OS-native select) — a chip that opens an
									    on-token card, the house popover grammar. */}
									<div className="relative">
										<button
											type="button"
											onClick={() => setPollDurOpen((v) => !v)}
											aria-label={t("poll.duration")}
											aria-expanded={pollDurOpen}
											aria-haspopup="listbox"
											className={clsx(
												"flex h-9 cursor-pointer items-center gap-1 rounded-pill pl-3.5 pr-2.5 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-primary ring-1 ring-inset ring-hairline transition-colors",
												pollDurOpen
												? "bg-primary/10"
												: "bg-primary/5 hover:bg-primary/10",
											)}
										>
											{POLL_DURATIONS.find(
												(d) => d.hours === poll.durationHours,
											)?.label ?? `${poll.durationHours}h`}
											<PhCaretDown
												size={14}
												className={clsx(
													"text-muted transition-transform",
													pollDurOpen && "rotate-180",
												)}
											/>
										</button>
										{pollDurOpen && (
											/* Click-away catcher, no dim: a chip
											   menu is not a modal. Outside the
											   presence, so it is gone the instant
											   the menu starts to leave. */
											<button
												type="button"
												aria-hidden
												tabIndex={-1}
												onClick={() => setPollDurOpen(false)}
												className="fixed inset-0 z-dropdown cursor-default"
											/>
										)}
										{/* animate-rise is switched off once the
										    intro has played, so this used to snap. */}
										<AnimatePresence>
											{pollDurOpen && (
												<motion.div
													key="poll-duration"
													role="listbox"
													aria-label={t("poll.duration")}
													{...menuStagger("bottom-left")}
													className="absolute bottom-full left-0 z-dropdown mb-2 w-44 overflow-hidden rounded-xl bg-surface p-1.5 shadow-pop"
												>
													{POLL_DURATIONS.map((d) => (
														<motion.button
															key={d.hours}
															variants={staggerItem}
															type="button"
															role="option"
															aria-selected={
																poll.durationHours ===
																d.hours
															}
															onClick={() => {
																setPoll((p) =>
																	p
																		? {
																				...p,
																				durationHours:
																					d.hours,
																			}
																		: p,
																);
																setPollDurOpen(false);
															}}
															className={clsx(
																"flex h-10 w-full cursor-pointer items-center justify-between rounded-[10px] px-3 text-left font-sans text-[calc(14px*var(--ws-fs))] transition-colors hover:bg-primary/5",
																poll.durationHours ===
																	d.hours
																	? "font-medium text-primary"
																	: "text-primary/85",
															)}
														>
															{d.label}
															{poll.durationHours ===
																d.hours && (
																<PhCheck
																	size={14}
																	className="text-gold"
																/>
															)}
														</motion.button>
													))}
												</motion.div>
											)}
										</AnimatePresence>
									</div>
								</div>
								<button
									type="button"
									onClick={() => setPoll(null)}
									className="h-9 cursor-pointer rounded-pill px-3 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-danger transition-colors hover:bg-danger/10"
								>
									{t("poll.remove")}
								</button>
							</div>
						</div>
						</motion.div>
					)}
					</AnimatePresence>

					{/* The hairline over the tools arrives with the unfold
					    (prototype: `.composer.focus` toolbar rule). */}
					<div
						className={clsx(
							"mt-3 flex items-center justify-between gap-2 border-t pt-2 transition-colors",
							unfolded ? "border-hairline" : "border-transparent",
						)}
					>
						<div className="-ml-2 flex items-center gap-0.5 sm:gap-1 relative">
							{/* Faded word-chips from sm up: the toolbar says what it does.
							    Below sm the words come off — three labelled chips plus the
							    ring and CTA need ~500px, the row has ~275 — leaving 44px
							    icon-only targets. Go Live moved out to the create FAB. */}
							<motion.button
								{...press}
								type="button"
								onClick={() =>
									!linkPreview && !poll && fileInputRef.current?.click()
								}
								disabled={!!linkPreview || !!poll}
								aria-label={t("composer.media")}
								title={t("composer.media")}
								className={clsx(
									"flex h-10 w-10 items-center justify-center rounded-pill transition-colors",
									linkPreview || poll
										? "text-subtle opacity-50 cursor-not-allowed"
										: "text-gold hover:bg-primary/5 cursor-pointer",
								)}
							>
								<PhImage size={24} className="h-[18px] w-[18px] shrink-0" />
							</motion.button>
							<motion.button
								{...press}
								type="button"
								onClick={() => !linkPreview && !poll && setRecordOpen(true)}
								disabled={!!linkPreview || !!poll}
								aria-label="Record a voice note"
								title="Voice note"
								className={clsx(
									"flex h-10 w-10 items-center justify-center rounded-pill transition-colors",
									linkPreview || poll
										? "text-subtle opacity-50 cursor-not-allowed"
										: "text-muted hover:bg-primary/5 hover:text-primary cursor-pointer",
								)}
							>
								<PhMicrophone className="h-[18px] w-[18px] shrink-0" size={18} />
							</motion.button>
							{/* Poll — the locked ruling: the glyph is a LIST, never a
							    bar chart. Mutually exclusive with media and selling. */}
							<motion.button
								{...press}
								type="button"
								onClick={() =>
									mediaItems.length === 0 &&
									!selling &&
									setPoll((p) =>
										p ? null : { options: ["", ""], durationHours: 24 },
									)
								}
								disabled={mediaItems.length > 0 || selling}
								aria-label={t("poll.title")}
								title={t("poll.title")}
								className={clsx(
									"flex h-10 w-10 items-center justify-center rounded-pill transition-colors",
									mediaItems.length > 0 || selling
										? "text-subtle opacity-50 cursor-not-allowed"
										: poll
											? "bg-primary/10 text-primary cursor-pointer"
											: "text-muted hover:bg-primary/5 hover:text-primary cursor-pointer",
								)}
							>
								<PhListChecks size={24} className="h-[18px] w-[18px] shrink-0" />
							</motion.button>
							<input
								type="file"
								ref={fileInputRef}
								className="hidden"
								accept="image/*,video/*,audio/*"
								multiple
								onChange={handleImageSelect}
								disabled={isPosting || mediaItems.length >= 4 || !!linkPreview}
							/>

							<motion.button
								{...press}
								type="button"
								onClick={() => setShowEmojiPicker(!showEmojiPicker)}
								aria-label={t("composer.emoji")}
								title={t("composer.emoji")}
								className={clsx(
									"flex h-10 w-10 items-center justify-center rounded-pill transition-colors cursor-pointer",
									showEmojiPicker
										? "bg-primary/10 text-primary"
										: "text-muted hover:bg-primary/5 hover:text-primary",
								)}
							>
								<PhSmiley size={24} className="h-[18px] w-[18px] shrink-0" />
							</motion.button>

							{canSell && (
								<motion.button
									{...press}
									type="button"
									onClick={() => !poll && setSelling((v) => !v)}
									disabled={!!poll}
									aria-pressed={selling}
									aria-label={t("composer.sellPost")}
									title={t("composer.sellPost")}
									className={clsx(
										"flex h-10 w-10 items-center justify-center rounded-pill transition-colors",
										poll
											? "text-subtle opacity-50 cursor-not-allowed"
											: selling
												// Money wears credit green, never the brand
												// accent (owner ruling 2026-08-31).
												? "bg-credit/[0.14] text-credit cursor-pointer"
												: "text-muted hover:bg-primary/5 hover:text-primary cursor-pointer",
									)}
								>
									<PhCurrencyCircleDollar size={20} className="shrink-0" />
								</motion.button>
							)}

							{/* Drafts stay reachable here the FAB only appears once you
							    have scrolled past this composer. */}
							{unfolded && !content.trim() && drafts.length > 0 && (
								<button
									type="button"
									onClick={() => setDraftsOpen(true)}
									aria-label={t("drafts.title")}
									className="flex h-10 items-center gap-1.5 rounded-pill px-3 text-muted hover:bg-primary/5 hover:text-primary font-sans text-[calc(13px*var(--ws-fs))] font-medium transition-colors cursor-pointer"
								>
									<PhFileText size={24} className="h-[18px] w-[18px] shrink-0" />
									<span className="tabular-nums">{drafts.length}</span>
								</button>
							)}

							{/* Emoji Picker Popover below sm it centres in the viewport
							    instead of anchoring (a fixed 320px block anchored 72px in
							    ran off the right edge on a 320-375px screen). */}
							{/* animate-rise is switched off once the intro has played, so
							    this used to snap in and had no way out. The centring
							    rides Tailwind's `translate` property, which composes
							    with the transform framer writes. */}
							<AnimatePresence>
							{showEmojiPicker && (
								<motion.div
									key="emoji-picker"
									{...menu("top-left")}
									className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 sm:absolute sm:left-0 sm:top-12 sm:translate-x-0 sm:translate-y-0 w-[min(320px,calc(100vw-2rem))] max-h-[70dvh] z-dropdown ws-emoji-picker"
									ref={emojiPickerRef}
								>
									<EmojiPicker
										onEmojiClick={onEmojiClick}
										theme={
											resolvedTheme === "light"
												? ("light" as Theme)
												: ("dark" as Theme)
										}
										width="100%"
										height={360}
										lazyLoadEmojis={true}
									/>
								</motion.div>
							)}
							</AnimatePresence>
						</div>

						<div className="flex items-center gap-2 sm:gap-3">
							<CharacterRing length={content.length} budget={charBudget} />
							{content.trim() && (
								<button
									type="button"
									onClick={saveDraft}
									className="hidden h-10 shrink-0 cursor-pointer items-center rounded-pill px-3.5 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-muted transition-colors hover:bg-primary/5 hover:text-primary sm:flex"
								>
									{t("composer.saveDraft")}
								</button>
							)}
							<motion.button
							{...press}
							onClick={handleSubmit}
							disabled={
								(!content.trim() && mediaItems.length === 0 && !pollReady) ||
								isPosting ||
								isOverLimit ||
								pollBlocking ||
								saleInvalid ||
								saleTitleMissing
							}
							type="button"
							className={clsx(
								// h-11 on touch (44px target), the DS's 36px pill from sm up.
								"px-5 h-10 shrink-0 rounded-pill font-semibold text-[calc(14px*var(--ws-fs))] md:text-[calc(15px*var(--ws-fs))] font-sans transition-[background-color,box-shadow,color] flex items-center gap-2 cursor-pointer",
								// While it posts the pill stays gold with its spinner
								// (Figma 08, Publishing); otherwise disabled is a wash.
								isPosting
									? "bg-brand text-brand-on cursor-wait"
									: (!content.trim() && mediaItems.length === 0 && !pollReady) ||
										isOverLimit ||
										pollBlocking ||
										saleInvalid ||
										saleTitleMissing
										? "bg-primary/5 text-subtle ring-1 ring-inset ring-hairline cursor-not-allowed"
										: "bg-brand text-brand-on hover:glow-cta",
							)}
						>
							{/* The label hands over to the spinner, and back, in place. */}
							<AnimatePresence mode="wait" initial={false}>
								<motion.span
									key={isPosting ? "posting" : "idle"}
									{...swap}
									className="flex items-center gap-2"
								>
									{isPosting ? (
										<div className="w-4 h-4 border-2 border-brand-on/30 border-t-brand-on rounded-full animate-spin" />
									) : (
										<span>{t("composer.post")}</span>
									)}
								</motion.span>
							</AnimatePresence>
							</motion.button>
						</div>
					</div>
				</div>
			</div>

			{/* Per-tile editors the MIME decides which sheet mounts. Save swaps
			    the posted File in place; images keep the original + edit doc so
			    re-opening is non-destructive. URL side effects stay OUTSIDE the
			    state updater (StrictMode double-invokes updaters). */}
			{editingIndex !== null &&
				mediaItems[editingIndex] &&
				(mediaItems[editingIndex].file.type.startsWith("video/") ? (
					<VideoEditor
						file={
							mediaItems[editingIndex].originalFile ??
							mediaItems[editingIndex].file
						}
						onClose={() => setEditingIndex(null)}
						onSave={(file) => {
							const old = mediaItems[editingIndex];
							if (!old) {
								setEditingIndex(null);
								return;
							}
							URL.revokeObjectURL(old.url);
							const url = URL.createObjectURL(file);
							setMediaItems((prev) => {
								const next = [...prev];
								next[editingIndex] = {
									url,
									file,
									type: "video",
									originalFile: old.originalFile ?? old.file,
								};
								return next;
							});
							setEditingIndex(null);
						}}
					/>
				) : (
					<MediaEditor
						file={
							mediaItems[editingIndex].originalFile ??
							mediaItems[editingIndex].file
						}
						doc={mediaItems[editingIndex].editDoc}
						allowAlt
						onClose={() => setEditingIndex(null)}
						onSave={({ file, doc }) => {
							const old = mediaItems[editingIndex];
							if (!old) {
								setEditingIndex(null);
								return;
							}
							URL.revokeObjectURL(old.url);
							const url = URL.createObjectURL(file);
							setMediaItems((prev) => {
								const next = [...prev];
								next[editingIndex] = {
									url,
									file,
									type: "image",
									originalFile: old.originalFile ?? old.file,
									editDoc: doc,
								};
								return next;
							});
							setEditingIndex(null);
						}}
					/>
				))}
		</div>
	);
};
