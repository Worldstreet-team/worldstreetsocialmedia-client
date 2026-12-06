"use client";

import { HeaderIconButton, PhoneBar } from "@/components/layout/MobileHeader";
import { UserBadges } from "@/components/ui/UserBadges";
import Image from "next/image";
import Link from "next/link";

import dynamic from "next/dynamic";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Info, Phone, Video, Plus, ArrowLeft, Users } from "@/components/ui/icons";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Badge } from "@/components/ui/Badge";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import axios from "axios";
import { useUser, useAuth } from "@clerk/nextjs";
import { useChannel, ChannelProvider } from "ably/react";
import { useTheme } from "next-themes";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import type { Theme } from "emoji-picker-react";
// The picker is ~300KB and renders only after someone opens it, so the
// chunk waits for that first render. `Theme` is a runtime enum that would
// pull the whole library back in; it is imported as a type and the values
// it holds ("light" / "dark") are written out at the call site.
const EmojiPicker = dynamic(() => import("emoji-picker-react"), {
	ssr: false,
});
import { useT } from "@/i18n/client";
import { getUserStoriesAction } from "@/lib/stories.actions";
import { startConversationAction } from "@/lib/conversation.actions";
import { blockUserAction, getFollowersAction, getFollowingAction } from "@/lib/user.actions";
import { StoryViewer, type RailEntry } from "@/components/feed/StoryViewer";
import { toast } from "sonner";
import { useToast } from "@/components/ui/Toast/ToastContext";
import { format } from "date-fns";
import { formatLastSeen, formatTimeAgo } from "@/lib/utils";
import { useRealtime } from "../providers/RealtimeProvider";
import MediaModal from "../ui/MediaModal";
// Loaded on first open, not on page load: the editors are the heaviest
// client code in the app and they render only when someone opens one. The
// host renders them conditionally, so next/dynamic defers the chunk until
// that first render.
const MediaEditor = dynamic(() => import("@/components/editor/MediaEditor"), {
  ssr: false,
});
import { ConversationList, InboxThumb } from "./ConversationList";
import { VividOrb } from "@/components/vivid/VividOrb";
import { VividChat, VividInboxRow, VividRailFace } from "@/components/vivid/VividChat";
import { StoriesRail } from "@/components/feed/StoriesRail";
import { GIPHY_KEY, GifPicker } from "./GifPicker";
import { AnimatePresence, motion } from "framer-motion";
import { useCall } from "@/providers/CallProvider";
import { useChatSignals } from "@/hooks/useChatSignals";
import {
  ThreadList,
  type ThreadListHandle,
} from "@/components/messages/thread/ThreadList";
import {
	type ChatTheme,
	type ThemeByMode,
	type ThemeScope,
	resolveTheme,
	themeVars,
} from "@/components/messages/theme/chatTheme";
import { ThemeBackdrop } from "@/components/messages/theme/ThemeBackdrop";
import { ThemeGallery } from "@/components/messages/theme/ThemeGallery";
import { ThemeStudio } from "@/components/messages/theme/ThemeStudio";
import {
  AttachSheet,
  type AttachAnchor,
} from "@/components/messages/AttachSheet";
import type { ConversationRowUser } from "@/components/messages/ConversationList";
import {
  ContactPicker,
  type PickedUser,
} from "@/components/messages/ContactPicker";
import {
	fetchGlobalTheme,
	saveChatTheme,
	saveGlobalTheme,
} from "@/components/messages/theme/themeApi";
import {
	RiChatNewLine,
	RiGroupLine,
	RiPaletteLine,
	RiSearchLine,
} from "@remixicon/react";
import type { BubbleLift } from "@/components/messages/thread/MessageBubble";
import {
	ComposerInput,
	type ComposerInputHandle,
} from "@/components/messages/thread/ComposerInput";
import { imageMeta, videoMeta } from "@/lib/media-meta";
import { conversationIdentity } from "@/lib/conversation-identity";
import { compressImage } from "@/lib/image-compress";
import { deleteDirect, patchJsonDirect, postJsonDirect, sendFormProgress } from "@/lib/upload-direct";
import { loadThreads, saveThread } from "@/lib/chat-vault";
import {
	DUR,
	EASE,
	EASE_IN,
	collapse,
	menu,
	menuStagger,
	pop,
	press,
	reveal,
	staggerItem,
	staggerParentFast,
	staggerPop,
	swap,
	thumbSpring,
} from "@/lib/motion-presets";
import {
	VoiceRecorder,
	type RecorderStart,
	type VoiceMeta,
} from "@/components/messages/thread/VoiceRecorder";
import {
	subscribeVoicePlayback,
	toggleVoicePlayback,
	type VoicePlaybackState,
} from "./VoiceMessage";
import {
	RiAddLine,
	RiCloseLine,
	RiHdLine,
	RiPauseFill,
	RiPencilLine,
	RiPlayFill,
	RiVoiceprintFill,
	RiReplyLine,
	RiUserAddLine,
	RiFileCopyLine,
	RiRestartLine,
	RiPushpinLine,
	RiMore2Fill,
	RiEyeLine,
	RiPencilLine as RiEditLine,
	RiDeleteBinLine,
	RiUnpinLine,
} from "@remixicon/react";
// Tray and Archive stay Phosphor: they label the two shelves, the requests
// row and the archived door. The Remix swap was for the chat MESSAGE glyphs,
// not for chrome like these.
import { Archive, Tray } from "@phosphor-icons/react";
import {
	Archive as PhArchiveBox,
	Bell as PhBell,
	BellSlash as PhBellSlash,
	CaretDown as PhCaretDown,
	Check as PhCheck,
	Flag as PhFlag,
	Hourglass as PhHourglass,
	MagnifyingGlass as PhMagnifyingGlass,
	NotePencil as PhNotePencil,
	Palette as PhPalette,
	Prohibit as PhProhibit,
	Trash as PhTrash,
	UserCircle as PhUserCircle,
	UsersThree as PhUsersThree,
	Wallet as PhWallet,
} from "@phosphor-icons/react";
import { MenuDivider, MenuItem, Popover, useAnchoredMenu } from "@/components/messages/ThreadHeaderMenus";
import { RailFace } from "@/components/messages/RailFace";
import { FunnelSimple as PhFunnelSimple, SidebarSimple as PhSidebarSimple } from "@phosphor-icons/react";
import ReportSheet from "@/components/safety/ReportSheet";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { HaloChip, HaloChips } from "@/components/ui/Halo";
import { GlassTip } from "@/components/ui/GlassTip";
import { RiArrowRightSLine, RiSettings3Line } from "@remixicon/react";
import { MessageSettingsSheet } from "@/components/messages/MessageSettingsSheet";
import { SendMoneySheet } from "@/components/messages/SendMoneySheet";
import { GroupSheet } from "@/components/messages/GroupSheet";
import { GroupCreateModal } from "@/components/messages/GroupCreateModal";
import { JoinRequestsSheet } from "@/components/messages/JoinRequestsSheet";
import { InviteCard } from "@/components/messages/InviteCard";
import { PinsBar } from "@/components/messages/PinsBar";
import { CallJoinBar } from "@/components/messages/CallJoinBar";
import { PollComposer, type PollDraft } from "@/components/messages/PollComposer";
import { SeenBySheet } from "@/components/messages/SeenBySheet";
import { ThreadSearchSheet } from "@/components/messages/ThreadSearchSheet";
import { EditMessageSheet } from "@/components/messages/EditMessageSheet";
import { ThreadMoreSheet } from "@/components/messages/ThreadMoreSheet";
import { BACKEND_ORIGIN } from "@/const";

const API_URL = BACKEND_ORIGIN;
import { useAtom, useSetAtom } from "jotai";
import { useAtomValue } from "jotai";
import { browserChromeAtom, onlineIdsAtom, vividPayDraftAtom } from "@/store/ui.atom";
import { resolveCssColor } from "@/components/providers/ThemeColorSync";
import { userAtom } from "@/store/user.atom";
import { activeConversationIdAtom, messageCacheAtom, unreadMessagesCountAtom, type Message as CachedMessage } from "@/store/messageCache";
import NewConversationModal from "./NewConversationModal";

// Helper component for conditional channel subscription
const UserMessageSubscription = ({
	channelName,
	onMessage,
}: {
	channelName: string;
	onMessage: (message: any) => void;
}) => {
	return (
		<ChannelProvider channelName={channelName}>
			<ChannelSubscriptionInner
				channelName={channelName}
				onMessage={onMessage}
			/>
		</ChannelProvider>
	);
};

const ChannelSubscriptionInner = ({
	channelName,
	onMessage,
}: {
	channelName: string;
	onMessage: (message: any) => void;
}) => {
	useChannel(channelName, onMessage);
	return null;
};

// Types
/** A file waiting in the composer tray (register 62-63). */
interface PendingAttachment {
	id: string;
	file: File;
	previewUrl: string;
	kind: "image" | "video" | "audio";
	caption: string;
	width?: number;
	height?: number;
	thumbhash?: string;
	durationSec?: number;
	peaks?: number[];
}

/** The WhatsApp-six (register 134); the plus opens the full picker. */
const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

/** A plain fade, for scrims and washes. motion-presets has no opacity-only
 *  preset, so this one is composed from its own durations and curves. */
const fade = {
	initial: { opacity: 0 },
	animate: { opacity: 1, transition: { duration: DUR.base, ease: EASE } },
	exit: { opacity: 0, transition: { duration: DUR.fast, ease: EASE_IN } },
} as const;

const newKey = () =>
	typeof crypto !== "undefined" && "randomUUID" in crypto
		? crypto.randomUUID()
		: `ck-${Date.now()}-${Math.random().toString(36).slice(2)}`;

interface UserProfile {
	_id: string;
	firstName: string;
	lastName: string;
	username: string;
	avatar: string;
}

/** One line describing a quoted message, whatever kind it is. */
function quotedPreview(r: {
	content?: string;
	type?: string;
	durationSec?: number;
}): string {
	if (r.content?.trim()) return r.content.trim();
	switch (r.type) {
		case "image":
			return "Photo";
		case "video":
			return "Video";
		case "audio":
			return r.durationSec
				? `Voice note · ${Math.floor(r.durationSec / 60)}:${String(
						Math.floor(r.durationSec % 60),
					).padStart(2, "0")}`
				: "Voice note";
		case "payment":
			return "Payment";
		default:
			return "Message";
	}
}

interface Message {
	_id: string;
	conversationId: string;
	sender: UserProfile;
	content: string;
	// "call" is a finished call logged into the thread, not something typed.
	type: CachedMessage["type"];
	/** A shared account: the bubble is a card with a Message action. */
  contact?: {
    profile: string;
    name: string;
    username?: string;
    avatar?: string;
  };
	/** USD minor units, payment messages only. */
	amountMinor?: number;
	/** Voice-note length, so a quoted voice note can say how long it is. */
	durationSec?: number;
	mediaUrl?: string;
	/** Present when this message is a reply to a story. */
	storyRef?: { story: string; thumbnail: string; authorUsername: string };
	/**
	 * The message this one answers, populated one level deep by the gateway.
	 * A reply to a reply quotes only its immediate parent, so nothing nests.
	 */
	replyTo?: {
		_id: string;
		content: string;
		type: Message["type"];
		mediaUrl?: string;
		durationSec?: number;
		sender?: { username?: string; firstName?: string; lastName?: string };
	} | null;
	createdAt: string;
	/** Sender-generated dedup id; doubles as the STABLE list key across the
	 *  optimistic→server swap, so a confirmed send never remounts. */
	clientKey?: string;
	width?: number;
	height?: number;
	thumbhash?: string;
	peaks?: number[];
	/** Multi-image sends cluster under one groupKey (register 63). */
	groupKey?: string;
	/** Transient, sender's tab only: upload progress 0..1. */
	uploadPct?: number;
	/** Transient, sender's tab only: send failed, retry offered. */
	failed?: boolean;
	mentions?: string[];
	mentionAll?: boolean;
	removedBy?: string;
	removedAt?: string;
	editedAt?: string;
	expiresAt?: string;
	poll?: CachedMessage["poll"];
	groupInvite?: CachedMessage["groupInvite"];
	systemEvent?: CachedMessage["systemEvent"];
}

/**
 * "Today" / "Yesterday" / a date. Read months later, a bare "h:mm a" on every
 * bubble tells you the time of day and nothing about the day.
 */
/**
 * Links in messages are links. Full RichText (cashtags, mentions, hashtag
 * routing) belongs to posts; a DM needs exactly one thing — a pasted URL you
 * can tap — so this is a five-line split, not a dependency on the feed.
 */
const URL_RE = /(https?:\/\/[^\s<]+)/g;
function linkify(text: string) {
	return text.split(URL_RE).map((part, i) =>
		URL_RE.test(part) ? (
			<a
				// biome-ignore lint/suspicious/noArrayIndexKey: static split of one string
				key={i}
				href={part}
				target="_blank"
				rel="noopener noreferrer"
				className="break-all underline underline-offset-2 opacity-90 hover:opacity-100"
				onClick={(e) => e.stopPropagation()}
			>
				{part}
			</a>
		) : (
			part
		),
	);
}

function dayLabel(iso: string) {
	const d = new Date(iso);
	const today = new Date();
	const yday = new Date();
	yday.setDate(today.getDate() - 1);
	if (d.toDateString() === today.toDateString()) return "Today";
	if (d.toDateString() === yday.toDateString()) return "Yesterday";
  return format(
    d,
    d.getFullYear() === today.getFullYear() ? "MMM d" : "MMM d, yyyy",
  );
}

const displayNameOf = (u?: {
  firstName?: string;
  lastName?: string;
  username?: string;
}) =>
  [u?.firstName, u?.lastName].filter(Boolean).join(" ") ||
  u?.username ||
  "This account";

interface Conversation {
	_id: string;
	participants: UserProfile[];
	lastMessage?: Message;
	lastMessageAt: string;
	unreadCount: number;
	otherParticipant: UserProfile;
	/** Open messaging: a stranger's thread waits on the Requests shelf —
	 *  quiet, unbadged — until accepted (replying accepts). */
	isRequestForMe?: boolean;
	status?: "accepted" | "request";
	kind?: "dm" | "group";
	name?: string;
	avatar?: string;
	memberCount?: number;
	myRole?: "owner" | "admin" | "member";
	/** A group invite for me (audit G34): waits on the Requests shelf; the
	 *  thread is empty until I join. */
	isInvite?: boolean;
	invite?: {
		by?: string | { _id?: string; firstName?: string; lastName?: string; username?: string; avatar?: string };
		at?: string;
		expiresAt?: string;
	};
	/** Groups I run: people asking to join (audit G38). */
	requestCount?: number;
	description?: string;
	/** Pinned message ids (audit G88). */
	pins?: string[];
	/** A call in progress (audit G121). */
	call?: { startedBy: string; startedAt: string; video: boolean } | null;
	notifyLevel?: "all" | "mentions" | "none";
	disappearSec?: number;
	/** Vivid let into the group (owner 2026-10-16), with her id. */
	vivid?: { on: boolean; id: string | null };
	/** Group lock: only admins may post while true (register 99). */
	adminsOnly?: boolean;
	/** Member records with high-water read marks (gateway W1). */
	members?: {
		profile: string | { _id: string };
		readUpTo?: string;
		readUpToAt?: string;
		/** My chat theme for THIS thread, per mode (theme pack 2026-09-10). */
		theme?: ThemeByMode;
	}[];
}

export const MessageBox = ({
	initialConversationId,
	initialConversations = [],
}: {
	initialConversationId?: string;
	initialConversations?: Conversation[];
}) => {
	const t = useT();
	const { user } = useUser();
	const { getToken } = useAuth();
	const { isConnected } = useRealtime();
	const router = useRouter();

	const [myProfileId, setMyProfileId] = useState<string | null>(null);
	const conversationsRef = useRef<Conversation[]>([]);
	const [conversations, setConversations] =
		useState<Conversation[]>(initialConversations);
	conversationsRef.current = conversations;
	const [activeConversation, setActiveConversation] =
		useState<Conversation | null>(() => {
			if (initialConversationId && initialConversations.length > 0) {
				return (
					initialConversations.find((c) => c._id === initialConversationId) ||
					null
				);
			}
			return null;
		});
	/** Vivid's chat (plan P3, 2026-10-16): a pane of its own at
	 *  /messages/vivid, pinned first in the inbox. It is not a Conversation,
	 *  so none of the thread machinery runs for it. */
	const [vividOpen, setVividOpen] = useState(initialConversationId === "vivid");
	// The thread opens/closes with shallow pushStates, so browser
	// back/forward only change the address bar — this maps the URL back
	// onto thread state.
	useEffect(() => {
		const onPop = () => {
			const vivid = /\/messages\/vivid\/?$/.test(window.location.pathname);
			setVividOpen(vivid);
			if (vivid) {
				setActiveConversation(null);
				return;
			}
      const m = window.location.pathname.match(/\/messages\/([a-f0-9]{24})/i);
			if (!m) {
				setActiveConversation(null);
				return;
			}
			const conv = conversationsRef.current.find((c) => c._id === m[1]);
			if (conv) setActiveConversation(conv);
		};
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	}, []);
	/**
	 * Open and close a thread without a navigation (owner 2026-09-25: "the
	 * back opens the chat and the back in the chat opens the messages").
	 * The close used to PUSH an inbox entry, so history read inbox, chat,
	 * inbox: the inbox's own back arrow (a real back) landed on the chat,
	 * whose arrow pushed the inbox again, forever. The rule now: opening
	 * from the inbox pushes one entry marked `wsFromInbox`; switching from
	 * one chat to another REPLACES it (carrying the mark), so a back from
	 * any chat is the inbox; closing steps back when the mark is there and
	 * otherwise (a deep-linked chat) replaces the entry with the inbox.
	 * Nothing pushes an inbox entry.
	 */
	const inboxUrl = () =>
		window.location.pathname.replace(/\/messages(\/.*)?$/, "/messages");
	const openThreadShallow = (id: string) => {
		const url = `${inboxUrl()}/${id}`;
		const inChat = /\/messages\/([a-f0-9]{24}|vivid)/i.test(window.location.pathname);
		if (inChat) {
			const fromInbox = Boolean(window.history.state?.wsFromInbox);
			window.history.replaceState({ wsChat: id, wsFromInbox: fromInbox }, "", url);
		} else {
			window.history.pushState({ wsChat: id, wsFromInbox: true }, "", url);
		}
	};
	const closeThreadShallow = () => {
		setActiveConversation(null);
		setVividOpen(false);
		if (window.history.state?.wsFromInbox) window.history.back();
		else window.history.replaceState({}, "", inboxUrl());
	};
	/** Open Vivid's chat the way a thread opens: one inbox-marked entry. */
	const openVivid = () => {
		setActiveConversation(null);
		setVividOpen(true);
		const url = `${inboxUrl()}/vivid`;
		if (/\/messages\/([a-f0-9]{24}|vivid)/i.test(window.location.pathname)) {
			const fromInbox = Boolean(window.history.state?.wsFromInbox);
			window.history.replaceState({ wsChat: "vivid", wsFromInbox: fromInbox }, "", url);
		} else {
			window.history.pushState({ wsChat: "vivid", wsFromInbox: true }, "", url);
		}
	};
	// Opening any real chat closes Vivid's.
	useEffect(() => {
		if (activeConversation) setVividOpen(false);
	}, [activeConversation]);
	const [messageCache, setMessageCache] = useAtom(messageCacheAtom);
	const setUnreadMessages = useSetAtom(unreadMessagesCountAtom);
	const setActiveConversationId = useSetAtom(activeConversationIdAtom);
	// A story opened from a reply thumbnail. Fetched on click rather than
	// stored on the message: the ref outlives the story, so availability has
	// to be answered at tap time.
	const [storyEntry, setStoryEntry] = useState<RailEntry | null>(null);
	const { toast: appToast } = useToast();

	const openStoryRef = async (ref: {
		story: string;
		authorUsername: string;
	}) => {
		const res = await getUserStoriesAction(ref.authorUsername);
		const entry = res.entry;
		if (entry?.stories?.some((st: any) => String(st.id) === ref.story)) {
			setStoryEntry(entry);
		} else {
			appToast(t("story.expired"), { type: "error" });
		}
	};
	// Tell the global listener which thread is on screen, so it suppresses the
	// badge for this conversation only.
	useEffect(() => {
		setActiveConversationId(activeConversation?._id ?? null);
		return () => setActiveConversationId(null);
	}, [activeConversation?._id, setActiveConversationId]);

	const messages = activeConversation
		? messageCache[activeConversation._id] || []
		: [];
	// Virtuoso backwards-pagination plumbing (register items 24-25).
	const [pendingNew, setPendingNew] = useState(0);
	// The chat theme pack (owner 2026-09-10). Global (profile) + per-chat
	// (member record); per-chat wins; both per mode. Painted as CSS
	// variables on the thread pane, so a theme change re-paints without
	// re-rendering a single memoised bubble.
	const [globalTheme, setGlobalTheme] = useState<ThemeByMode>({});
	// `draft` is a theme derived from a picture (2026-09-25): the studio
	// opens on it instead of the chat's current theme, so the person sees
	// the derived colours on the stage before saving.
	const [themeSheet, setThemeSheet] = useState<
		null | "gallery" | { studio: ThemeScope; draft?: ChatTheme }
	>(null);
	const [themeSaving, setThemeSaving] = useState(false);
	const [sendPulse, setSendPulse] = useState(0);
	const hasMoreOlderRef = useRef(true);
	const loadingOlderRef = useRef(false);
	const atBottomRef = useRef(true);
	const lastMarkRef = useRef(0);
	const virtuosoRef = useRef<ThreadListHandle | null>(null);
	const composerRef = useRef<ComposerInputHandle | null>(null);
	const messageCacheRef = useRef(messageCache);
	messageCacheRef.current = messageCache;
	const myProfileIdRef = useRef<string | null>(null);
	const [messageInput, setMessageInput] = useState("");
	/** The message the composer is currently answering, if any. */
	const [replyTarget, setReplyTarget] = useState<Message | null>(null);
	// The hold/right-click menu on a bubble: Reply, Copy. Position is where
	// the finger or cursor was; closes on any tap elsewhere or Escape.
	const [pendingDeleteConv, setPendingDeleteConv] =
		useState<Conversation | null>(null);
	const [msgMenu, setMsgMenu] = useState<{
		x: number;
		y: number;
		message: Message;
		/** Sharp copy of the pressed bubble, painted above the scrim. */
		lift?: BubbleLift;
	} | null>(null);
	const msgMenuOpenedAt = useRef(0);
	const [menuPicker, setMenuPicker] = useState(false);
	const [groupSheetOpen, setGroupSheetOpen] = useState(false);
	const [showGroupCreate, setShowGroupCreate] = useState(false);
	/** The group whose join requests and invites are open in a sheet. */
	const [joinRequestsFor, setJoinRequestsFor] = useState<Conversation | null>(null);
	const [inviteBusy, setInviteBusy] = useState(false);
	// The two loaders are defined below; the request handlers above them
	// reach them through refs so a stale closure never runs an old loader.
	const fetchConversationsRef = useRef<(() => Promise<Conversation[] | undefined>) | null>(null);
	const fetchMessagesRef = useRef<((id: string) => Promise<void>) | null>(null);
	useEffect(() => {
		if (!msgMenu) setMenuPicker(false);
	}, [msgMenu]);

	useEffect(() => {
		if (!msgMenu) return;
		msgMenuOpenedAt.current = Date.now();
		// The finger lifting off a long-press fires a click ~instantly after
		// the menu opens — without this grace it closed itself before it was
		// ever seen.
		const close = () => {
			if (Date.now() - msgMenuOpenedAt.current < 350) return;
			setMsgMenu(null);
		};
		const key = (e: KeyboardEvent) => {
			if (e.key === "Escape") close();
		};
		window.addEventListener("click", close);
		window.addEventListener("keydown", key);
		return () => {
			window.removeEventListener("click", close);
			window.removeEventListener("keydown", key);
		};
	}, [msgMenu]);
	// Gestures live inside MessageBubble now (refs + direct style writes);
	// the parent no longer re-renders the thread per touchmove.
	/** Briefly highlighted after a jump, so the eye lands on the right bubble. */
	const [flashedId, setFlashedId] = useState<string | null>(null);
	const [pollOpen, setPollOpen] = useState(false);
	const [moreOpen, setMoreOpen] = useState(false);
	/** Bumped when the open room changes shape; the group sheet re-reads. */
	const [groupEpoch, setGroupEpoch] = useState(0);
	const [seenByFor, setSeenByFor] = useState<string | null>(null);
	const [searchOpen, setSearchOpen] = useState(false);
	const [editFor, setEditFor] = useState<{ id: string; content: string } | null>(null);

	/**
	 * Scroll to a quoted message and flash it.
	 *
	 * Only works for messages already rendered — the thread loads whole, so in
	 * practice that is all of them. A quote whose original is missing (deleted,
	 * or not yet loaded) simply does nothing rather than jumping somewhere
	 * arbitrary.
	 */
	// Escape backs out of a reply. Bound only while one is pending, so it never
	// competes with the modals and sheets that also listen for Escape.
	useEffect(() => {
		if (!replyTarget) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") setReplyTarget(null);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [replyTarget]);

  const jumpToMessage = useCallback((id: string) => {
			const conv = activeIdRef.current;
			const list = conv ? messageCacheRef.current[conv] || [] : [];
			if (!list.some((mm) => mm._id === id)) return;
			virtuosoRef.current?.scrollToMessage(id, "smooth");
			setFlashedId(id);
			setTimeout(() => setFlashedId((cur) => (cur === id ? null : cur)), 1200);
  }, []);
	const [searchQuery, setSearchQuery] = useState("");
	const [isLoadingConversations, setIsLoadingConversations] = useState(
		initialConversations.length === 0,
	);
	const [isLoadingMessages, setIsLoadingMessages] = useState(false);
	const [showAttachMenu, setShowAttachMenu] = useState(false);
	const [attachAnchor, setAttachAnchor] = useState<AttachAnchor | null>(null);
	// Who can appear in the inbox's online rail (owner 2026-09-15): your
	// Allies and the people you are Aligned to, not only those you have a
	// thread with. Fetched once per session; presence does the rest.
	const [people, setPeople] = useState<ConversationRowUser[] | null>(null);
	useEffect(() => {
		if (!myProfileId || people !== null) return;
		let gone = false;
		void Promise.all([
			getFollowersAction(myProfileId),
			getFollowingAction(myProfileId),
		]).then(([a, b]: any[]) => {
			if (gone) return;
			const seen = new Map<string, ConversationRowUser>();
			for (const list of [a?.data, b?.data]) {
				if (!Array.isArray(list)) continue;
        for (const u of list)
          if (u?._id && !seen.has(u._id)) seen.set(u._id, u);
			}
			setPeople([...seen.values()]);
		});
		return () => {
			gone = true;
		};
	}, [myProfileId, people]);
	const [contactPickerOpen, setContactPickerOpen] = useState(false);
	const audioInputRef = useRef<HTMLInputElement>(null);
	const [showEmojiPicker, setShowEmojiPicker] = useState(false);
	const [showGifPicker, setShowGifPicker] = useState(false);
	const [showSendMoney, setShowSendMoney] = useState(false);
	// "Review in Send" from Vivid (a send-preview card): this thread's Send
	// sheet opens filled in. The member checks and confirms there; nothing
	// is ever sent for them.
	const [vividPay, setVividPay] = useAtom(vividPayDraftAtom);
	const [sendPrefill, setSendPrefill] = useState<{ amountMinor: number; note: string } | null>(null);
	useEffect(() => {
		if (!vividPay || activeConversation?._id !== vividPay.conversationId) return;
		setSendPrefill({ amountMinor: vividPay.amountMinor, note: vividPay.note });
		setShowSendMoney(true);
		setVividPay(null);
	}, [vividPay, activeConversation?._id, setVividPay]);
	// Picker follows the app theme instead of hardcoding dark.
	const { resolvedTheme } = useTheme();
	const { prefs, setPrefs } = usePreferences();
	const themeMode = resolvedTheme === "light" ? "light" : "dark";
	const myMemberTheme = useMemo(() => {
		const mine = activeConversation?.members?.find((mm) => {
			const pid = typeof mm.profile === "string" ? mm.profile : mm.profile?._id;
			return String(pid) === String(myProfileId);
		});
		return mine?.theme;
	}, [activeConversation, myProfileId]);
	const chatTheme = useMemo(
		() => resolveTheme(myMemberTheme, globalTheme, themeMode),
		[myMemberTheme, globalTheme, themeMode],
	);
	const hasPicture = chatTheme.wallpaper.type !== "flat";
	// The inbox wears the PROFILE-wide theme, never one chat's: a per-chat
	// picture belongs to that chat. Flat by default, so the section stays
	// the app's own colour until someone chooses otherwise.
	const sectionTheme = useMemo(
		() => resolveTheme(undefined, globalTheme, themeMode),
		[globalTheme, themeMode],
	);
	const sectionHasPicture = sectionTheme.wallpaper.type !== "flat";
	useEffect(() => {
		let gone = false;
		void fetchGlobalTheme(getToken)
			.then((t) => {
				if (!gone) setGlobalTheme(t);
			})
			.catch(() => {});
		return () => {
			gone = true;
		};
	}, [getToken]);
	/** Save to this chat or everywhere; null = back to the house default. */
	const applyTheme = async (theme: ChatTheme | null, scope: ThemeScope) => {
		setThemeSaving(true);
		try {
			if (scope === "all") {
				setGlobalTheme(await saveGlobalTheme(getToken, themeMode, theme));
			} else if (activeConversation) {
				const convId = activeConversation._id;
				const next = await saveChatTheme(getToken, convId, themeMode, theme);
				const patchMembers = (c: Conversation): Conversation =>
					c._id !== convId
						? c
						: {
								...c,
								members: (c.members ?? []).map((mm) => {
									const pid =
                    typeof mm.profile === "string"
                      ? mm.profile
                      : mm.profile?._id;
									return String(pid) === String(myProfileId)
										? { ...mm, theme: next }
										: mm;
								}),
							};
				setConversations((prev) => prev.map(patchMembers));
				setActiveConversation((prev) => (prev ? patchMembers(prev) : prev));
			}
			setThemeSheet(null);
		} catch {
			toast.error("Couldn't save the theme");
		} finally {
			setThemeSaving(false);
		}
	};
  const [showNewConversationModal, setShowNewConversationModal] =
    useState(false);
	// The header count is the sum of the rows, derived — never its own state.
	// A second copy of a number that is already on screen is a number that
	// will disagree with it.
	// Global presence first, thread presence second. The per-conversation set
	// only contains people who have THIS thread open, so on its own it read
	// "offline" for someone plainly using the app in another tab.
	const onlineIds = useAtomValue(onlineIdsAtom);
	// The PROFILE avatar, not Clerk's: they can differ, and every other
	// surface renders the profile one — an optimistic bubble that wears a
	// different face than your posts reads as someone else talking.
	const me = useAtomValue(userAtom);

	// ── The device vault (owner 2026-09-17): recent threads persist,
	// encrypted, so a reload or a relaunch paints chats at once instead of a
	// skeleton. See src/lib/chat-vault.ts for what it does and does not
	// protect. Hydration is absent-only (anything already in memory is
	// fresher) and the open path still revalidates from the network. ──
	const vaultLoadRef = useRef<Promise<Record<string, Message[]>> | null>(null);
	const vaultProfileRef = useRef<string | null>(null);
	useEffect(() => {
		const profileId = me?._id;
		if (!profileId || conversations.length === 0) return;
		if (vaultProfileRef.current === profileId) return;
		vaultProfileRef.current = profileId;
		const keep = new Set(conversations.map((c) => c._id));
		const load = loadThreads<Message>(profileId, keep);
		vaultLoadRef.current = load;
		void load.then(async (saved) => {
			if (Object.keys(saved).length) {
				setMessageCache((prev) => {
					let next = prev;
					for (const [id, rows] of Object.entries(saved)) {
						if (prev[id]?.length || !rows?.length) continue;
						if (next === prev) next = { ...prev };
						next[id] = rows;
					}
					return next;
				});
			}
			// Warm the top of the inbox on every start, not only when the list
			// was fetched in the browser: the server-rendered inbox (the normal
			// load) skipped it, so after a reload every thread but the ones
			// already opened loaded on tap. Saved threads are revalidated,
			// missing ones filled; one quiet request each, merged, never a
			// loading state.
			try {
				const token = await getToken();
				if (!token) return;
				await Promise.all(
					conversations.slice(0, 8).map(async (c) => {
						try {
							const r = await axios.get(
								`${API_URL}/api/messages/${c._id}?limit=50`,
								{ headers: { Authorization: `Bearer ${token}` } },
							);
							setMessageCache((prev) => ({
								...prev,
								[c._id]: prev[c._id]?.length
									? mergeMessages(prev[c._id], r.data)
									: r.data,
							}));
						} catch {
							/* a cold thread just loads on open */
						}
					}),
				);
			} catch {
				/* no token: the open path handles it */
			}
		});
	}, [me?._id, conversations.length > 0]);

	// Save threads whose messages changed, a moment after they settle.
	const vaultSavedRef = useRef<Record<string, Message[]>>({});
	useEffect(() => {
		const profileId = me?._id;
		if (!profileId || vaultProfileRef.current !== profileId) return;
		const id = window.setTimeout(() => {
			const saved = vaultSavedRef.current;
			let budget = 10;
			for (const [convId, rows] of Object.entries(messageCache)) {
				if (budget <= 0) break;
				if (!rows?.length || saved[convId] === rows) continue;
				saved[convId] = rows;
				budget--;
				void saveThread(profileId, convId, rows);
			}
		}, 1500);
		return () => window.clearTimeout(id);
	}, [messageCache, me?._id]);
	// Requests are OUT of the number on the nav — quiet by design. Their
	// shelf carries its own count instead.
	// Three shelves: the inbox, strangers' openers, and what I put away.
	// Archived wins over both — a thread I filed is not in my inbox, and a
	// request I filed is not on the Requests shelf either.
	const inboxConversations = conversations.filter(
		(c) => !c.isRequestForMe && !(c as any).archived,
	);
	const requestConversations = conversations.filter(
		(c) => c.isRequestForMe && !(c as any).archived,
	);
  const archivedConversations = conversations.filter(
    (c) => (c as any).archived,
  );
	const [inboxTab, setInboxTab] = useState<"primary" | "requests" | "archived">(
		"primary",
	);
	/** The scope of the list, offered under the search field at the moment
	 *  someone is narrowing something (owner 2026-09-20, directions D + A).
	 *  It is not a shelf: it narrows whichever shelf is open. */
	const [kindFilter, setKindFilter] = useState<
		"all" | "people" | "groups" | "unread"
	>("all");
	const [searchFocused, setSearchFocused] = useState(false);
	// The row stays while a scope is live, or a filter would go on working
	// after the control that set it had folded away.
	const scopeOpen =
		searchFocused || searchQuery.trim().length > 0 || kindFilter !== "all";
	const [fabOpen, setFabOpen] = useState(false);
	// The phone bar's "All ▾" menu (owner 2026-12-05).
	const [scopeMenuOpen, setScopeMenuOpen] = useState(false);
	// The phone compose menu folds away on Escape like every other menu.
	useEffect(() => {
		if (!fabOpen) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") setFabOpen(false);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [fabOpen]);
	const [msgSettingsOpen, setMsgSettingsOpen] = useState(false);
	/** The thread is resting on its newest message (drives the phone switcher). */
	const [threadAtBottom, setThreadAtBottom] = useState(true);
	const showRequests = inboxTab === "requests";
	const shelfConversations =
		inboxTab === "requests"
			? requestConversations
			: inboxTab === "archived"
				? archivedConversations
				: inboxConversations;
	const listConversations =
		kindFilter === "all"
			? shelfConversations
			: shelfConversations.filter((c) =>
					kindFilter === "unread"
						? c.unreadCount > 0
						: kindFilter === "groups"
							? c.kind === "group"
							: c.kind !== "group",
				);
	/** The first two names waiting in Requests, for the row that announces it. */
	const requestNames = requestConversations
		.slice(0, 2)
		.map((c) => conversationIdentity(c as never).title)
		.join(", ");
	/** Groups I run with people asking to join (audit G38, G173). */
	const askingGroups = conversations.filter(
		(c) => c.kind === "group" && !c.isRequestForMe && !(c as any).archived && (c.requestCount ?? 0) > 0,
	);
	const askingTotal = askingGroups.reduce((n, c) => n + (c.requestCount ?? 0), 0);

	/** Put a thread away, or take it back. Optimistic; the gateway keeps the
	 *  flag per member, so it never touches the other person's inbox. */
	const setArchived = async (convId: string, archived: boolean) => {
		setConversations((prev) =>
			prev.map((c) => (c._id === convId ? ({ ...c, archived } as any) : c)),
		);
		const res = await patchJsonDirect(
			`/api/messages/conversations/${convId}/archive`,
			{ archived },
		);
		if (!res.success) {
			setConversations((prev) =>
				prev.map((c) =>
					c._id === convId ? ({ ...c, archived: !archived } as any) : c,
				),
			);
			toast.error(res.message || "Couldn't update that chat");
		}
	};
	const totalUnread = inboxConversations.reduce(
		(n, c) => n + (c.unreadCount || 0),
		0,
	);

	const unsendMessage = useCallback(
		async (message: Message) => {
			// Optimistic: the bubble goes now; a failure puts it back.
			const convoId = activeIdRef.current;
			if (!convoId) return;
			setMessageCache((prev) => ({
				...prev,
        [convoId]: (prev[convoId] ?? []).filter((m) => m._id !== message._id),
			}));
			try {
				const token = await getToken();
				const r = await fetch(
					`${API_URL}/api/messages/message/${message._id}`,
					{
						method: "DELETE",
						headers: { Authorization: `Bearer ${token}` },
					},
				);
				if (!r.ok) throw new Error(String(r.status));
			} catch {
				setMessageCache((prev) => ({
					...prev,
					[convoId]: [...(prev[convoId] ?? []), message].sort(
						(a, b) =>
              new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
					),
				}));
				toast.error("Couldn't unsend that message");
			}
		},
		[getToken, setMessageCache],
	);

	const acceptRequest = useCallback(
		async (conversationId: string) => {
			try {
				const token = await getToken();
				setInviteBusy(true);
				const r = await fetch(
					`${API_URL}/api/messages/conversations/${conversationId}/accept`,
					{
						method: "POST",
						headers: { Authorization: `Bearer ${token}` },
					},
				);
				const body = await r.json().catch(() => null);
				if (!r.ok) {
					toast.error(body?.message || "Couldn't accept that");
					return;
				}
				if (body?.joined) {
					// A group invite (audit G34): the row is a real group now.
					// Refetch, then open it properly so the history and the
					// composer arrive together.
					const rows = await fetchConversationsRef.current?.();
					const fresh = rows?.find((c) => c._id === conversationId);
					if (fresh) {
						setActiveConversation(fresh);
						void fetchMessagesRef.current?.(conversationId);
					}
					return;
				}
				setConversations((prev) =>
					prev.map((c) =>
						c._id === conversationId
							? { ...c, isRequestForMe: false, status: "accepted" }
							: c,
					),
				);
				setActiveConversation((prev) =>
					prev && prev._id === conversationId
						? { ...prev, isRequestForMe: false, status: "accepted" }
						: prev,
				);
			} catch {
				toast.error("Couldn't accept the request");
			} finally {
				setInviteBusy(false);
			}
		},
		[getToken],
	);

	const declineRequest = useCallback(
		async (conversationId: string) => {
			try {
				const token = await getToken();
				const res = await fetch(
					`${API_URL}/api/messages/conversations/${conversationId}`,
					{
						method: "DELETE",
						headers: { Authorization: `Bearer ${token}` },
					},
				);
				if (!res.ok) {
					// The gateway said no (e.g. a non-owner deleting a group).
					// Mutating local state anyway made rows vanish and then
					// resurrect on the next fetch (audit finding 4).
					const body = await res.json().catch(() => null);
          toast.error(body?.message || "Couldn't remove the conversation");
					return;
				}
				setConversations((prev) =>
					prev.filter((c) => c._id !== conversationId),
				);
				setActiveConversation((prev) =>
					prev?._id === conversationId ? null : prev,
				);
			} catch {
				toast.error("Couldn't remove the conversation");
			}
		},
		[getToken],
	);

	/** Leave a group from the list swipe — self-remove, then purge. */
	const leaveGroupFromList = useCallback(
		async (conversationId: string) => {
			const meId = myProfileIdRef.current;
			if (!meId) return;
			try {
				const token = await getToken();
				const res = await fetch(
					`${API_URL}/api/messages/groups/${conversationId}/members/${meId}`,
					{
						method: "DELETE",
						headers: { Authorization: `Bearer ${token}` },
					},
				);
				if (!res.ok) {
					const body = await res.json().catch(() => null);
					toast.error(body?.message || "Couldn't leave the group");
					return;
				}
				setConversations((prev) =>
					prev.filter((c) => c._id !== conversationId),
				);
				setMessageCache((prev) => {
					const { [conversationId]: _gone, ...rest } = prev;
					return rest;
				});
				setActiveConversation((prev) =>
					prev?._id === conversationId ? null : prev,
				);
			} catch {
				toast.error("Couldn't leave the group");
			}
		},
		[getToken],
	);

	const messagesEndRef = useRef<HTMLDivElement>(null);
	const activeIdRef = useRef<string | null>(null);
	/** True once any thread has been opened this mount (see fetchConversations). */
	const openedOnceRef = useRef(false);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const searchInputRef = useRef<HTMLInputElement>(null);
	// ── The composer tray: up to 8 files queued before a send ──
	const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
	const [selectedAttId, setSelectedAttId] = useState<string | null>(null);
	const [editingAttId, setEditingAttId] = useState<string | null>(null);
	// HD chip (register 66): a lighter compression cap, never the original.
	const [hdSend, setHdSend] = useState(false);
	const hdRef = useRef(false);
	const [dragOver, setDragOver] = useState(false);
	// Voice recorder overlay; the start descriptor carries the hold gesture.
	// Unread count at the moment the thread opened — the divider anchors to
	// it; the list's own count is zeroed by mark-read a beat later.
	// biome-ignore lint/correctness/useExhaustiveDependencies: captured per open
	const unreadAtOpen = useMemo(
		() => activeConversation?.unreadCount ?? 0,
		[activeConversation?._id],
	);
	const [recording, setRecording] = useState<RecorderStart | null>(null);
	// The send flight (owner pick): the composer's text lifts out of the
	// field, becomes a bubble and lands at the bottom of the thread.
	const [flight, setFlight] = useState<{
		key: string;
		text: string;
		from: { left: number; top: number; width: number; height: number };
		to: { left: number; top: number; width: number };
	} | null>(null);
	const threadPaneRef = useRef<HTMLDivElement | null>(null);
	// On a phone the thread is a screen pushed over the inbox, so it
	// enters from the right and leaves the same way, like a native push
	// (owner 2026-09-16). From md up both panes are on screen and nothing
	// slides. matchMedia, not a CSS breakpoint, because framer writes the
	// transform inline and a media query cannot cancel it. MotionConfig
	// drops the transform under reduce-motion, so it becomes a cut.
	const [phone, setPhone] = useState(false);
	useEffect(() => {
		const mq = window.matchMedia("(max-width: 767px)");
		const sync = () => setPhone(mq.matches);
		sync();
		mq.addEventListener("change", sync);
		return () => mq.removeEventListener("change", sync);
	}, []);
	const threadSlide = phone
		? {
				initial: { x: "100%" },
				animate: { x: 0 },
				exit: { x: "100%" },
				transition: { duration: 0.32, ease: [0.2, 0, 0, 1] as const },
			}
		: {};
	// The phone's status bar wears the open chat's top bar (owner
	// 2026-09-25): the bar fills the top edge there, and a black strip over
	// a coloured bar reads as a seam. ThemeColorSync writes it to the
	// theme-color meta; null hands the bar back to the page colour.
	const setBrowserChrome = useSetAtom(browserChromeAtom);
	const activeId = activeConversation?._id;
	useEffect(() => {
		if (!phone || !activeId) {
			setBrowserChrome(null);
			return;
		}
		const vars = themeVars(chatTheme, themeMode) as Record<string, string>;
		setBrowserChrome(resolveCssColor(vars["--chat-chrome-solid"] ?? ""));
		return () => setBrowserChrome(null);
	}, [phone, activeId, chatTheme, themeMode, setBrowserChrome]);
	// Failed TEXT sends keep their bubble (owner pick); this remembers what
	// to resend when the red mark is tapped.
	const textRetryRef = useRef(
    new Map<
      string,
      { text: string; convId: string; replyTo: Message | null }
    >(),
	);
	// Empty inbox = people you follow, one tap from a first message (owner
	// pick: "suggested people" instead of a lone empty note).
	const [suggested, setSuggested] = useState<any[] | null>(null);
	const [startingWith, setStartingWith] = useState<string | null>(null);
	// In-flight upload handles + everything needed to retry a failed send.
	const uploadAbortRef = useRef(new Map<string, AbortController>());
	const retryRef = useRef(
		new Map<
			string,
			{
				att: PendingAttachment;
				caption: string;
				convId: string;
				groupKey?: string;
				replyToId?: string;
				key?: string;
			}
		>(),
	);
	// Mini player (register 88): what the voice store says is playing.
	const [voiceBar, setVoiceBar] = useState<VoicePlaybackState | null>(null);

	const [isMediaModalOpen, setIsMediaModalOpen] = useState(false);
	const [currentMediaIndex, setCurrentMediaIndex] = useState(0);

	const allMedia = messages
		.filter((m) => m.type === "image" || m.type === "video")
		.map((m) => ({
			url: m.mediaUrl || "",
			type: m.type as "image" | "video",
			id: m._id,
		}));

	const handleMediaClick = (messageId: string) => {
		const index = allMedia.findIndex((m) => m.id === messageId);
		if (index !== -1) {
			setCurrentMediaIndex(index);
			setIsMediaModalOpen(true);
		}
	};

	useEffect(() => {
		try {
			const hd = localStorage.getItem("ws-dm-hd") === "1";
			setHdSend(hd);
			hdRef.current = hd;
		} catch {
			/* storage unavailable */
		}
	}, []);

	const toggleHd = () => {
		setHdSend((v) => {
			hdRef.current = !v;
			try {
				localStorage.setItem("ws-dm-hd", !v ? "1" : "0");
			} catch {}
			return !v;
		});
	};

	// The playback store publishes per frame while a note plays. The mini
	// player's bar is painted straight from that, by ref, with the fraction
	// the bubble's own track painted, so the two heads move as one and
	// smoothly (owner 2026-09-17: it stepped twice a second, measured
	// against a different length). React state only changes on id/playing
	// edges and when the whole second on the clock changes.
	const voiceBarFillRef = useRef<HTMLSpanElement | null>(null);
	useEffect(
		() =>
			subscribeVoicePlayback((st) => {
				const fill = voiceBarFillRef.current;
        if (fill)
          fill.style.transform = `scaleX(${Math.min(1, Math.max(0, st.frac))})`;
				setVoiceBar((prev) =>
					prev?.id !== st.id ||
					prev?.playing !== st.playing ||
					Math.floor(prev?.time ?? -1) !== Math.floor(st.time)
						? { ...st }
						: prev,
				);
			}),
		[],
	);

	// ── The upload pipeline (registers 20, 68, 69, 93): every media send —
	// image, clip, voice note — is one machine: optimistic bubble with a
	// progress ring, retry that keeps the bubble, cancel that removes it. ──

	/** Merge fields into the cached message carrying this clientKey. */
	const patchByClientKey = (
		convId: string,
		clientKey: string,
		fields: Partial<Message>,
	) => {
		setMessageCache((prev) => ({
			...prev,
			[convId]: (prev[convId] || []).map((m) =>
				m.clientKey === clientKey ? { ...m, ...fields } : m,
			),
		}));
	};

	const removeByClientKey = (convId: string, clientKey: string) => {
		setMessageCache((prev) => ({
			...prev,
      [convId]: (prev[convId] || []).filter((m) => m.clientKey !== clientKey),
		}));
	};

	/** Optimistic bubble + retry registration; upload runs separately. */
	const queueAttachment = (
		att: PendingAttachment,
		caption: string,
		convId: string,
		groupKey?: string,
		replyToMsg?: Message | null,
	) => {
		const clientKey = att.id;
		const optimistic: Message = {
			_id: `temp-${clientKey}`,
			clientKey,
			conversationId: convId,
			sender: {
				_id: myProfileId ?? "",
				firstName: user?.firstName || "",
				lastName: user?.lastName || "",
				username: user?.username || "",
				avatar: me?.avatar || user?.imageUrl || "",
			},
			content: caption,
			type: att.kind,
			mediaUrl: att.previewUrl,
			width: att.width,
			height: att.height,
			thumbhash: att.thumbhash,
			durationSec: att.durationSec,
			peaks: att.peaks,
			groupKey,
			uploadPct: 0,
			replyTo: replyToMsg
				? {
						_id: replyToMsg._id,
						content: replyToMsg.content,
						type: replyToMsg.type,
						mediaUrl: replyToMsg.mediaUrl,
						durationSec: replyToMsg.durationSec,
						sender: replyToMsg.sender,
					}
				: null,
			createdAt: new Date().toISOString(),
		};
		setMessageCache((prev) => ({
			...prev,
			[convId]: [...(prev[convId] || []), optimistic],
		}));
		retryRef.current.set(clientKey, {
			att,
			caption,
			convId,
			groupKey,
			replyToId: replyToMsg?._id,
		});
	};

	const runAttachmentUpload = async (clientKey: string): Promise<boolean> => {
		const job = retryRef.current.get(clientKey);
		if (!job) return false;
		patchByClientKey(job.convId, clientKey, {
			failed: undefined,
			uploadPct: job.key ? 1 : 0,
		});
		if (!job.key) {
			let file = job.att.file;
			if (job.att.kind === "image") {
				file = await compressImage(
					file,
					hdRef.current
						? {
								maxEdge: 4096,
								quality: 0.9,
								skipUnderBytes: 1024 * 1024,
							}
						: undefined,
				);
			}
			const fd = new FormData();
			fd.append("file", file, file.name || "attachment");
			fd.append("conversationId", job.convId);
			const ctl = new AbortController();
			uploadAbortRef.current.set(clientKey, ctl);
			let lastPct = 0;
			const up = await sendFormProgress("/api/messages/upload", fd, {
				onProgress: (pct) => {
					// ~16 cache writes per upload, not one per network event.
					if (pct - lastPct >= 0.06 || pct >= 1) {
						lastPct = pct;
						patchByClientKey(job.convId, clientKey, {
							uploadPct: pct,
						});
					}
				},
				signal: ctl.signal,
			});
			uploadAbortRef.current.delete(clientKey);
			if (!up.success) {
				if (up.aborted) {
					removeByClientKey(job.convId, clientKey);
					retryRef.current.delete(clientKey);
					return false;
				}
				patchByClientKey(job.convId, clientKey, {
					failed: true,
					uploadPct: undefined,
				});
				return false;
			}
			job.key = up.data.key ?? up.data.url;
		}
		// The write itself rides direct JSON — a media send mid-deploy must
		// not die with a server-action id.
		const res = await postJsonDirect("/api/messages", {
			conversationId: job.convId,
			content: job.caption,
			type: job.att.kind,
			mediaUrl: job.key,
			clientKey,
			replyTo: job.replyToId,
			width: job.att.width,
			height: job.att.height,
			thumbhash: job.att.thumbhash,
			durationSec: job.att.durationSec,
			peaks: job.att.peaks,
			groupKey: job.groupKey,
		});
		if (!res.success) {
			patchByClientKey(job.convId, clientKey, {
				failed: true,
				uploadPct: undefined,
			});
			toast.error(res.message || "Failed to send");
			return false;
		}
		const server = res.data as Message;
		setMessageCache((prev) => ({
			...prev,
			[job.convId]: (prev[job.convId] || []).map((m) => {
				if (m.clientKey !== clientKey) return m;
				// Keep the LOCAL preview when the server echoes a bare key:
				// the blob in memory beats a not-yet-signed R2 key, and the
				// next fetch swaps in a presigned URL anyway.
				const mediaUrl = server.mediaUrl?.includes("://")
					? server.mediaUrl
					: m.mediaUrl;
				return {
					...server,
					clientKey,
					mediaUrl,
					uploadPct: undefined,
					failed: undefined,
				};
			}),
		}));
		retryRef.current.delete(clientKey);
		setSendPulse((n) => n + 1);
		return true;
	};

	const retryUpload = useCallback((clientKey: string) => {
		const t = textRetryRef.current.get(clientKey);
		if (t) {
			textRetryRef.current.delete(clientKey);
			removeByClientKey(t.convId, clientKey);
			void sendText(t.text, t.convId, t.replyTo);
			return;
		}
		void runAttachmentUpload(clientKey);
		// biome-ignore lint/correctness/useExhaustiveDependencies: refs + setters only
	}, []);

	const cancelUpload = useCallback((clientKey: string) => {
		const ctl = uploadAbortRef.current.get(clientKey);
		if (ctl) {
			ctl.abort();
			return;
		}
		const job = retryRef.current.get(clientKey);
		if (job) {
			removeByClientKey(job.convId, clientKey);
			retryRef.current.delete(clientKey);
		}
		// biome-ignore lint/correctness/useExhaustiveDependencies: refs + setters only
	}, []);

	/** Voice notes ride the same machinery as any attachment (register 93). */
	const sendVoiceNote = async (blob: Blob, meta: VoiceMeta) => {
		if (!activeConversation || !myProfileId) return;
		const convId = activeConversation._id;
		const ext = meta.mime.includes("mp4") ? "m4a" : "webm";
		const att: PendingAttachment = {
			id: newKey(),
			file: new File([blob], `voice-note.${ext}`, { type: meta.mime }),
			previewUrl: URL.createObjectURL(blob),
			kind: "audio",
			caption: "",
			durationSec: meta.durationSec,
			peaks: meta.peaks,
		};
		queueAttachment(att, "", convId);
		setPendingNew(0);
		scrollToBottom();
		await runAttachmentUpload(att.id);
	};

	/** An audio FILE (a song, a recording from elsewhere) rides the voice
	 *  note pipeline: same type, no peaks, so the receiver decodes its own
	 *  waveform the way legacy notes do. */
	const sendAudioFile = async (file: File) => {
		if (!activeConversation || !myProfileId) return;
		const convId = activeConversation._id;
		const att: PendingAttachment = {
			id: newKey(),
			file,
			previewUrl: URL.createObjectURL(file),
			kind: "audio",
			caption: "",
		};
		queueAttachment(att, "", convId);
		setPendingNew(0);
		scrollToBottom();
		await runAttachmentUpload(att.id);
	};

	/** Share an account as a card (owner 2026-09-15, "like WhatsApp does it").
	 *  Optimistic like every other send; the gateway looks the profile up and
	 *  writes the card from the record, never from what we post. */
	const sendContact = async (u: PickedUser) => {
		if (!activeConversation || !myProfileId) return;
		const convId = activeConversation._id;
		const clientKey = newKey();
    const name =
      [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || "";
		setMessageCache((prev) => ({
			...prev,
			[convId]: [
				...(prev[convId] || []),
				{
					_id: `temp-${clientKey}`,
					clientKey,
					conversationId: convId,
					sender: {
						_id: myProfileId,
						firstName: user?.firstName || "",
						lastName: user?.lastName || "",
						username: user?.username || "",
						avatar: me?.avatar || user?.imageUrl || "",
					},
					content: "",
					type: "contact" as const,
          contact: {
            profile: u._id,
            name,
            username: u.username,
            avatar: u.avatar,
          },
					createdAt: new Date().toISOString(),
				} as Message,
			],
		}));
		setPendingNew(0);
		scrollToBottom();
		const res = await postJsonDirect("/api/messages", {
			conversationId: convId,
			content: "",
			type: "contact",
			contact: { profile: u._id },
			clientKey,
		});
		if (!res.success) {
			toast.error(res.message || "Couldn't share the contact");
			removeByClientKey(convId, clientKey);
			return;
		}
		const server = res.data as Message;
		setMessageCache((prev) => ({
			...prev,
			[convId]: (prev[convId] || []).map((m) =>
				m.clientKey === clientKey ? { ...server, clientKey } : m,
			),
		}));
		setSendPulse((n) => n + 1);
	};

	/** The Message action on a shared card: open (or start) the thread. */
	const openPerson = async (profileId: string) => {
		const r: any = await startConversationAction(profileId);
		const id = r?.data?._id ?? r?.data?.conversation?._id;
		if (r?.success && id) {
			router.push(`/messages/${id}`);
			router.refresh();
		} else {
			toast.error(r?.message || "Couldn't open that chat");
		}
	};

	/** The + opens the attach sheet, anchored to the button on a desktop. */
	const openAttach = () => {
		const btn =
			(threadPaneRef.current ?? document).querySelector<HTMLButtonElement>(
				'button[aria-label="Attach a file"]',
      ) ??
      document.querySelector<HTMLButtonElement>(
        'button[aria-label="Attach a file"]',
      );
		const r = btn?.getBoundingClientRect();
		setAttachAnchor(r ? { left: r.left, top: r.top } : null);
		setShowAttachMenu(true);
	};

	/** Android Chrome's contact picker; the row only renders where it exists. */
	const sendPhoneContact = async () => {
		try {
      const picked = await (navigator as any).contacts.select(["name", "tel"], {
        multiple: false,
      });
			const c = picked?.[0];
			if (!c) return;
			const name = Array.isArray(c.name) ? c.name[0] : c.name;
			const tel = Array.isArray(c.tel) ? c.tel[0] : c.tel;
			const text = [name, tel].filter(Boolean).join(" · ");
			if (text) void sendMessage(text);
		} catch {
			/* dismissed */
		}
	};

	/**
	 * GIFs re-host to R2 on send (register 71): a third-party CDN URL in a
	 * thread leaks every reader's IP to GIPHY and dies whenever they prune.
	 * The optimistic bubble paints from the CDN instantly; the stored copy
	 * is ours. If the fetch fails the hotlink still sends — a GIF that
	 * works today beats a principled empty bubble.
	 */
	const sendGif = async (url: string) => {
		if (!activeConversation || !myProfileId) return;
		const convId = activeConversation._id;
		const clientKey = newKey();
		setMessageCache((prev) => ({
			...prev,
			[convId]: [
				...(prev[convId] || []),
				{
					_id: `temp-${clientKey}`,
					clientKey,
					conversationId: convId,
					sender: {
						_id: myProfileId,
						firstName: user?.firstName || "",
						lastName: user?.lastName || "",
						username: user?.username || "",
						avatar: me?.avatar || user?.imageUrl || "",
					},
					content: "",
					type: "image" as const,
					mediaUrl: url,
					uploadPct: 0,
					createdAt: new Date().toISOString(),
				},
			],
		}));
		setPendingNew(0);
		scrollToBottom();
		let mediaUrl = url;
		try {
			const r = await fetch(url);
			if (r.ok) {
				const blob = await r.blob();
				if (blob.size > 0 && blob.size <= 15 * 1024 * 1024) {
					const fd = new FormData();
					fd.append(
						"file",
						new File([blob], "gif.gif", {
							type: blob.type || "image/gif",
						}),
					);
					fd.append("conversationId", convId);
          const up = await sendFormProgress("/api/messages/upload", fd, {
							onProgress: (pct) =>
								patchByClientKey(convId, clientKey, {
									uploadPct: pct,
								}),
          });
					if (up.success) mediaUrl = up.data.key ?? up.data.url;
				}
			}
		} catch {
			/* hotlink fallback */
		}
		const res = await postJsonDirect("/api/messages", {
			conversationId: convId,
			content: "",
			type: "image",
			mediaUrl,
			clientKey,
		});
		if (!res.success) {
			toast.error(res.message || "Failed to send GIF");
			removeByClientKey(convId, clientKey);
			return;
		}
		const server = res.data as Message;
		setMessageCache((prev) => ({
			...prev,
			[convId]: (prev[convId] || []).map((m) =>
				m.clientKey === clientKey
					? {
							...server,
							clientKey,
							// The CDN copy is already painted; keep it until a
							// fetch delivers the presigned R2 read.
							mediaUrl: server.mediaUrl?.includes("://")
								? server.mediaUrl
								: url,
							uploadPct: undefined,
						}
					: m,
			),
		}));
		setSendPulse((n) => n + 1);
	};

	// Sync ref with state so real-time listener stays updated
	useEffect(() => {
		activeIdRef.current = activeConversation?._id || null;
		if (activeConversation?._id) openedOnceRef.current = true;
		if (activeConversation?._id) {
			markAsRead(activeConversation._id);
			chatRef.current.notifyRead();
		}
	}, [activeConversation]);

	/**
	 * Files enter the tray from the picker, paste, or drag-drop (register
	 * 75) — one intake, up to 8 (register 63). Geometry and thumbhash are
	 * probed in the background so a queued file is ready by send time.
	 */
	const addFiles = useCallback(
		(incoming: File[]) => {
      const media = incoming.filter((f) => /^(image|video)\//.test(f.type));
			if (media.length === 0) return;
			const room = 8 - attachments.length;
      if (media.length > room) toast.error("Up to 8 attachments per send");
			const accepted = media.slice(0, Math.max(0, room));
			if (accepted.length === 0) return;
			const items: PendingAttachment[] = accepted.map((f) => ({
				id: newKey(),
				file: f,
				previewUrl: URL.createObjectURL(f),
				kind: f.type.startsWith("image") ? "image" : "video",
				caption: "",
			}));
			setAttachments((prev) => [...prev, ...items]);
			setSelectedAttId(items[items.length - 1].id);
			for (const item of items) {
				void (async () => {
					try {
						const meta =
							item.kind === "image"
								? await imageMeta(item.file)
								: await videoMeta(item.file);
						setAttachments((prev) =>
              prev.map((a) => (a.id === item.id ? { ...a, ...meta } : a)),
						);
					} catch {
						/* geometry is a garnish */
					}
				})();
			}
		},
		[attachments.length],
	);

	const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
		addFiles(Array.from(e.target.files ?? []));
		if (fileInputRef.current) fileInputRef.current.value = "";
	};

	// Pre-send edit: the Studio sheet swaps the attachment in place, so the
	// upload path is untouched. Geometry re-probes — the crop changed it.
	const applyEditedAttachment = (id: string, file: File) => {
		setAttachments((prev) =>
			prev.map((a) => {
				if (a.id !== id) return a;
				URL.revokeObjectURL(a.previewUrl);
				return {
					...a,
					file,
					previewUrl: URL.createObjectURL(file),
					width: undefined,
					height: undefined,
					thumbhash: undefined,
				};
			}),
		);
		setEditingAttId(null);
		void (async () => {
			try {
				const meta = await imageMeta(file);
				setAttachments((prev) =>
					prev.map((a) => (a.id === id ? { ...a, ...meta } : a)),
				);
			} catch {
				/* geometry is a garnish */
			}
		})();
	};

	const removeAttachment = (id: string) => {
		setAttachments((prev) => {
			const target = prev.find((a) => a.id === id);
			if (target) URL.revokeObjectURL(target.previewUrl);
			return prev.filter((a) => a.id !== id);
		});
		setSelectedAttId((sel) => (sel === id ? null : sel));
	};

	const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    virtuosoRef.current?.scrollToBottom(
      behavior === "auto" ? "auto" : "smooth",
    );
	}, []);

	const markAsRead = async (conversationId: string, upTo?: string) => {
		// Batched: once per 1.5s per focus burst, not once per incoming
		// message (register item 13).
		const nowT = Date.now();
		if (nowT - lastMarkRef.current < 1500) return;
		lastMarkRef.current = nowT;
		try {
			const token = await getToken();
			await axios.post(
				`${API_URL}/api/messages/${conversationId}/read`,
				{ upTo },
				{
					headers: { Authorization: `Bearer ${token}` },
				},
			);
			// Badge math runs OUTSIDE the updater (StrictMode double-fire
			// class, register item 15).
			const cleared = conversationsRef.current.find(
				(c) => c._id === conversationId,
			);
			if (cleared?.unreadCount)
				setUnreadMessages((n) => Math.max(0, n - cleared.unreadCount));
			setConversations((prev) =>
				prev.map((c) =>
					c._id === conversationId ? { ...c, unreadCount: 0 } : c,
				),
			);
		} catch (e) {
			console.error("Failed to mark as read", e);
		}
	};

	const fetchConversations = async () => {
		try {
			// Skeletons belong to the FIRST load only. Every refresh — a
			// rename, a lock flip, a member add, an incoming message —
			// called this and flipped the whole inbox back to placeholders,
			// so a one-tap action looked like a page reload (owner
			// 2026-09-02). A refresh now repaints in place.
			if (conversationsRef.current.length === 0)
				setIsLoadingConversations(true);
			const token = await getToken();
			const response = await axios.get(
				`${API_URL}/api/messages/conversations`,
				{
					headers: { Authorization: `Bearer ${token}` },
				},
			);
			setConversations(response.data);

			// Warm the top of the inbox (register 35, the part that matters):
			// the newest page of the first few uncached threads loads quietly
			// now, so tapping between chats paints instantly instead of
			// flashing a loading state. Fire-and-forget, absent-only writes —
			// an open thread's fresher cache always wins.
			void (async () => {
				const targets = (response.data as Conversation[])
					.slice(0, 8)
					.filter((c) => !(messageCache[c._id]?.length > 0));
				await Promise.all(
					targets.map(async (c) => {
						try {
							const r = await axios.get(
								`${API_URL}/api/messages/${c._id}?limit=50`,
								{ headers: { Authorization: `Bearer ${token}` } },
							);
							setMessageCache((prev) =>
                prev[c._id]?.length ? prev : { ...prev, [c._id]: r.data },
							);
						} catch {
							/* a cold thread just loads on open like before */
						}
					}),
				);
			})();

			// Re-sync the thread that is actually OPEN. Opens are shallow
			// pushStates, so the mount-time route param goes stale; keying
			// on it flipped the pane back to the URL's thread on every
			// refetch (group rename, add, lock...). The prop only picks the
			// first thread when nothing has been opened yet.
			const wantId =
				activeIdRef.current ??
				(openedOnceRef.current ? null : initialConversationId);
			if (wantId) {
				const target = response.data.find(
					(c: Conversation) => c._id === wantId,
				);
				if (target) setActiveConversation(target);
			}
			return response.data as Conversation[];
		} catch (error) {
			toast.error("Failed to load conversations");
		} finally {
			setIsLoadingConversations(false);
		}
	};

	/** Newest-first union merge: server rows win, temps ride the tail. */
	const mergeMessages = (a: Message[], b: Message[]): Message[] => {
		const byId = new Map<string, Message>();
		for (const m of [...a, ...b]) {
			const k = m.clientKey ?? m._id;
			const prior = byId.get(k);
			// A server row (real _id) always beats an optimistic twin.
			if (!prior || prior._id.startsWith("temp-")) byId.set(k, m);
		}
		return [...byId.values()].sort((x, y) =>
			x.createdAt < y.createdAt ? -1 : x.createdAt > y.createdAt ? 1 : 0,
		);
	};

	const fetchMessages = async (conversationId: string) => {
		hasMoreOlderRef.current = true;
		setPendingNew(0);
		const cached = messageCache[conversationId];
		if (cached?.length > 0) {
			// Register item 14: the cache paints instantly, the newest page
			// revalidates BEHIND it — missed-while-offline messages stop
			// being invisible for the whole session.
			void (async () => {
				try {
					const token = await getToken();
					const r = await axios.get(
						`${API_URL}/api/messages/${conversationId}?limit=50`,
						{ headers: { Authorization: `Bearer ${token}` } },
					);
					setMessageCache((prev) => ({
						...prev,
            [conversationId]: mergeMessages(prev[conversationId] || [], r.data),
					}));
				} catch {
					// Silent: the cached copy is already on screen.
				}
			})();
			return;
		}

		// Opened before the vault finished reading (a deep link on a cold
		// start): wait for it, it is milliseconds, and a hit paints now and
		// revalidates exactly like the in-memory path above.
		if (vaultLoadRef.current) {
			// Bounded: a vault that cannot answer must never hold a chat back.
			const saved = await Promise.race([
				vaultLoadRef.current.catch(() => ({}) as Record<string, Message[]>),
        new Promise<Record<string, Message[]>>((r) =>
          setTimeout(() => r({}), 1500),
        ),
			]);
			const hit = saved[conversationId];
			if (hit?.length) {
				setMessageCache((prev) =>
          prev[conversationId]?.length
            ? prev
            : { ...prev, [conversationId]: hit },
				);
				try {
					const token = await getToken();
					const r = await axios.get(
						`${API_URL}/api/messages/${conversationId}?limit=50`,
						{ headers: { Authorization: `Bearer ${token}` } },
					);
					setMessageCache((prev) => ({
						...prev,
						[conversationId]: mergeMessages(prev[conversationId] || [], r.data),
					}));
				} catch {
					// Silent: the saved copy is already on screen.
				}
				return;
			}
		}

		try {
			setIsLoadingMessages(true);
			const token = await getToken();
			const response = await axios.get(
				`${API_URL}/api/messages/${conversationId}?limit=50`,
				{
					headers: { Authorization: `Bearer ${token}` },
				},
			);
			hasMoreOlderRef.current = response.data.length === 50;
			setMessageCache((prev) => ({
				...prev,
				[conversationId]: response.data,
			}));
		} catch (error) {
			toast.error("Failed to load messages");
		} finally {
			setIsLoadingMessages(false);
		}
	};

	/** Older page prepend — virtuoso preserves the visual position via the
	 *  ThreadList measures the prepend on its own rows (register item 24). */
	const loadOlder = useCallback(async () => {
		const conv = activeIdRef.current;
		if (!conv || loadingOlderRef.current || !hasMoreOlderRef.current) return;
		const list = messageCacheRef.current[conv] || [];
		const oldest = list.find((m) => !m._id.startsWith("temp-"));
		if (!oldest) return;
		loadingOlderRef.current = true;
		try {
			const token = await getToken();
			const r = await axios.get(
				`${API_URL}/api/messages/${conv}?limit=50&before=${oldest._id}`,
				{ headers: { Authorization: `Bearer ${token}` } },
			);
			hasMoreOlderRef.current = r.data.length === 50;
			if (r.data.length > 0) {
				setMessageCache((prev) => ({
					...prev,
					[conv]: [...r.data, ...(prev[conv] || [])],
				}));
			}
		} catch {
			// Scrolling further retries; no toast for a background page.
		} finally {
			loadingOlderRef.current = false;
		}
	}, [getToken]);

	fetchConversationsRef.current = fetchConversations;
	fetchMessagesRef.current = fetchMessages;

	const onMessage = useCallback((ablyMessage: any) => {
		if (
			ablyMessage?.name === "event" &&
			[
				"invite:received",
				"request:received",
				"member:joined",
				"member:left",
				"member:removed",
				"member:role",
				"member:rights",
				"member:restricted",
				"group:updated",
				"call:started",
				"call:ended",
			].includes(ablyMessage.data?.type)
		) {
			// The room changed shape (audit G152). A name or photo lands in
			// place first; the refetch brings the rest (roster, counts, the
			// invite row itself).
			const cid = String(ablyMessage.data.conversationId ?? "");
			const patch = ablyMessage.data.patch;
			// A call starting or ending lands on the row at once, so the
			// join bar does not wait for the refetch.
			if (cid && (ablyMessage.data.type === "call:started" || ablyMessage.data.type === "call:ended")) {
				const call =
					ablyMessage.data.type === "call:started"
						? { startedBy: String(ablyMessage.data.by ?? ""), startedAt: new Date().toISOString(), video: Boolean(ablyMessage.data.video) }
						: null;
				const applyCall = (c: Conversation): Conversation => (c._id === cid ? { ...c, call } : c);
				setConversations((prev) => prev.map(applyCall));
				setActiveConversation((prev) => (prev ? applyCall(prev) : prev));
			}
			if (patch && cid) {
				const apply = (c: Conversation): Conversation =>
					c._id !== cid
						? c
						: {
								...c,
								...(typeof patch.name === "string" ? { name: patch.name } : {}),
								...(typeof patch.avatar === "string" ? { avatar: patch.avatar || undefined } : {}),
								...(typeof patch.description === "string" ? { description: patch.description } : {}),
								...(typeof patch.adminsOnly === "boolean" ? { adminsOnly: patch.adminsOnly } : {}),
								...(Array.isArray(patch.pins) ? { pins: patch.pins.map(String) } : {}),
								...(typeof patch.vivid === "boolean" ? { vivid: { on: patch.vivid, id: c.vivid?.id ?? null } } : {}),
							};
				setConversations((prev) => prev.map(apply));
				setActiveConversation((prev) => (prev ? apply(prev) : prev));
			}
			if (ablyMessage.data.type === "invite:received")
				toast(`You're invited to ${ablyMessage.data.name ?? "a group"}`);
			if (cid && cid === activeIdRef.current) setGroupEpoch((n) => n + 1);
			void fetchConversationsRef.current?.();
			return;
		}
		if (ablyMessage?.name === "event" && ablyMessage.data?.type === "vivid:notice") {
			// Why Vivid didn't answer in a group, told to the asker alone
			// (owner 2026-10-16); the room never sees it.
			const d = ablyMessage.data;
			const url = typeof d.subscribeUrl === "string" ? d.subscribeUrl : null;
			toast(
				String(d.message ?? "Vivid couldn't answer that."),
				url ? { action: { label: "See the plan", onClick: () => window.open(url, "_blank", "noopener,noreferrer") } } : undefined,
			);
			return;
		}
		if (ablyMessage?.data?.type === "theme:updated") {
			// Another tab or device saved the profile theme.
      void fetchGlobalTheme(getToken)
        .then(setGlobalTheme)
        .catch(() => {});
			return;
		}
		if (
			ablyMessage.name === "event" &&
			(ablyMessage.data.type === "conversation:deleted" ||
				ablyMessage.data.type === "conversation:removed")
		) {
			// The owner deleted the group. Open clients drop it in place
			// instead of ghosting on a dead id.
			const goneId = String(ablyMessage.data.conversationId ?? "");
			setConversations((prev) => prev.filter((c) => c._id !== goneId));
			setMessageCache((prev) => {
				const { [goneId]: _gone, ...rest } = prev;
				return rest;
			});
			if (activeIdRef.current === goneId) {
				setActiveConversation(null);
				if (ablyMessage.data.type === "conversation:deleted")
					toast.error("This group was deleted");
				else if (!ablyMessage.data.left)
					toast.error("You were removed from the group");
			}
			return;
		}
		if (ablyMessage.name === "event" && ablyMessage.data.type === "message:edited") {
			const { conversationId, messageId, content, editedAt } = ablyMessage.data;
			setMessageCache((prev) => ({
				...prev,
				[conversationId]: (prev[conversationId] ?? []).map((m) =>
					m._id !== messageId
						? m
						: m.type === "poll" && m.poll
							? { ...m, editedAt, poll: { ...m.poll, question: content } }
							: { ...m, content, editedAt },
				),
			}));
			return;
		}
		if (ablyMessage.name === "event" && ablyMessage.data.type === "message:removed") {
			// An admin removed it: the row becomes a tombstone in place.
			const { conversationId, messageId, by } = ablyMessage.data;
			setMessageCache((prev) => ({
				...prev,
				[conversationId]: (prev[conversationId] ?? []).map((m) =>
					m._id === messageId
						? { ...m, content: "", mediaUrl: undefined, reactions: [], removedBy: String(by), removedAt: new Date().toISOString() }
						: m,
				),
			}));
			return;
		}
		if (ablyMessage.name === "event" && ablyMessage.data.type === "poll:updated") {
			const { conversationId, messageId, counts, total } = ablyMessage.data;
			setMessageCache((prev) => ({
				...prev,
				[conversationId]: (prev[conversationId] ?? []).map((m) =>
					m._id === messageId && m.poll ? { ...m, poll: { ...m.poll, counts, total } } : m,
				),
			}));
			return;
		}
		if (
			ablyMessage.name === "event" &&
			ablyMessage.data.type === "message:unsent"
		) {
			// The other side took a message back — it vanishes in place, no
			// tombstone, exactly as if it had never landed.
			const { conversationId, messageId } = ablyMessage.data;
			setMessageCache((prev) => ({
				...prev,
				[conversationId]: (prev[conversationId] ?? []).filter(
					(m) => m._id !== messageId,
				),
			}));
			return;
		}
		if (
			ablyMessage.name === "event" &&
			ablyMessage.data.type === "message:read"
		) {
			// The peer's persisted high-water mark moved — hydrate ticks.
			const { conversationId, readerId, readUpTo } = ablyMessage.data;
			if (!readUpTo) return;
			const bump = (c: Conversation): Conversation =>
				c._id !== conversationId
					? c
					: {
							...c,
							members: (c.members ?? []).map((mm) => {
								const pid =
                  typeof mm.profile === "string" ? mm.profile : mm.profile?._id;
								return String(pid) === String(readerId)
									? { ...mm, readUpTo, readUpToAt: new Date().toISOString() }
									: mm;
							}),
						};
			setConversations((prev) => prev.map(bump));
			setActiveConversation((prev) => (prev ? bump(prev) : prev));
			return;
		}
		if (
			ablyMessage.name === "event" &&
			ablyMessage.data.type === "message:new"
		) {
			const { message: newMessage, conversationId } = ablyMessage.data;
			const currentActiveId = activeIdRef.current;
			const mine =
				String(newMessage?.sender?._id ?? newMessage?.sender) ===
				String(myProfileIdRef.current);

			setMessageCache((prev) => {
				const currentMessages = prev[conversationId] || [];
				// clientKey reconciliation: this device's own echo (or the
				// POST response racing the echo) replaces the optimistic
				// bubble IN PLACE — same key, no remount, no twin.
				if (newMessage.clientKey) {
					const ti = currentMessages.findIndex(
						(m) =>
              m.clientKey === newMessage.clientKey || m._id === newMessage._id,
					);
					if (ti >= 0) {
						const copy = [...currentMessages];
						copy[ti] = { ...newMessage };
						return { ...prev, [conversationId]: copy };
					}
				}
				if (currentMessages.find((m) => m._id === newMessage._id)) return prev;
				return {
					...prev,
					[conversationId]: [...currentMessages, newMessage],
				};
			});

			if (currentActiveId === conversationId && !mine) {
				chatRef.current.notifyDelivered();
				if (atBottomRef.current) {
					// Reading it right now — one batched mark, receipts true.
					void markAsRead(conversationId, newMessage._id);
					chatRef.current.notifyRead();
				} else {
					// Never yank a reader who scrolled up — offer the pill.
					setPendingNew((n) => n + 1);
				}
			}

			// Register item 15: the refetch decision runs OUTSIDE the updater.
			const known = conversationsRef.current.some(
				(c) => c._id === conversationId,
			);
			// A system row IS a group change (rename, add, remove, lock,
			// role). Refetch so the header, roster, mention candidates and
			// the composer lock reflect it for every member, not only the
			// actor whose sheet refetched (audit 2026-09-10).
      if (!known || newMessage?.type === "system") void fetchConversations();

			setConversations((prev) => {
				const index = prev.findIndex((c) => c._id === conversationId);
				if (index === -1) return prev;
				const updated = [...prev];
				const conv = { ...updated[index] };
				conv.lastMessage = newMessage;
				conv.lastMessageAt = newMessage.createdAt;
				if (currentActiveId !== conversationId && !mine) {
					conv.unreadCount += 1;
				}
				updated.splice(index, 1);
				return [conv, ...updated];
			});
		}
	}, []);

	/**
	 * Text-only send. `waitFor` sequences a trailing text under a media
	 * batch: the bubble paints immediately, the POST waits its turn so both
	 * sides read the thread in the same order.
	 */
	const sendText = async (
		text: string,
		convId: string,
		currentReply: Message | null,
		waitFor?: Promise<unknown>,
	): Promise<boolean> => {
		const clientKey = newKey();
		const tempId = `temp-${clientKey}`;
		// Where the text is now and where the bubble will land — measured
		// before React moves anything.
		const fromRect = composerRef.current?.getRect();
		const paneRect = threadPaneRef.current?.getBoundingClientRect();
		if (fromRect && paneRect && text && !isGroupThread) {
			const width = Math.min(fromRect.width, 280);
			setFlight({
				key: clientKey,
				text,
        from: {
          left: fromRect.left,
          top: fromRect.top,
          width: fromRect.width,
          height: fromRect.height,
        },
        to: {
          left: paneRect.right - width - 24,
          top: paneRect.bottom - 48,
          width,
        },
			});
		}
		const optimisticMessage: Message = {
			_id: tempId,
			clientKey,
			conversationId: convId,
			sender: {
				_id: myProfileId ?? "",
				firstName: user?.firstName || "",
				lastName: user?.lastName || "",
				username: user?.username || "",
				avatar: me?.avatar || user?.imageUrl || "",
			},
			content: text,
			type: "text",
			replyTo: currentReply
				? {
						_id: currentReply._id,
						content: currentReply.content,
						type: currentReply.type,
						mediaUrl: currentReply.mediaUrl,
						durationSec: currentReply.durationSec,
						sender: currentReply.sender,
					}
				: null,
			createdAt: new Date().toISOString(),
		};
		setMessageCache((prev) => ({
			...prev,
			[convId]: [...(prev[convId] || []), optimisticMessage],
		}));
		setPendingNew(0);
		scrollToBottom();

		try {
			if (waitFor) await waitFor.catch(() => {});
			const token = await getToken();
			const response = await axios.post(
				`${API_URL}/api/messages`,
				{
					conversationId: convId,
					content: text,
					type: "text",
					// The gateway drops this unless it names a message in THIS
					// thread, so a stale id degrades to a plain message.
					replyTo: currentReply?._id,
					clientKey,
					// Mentions travel as ids (audit G81): the roster names the
					// @handles in the text; @everyone is its own flag.
					mentions: isGroupThread
						? groupRoster
								.filter((r) => r.username && new RegExp(`@${r.username}\\b`, "i").test(text))
								.map((r) => r.id)
						: undefined,
					mentionAll: isGroupThread && /@everyone\b/i.test(text) ? true : undefined,
				},
				{ headers: { Authorization: `Bearer ${token}` } },
			);

			setMessageCache((prev) => {
				const currentMsgs = prev[convId] || [];
				const server = { ...response.data, clientKey };
				const already = currentMsgs.findIndex(
					(m) => m._id === server._id && m._id !== tempId,
				);
				if (already >= 0) {
					// The realtime echo beat the POST response; drop the temp.
					return {
						...prev,
						[convId]: currentMsgs.filter((m) => m._id !== tempId),
					};
				}
				// Same clientKey key in the list — the bubble UPDATES in
				// place instead of remounting (register item 10).
				return {
					...prev,
          [convId]: currentMsgs.map((m) => (m._id === tempId ? server : m)),
				};
			});
			// The wallpaper takes one breath per sent message (register 49).
			setSendPulse((n) => n + 1);
			return true;
		} catch (error: any) {
			if (error?.response?.status === 403) {
				toast.error(
					error?.response?.data?.message ||
						"You can't message this account — you need to be Allies first",
				);
			} else {
				console.error("Failed to send", error);
        toast.error(error?.response?.data?.message || "Failed to send message");
			}
			// The bubble STAYS (owner pick): red mark + tap to retry, instead of
			// vanishing into a toast and reappearing in the composer.
			patchByClientKey(convId, clientKey, { failed: true });
			textRetryRef.current.set(clientKey, {
				text,
				convId,
				replyTo: currentReply,
			});
			// The composer restores the draft when we report failure.
			return false;
		}
	};

	const sendMessage = async (textArg?: string): Promise<boolean> => {
		const text = (textArg ?? "").trim();
		if (
			(!text && attachments.length === 0) ||
			!activeConversation ||
			!myProfileId
		)
			return false;
		const convId = activeConversation._id;
		// Captured before the optimistic clear, so a fast second send cannot
		// attach this reply to the wrong message.
		const currentReply = replyTarget;
		chat.notifyStoppedTyping();
		setReplyTarget(null);

		if (attachments.length > 0) {
			const queue = attachments;
			setAttachments([]);
			setSelectedAttId(null);
			setEditingAttId(null);
			// One message per file, clustered under one groupKey (register 63).
			const groupKey = queue.length > 1 ? newKey() : undefined;
			let textUsed = false;
			for (let i = 0; i < queue.length; i++) {
				let caption = queue[i].caption.trim();
				if (!caption && i === 0 && text) {
					caption = text;
					textUsed = true;
				}
				queueAttachment(
					queue[i],
					caption,
					convId,
					groupKey,
					i === 0 ? currentReply : null,
				);
			}
			setPendingNew(0);
			scrollToBottom();
			// Uploads run serially so rows land in tray order; the bubbles
			// are already all on screen with their rings.
			const chain = (async () => {
				for (const att of queue) await runAttachmentUpload(att.id);
			})();
      if (text && !textUsed) void sendText(text, convId, null, chain);
			return true;
		}

		return sendText(text, convId, currentReply);
	};

	// --- Call Logic (Global) ---
	const { startCall, joinCall } = useCall();

	/** Vote in a poll (audit G89): the gateway's answer is the poll. */
	const voteOn = useCallback(async (messageId: string, optionIds: string[]) => {
		const convId = activeIdRef.current;
		if (!convId) return;
		const res = await postJsonDirect(`/api/messages/message/${messageId}/vote`, { optionIds });
		if (!res.success) {
			toast.error(res.message || "Couldn't vote");
			return;
		}
		if (res.data?.poll)
			setMessageCache((prev) => ({
				...prev,
				[convId]: (prev[convId] ?? []).map((m) => (m._id === messageId ? { ...m, poll: res.data.poll } : m)),
			}));
	}, [setMessageCache]);

	/** Delete for me (audit G91): gone from my view, at any age. */
	const hideForMe = useCallback(async (message: Message) => {
		const convId = activeIdRef.current;
		if (!convId) return;
		setMessageCache((prev) => ({ ...prev, [convId]: (prev[convId] ?? []).filter((m) => m._id !== message._id) }));
		const res = await deleteDirect(`/api/messages/message/${message._id}?scope=me`);
		if (!res.success) {
			setMessageCache((prev) => ({
				...prev,
				[convId]: [...(prev[convId] ?? []), message].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)),
			}));
			toast.error(res.message || "Couldn't delete that");
		}
	}, [setMessageCache]);

	/** Pin or unpin (audit G88); the row's pins update from the answer. */
	const setPinned = useCallback(async (messageId: string, on: boolean) => {
		const convId = activeIdRef.current;
		if (!convId) return;
		const res = on
			? await postJsonDirect(`/api/messages/conversations/${convId}/pins`, { messageId })
			: await deleteDirect(`/api/messages/conversations/${convId}/pins/${messageId}`);
		if (!res.success) {
			toast.error(res.message || (on ? "Couldn't pin that" : "Couldn't unpin that"));
			return;
		}
		const pins = Array.isArray(res.data?.pins) ? res.data.pins.map((x: any) => String(x.message ?? x)) : undefined;
		if (pins) {
			const apply = (c: Conversation): Conversation => (c._id === convId ? { ...c, pins } : c);
			setConversations((prev) => prev.map(apply));
			setActiveConversation((prev) => (prev ? apply(prev) : prev));
		}
	}, []);

	/** A poll (audit G89): one POST, the stored row lands in the cache. */
	const sendPoll = useCallback(async (draft: PollDraft): Promise<boolean> => {
		const convId = activeIdRef.current;
		if (!convId) return false;
		const res = await postJsonDirect("/api/messages", {
			conversationId: convId,
			type: "poll",
			poll: draft,
			clientKey: newKey(),
		});
		if (!res.success || !res.data?._id) {
			toast.error(res.message || "Couldn't send the poll");
			return false;
		}
		setMessageCache((prev) => ({
			...prev,
			[convId]: (prev[convId] ?? []).some((m) => m._id === res.data._id) ? prev[convId] : [...(prev[convId] ?? []), res.data],
		}));
		setPendingNew(0);
		scrollToBottom();
		return true;
	}, [setMessageCache]);

	/**
	 * Toggle MY reaction (register 132-134): optimistic replace-on-re-react
	 * mirroring the gateway, live hop on the conversation channel, then the
	 * persisting POST — whose answer is authoritative.
	 */
	const reactTo = useCallback(
		(mRaw: unknown, emoji: string) => {
			const m = mRaw as Message;
			const convId = activeIdRef.current;
			const meId = myProfileIdRef.current;
			if (!convId || !meId || m._id.startsWith("temp-")) return;
			const cur =
        (messageCache[convId] || []).find((x) => x._id === m._id)?.reactions ??
        [];
			const mine = cur.find((r) => r.profile === meId);
			const next = cur.filter((r) => r.profile !== meId);
      if (!mine || mine.emoji !== emoji) next.push({ profile: meId, emoji });
			setMessageCache((prev) => ({
				...prev,
				[convId]: (prev[convId] || []).map((x) =>
					x._id === m._id ? { ...x, reactions: next } : x,
				),
			}));
			chatRef.current.notifyReaction?.(m._id, next);
			void postJsonDirect(`/api/messages/message/${m._id}/react`, {
				emoji,
			}).then((res) => {
				if (res.success && Array.isArray(res.data?.reactions)) {
					const reactions = res.data.reactions.map(
						(r: { profile: unknown; emoji: string }) => ({
							profile: String(r.profile),
							emoji: r.emoji,
						}),
					);
					setMessageCache((prev) => ({
						...prev,
						[convId]: (prev[convId] || []).map((x) =>
							x._id === m._id ? { ...x, reactions } : x,
						),
					}));
				}
			});
		},
		// biome-ignore lint/correctness/useExhaustiveDependencies: refs carry the rest
		[messageCache, setMessageCache],
	);

	// Typing / presence / receipts. Ephemeral signals go client-to-client on the
	// conversation channel; only "read" is persisted.
	const chat = useChatSignals({
		conversationId: activeConversation?._id ?? null,
		myProfileId: myProfileId ?? null,
		onReaction: (e) => {
			const convId = activeIdRef.current;
			if (!convId) return;
			// The conversation channel is publish-open to any signed-in
			// client, so only a sender who is actually in this thread may
			// paint a reaction (audit 2026-09-10).
			const conv = conversationsRef.current.find((c) => c._id === convId);
			if (conv && e.from) {
				const allowed =
					(conv as any).kind === "group"
						? new Set(
								((conv as any).members ?? [])
									.filter((m: any) => !m.leftAt)
									.map((m: any) => String(m.profile?._id ?? m.profile)),
							)
						: new Set([
								String(conv.otherParticipant?._id ?? ""),
								String(myProfileId ?? ""),
							]);
				if (!allowed.has(e.from)) return;
			}
			setMessageCache((prev) => ({
				...prev,
				[convId]: (prev[convId] || []).map((m) =>
					m._id === e.messageId ? { ...m, reactions: e.reactions } : m,
				),
			}));
		},
	});
	const peerOnline =
		chat.peerOnline ||
		(!!activeConversation?.otherParticipant?._id &&
			onlineIds.has(activeConversation.otherParticipant._id));
	const chatRef = useRef(chat);
	chatRef.current = chat;

	const headerIdentity = useMemo(
		() => conversationIdentity(activeConversation as any),
		[activeConversation],
	);
	const isGroupThread = headerIdentity.kind === "group";

	/** Did I LEAVE this group? History stays readable; writes are gone. */
	const iLeftGroup = useMemo(() => {
		if (!isGroupThread || !activeConversation || !myProfileId) return false;
		const mine = (activeConversation.members ?? []).find((m) => {
      const pid = typeof m.profile === "string" ? m.profile : m.profile?._id;
			return String(pid) === String(myProfileId);
		}) as { leftAt?: string } | undefined;
		return !mine || Boolean(mine.leftAt);
	}, [isGroupThread, activeConversation, myProfileId]);

	/** Active roster minus me — money targets, @mention candidates. */
	const groupRoster = useMemo(() => {
		if (!isGroupThread || !activeConversation) return [];
		const activeIds = new Set(
			(activeConversation.members ?? [])
				.filter((m) => !(m as { leftAt?: string }).leftAt)
				.map((m) =>
          String(typeof m.profile === "string" ? m.profile : m.profile?._id),
				),
		);
		return (activeConversation.participants ?? [])
			.filter(
				(p) =>
          activeIds.has(String(p._id)) && String(p._id) !== String(myProfileId),
			)
			.map((p) => ({
				id: String(p._id),
				name:
					`${p.firstName ?? ""} ${p.lastName ?? ""}`.trim() ||
					p.username ||
					"Member",
				username: p.username,
				avatar: p.avatar,
			}));
	}, [isGroupThread, activeConversation, myProfileId]);

	/** Vivid, when an admin let her into this group (owner 2026-10-16):
	 *  her id names her while she types and offers her after an @. Kept
	 *  out of groupRoster, which is also the list of money targets. */
	const groupVividId =
		isGroupThread && activeConversation?.vivid?.on ? (activeConversation.vivid.id ?? null) : null;

	/** "Alice is typing…", "Alice and Bob are typing…", then "several
	 *  people…" — names, never "someone" (owner 2026-09-02, register 106). */
	const groupActivityLine = useCallback(
		(typers: { id: string; kind: "typing" | "recording" }[]) => {
			if (typers.length === 0) return null;
			const names = typers
        .map((t) => (t.id === groupVividId ? "Vivid" : groupRoster.find((m) => m.id === t.id)?.name?.split(" ")[0]))
				.filter(Boolean) as string[];
			if (names.length === 1)
				return typers[0].kind === "recording"
					? `${names[0]} is recording audio…`
					: `${names[0]} is typing…`;
      if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
			if (names.length > 2) return "several people are typing…";
			// Roster miss (someone just added): stay generic rather than wrong.
      return typers[0].kind === "recording" ? "recording audio…" : "typing…";
		},
		[groupRoster, groupVividId],
	);

	/** The persisted read mark that drives ticks (survives reload).
	 *  DM: the peer's mark. GROUP: the MINIMUM across the other active
	 *  members — gold means read by ALL, the WhatsApp rule. The live
	 *  one-member `readAt` signal is deliberately ignored in groups: one
	 *  reader out of nine must not light the gold tick (audit finding 9). */
	const peerReadUpTo = useMemo(() => {
		if (isGroupThread) {
			const marks = (activeConversation?.members ?? [])
				.filter((x) => {
					const pid =
						typeof x.profile === "string" ? x.profile : x.profile?._id;
					return (
						!(x as { leftAt?: string }).leftAt &&
						String(pid) !== String(myProfileId)
					);
				})
				.map((x) => (x.readUpTo ? String(x.readUpTo) : null));
      if (marks.length === 0 || marks.some((m) => m === null)) return null;
			return (marks as string[]).sort()[0];
		}
		const peerId = activeConversation?.otherParticipant?._id;
		const mm = activeConversation?.members?.find((x) => {
			const pid = typeof x.profile === "string" ? x.profile : x.profile?._id;
			return String(pid) === String(peerId);
		});
		return mm?.readUpTo ? String(mm.readUpTo) : null;
	}, [activeConversation, isGroupThread, myProfileId]);

	const handleAtBottom = useCallback((b: boolean) => {
		atBottomRef.current = b;
		setThreadAtBottom(b);
		if (b) {
			setPendingNew(0);
			const id = activeIdRef.current;
			if (id) void markAsRead(id);
		}
		// biome-ignore lint/correctness/useExhaustiveDependencies: refs + stable fns
	}, []);

	const replyAndFocus = useCallback((m: unknown) => {
		setReplyTarget(m as Message);
		composerRef.current?.focus();
	}, []);

	const selectedAtt =
    attachments.find((a) => a.id === (selectedAttId ?? attachments[0]?.id)) ??
    null;
	const editingAtt = attachments.find((a) => a.id === editingAttId) ?? null;

	const bubbleHandlers = useMemo(
		() => ({
			onReply: replyAndFocus,
			onMenu: (x: number, y: number, m: unknown, lift?: BubbleLift) =>
				setMsgMenu({ x, y, message: m as Message, lift }),
			onJump: jumpToMessage,
			onMediaClick: handleMediaClick,
			onRetryUpload: retryUpload,
			onCancelUpload: cancelUpload,
			onReact: reactTo,
			onMessageContact: (profileId: string) => void openPerson(profileId),
      onStory: (ref: {
        story: string;
        thumbnail: string;
        authorUsername: string;
      }) => void openStoryRef(ref),
			onVote: voteOn,
			onCallBack: (video: boolean) => {
				if (!activeConversation) return;
				// Same branch as the header buttons: a group call-back was
				// placing a DM-shaped call into the room, so the first
				// member to decline ended it for everyone (audit 2026-09-10).
				if ((activeConversation as any).kind === "group") {
					startCall({
						conversationId: activeConversation._id,
						peer: {
							id: activeConversation._id,
							name: headerIdentity.title,
							avatar: headerIdentity.avatar,
							username: "",
						},
						isVideo: video,
						isGroup: true,
					});
					return;
				}
				startCall({
					conversationId: activeConversation._id,
					peer: {
						id: activeConversation.otherParticipant?._id || "",
						name:
							`${activeConversation.otherParticipant?.firstName || ""} ${activeConversation.otherParticipant?.lastName || ""}`.trim() ||
							activeConversation.otherParticipant?.username ||
							"",
						avatar: activeConversation.otherParticipant?.avatar || "",
						username: activeConversation.otherParticipant?.username || "",
					},
					isVideo: video,
				});
			},
		}),
		// biome-ignore lint/correctness/useExhaustiveDependencies: identity by thread
    [
      replyAndFocus,
      jumpToMessage,
      retryUpload,
      cancelUpload,
      reactTo,
      activeConversation?._id,
    ],
	);

	useEffect(() => {
		const fetchMe = async () => {
			const token = await getToken();
			const res = await axios.get(`${API_URL}/api/users/me`, {
				headers: { Authorization: `Bearer ${token}` },
			});
			setMyProfileId(res.data._id);
			myProfileIdRef.current = res.data._id;
		};
		if (user) {
			fetchMe();
			if (initialConversations.length === 0) {
				fetchConversations();
			}
		}
	}, [user]);

	useEffect(() => {
		if (activeConversation) fetchMessages(activeConversation._id);
	}, [activeConversation?._id]); // Only trigger when ID changes

	// ── Focus header (owner pick 2026-10-07) ─────────────────────────────
	const callMenu = useAnchoredMenu();
	const moreMenu = useAnchoredMenu();
	const nameCard = useAnchoredMenu();
	const [muteOpen, setMuteOpen] = useState(false);
	const [reportOpen, setReportOpen] = useState(false);
	const [blockConfirmOpen, setBlockConfirmOpen] = useState(false);
	const peerFirst =
		activeConversation?.otherParticipant?.firstName ||
		activeConversation?.otherParticipant?.username ||
		"them";
	// The head of every Halo menu in the thread header (round 3): the face
	// in a soft halo, the name, and where they are right now.
	const peerSeen = (activeConversation?.otherParticipant as any)?.lastSeenAt;
	const threadIdentity = (
		<div className="flex max-w-full flex-col items-center gap-1.5 text-center">
			<span className="mb-1 flex h-[84px] w-[84px] items-center justify-center rounded-pill bg-brand/10">
				<span className="relative block h-[68px] w-[68px] overflow-hidden rounded-pill bg-raised ring-2 ring-brand/30">
					<SafeAvatar src={headerIdentity.avatar} />
				</span>
			</span>
			<span className="flex max-w-full items-center gap-1 font-display text-[calc(17px*var(--ws-fs))] font-semibold text-primary">
				<span className="truncate">{headerIdentity.title}</span>
				{!isGroupThread && (
					<UserBadges
						isVerified={(activeConversation?.otherParticipant as any)?.isVerified}
						verification={(activeConversation?.otherParticipant as any)?.verification}
						badges={(activeConversation?.otherParticipant as any)?.badges}
						size={14}
					/>
				)}
			</span>
			<span className="flex items-center gap-1.5 font-sans text-[calc(12.5px*var(--ws-fs))] text-muted" suppressHydrationWarning>
				{isGroupThread ? (
					headerIdentity.memberCount ? `${headerIdentity.memberCount} members` : "Group chat"
				) : peerOnline ? (
					<>
						<span aria-hidden className="h-1.5 w-1.5 rounded-pill bg-success" />
						Active now
					</>
				) : peerSeen ? (
					`Last seen ${formatLastSeen(peerSeen)}`
				) : (
					`@${activeConversation?.otherParticipant?.username ?? ""}`
				)}
			</span>
		</div>
	);
	const threadMuted = Boolean((activeConversation as any)?.muted);
	const threadArchived = Boolean((activeConversation as any)?.archived);
	/** The thread's ⋯ menu, one body for both homes (owner 2026-10-16): the
	 *  Halo popover on desktop and the bottom sheet on a phone, which used to
	 *  offer only four rows and no mute, archive, report, block or delete. */
	const moreBody = (close: () => void) =>
		!activeConversation ? null : (
		<>
						<div className="flex flex-col items-center gap-4 px-2 pb-3 pt-4">
							{threadIdentity}
							<HaloChips>
								<HaloChip
									icon={isGroupThread ? <PhUsersThree size={20} /> : <PhUserCircle size={20} />}
									label={isGroupThread ? "Group" : "Profile"}
									onClick={() => {
										close();
										if (isGroupThread) {
											if (!iLeftGroup) setGroupSheetOpen(true);
										} else {
											router.push(`/profile/${activeConversation.otherParticipant?.username ?? ""}`);
										}
									}}
								/>
								<HaloChip
									icon={<PhMagnifyingGlass size={20} />}
									label="Search"
									onClick={() => {
										close();
										setSearchOpen(true);
									}}
								/>
								<HaloChip
									icon={<PhPalette size={20} />}
									label="Theme"
									onClick={() => {
										close();
										setThemeSheet("gallery");
									}}
								/>
							</HaloChips>
						</div>
						{threadMuted ? (
							<MenuItem
								icon={<PhBell size={17} />}
								label="Unmute"
								onClick={() => {
									close();
									void muteThread(null);
								}}
							/>
						) : (
							<>
								<MenuItem
									icon={<PhBellSlash size={17} />}
									label="Mute"
									chevron
									active={muteOpen}
									onClick={() => setMuteOpen((v) => !v)}
								/>
								<AnimatePresence initial={false}>
									{muteOpen && (
										<motion.div key="mute" {...collapse} className="overflow-hidden pl-3">
											{(
												[
													["8h", "8 hours"],
													["1w", "1 week"],
													["forever", "Until I turn it back on"],
												] as const
											).map(([until, label]) => (
												<MenuItem
													key={until}
													nested
													icon={<PhHourglass size={16} />}
													label={label}
													onClick={() => {
														close();
														setMuteOpen(false);
														void muteThread(until);
													}}
												/>
											))}
										</motion.div>
									)}
								</AnimatePresence>
							</>
						)}
						<MenuItem
							icon={<PhArchiveBox size={17} />}
							label={threadArchived ? "Unarchive chat" : "Archive chat"}
							onClick={() => {
								close();
								void setArchived(activeConversation._id, !threadArchived);
							}}
						/>
						<span aria-hidden className="block h-1.5" />
						{!isGroupThread && (
							<>
								<MenuItem
									icon={<PhFlag size={17} />}
									label="Report"
									onClick={() => {
										close();
										setReportOpen(true);
									}}
								/>
								<MenuItem
									icon={<PhProhibit size={17} />}
									label={`Block ${peerFirst}`}
									danger
									onClick={() => {
										close();
										setBlockConfirmOpen(true);
									}}
								/>
							</>
						)}
						<MenuItem
							icon={<PhTrash size={17} />}
							label="Delete chat"
							danger
							onClick={() => {
								close();
								setPendingDeleteConv(activeConversation as any);
							}}
						/>
		</>
	);
	const isPhone = () => typeof window !== "undefined" && window.innerWidth < 768;
	const startThreadCall = (isVideo: boolean) => {
		if (!activeConversation) return;
		const other = activeConversation.otherParticipant;
		startCall(
			isGroupThread
				? {
						conversationId: activeConversation._id,
						peer: { id: activeConversation._id, name: headerIdentity.title, avatar: headerIdentity.avatar, username: "" },
						isVideo,
						isGroup: true,
					}
				: {
						conversationId: activeConversation._id,
						peer: {
							id: other?._id || "",
							name: `${other?.firstName || ""} ${other?.lastName || ""}`.trim() || other?.username || "",
							avatar: other?.avatar || "",
							username: other?.username || "",
						},
						isVideo,
					},
		);
	};
	/** Mute for me (gateway PATCH /conversations/:id/mute: 8h, 1w, forever or null). */
	const muteThread = async (until: "8h" | "1w" | "forever" | null) => {
		const id = activeConversation?._id;
		if (!id) return;
		try {
			const token = await getToken();
			const r = await fetch(`${API_URL}/api/messages/conversations/${id}/mute`, {
				method: "PATCH",
				headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
				body: JSON.stringify({ until }),
			});
			if (!r.ok) throw new Error(String(r.status));
			const muted = until !== null;
			setConversations((prev) => prev.map((c) => (c._id === id ? ({ ...c, muted } as any) : c)));
			setActiveConversation((prev) => (prev && prev._id === id ? ({ ...prev, muted } as any) : prev));
			toast.success(
				!muted ? "Notifications back on" : until === "forever" ? "Muted until you turn it back on" : `Muted for ${until === "8h" ? "8 hours" : "1 week"}`,
			);
		} catch {
			toast.error("Couldn't change notifications for this chat");
		}
	};
	const blockPeer = async () => {
		const u = activeConversation?.otherParticipant;
		if (!u?._id) return;
		const r = await blockUserAction(u._id);
		if (!r.success) {
			toast.error(r.message || "Couldn't block");
			return;
		}
		toast.success(`Blocked @${u.username}`);
		closeThreadShallow();
	};
	// The switcher (phones): the people you are likely to jump to, ranked ONCE
	// per opened chat so faces never reshuffle under a thumb. Unread first,
	// then recent. Shown only when two or more of them are lively (unread or
	// active in the last day); a lone face is clutter, not a shortcut.
	const switcherIds = useRef<{ id: string | null; ids: string[] }>({ id: null, ids: [] });
	const activeIdForSwitcher = activeConversation?._id ?? null;
	if (switcherIds.current.id !== activeIdForSwitcher) {
		const now = Date.now();
		const ranked = inboxConversations
			.filter((c) => c._id !== activeIdForSwitcher)
			.sort(
				(a, b) =>
					Number(b.unreadCount > 0) - Number(a.unreadCount > 0) ||
					new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime(),
			);
		const lively = ranked.filter(
			(c) => c.unreadCount > 0 || now - new Date(c.lastMessageAt).getTime() < 86_400_000,
		);
		switcherIds.current = {
			id: activeIdForSwitcher,
			ids: lively.length >= 2 ? ranked.slice(0, 5).map((c) => c._id) : [],
		};
	}
	const switcherFaces = switcherIds.current.ids
		.map((id) => conversations.find((c) => c._id === id))
		.filter((c): c is Conversation => Boolean(c));
	const unreadElsewhere = switcherFaces.filter((c) => c.unreadCount > 0).length;
	/** Desktop: fold the inbox into the rail while a chat is open, unless the
	 *  person pinned it open (saved on the account, owner 2026-10-08). */
	const railMode = (Boolean(activeConversation) || vividOpen) && !prefs.advanced.messagesInboxPinned;
	const setInboxPinned = (pinned: boolean) =>
		setPrefs({ advanced: { messagesInboxPinned: pinned } });
	const railPreview = (c: Conversation) => {
		const m = c.lastMessage as (Message & { amountMinor?: number }) | undefined;
		if (!m) return "";
		const body =
			m.type === "payment"
				? `Payment · $${((m.amountMinor ?? 0) / 100).toFixed(2)}`
				: m.type === "call"
					? m.content || "Call"
					: quotedPreview(m);
		return m.sender?._id === myProfileId ? `You: ${body}` : body;
	};
	const openFromRail = (conv: Conversation) => {
		setActiveConversation(conv as any);
		openThreadShallow(conv._id);
	};

	return (
		// 100dvh, not 100vh: on mobile 100vh is the address-bar-expanded height,
		// so the composer sat below the fold until the bar collapsed.
		<div
			style={themeVars(sectionTheme, themeMode)}
			className="ws-chat-scale relative flex h-[100dvh] bg-page text-primary overflow-hidden"
		>
			{/* The section's own ground, when the profile theme has one. */}
			<ThemeBackdrop wallpaper={sectionTheme.wallpaper} />
			{myProfileId && isConnected && (
				<UserMessageSubscription
					channelName={`user:${myProfileId}`}
					onMessage={onMessage}
				/>
			)}
			{storyEntry && (
				<StoryViewer entry={storyEntry} onClose={() => setStoryEntry(null)} />
			)}

			<MediaModal
				isOpen={isMediaModalOpen}
				onClose={() => setIsMediaModalOpen(false)}
				media={allMedia}
				initialIndex={currentMediaIndex}
			/>

			{/* The inbox slot (owner 2026-10-08): its WIDTH animates between the
			    full inbox (372) and the rail (84) on a desktop, and the inbox
			    keeps its own 372px inside it, so the list is clipped and faded
			    rather than squeezed and reflowed while it folds. */}
			<div
				className={clsx(
					"relative z-10 flex w-full shrink-0 md:overflow-hidden md:transition-[width] md:duration-[420ms] md:ease-[cubic-bezier(0.22,1,0.36,1)]",
					railMode ? "md:w-[84px]" : "md:w-[372px]",
				)}
			>
			{/* A chat is open (mobile round 2026-12-05). The bottom nav hides on
			    /messages/<id> by pathname, but the shallow pushState that opens
			    a chat can be written back to /messages by a server action in
			    flight (see PostLayer's note), and the bar then sat over the
			    composer. This rule hides it whatever the address bar says,
			    and only while a chat is open (the bar is md:hidden anyway). */}
			{(activeConversation || vividOpen) && (
				<style>{"@media (max-width: 767px){[data-ws-dock]{display:none!important}}"}</style>
			)}
			{/* Sidebar. On a phone it stays mounted UNDER the thread pane;
			    open/close is static (owner 2026-09-06) — no parallax slide. */}
			<div
				className={clsx(
					// The column keeps the grid border that divides it from the
					// chat; the CARD lives inside it (owner 2026-09-19).
					"relative z-10 flex w-full shrink-0 min-w-0 flex-col gap-2 p-2 md:w-[372px] md:min-w-[372px] md:gap-3 md:p-3 md:transition-[opacity,transform] md:duration-300 md:ease-out",
					sectionHasPicture && "bg-page/70",
					// Focus: with a chat open the desktop inbox folds into the
					// rail of faces (unless pinned open).
					railMode && "md:pointer-events-none md:-translate-x-4 md:opacity-0",
				)}
			>
				{/* New chat and new group live in a FAB over the list now
				    (owner 2026-09-20), not as icons on the title row. */}
				{/* On a phone the fixed bottom nav covers the column's last 64px plus
				    the home indicator, so the button clears it; on a desktop there
				    is no nav to clear. */}
				{/* Phones (owner 2026-12-05, mobile round): the stack sat over
				    the list's time and unread column, so on a phone it moves
				    into the title row (compose + Vivid beside the gear) and the
				    options unfold under it. Desktop keeps the FAB. */}
				<div className="pointer-events-none absolute right-4 z-20 hidden flex-col items-end gap-2 bottom-[calc(var(--ws-nav-clearance)+12px)] md:flex md:bottom-6 md:right-6">
					{/* animate-rise is switched off once the intro has played, so
					    these used to appear with no motion and had no exit. They
					    unfold from the FAB's corner and leave as one piece. */}
					<AnimatePresence>
						{fabOpen && (
							<motion.div
								key="fab-options"
								{...menuStagger("bottom-right")}
								className="flex flex-col items-end gap-2"
							>
								<motion.button
									variants={staggerItem}
									type="button"
									onClick={() => {
										setFabOpen(false);
										setShowGroupCreate(true);
									}}
									className="pointer-events-auto flex h-11 cursor-pointer items-center gap-2 rounded-pill glass-frost px-4 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-primary shadow-nav"
								>
									<RiGroupLine size={18} />
									{t("messages.newGroup")}
								</motion.button>
								<motion.button
									variants={staggerItem}
									type="button"
									onClick={() => {
										setFabOpen(false);
										setShowNewConversationModal(true);
									}}
									className="pointer-events-auto flex h-11 cursor-pointer items-center gap-2 rounded-pill glass-frost px-4 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-primary shadow-nav"
								>
									<RiChatNewLine size={18} />
									{t("messages.newChat")}
								</motion.button>
							</motion.div>
						)}
					</AnimatePresence>
					{/* Press feedback only: hover never scales (house rule), it
					    takes the brand's own hover step instead. */}
					<motion.button
						{...press}
						type="button"
						onClick={() => setFabOpen((v) => !v)}
						aria-expanded={fabOpen}
						aria-label={t("messages.newChat")}
						className="pointer-events-auto relative flex h-14 w-14 cursor-pointer items-center justify-center rounded-pill bg-brand text-brand-on shadow-nav transition-colors hover:bg-brand-active"
					>
						{/* The chat glyph at rest, a close mark while the options
						    are out. It used to snap to a 12 degree tilt. */}
						<AnimatePresence mode="popLayout" initial={false}>
							<motion.span
								key={fabOpen ? "close" : "new"}
								{...pop}
								className="flex"
							>
								{fabOpen ? (
									<RiCloseLine size={22} />
								) : (
									<RiChatNewLine size={22} />
								)}
							</motion.span>
						</AnimatePresence>
					</motion.button>
					{/* Vivid's orb turns just below the plus, never inside it, on a
					    frosted chip that follows the theme (owner 2026-10-16). */}
					{!fabOpen && (
						<button
							type="button"
							onClick={openVivid}
							aria-label={t("messages.askVivid")}
							title={t("messages.askVivid")}
							className="pointer-events-auto mr-1 flex h-12 w-12 cursor-pointer items-center justify-center rounded-pill glass-frost shadow-nav ring-1 ring-primary/[0.06] backdrop-blur-xl"
						>
							<VividOrb size={30} speed={0.7} />
						</button>
					)}
				</div>

				{/* The inbox reads as a stack of blocks (owner 2026-09-19):
				    messages-and-story, the filter, Online now and the chats
				    each carry their own ground, the same sunken fill the chat
				    card uses, with a thumb between them. */}
				<div className="flex min-h-0 flex-1 flex-col md:overflow-hidden">
				<div
					className={clsx(
						// One flat column (owner 2026-10-16, the final-picks inbox):
						// no card grounds, the page itself is the surface.
						"relative shrink-0 px-4 pb-2 md:pt-1",
					)}
				>
					{/* Phones (owner 2026-12-06, X Chat exactly): your picture
					    (the app drawer, which is also the way out), "Messages"
					    centred with a small unread count, then settings and
					    New message as bare glyphs. The list's scope ("All ▾")
					    moved into the search field below. Vivid stays in the
					    New message menu. */}
					<PhoneBar
						// The inbox column carries 8px of its own padding (p-2),
						// so the bar reaches past both it and this block's px-4.
						className="-mx-6 -mt-2"
						title={
							<span className="inline-flex items-center gap-1.5">
								{t("nav.messages")}
								<UnreadCount n={totalUnread} />
							</span>
						}
						right={
							<>
								<HeaderIconButton onClick={() => setMsgSettingsOpen(true)} label="Message settings">
									<RiSettings3Line size={20} />
								</HeaderIconButton>
								<HeaderIconButton
									onClick={() => setFabOpen((v) => !v)}
									aria-expanded={fabOpen}
									aria-haspopup="menu"
									label={t("messages.newChat")}
								>
									{fabOpen ? <RiCloseLine size={21} /> : <RiChatNewLine size={20} />}
								</HeaderIconButton>
							</>
						}
					/>
					{/* Desktop (owner 2026-12-06, X's chat column): a 53px row,
					    the title at the left of the narrow inbox column (a
					    centred title fights the 372px column and the rail
					    fold), bare glyphs on the right. */}
					<div className="mb-1 hidden h-[53px] items-center gap-2 md:flex">
						<h1 className="font-display text-[calc(20px*var(--ws-fs))] font-bold leading-7 tracking-[-0.01em] text-primary">
							{t("nav.messages")}
						</h1>
						<UnreadCount n={totalUnread} />
						{/* Message settings, where the messages are (owner
						    2026-09-22). */}
						<HeaderIconButton
							onClick={() => setMsgSettingsOpen(true)}
							label="Message settings"
							className="ml-auto hover:bg-primary/10"
						>
							<RiSettings3Line size={20} />
						</HeaderIconButton>
						{/* Pinned open beside a chat: fold back into the rail. */}
						{activeConversation && (
							<HeaderIconButton
								onClick={() => setInboxPinned(false)}
								label="Collapse to faces"
								className="hover:bg-primary/10"
							>
								<PhSidebarSimple size={20} />
							</HeaderIconButton>
						)}
					</div>
					<AnimatePresence>
						{fabOpen && (
							<>
								<button
									key="fab-scrim"
									type="button"
									aria-label={t("common.close")}
									onClick={() => setFabOpen(false)}
									className="fixed inset-0 z-20 cursor-default md:hidden"
								/>
								<motion.div
									key="fab-options-phone"
									{...menuStagger("top-right")}
									className="absolute right-4 top-[54px] z-30 flex min-w-[200px] flex-col rounded-2xl bg-surface p-1.5 shadow-pop ring-1 ring-inset ring-hairline md:hidden"
								>
									<motion.button
										variants={staggerItem}
										type="button"
										onClick={() => {
											setFabOpen(false);
											openVivid();
										}}
										className="flex h-11 w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 text-left font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/5"
									>
										<VividOrb size={18} speed={0.7} />
										{t("messages.askVivid")}
									</motion.button>
									<motion.button
										variants={staggerItem}
										type="button"
										onClick={() => {
											setFabOpen(false);
											setShowNewConversationModal(true);
										}}
										className="flex h-11 w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 text-left font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/5"
									>
										<RiChatNewLine size={18} />
										{t("messages.newChat")}
									</motion.button>
									<motion.button
										variants={staggerItem}
										type="button"
										onClick={() => {
											setFabOpen(false);
											setShowGroupCreate(true);
										}}
										className="flex h-11 w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 text-left font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/5"
									>
										<RiGroupLine size={18} />
										{t("messages.newGroup")}
									</motion.button>
								</motion.div>
							</>
						)}
					</AnimatePresence>
					{/* Raised (and only while the scope menu is open, so the
					    field never sits over the masthead's own menus): the
					    faces row after it paints later and covered the menu. */}
					<div className={clsx("relative", scopeMenuOpen && "z-30")}>
              <RiSearchLine
                size={16}
                className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted md:left-4 md:size-4"
              />
						<input
							type="text"
							placeholder={t("messages.searchPlaceholder")}
							value={searchQuery}
							onChange={(e) => setSearchQuery(e.target.value)}
							ref={searchInputRef}
							onFocus={() => setSearchFocused(true)}
							onBlur={() => setSearchFocused(false)}
							// text-base below sm stops iOS zooming the pane on focus.
							// Same faint white wash as the control pills and the
							// active chat chip — one fill across the header.
							// DS search field: the field wash and its hairline, the
							// gold focus border and halo.
							// 40px on a phone (owner 2026-12-05: phone fields were too big).
							className="h-10 md:h-11 w-full rounded-pill border border-[color:var(--cx-field-border)] bg-[var(--cx-field)] pl-10 pr-11 md:pl-11 md:pr-4 text-base text-primary outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted hover:bg-[var(--cx-field-hover)] focus:border-[color:var(--cx-focus-border)] focus:[box-shadow:var(--cx-focus-halo)] sm:text-[calc(14px*var(--ws-fs))]"
						/>
						{/* Phones: the list's scope (All / People / Groups /
						    Unread), the same `kindFilter` the chips drive, as a
						    bare glyph at the end of the field instead of a pill in
						    the header (owner 2026-12-06, X Chat). A dot marks a
						    scope other than All. */}
						<div className="absolute right-1 top-1/2 -translate-y-1/2 md:hidden">
							<button
								type="button"
								onClick={() => setScopeMenuOpen((v) => !v)}
								aria-haspopup="menu"
								aria-expanded={scopeMenuOpen}
								aria-label={`${t("header.chatFilter")}: ${t(`messages.${kindFilter}`)}`}
								title={t("header.chatFilter")}
								className="relative flex size-8 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors active:bg-primary/10"
							>
								<PhFunnelSimple size={18} />
								{kindFilter !== "all" && (
									<span aria-hidden className="absolute right-1 top-1 size-2 rounded-pill bg-brand" />
								)}
							</button>
							<AnimatePresence>
								{scopeMenuOpen && (
									<>
										<button
											key="scope-scrim"
											type="button"
											aria-label={t("common.close")}
											onClick={() => setScopeMenuOpen(false)}
											className="fixed inset-0 z-20 cursor-default"
										/>
										<motion.div
											key="scope-menu"
											role="menu"
											{...menuStagger("top-right")}
											className="absolute right-0 top-[calc(100%+6px)] z-30 flex min-w-[168px] flex-col rounded-2xl bg-surface p-1.5 shadow-pop ring-1 ring-inset ring-hairline"
										>
											{(["all", "people", "groups", "unread"] as const).map((key) => (
												<motion.button
													key={key}
													variants={staggerItem}
													type="button"
													role="menuitemradio"
													aria-checked={kindFilter === key}
													onClick={() => {
														setKindFilter(key);
														setScopeMenuOpen(false);
													}}
													className={clsx(
														"flex h-10 w-full cursor-pointer items-center justify-between gap-3 rounded-[10px] px-3 text-left font-sans text-[calc(14px*var(--ws-fs))] text-primary transition-colors hover:bg-primary/5",
														kindFilter === key ? "font-semibold" : "font-medium",
													)}
												>
													{t(`messages.${key}`)}
													{kindFilter === key && <PhCheck size={16} weight="bold" className="text-gold" />}
												</motion.button>
											))}
										</motion.div>
									</>
								)}
							</AnimatePresence>
						</div>
					</div>
					{/* The scope of the list, offered at the one moment a person
					    is narrowing something and folded away the rest of the
					    time (owner 2026-09-20). Nothing here is a shelf: the
					    shelves announce themselves in the list instead. */}
					<AnimatePresence initial={false}>
						{scopeOpen && (
							<motion.div key="scope" {...collapse} className="overflow-hidden">
								<div className="flex gap-1.5 pt-2">
									{(
										[
											["all", t("messages.all")],
											["people", t("messages.people")],
											["groups", t("messages.groups")],
											["unread", t("messages.unread")],
										] as const
									).map(([key, label]) => {
										const on = kindFilter === key;
										return (
											<motion.button
												key={key}
												type="button"
												{...press}
												// Pointer down, not click: a click on a chip
												// blurs the field first, which would fold the
												// row away underneath the finger.
												onMouseDown={(e) => e.preventDefault()}
												onClick={() => setKindFilter(key)}
												aria-pressed={on}
												className={clsx(
													// Figma Inbox Filter Chip: hairline pills, the
													// chosen one a solid ink fill with page ink.
													"relative flex h-9 shrink-0 cursor-pointer items-center rounded-pill px-3.5 font-sans text-[calc(13px*var(--ws-fs))] font-medium ring-1 ring-inset transition-colors",
													on ? "text-page ring-transparent" : "bg-primary/5 text-primary/85 ring-hairline hover:bg-primary/10 hover:text-primary",
												)}
											>
												{on && (
													<motion.span
														aria-hidden
														layoutId="inbox-scope-thumb"
														layoutDependency={kindFilter}
														transition={thumbSpring}
														className="absolute inset-0 rounded-pill bg-primary"
													/>
												)}
												<span className="relative">{label}</span>
											</motion.button>
										);
									})}
								</div>
							</motion.div>
						)}
					</AnimatePresence>
					{/* Faces (phones, owner pick 2026-10-07): the people you talk
					    to most, one tap from the top. Unread wears the brand ring.
					    Hidden while searching or on a shelf, where it would only
					    repeat the list. */}
					{inboxTab === "primary" && !scopeOpen && inboxConversations.length >= 3 && (
						<div className="-mx-1 mt-2.5 flex justify-between gap-1 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden">
							{inboxConversations.slice(0, 6).map((c) => {
								const id = conversationIdentity(c as never);
								const hot = c.unreadCount > 0;
								return (
									<button
										key={c._id}
										type="button"
										onClick={() => openFromRail(c)}
										className="flex w-12 shrink-0 cursor-pointer flex-col items-center gap-1"
									>
										<span
											className={clsx(
												"flex h-12 w-12 items-center justify-center rounded-pill ring-2",
												hot ? "ring-brand" : "ring-transparent",
											)}
										>
											<span className="relative h-[42px] w-[42px] overflow-hidden rounded-pill bg-raised">
												{id.avatar ? <SafeAvatar src={id.avatar} /> : <Users className="m-2.5 h-5 w-5 text-muted" />}
											</span>
										</span>
										<span
											className={clsx(
												"w-full truncate text-center font-sans text-[calc(11px*var(--ws-fs))]",
												hot ? "font-semibold text-primary" : "text-muted",
											)}
										>
											{id.title.split(" ")[0]}
										</span>
									</button>
								);
							})}
						</div>
					)}
				</div>

				{/* pb-nav: the conversation list is the one messages view where the
				    fixed mobile bottom nav is still on screen. */}
				<div className="flex-1 overflow-y-auto overscroll-contain pb-nav md:pb-0">
					{/* Stories of the people you're aligned with — messaging is
					    where you already are when you want to reply to one. */}
					{/* On a phone the Faces row above takes this row's place
					    (owner pick 2026-10-07): two rows of faces read as bulk.
					    Stories stay on Home and in the desktop inbox. */}
					{prefs.messaging.inboxStories && (
						<div
							className={clsx(
								"ws-inbox-story px-2 pb-1",
								inboxTab === "primary" && !scopeOpen && inboxConversations.length >= 3 && "hidden md:block",
							)}
						>
							<StoriesRail compact="thumbs" />
						</div>
					)}
					<InboxThumb />
					{/* Primary / Requests as pill tabs (the one tab grammar).
					    Requests stay quiet — the badge lives HERE, inside
					    messages, never on the nav. The tab shows even when
					    empty so the place a stranger's opener waits is
					    discoverable before one ever arrives. */}
					{conversations.length === 0 && !isLoadingConversations && (
						<SuggestedPeople
							myProfileId={myProfileId ?? ""}
							people={suggested}
							onLoad={() => {
								if (suggested !== null || !myProfileId) return;
								setSuggested([]);
								void getFollowingAction(myProfileId).then((r: any) =>
									setSuggested(Array.isArray(r?.data) ? r.data : []),
								);
							}}
							startingWith={startingWith}
							onMessage={async (u) => {
								setStartingWith(u._id);
								const r: any = await startConversationAction(u._id);
								setStartingWith(null);
								const id = r?.data?._id ?? r?.data?.conversation?._id;
								if (r?.success && id) {
									router.push(`/messages/${id}`);
									router.refresh();
								} else {
									toast.error(r?.message || "Couldn't start that chat");
								}
							}}
						/>
					)}
					<ConversationList
						pinned={inboxTab === "primary" ? <VividInboxRow active={vividOpen} onOpen={openVivid} /> : null}
						banner={
							inboxTab === "primary" ? (
								// One split row (owner pick 2026-10-07): Requests and
								// Archived are places, so they sit together at the top.
								// Requests is the half that asks for something.
								// Two chips (owner 2026-10-16, "more modern"): Requests and
								// Archived are places, side by side; Requests carries the
								// brand count when something is waiting.
								<div className="mx-2 mb-3 flex gap-2">
									<motion.button
										type="button"
										{...press}
										onClick={() => setInboxTab("requests")}
										className="flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-pill bg-primary/5 pl-3.5 pr-2 text-left ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
									>
										<Tray size={16} className="shrink-0 text-primary" />
										<span className="min-w-0 flex-1 truncate font-sans text-[calc(13.5px*var(--ws-fs))] font-medium text-primary">
											{t("messages.requests")}
										</span>
										{requestConversations.length + askingTotal > 0 ? (
											<span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-pill bg-brand px-2 font-sans text-[calc(11.5px*var(--ws-fs))] font-bold tabular-nums text-brand-on">
												{requestConversations.length + askingTotal}
											</span>
										) : (
											<span className="shrink-0 pr-1.5 font-sans text-[calc(12px*var(--ws-fs))] text-subtle">0</span>
										)}
									</motion.button>
									<motion.button
										type="button"
										{...press}
										onClick={() => setInboxTab("archived")}
										className="flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-pill bg-primary/5 pl-3.5 pr-3.5 text-left ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
									>
										<Archive size={16} className="shrink-0 text-primary" />
										<span className="min-w-0 flex-1 truncate font-sans text-[calc(13.5px*var(--ws-fs))] font-medium text-primary">
											{t("messages.archived")}
										</span>
										<span className="shrink-0 font-sans text-[calc(12px*var(--ws-fs))] tabular-nums text-subtle">
											{archivedConversations.length}
										</span>
									</motion.button>
								</div>
							) : inboxTab === "requests" && askingGroups.length > 0 ? (
								// Join requests for the groups I run (audit G173), a
								// block above the strangers' openers.
								<div className="mx-2 mb-2">
									<p className="px-2 pb-1 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-primary">
										Asking to join your groups
									</p>
									{askingGroups.map((c) => {
										const id = conversationIdentity(c as never);
										return (
											<motion.button
												key={c._id}
												type="button"
												{...press}
												onClick={() => setJoinRequestsFor(c)}
												className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-primary/5"
											>
												<span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-raised">
													{id.avatar ? <SafeAvatar src={id.avatar} /> : <Users className="h-5 w-5 text-muted" />}
												</span>
												<span className="min-w-0 flex-1">
													<span className="block truncate font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary">
														{id.title}
													</span>
													<span className="block font-sans text-[calc(12px*var(--ws-fs))] text-muted">
														{c.requestCount} asking to join
													</span>
												</span>
												<RiArrowRightSLine size={18} className="shrink-0 text-subtle" />
											</motion.button>
										);
									})}
								</div>
							) : null
						}
						door={null}
						onBack={
							inboxTab === "primary" ? undefined : () => setInboxTab("primary")
						}
						headerAside={
							inboxTab === "primary" && listConversations.length > 0 ? (
								<span className="flex h-6 min-w-6 items-center justify-center rounded-pill bg-primary/[0.07] px-2 font-sans text-[calc(12px*var(--ws-fs))] font-semibold tabular-nums text-muted">
									{listConversations.length}
								</span>
							) : null
						}
						heading={
								inboxTab === "requests"
									? t("messages.requests")
									: inboxTab === "archived"
										? t("messages.archived")
										: t("messages.chats")
							}
						people={showRequests ? undefined : (people ?? undefined)}
							onArchive={(conv) =>
								void setArchived(conv._id, !(conv as any).archived)
							}
						onOpenPerson={(u) => void openPerson(u._id)}
						conversations={listConversations as any}
						loading={isLoadingConversations}
						query={searchQuery}
						activeId={activeConversation?._id}
						myProfileId={myProfileId}
						onOpen={(conv) => {
							// Shallow open: router.push remounts the root
							// template (app/template.tsx) and the whole page
							// skeletons. Swap the URL by hand; Next syncs
							// usePathname without a navigation.
							setActiveConversation(conv as any);
							openThreadShallow(conv._id);
						}}
						onDelete={(conv) => {
							// A request declines instantly — that IS the gesture's
							// meaning there. An accepted thread is history for two
							// people; that gets a confirm before it burns.
							if ((conv as any).isRequestForMe) {
								void declineRequest(conv._id);
							} else {
								setPendingDeleteConv(conv as any);
							}
						}}
					/>
				</div>
				</div>
			</div>

			{/* The rail (owner pick 2026-10-07, "Focus"): one conversation at a
			    time. Rides in the slot above the folded inbox and fades in as
			    the slot narrows. Hovering a face lifts a card (RailFace). */}
			{(activeConversation || vividOpen) && (
				<nav
					aria-label="Chats"
					aria-hidden={!railMode}
					className={clsx(
						"absolute inset-y-0 left-0 z-10 hidden w-[84px] flex-col items-center gap-2.5 py-3 transition-opacity duration-300 md:flex",
						railMode ? "opacity-100 delay-150" : "pointer-events-none opacity-0",
					)}
				>
					<motion.button
						{...press}
						type="button"
						onClick={() => setInboxPinned(true)}
						aria-label="Show all chats"
						title="Show all chats"
						className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-pill text-subtle transition-colors hover:bg-primary/5 hover:text-primary"
					>
						<PhSidebarSimple size={18} />
					</motion.button>
					<motion.button
						{...press}
						type="button"
						onClick={() => setShowNewConversationModal(true)}
						aria-label={t("messages.newChat")}
						title={t("messages.newChat")}
						className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-pill bg-brand text-brand-on transition-colors hover:bg-brand-active"
					>
						<PhNotePencil size={19} weight="bold" />
					</motion.button>
					<motion.button
						{...press}
						type="button"
						onClick={() => {
							closeThreadShallow();
							window.setTimeout(() => searchInputRef.current?.focus(), 60);
						}}
						aria-label={t("messages.searchPlaceholder")}
						title={t("messages.searchPlaceholder")}
						className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-pill bg-primary/5 text-muted transition-colors hover:bg-primary/10 hover:text-primary"
					>
						<PhMagnifyingGlass size={18} />
					</motion.button>
					<span aria-hidden className="my-1 h-px w-8 bg-hairline" />
					<div className="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
						<VividRailFace active={vividOpen} onOpen={openVivid} />
						{inboxConversations.slice(0, 14).map((c) => {
							const id = conversationIdentity(c as never);
							return (
								<RailFace
									key={c._id}
									title={id.title}
									avatar={id.avatar}
									preview={railPreview(c)}
									time={c.lastMessageAt ? formatTimeAgo(c.lastMessageAt) : ""}
									unread={c.unreadCount}
									active={c._id === activeConversation?._id}
									isGroup={c.kind === "group"}
									memberCount={c.memberCount}
									onClick={() => openFromRail(c)}
								/>
							);
						})}
					</div>
					{requestConversations.length > 0 && (
						<button
							type="button"
							onClick={() => {
								closeThreadShallow();
								setInboxTab("requests");
							}}
							aria-label={`${requestConversations.length} message requests`}
							title="Requests"
							className="relative flex h-14 w-14 cursor-pointer items-center justify-center rounded-xl bg-primary/5 text-muted transition-colors hover:bg-primary/10 hover:text-primary"
						>
							<Tray size={20} />
							<span className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-pill bg-brand px-1 font-sans text-[10.5px] font-bold text-brand-on">
								{requestConversations.length}
							</span>
						</button>
					)}
				</nav>
			)}
			</div>

			{/* Chat Area. Open and close are STATIC (owner 2026-09-06): the
			    pane appears and disappears in place — no push, no slide.
			    The desktop class stays md:relative and NOT md:static:
			    ThemeBackdrop is absolute inset-0 and needs this pane as its
			    positioned ancestor; static let it resolve against the whole
			    MessageBox and paint over the inbox list. */}
			<AnimatePresence initial={false}>
			{vividOpen ? (
				<motion.div
					key="vivid"
					{...threadSlide}
					className="absolute inset-0 z-10 flex min-w-0 flex-col p-0 md:relative md:inset-auto md:z-auto md:flex-1 md:border-l md:border-hairline md:p-3"
				>
					<VividChat onBack={closeThreadShallow} />
				</motion.div>
			) : activeConversation ? (
				<motion.div
					key={activeConversation._id}
					{...threadSlide}
					style={themeVars(chatTheme, themeMode)}
					className="absolute inset-0 z-10 flex min-w-0 flex-col p-0 md:relative md:inset-auto md:z-auto md:flex-1 md:border-l md:border-hairline md:p-3"
				>
					{/* The long card, same architecture as the inbox: everything
					    from the header to the composer rides inside one rounded
					    surface, inset from the column's edges. On a phone the
					    card IS the screen (owner 2026-09-25): no inset, no radius,
					    so the header fills the top edge. */}
					{/* The card's frost is the theme's own chrome when the theme has
					    a ground of its own; the app frost on the house theme. */}
					<div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-none backdrop-blur-xl [background:var(--chat-card-bg,var(--chat-frost))] md:rounded-2xl">
					{/* This chat's picture (per-chat theme, else the profile's).
					    Only the message list floats on it: the header and the
					    composer keep a band of the page colour, or the chrome
					    reads as mush over the photograph. */}
					<ThemeBackdrop wallpaper={chatTheme.wallpaper} houseDoodle />
					<div
						className={clsx(
							// A pill, not a band (owner 2026-09-20): the name and
							// the actions ride in one rounded container floating on
							// the thread's own background, phone and desktop alike.
							// No blur of its own — the card underneath carries one,
							// and blur inside blur blurs the card's own fill.
							// The avatar is 40px in a 56px pill, so the ring of space
							// around it is 8px top and bottom; the sides match it now
							// instead of running 12-16px wide (owner 2026-09-20).
							// chat-chrome, not glass-frost (owner 2026-09-20): the chat's own
							// theme reaches the bar. On the house theme the two are the
							// same fill; on any other the bar takes the ground's colour
							// and its own ink (see chromeOf in chatTheme.ts).
							// A phone gets the whole top edge, square, no inset (owner
							// 2026-09-25: "it should fill the top, no radius"); the
							// floating pill is a desktop shape.
							// Title header (owner pick 2026-10-07): a quiet bar with a hairline
							// under it, replacing the floating pill; the name card and the
							// menus hang from it.
							// No hairline (owner 2026-10-16, "sleek"): the bar's own frost
							// separates it from the thread.
							"chat-chrome relative z-10 flex h-14 shrink-0 items-center gap-2 px-2 md:mx-3 md:mt-3 md:h-16 md:rounded-pill md:px-3 md:shadow-pop md:backdrop-blur-xl",
						)}
					>
						<div className="flex min-w-0 flex-1 items-center gap-2 md:gap-3">
							<button
								type="button"
								onClick={() => {
									// Shallow, like the open, and a real step back
									// when the chat was opened from the inbox, so the
									// list is exactly as you left it and the inbox's
									// own back leaves Messages.
									closeThreadShallow();
								}}
								aria-label="Back to conversations"
								className="md:hidden h-10 w-10 shrink-0 flex items-center justify-center rounded-pill bg-primary/5 ring-1 ring-inset ring-hairline text-primary hover:bg-primary/10 transition-colors"
							>
								<ArrowLeft className="w-5 h-5" />
							</button>
							{/* The face and the name open the profile. Tapping the
							    person you are talking to and having nothing happen is
							    the first thing anyone tries in a thread. */}
							{/* DM header links to the peer's profile; a group header
							    opens the member sheet — a group has no one profile. */}
							{isGroupThread ? (
								<button
									type="button"
									onClick={() => !iLeftGroup && setGroupSheetOpen(true)}
									className="-my-1 flex min-w-0 items-center gap-2 rounded-xl px-1 py-1 text-left transition-colors hover:bg-primary/5 md:gap-3"
								>
									<span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-pill [background:var(--chat-chrome-chip,var(--ws-bg-chip))]">
										{headerIdentity.avatar ? (
											<SafeAvatar
												src={headerIdentity.avatar}
												width={40}
												height={40}
												className="h-10 w-10 rounded-pill object-cover"
												alt="group"
											/>
										) : (
											<Users className="h-5 w-5 text-muted" />
										)}
									</span>
									<div className="min-w-0">
										<h2 className="truncate font-semibold leading-tight text-[calc(16px*var(--ws-fs))]">
											{headerIdentity.title}
										</h2>
										{/* Keyed by STATE, not by text: the line rolls when typing
										    starts or stops, never when a name or the count moves. */}
										<AnimatePresence mode="wait" initial={false}>
											{chat.typers.length > 0 ? (
												<motion.p
													key="typing"
													{...swap}
													className="truncate font-sans text-[calc(13px*var(--ws-fs))] leading-tight text-muted"
												>
													{groupActivityLine(chat.typers)}
												</motion.p>
											) : (
												<motion.p
													key="members"
													{...swap}
													className="truncate font-sans text-[calc(13px*var(--ws-fs))] leading-tight text-muted"
												>
													{headerIdentity.memberCount ?? 0} members
												</motion.p>
											)}
										</AnimatePresence>
									</div>
								</button>
							) : (
								<button
									ref={nameCard.ref}
									type="button"
									onClick={nameCard.toggle}
									aria-haspopup="dialog"
									aria-expanded={nameCard.open}
									className="-my-1 flex min-w-0 cursor-pointer items-center gap-2 rounded-xl px-1 py-1 text-left transition-colors hover:bg-primary/5 md:gap-3"
								>
								<span className="relative shrink-0">
									<SafeAvatar
										src={activeConversation.otherParticipant?.avatar}
										width={40}
										height={40}
										className="h-10 w-10 rounded-pill object-cover"
										alt="avatar"
									/>
									{/* The dot belongs on the face, not in a line of text
									    below it — it is the first thing you look for. */}
									{/* Presence flips rarely, so the dot may land and leave;
									    one already there when the thread opens does not. */}
									<AnimatePresence initial={false}>
										{peerOnline && (
											<motion.span
												key="online"
												aria-hidden
												{...pop}
												className="absolute bottom-0 right-0 h-3 w-3 rounded-pill bg-success ring-2 ws-cue-online [--tw-ring-color:var(--chat-chrome-solid,var(--ws-bg-page))]"
											/>
										)}
									</AnimatePresence>
								</span>
								<div className="min-w-0">
									<h2 className="flex items-center gap-1 font-semibold leading-tight text-[calc(16px*var(--ws-fs))] truncate">
										<span className="min-w-0 truncate">
											{activeConversation.otherParticipant?.firstName}{" "}
											{activeConversation.otherParticipant?.lastName}
										</span>
										<UserBadges
											isVerified={
												(activeConversation.otherParticipant as any)
													?.isVerified
											}
											verification={
												(activeConversation.otherParticipant as any)
													?.verification
											}
											badges={
												(activeConversation.otherParticipant as any)
													?.badges
											}
											size={14}
										/>
									</h2>
									{/* Six states share this line. Keyed by STATE, so the old
									    one lifts out and the new one rises in, while a moving
									    "last seen" inside a state never replays it. */}
									<AnimatePresence mode="wait" initial={false}>
										{!isConnected ? (
											<motion.p
												key="offline"
												{...swap}
												className="truncate font-sans text-[calc(13px*var(--ws-fs))] text-danger"
											>
												Waiting for network…
											</motion.p>
										) : chat.peerRecording ? (
											<motion.p
												key="recording"
												{...swap}
												className="truncate font-sans text-[calc(13px*var(--ws-fs))] leading-tight text-muted"
											>
												recording audio…
											</motion.p>
										) : chat.peerTyping ? (
											<motion.p
												key="typing"
												{...swap}
												className="truncate font-sans text-[calc(13px*var(--ws-fs))] leading-tight text-muted"
											>
												typing…
											</motion.p>
										) : peerOnline ? (
											// No dot here: the avatar already carries one, and
											// two green dots for one fact read as two facts.
											<motion.p
												key="online"
												{...swap}
												className="truncate font-sans text-[calc(13px*var(--ws-fs))] leading-tight text-success"
											>
												Online
											</motion.p>
										) : (activeConversation.otherParticipant as any)
												?.lastSeenAt ? (
											<motion.p
												key="seen"
												{...swap}
												// Clock time in the reader's timezone; the server's differs.
												suppressHydrationWarning
												className="truncate font-sans text-[calc(13px*var(--ws-fs))] leading-tight text-muted"
											>
												Last seen{" "}
												{formatLastSeen(
													(activeConversation.otherParticipant as any)
														.lastSeenAt,
												)}
											</motion.p>
										) : (
											<motion.p
												key="handle"
												{...swap}
												className="truncate font-sans text-[calc(13px*var(--ws-fs))] leading-tight text-muted"
											>
												@{activeConversation.otherParticipant?.username}
											</motion.p>
										)}
									</AnimatePresence>
								</div>
								</button>
							)}
						</div>
					{/* Title header actions (owner pick 2026-10-07): one labelled Call
					    that opens Voice and Video, search, and an overflow menu. A
					    phone keeps Call and the overflow, which opens the More sheet. */}
					<div className="flex shrink-0 items-center gap-1.5 md:gap-2">
						{unreadElsewhere > 0 && !threadAtBottom && (
							<button
								type="button"
								onClick={() => closeThreadShallow()}
								className="flex h-7 cursor-pointer items-center gap-1.5 rounded-pill bg-brand/15 px-2.5 font-sans text-[calc(11.5px*var(--ws-fs))] font-bold text-brand md:hidden"
							>
								<span aria-hidden className="h-1.5 w-1.5 rounded-pill bg-brand" />
								{unreadElsewhere} unread
							</button>
						)}
						<motion.button
							ref={callMenu.ref}
							{...press}
							type="button"
							onClick={callMenu.toggle}
							aria-haspopup="menu"
							aria-expanded={callMenu.open}
							// Ghost buttons split by hairlines, no fills or borders
							// (owner 2026-10-16). The brand stays on the glyph.
							className={clsx(
								// WorldStreet Chat Icon Button language (Figma): a wash
								// pill with a hairline ring; the brand stays on the glyph.
								"flex h-10 cursor-pointer items-center gap-1.5 rounded-pill bg-primary/5 px-3.5 font-sans text-[calc(13.5px*var(--ws-fs))] font-medium text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10",
								callMenu.open && "bg-primary/10",
							)}
						>
							<Phone className="h-4 w-4 text-brand" strokeWidth={2.4} />
							Call
							<PhCaretDown size={12} weight="bold" className={clsx("text-subtle transition-transform", callMenu.open && "rotate-180")} />
						</motion.button>
						<span className="hidden md:inline-flex">
						<GlassTip label="Search in chat">
						<motion.button
							{...press}
							type="button"
							onClick={() => setSearchOpen(true)}
							aria-label="Search this chat"
							className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-primary/5 text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
						>
							<RiSearchLine size={19} />
						</motion.button>
						</GlassTip>
						</span>
						<motion.button
							ref={moreMenu.ref}
							{...press}
							type="button"
							onClick={() => (isPhone() ? setMoreOpen(true) : moreMenu.toggle())}
							aria-label="More"
							aria-haspopup="menu"
							aria-expanded={moreMenu.open}
							className={clsx(
								"flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-primary/5 text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10",
								moreMenu.open && "bg-primary/10",
							)}
						>
							<RiMore2Fill size={19} />
						</motion.button>
					</div>
					</div>

					{/* Halo popovers (owner pick, round 3): who you're reaching first,
					    then the actions as round chips. */}
					<Popover anchor={callMenu.ref} open={callMenu.open} onClose={callMenu.close} label="Call" width={272}>
						<div className="flex flex-col items-center gap-4 px-3 pb-3 pt-4">
							{threadIdentity}
							<HaloChips>
								<HaloChip
									icon={<Phone className="h-5 w-5" />}
									label="Voice call"
									onClick={() => {
										callMenu.close();
										startThreadCall(false);
									}}
								/>
								<HaloChip
									icon={<Video className="h-5 w-5" />}
									label="Video call"
									tone="brand"
									onClick={() => {
										callMenu.close();
										startThreadCall(true);
									}}
								/>
							</HaloChips>
						</div>
					</Popover>

					<Popover
						anchor={moreMenu.ref}
						open={moreMenu.open}
						onClose={() => {
							moreMenu.close();
							setMuteOpen(false);
						}}
						label="More"
						width={280}
					>
						{moreBody(() => moreMenu.close())}
					</Popover>

					{!isGroupThread && (
						<Popover anchor={nameCard.ref} open={nameCard.open} onClose={nameCard.close} label="Profile card" align="start" width={320}>
							<div className="flex flex-col items-center gap-4 px-3 pb-3 pt-4">
								{threadIdentity}
								<HaloChips>
									<HaloChip
										icon={<PhUserCircle size={20} />}
										label="Profile"
										onClick={() => {
											nameCard.close();
											router.push(`/profile/${activeConversation.otherParticipant?.username ?? ""}`);
										}}
									/>
									<HaloChip
										icon={<Phone className="h-5 w-5" />}
										label="Call"
										onClick={() => {
											nameCard.close();
											startThreadCall(false);
										}}
									/>
									<HaloChip
										icon={<PhWallet size={20} weight="bold" />}
										label="Pay"
										tone="brand"
										onClick={() => {
											nameCard.close();
											setShowSendMoney(true);
										}}
									/>
								</HaloChips>
							</div>
						</Popover>
					)}

					{/* The switcher (phones, owner pick 2026-10-07): faces of the
					    chats you are likely to jump to, under the header. Tap only,
					    never swipe: a sideways swipe would fight the iOS back
					    gesture and swipe-to-reply. It folds away while you read
					    back through history and returns at the newest message;
					    the header's unread chip stands in for it meanwhile. */}
					<AnimatePresence initial={false}>
						{switcherFaces.length >= 2 && threadAtBottom && (
							<motion.div key="switcher" {...collapse} className="relative z-10 shrink-0 overflow-hidden md:hidden">
								<div className="chat-chrome flex items-center gap-2.5 border-b border-hairline px-3.5 pb-2.5 pt-2">
									<span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-pill ring-2 ring-brand">
										<span className="relative h-8 w-8 overflow-hidden rounded-pill bg-raised">
											<SafeAvatar src={headerIdentity.avatar} />
										</span>
									</span>
									{switcherFaces.map((c) => {
										const id = conversationIdentity(c as never);
										return (
											<button
												key={c._id}
												type="button"
												onClick={() => openFromRail(c)}
												aria-label={id.title}
												className="relative flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-pill"
											>
												<span className="relative h-8 w-8 overflow-hidden rounded-pill bg-raised">
													{id.avatar ? <SafeAvatar src={id.avatar} /> : <Users className="m-2 h-4 w-4 text-muted" />}
												</span>
												{c.unreadCount > 0 && (
													<span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-pill bg-brand ring-2 ring-page" />
												)}
											</button>
										);
									})}
									<button
										type="button"
										onClick={() => closeThreadShallow()}
										className="ml-auto flex h-[30px] shrink-0 cursor-pointer items-center rounded-pill bg-primary/5 px-3 font-sans text-[calc(12.5px*var(--ws-fs))] font-semibold text-muted transition-colors hover:text-primary"
									>
										All
									</button>
								</div>
							</motion.div>
						)}
					</AnimatePresence>

					<div
						ref={threadPaneRef}
						className="relative flex-1 min-h-0 flex flex-col"
						onDragOver={(e) => {
							if (e.dataTransfer.types.includes("Files")) {
								e.preventDefault();
								setDragOver(true);
							}
						}}
						onDragLeave={(e) => {
							if (e.currentTarget === e.target) setDragOver(false);
						}}
						onDrop={(e) => {
							e.preventDefault();
							setDragOver(false);
							addFiles(Array.from(e.dataTransfer.files ?? []));
						}}
					>
						{!activeConversation.isInvite && (
							<div className="relative z-10 shrink-0">
								{isGroupThread && (
									<CallJoinBar
										call={activeConversation.call}
										starterName={
											activeConversation.call?.startedBy === myProfileId
												? "you"
												: groupRoster.find((r) => r.id === activeConversation.call?.startedBy)?.name
										}
										onJoin={(video) =>
											joinCall({
												conversationId: activeConversation._id,
												peer: { id: activeConversation._id, name: headerIdentity.title, avatar: headerIdentity.avatar, username: "" },
												isVideo: video,
											})
										}
									/>
								)}
								<PinsBar
									conversationId={activeConversation._id}
									pinIds={activeConversation.pins ?? []}
									canUnpin={!isGroupThread || activeConversation.myRole !== "member"}
									onJump={jumpToMessage}
									onUnpin={(id) => setPinned(id, false)}
								/>
							</div>
						)}
						{/* The wash only fades, it is the size of the pane; the chip is
						    the small thing that lands. */}
						<AnimatePresence>
							{dragOver && (
								<motion.div
									key="drop"
									{...fade}
									className="pointer-events-none absolute inset-2 z-20 flex items-center justify-center rounded-xl border-2 border-dashed"
									style={{ borderColor: "var(--chat-accent, var(--ws-brand-primary))", background: "color-mix(in srgb, var(--chat-ground, var(--ws-bg-page)) 60%, transparent)" }}
								>
									<motion.span
										{...pop}
										className="rounded-pill px-4 py-2 font-sans text-[calc(13px*var(--ws-fs))] font-semibold"
										style={{ background: "var(--chat-pill-bg, var(--ws-bg-raised))", color: "var(--chat-ground-ink, var(--ws-text-primary))" }}
									>
										Drop to send
									</motion.span>
								</motion.div>
							)}
						</AnimatePresence>
						{/* chat-ground: the floor between the bars reads the theme's
						    ground inks. Never on the pane above, which carries the
						    variables themselves. */}
						<div className="chat-ground relative z-10 flex min-h-0 flex-1 flex-col">
						{activeConversation.isInvite ? (
							<InviteCard
								name={headerIdentity.title}
								avatar={headerIdentity.avatar}
								memberCount={activeConversation.memberCount}
								invitedBy={activeConversation.invite?.by as any}
								expiresAt={activeConversation.invite?.expiresAt}
								busy={inviteBusy}
								onJoin={() => void acceptRequest(activeConversation._id)}
								onDecline={() => void declineRequest(activeConversation._id)}
							/>
						) : (
						<ThreadList
							ref={virtuosoRef}
							threadId={activeConversation._id}
							messages={messages as never}
							myProfileId={myProfileId ?? ""}
							flashedId={flashedId}
							peerName={
								activeConversation.otherParticipant?.firstName ||
								activeConversation.otherParticipant?.username ||
								""
							}
							peerTyping={chat.peerTyping}
							peerRecording={chat.peerRecording}
							isGroup={isGroupThread}
							deliveredAt={isGroupThread ? null : chat.deliveredAt}
							// Reciprocal: with receipts off you stop seeing theirs
							// too, so the newest bubble stops at Delivered.
							readAt={
								isGroupThread || !prefs.privacy.readReceipts
									? null
									: chat.readAt
							}
							peerReadUpTo={
								prefs.privacy.readReceipts ? peerReadUpTo : null
							}
							pendingNew={pendingNew}
							loading={isLoadingMessages}
							peerAvatar={activeConversation.otherParticipant?.avatar}
							myAvatar={me?.avatar || user?.imageUrl || undefined}
							peer={{
								name: headerIdentity.title,
								username: activeConversation.otherParticipant?.username,
								avatar: headerIdentity.avatar,
							}}
							unreadAtOpen={unreadAtOpen}
							onLoadOlder={loadOlder}
							onAtBottomChange={handleAtBottom}
							onShowNew={() => scrollToBottom()}
							handlers={bubbleHandlers}
						/>
						)}
						</div>
					</div>

					{/* shrink-0 + pb-safe: the composer is the flex row that must never
					    be squeezed out, and it sits on the iOS home indicator. */}
					<div
						className={clsx(
							"relative z-10 shrink-0 px-3 pb-safe pt-2 sm:px-4 md:mx-auto md:w-full md:max-w-[60rem] lg:px-8",
							// No band of page colour behind this any more: every bar in
							// the zone carries the theme's own near-opaque chrome fill.
							hasPicture && "pb-3",
						)}
					>
						{/* What you are answering, above the input, with a way out.
						    Sending clears it; so does Escape, because a reply you
						    cannot cancel is a trap. */}
						{/* A wrapper owns the height, so the thread's bottom edge glides
						    instead of jolting; the chip keeps its own classes. It is
						    shorter than the list's 80px at-bottom threshold, so the
						    list settles the same whether this snaps or glides. */}
						<AnimatePresence initial={false}>
						{replyTarget && (
							/* Same modern quote grammar as the bubbles: soft inset
							   chip, gold name, no border bar. */
							<motion.div key="reply" {...collapse} className="overflow-hidden">
							<div className="chat-chrome mb-2 flex items-center gap-2 rounded-[10px] px-3 py-2">
								<span className="flex min-w-0 flex-1 flex-col gap-0.5">
									<span className="truncate font-sans text-[calc(12.5px*var(--ws-fs))] font-medium text-muted">
										Replying to{" "}
										{replyTarget.sender?._id === myProfileId
											? "yourself"
											: `@${replyTarget.sender?.username ?? ""}`}
									</span>
									<span className="truncate font-sans text-[calc(13.5px*var(--ws-fs))] text-primary">
										{quotedPreview(replyTarget)}
									</span>
								</span>
								<button
									type="button"
									onClick={() => setReplyTarget(null)}
									aria-label="Cancel reply"
									className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-pill text-subtle transition-colors hover:bg-primary/5 hover:text-primary"
								>
									<RiCloseLine size={15} />
								</button>
							</div>
							</motion.div>
						)}
						</AnimatePresence>
						{/* Mini player (register 88): the note keeps playing while you
						    scroll or read; the bar keeps its controls in reach. */}
						{/* Same wrapper as the reply chip: it mounts on play and leaves
						    on pause, and used to snap the thread's edge both ways. */}
						<AnimatePresence initial={false}>
						{voiceBar?.id && voiceBar.playing && (
							<motion.div key="voice" {...collapse} className="overflow-hidden">
							<div className="chat-chrome mb-2 flex items-center gap-2 rounded-[10px] px-2 py-1.5">
                    <RiVoiceprintFill
                      size={16}
                      className="ml-1 shrink-0 text-primary"
                    />
								<button
									type="button"
									onClick={() => voiceBar.id && jumpToMessage(voiceBar.id)}
									className="min-w-0 flex-1 cursor-pointer text-left"
								>
									<span className="block truncate font-sans text-[calc(12px*var(--ws-fs))] font-semibold text-primary">
										Voice note
									</span>
									<span className="mt-1 block h-[3px] w-full overflow-hidden rounded-pill bg-primary/10">
										<span
											ref={voiceBarFillRef}
											className="block h-full w-full origin-left rounded-pill [background:var(--chat-chrome-ink)]"
											// Initial value only; the subscription above paints it
											// every frame. A constant, so React never overwrites it.
											style={{ transform: "scaleX(0)" }}
										/>
									</span>
								</button>
								<span className="shrink-0 font-sans text-[calc(11px*var(--ws-fs))] tabular-nums text-muted">
									{Math.floor(voiceBar.time / 60)}:
									{String(Math.floor(voiceBar.time % 60)).padStart(2, "0")}
								</span>
								<button
									type="button"
									onClick={toggleVoicePlayback}
									aria-label="Pause voice note"
									className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-pill text-primary transition-colors hover:bg-primary/5"
								>
									<RiPauseFill size={18} />
								</button>
							</div>
							</motion.div>
						)}
						</AnimatePresence>
						{/* The tray (register 62-63): thumbs, per-image caption for
						    the selected one, HD chip, and the editor a tap away. */}
						<AnimatePresence initial={false}>
						{attachments.length > 0 && (
							// Rises in place; the height still snaps, on purpose. The
							// tray is taller than the list's 80px at-bottom threshold:
							// a snap re-pins the newest message, a gliding shrink would
							// leave it part covered.
							<motion.div
								key="tray"
								variants={staggerItem}
								initial="hidden"
								animate="show"
								exit="exit"
								className="chat-chrome mb-2 rounded-xl p-2"
							>
								<div className="flex items-center gap-2 overflow-x-auto pb-0.5">
									{/* The first batch arrives with the tray; a file added
									    or removed after that lands and leaves on its own. */}
									<AnimatePresence initial={false}>
									{attachments.map((att) => (
										<motion.div
											key={att.id}
											{...pop}
											onClick={() => setSelectedAttId(att.id)}
											className={clsx(
												"relative h-[72px] w-[72px] shrink-0 cursor-pointer overflow-hidden rounded-[10px] [background:var(--chat-chrome-chip,var(--ws-bg-chip))]",
												selectedAtt?.id === att.id
													? "ring-2 [--tw-ring-color:var(--chat-chrome-accent,var(--ws-brand-primary))]"
													: "ring-1 ring-hairline",
											)}
										>
											{att.kind === "image" ? (
												// eslint-disable-next-line @next/next/no-img-element
												<img
													src={att.previewUrl}
													alt=""
													className="h-full w-full object-cover"
												/>
											) : (
												<video
													src={att.previewUrl}
													muted
													playsInline
													className="h-full w-full object-cover"
												/>
											)}
											{att.caption.trim() && (
												<span className="absolute inset-x-0 bottom-0 h-[3px] [background:var(--chat-chrome-accent,var(--ws-brand-primary))] opacity-80" />
											)}
											<button
												type="button"
												onClick={(e) => {
													e.stopPropagation();
													removeAttachment(att.id);
												}}
												aria-label="Remove attachment"
												className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-pill bg-scrim text-primary transition-colors hover:bg-page"
											>
												<RiCloseLine size={14} />
											</button>
											{att.kind === "image" && (
												<button
													type="button"
													onClick={(e) => {
														e.stopPropagation();
														setEditingAttId(att.id);
													}}
													aria-label="Edit image"
													className="absolute bottom-1 right-1 flex h-7 w-7 items-center justify-center rounded-pill bg-scrim text-primary transition-colors hover:bg-page"
												>
													<RiPencilLine size={13} />
												</button>
											)}
										</motion.div>
									))}
									</AnimatePresence>
									{attachments.length < 8 && (
										<button
											type="button"
											onClick={() => fileInputRef.current?.click()}
											aria-label="Add another file"
											className="flex h-[72px] w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] bg-primary/5 text-muted transition-colors hover:bg-primary/5 hover:text-primary"
										>
											<RiAddLine size={18} />
										</button>
									)}
									{/* HD = a lighter cap, never the original (register 66). */}
									<motion.button
										{...press}
										type="button"
										onClick={toggleHd}
										aria-pressed={hdSend}
										aria-label="Send in higher quality"
										title="Send in higher quality"
										className={clsx(
											"ml-auto flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center self-center rounded-pill transition-colors",
											hdSend
												? "[background:var(--chat-mine)] [color:var(--chat-mine-ink)]"
												: "bg-primary/10 text-muted hover:text-primary",
										)}
									>
										<RiHdLine size={16} />
									</motion.button>
								</div>
								{selectedAtt && (
									<input
										value={selectedAtt.caption}
										onChange={(e) =>
											setAttachments((prev) =>
												prev.map((a) =>
													a.id === selectedAtt.id
														? { ...a, caption: e.target.value }
														: a,
												),
											)
										}
										placeholder={
											attachments.length > 1
												? `Caption for item ${attachments.findIndex((a) => a.id === selectedAtt.id) + 1} of ${attachments.length}`
												: "Add a caption…"
										}
										className="mt-2 w-full rounded-[7px] bg-transparent px-1.5 py-1 font-sans text-[length:max(16px,calc(13px*var(--ws-fs)))] md:text-[calc(13px*var(--ws-fs))] text-primary outline-none placeholder:text-subtle"
									/>
								)}
							</motion.div>
						)}
						</AnimatePresence>

						{editingAtt && (
							<MediaEditor
								file={editingAtt.file}
								title="Edit image"
								onClose={() => setEditingAttId(null)}
								onSave={({ file }) =>
									applyEditedAttachment(editingAtt.id, file)
								}
							/>
						)}

						{/* One slot, four states, keyed by state: Accept handing over
						    to the composer is the moment that matters. Nothing plays
						    when a thread opens (initial false). */}
						<AnimatePresence mode="wait" initial={false}>
						{activeConversation.isRequestForMe ? (
							// The decision sits where the reply would (owner pick,
							// Instagram): a slim bar in the composer's place.
							<motion.div
								key="request"
								{...swap}
								className="chat-chrome flex items-center gap-2 rounded-xl px-3 py-2"
							>
								<span className="min-w-0 flex-1 font-sans text-[calc(12px*var(--ws-fs))] text-muted">
									{activeConversation.isInvite
										? "Join to read what's been said."
										: "Accept to reply. They won't know you've seen this."}
								</span>
								<button
									type="button"
                      onClick={() =>
                        void declineRequest(activeConversation._id)
                      }
									className="h-8 shrink-0 cursor-pointer rounded-pill px-3 font-sans text-[calc(12px*var(--ws-fs))] font-medium text-danger transition-colors hover:bg-primary/5"
								>
									{activeConversation.isInvite ? "Decline" : "Delete"}
								</button>
								<button
									type="button"
									onClick={() => void acceptRequest(activeConversation._id)}
									className="h-8 shrink-0 cursor-pointer rounded-pill px-3.5 font-sans text-[calc(12px*var(--ws-fs))] font-semibold transition-opacity [background:var(--chat-mine)] [color:var(--chat-mine-ink)] hover:opacity-90"
								>
									{activeConversation.isInvite ? "Join" : "Accept"}
								</button>
							</motion.div>
						) : iLeftGroup ? (
							<motion.div
								key="left"
								{...swap}
								className="chat-chrome flex h-[52px] items-center justify-center rounded-2xl px-4"
							>
								<span className="font-sans text-[calc(13px*var(--ws-fs))] text-muted">
									You left this group
								</span>
							</motion.div>
						) : isGroupThread &&
						activeConversation.adminsOnly &&
						activeConversation.myRole === "member" ? (
							<motion.div
								key="admins"
								{...swap}
								className="chat-chrome flex h-[52px] items-center justify-center rounded-2xl px-4"
							>
								<span className="font-sans text-[calc(13px*var(--ws-fs))] text-muted">
									Only admins can send messages in this group
								</span>
							</motion.div>
						) : (
						<motion.div
							key="composer"
							{...swap}
							className="relative flex items-center gap-2 sm:gap-3"
						>
							{/* Hidden File Input */}
							<input
								type="file"
								ref={fileInputRef}
								className="hidden"
								multiple
								accept="image/*,video/*"
								onChange={handleFileSelect}
							/>
							<input
								type="file"
								ref={audioInputRef}
								className="hidden"
								accept="audio/*"
								onChange={(e) => {
									const f = e.target.files?.[0];
									e.target.value = "";
									if (f) void sendAudioFile(f);
								}}
							/>
							<ComposerInput
								ref={composerRef}
								disabled={false}
								hasAttachment={attachments.length > 0}
								gifEnabled={Boolean(GIPHY_KEY)}
								onSend={(text) => sendMessage(text)}
								onTyping={chat.notifyTyping}
								onStopTyping={chat.notifyStoppedTyping}
								onAttach={openAttach}
								onMoney={() => setShowSendMoney(true)}
								onGif={() => setShowGifPicker(true)}
								onFiles={addFiles}
								onRecordStart={(startPoint) => setRecording(startPoint)}
								mentionCandidates={
									isGroupThread
										? groupVividId
											? [{ id: groupVividId, name: "Vivid", username: "vivid", orb: true }, ...groupRoster]
											: groupRoster
										: undefined
								}
							/>
							{/* The recorder overlays the pill; gesture listeners live
							    on window, so this mount order is never fragile. */}
							{recording && (
								<VoiceRecorder
									start={recording}
									onSend={(blob, meta) => {
										setRecording(null);
										void sendVoiceNote(blob, meta);
									}}
									onClose={() => setRecording(null)}
									onError={(msg) => toast.error(msg)}
									onSignal={chat.notifyRecording}
								/>
							)}
						</motion.div>
						)}
						</AnimatePresence>
					</div>
					</div>
				</motion.div>
			) : (
				<div
					key="empty"
					className={clsx(
						"flex-1 flex-col text-muted",
						"hidden md:flex md:border-l md:border-hairline md:p-3",
					)}
				>
					<div className="ws-default-chat-wallpaper relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl p-8">
						{/* Blocked on first load by the presence above (the route's own
						    rise covers that); it plays when a closed or deleted
						    thread hands the pane back. */}
						{/* Command (owner pick 2026-10-07): compose-first, like a
						    launcher. One field that finds anyone, and the people
						    you talk to most underneath. */}
						<motion.div {...reveal()} className="flex w-full max-w-[520px] flex-col items-center gap-6">
							<motion.button
								{...press}
								type="button"
								onClick={() => setShowNewConversationModal(true)}
								className="flex h-14 w-full cursor-pointer items-center gap-3 rounded-pill border border-brand/40 bg-surface pl-5 pr-3 text-left shadow-[0_0_28px_color-mix(in_srgb,var(--ws-brand-primary)_16%,transparent)] transition-colors hover:border-brand/70"
							>
								<PhMagnifyingGlass size={19} className="shrink-0 text-brand" />
								<span className="flex-1 truncate font-sans text-[calc(16px*var(--ws-fs))] text-subtle">
									Message someone…
								</span>
								<span className="flex h-8 shrink-0 items-center gap-1.5 rounded-pill bg-brand px-3 font-sans text-[calc(12.5px*var(--ws-fs))] font-bold text-brand-on">
									<RiChatNewLine size={15} />
									{t("messages.newChat")}
								</span>
							</motion.button>
							{inboxConversations.length > 0 && (
								<div className="flex flex-wrap justify-center gap-5">
									{inboxConversations.slice(0, 5).map((c) => {
										const id = conversationIdentity(c as never);
										return (
											<button
												key={c._id}
												type="button"
												onClick={() => openFromRail(c)}
												className="group/face flex w-14 cursor-pointer flex-col items-center gap-1.5"
											>
												<span className="relative h-12 w-12 overflow-hidden rounded-pill bg-raised ring-2 ring-transparent transition-shadow group-hover/face:ring-brand/60">
													{id.avatar ? <SafeAvatar src={id.avatar} /> : <Users className="m-3.5 h-5 w-5 text-muted" />}
												</span>
												<span className="w-full truncate text-center font-sans text-[calc(12px*var(--ws-fs))] text-muted">
													{id.title.split(" ")[0]}
												</span>
											</button>
										);
									})}
								</div>
							)}
					</motion.div>
					</div>
				</div>
			)}
			</AnimatePresence>

			{/* The send flight (owner pick): text lifts from the field, rounds
			    into a bubble and lands where the optimistic bubble appears. */}
			<AnimatePresence>
				{flight && (
					<motion.div
						key={flight.key}
						initial={{
							left: flight.from.left,
							top: flight.from.top,
							width: flight.from.width,
							borderRadius: 999,
							opacity: 0.95,
						}}
						animate={{
							left: flight.to.left,
							top: flight.to.top,
							width: flight.to.width,
							borderRadius: 22,
							opacity: 1,
						}}
						exit={{ opacity: 0, transition: { duration: 0.1 } }}
						transition={{ duration: DUR.slow, ease: EASE }}
						onAnimationComplete={() => setFlight(null)}
						// It renders outside the thread pane, so it carries the chat's
						// own variables; without them it wore the inbox's theme.
						style={themeVars(chatTheme, themeMode)}
						className="pointer-events-none fixed z-modal max-h-24 overflow-hidden px-4 py-2.5 font-sans text-sm leading-relaxed [color:var(--chat-accent-ink,var(--ws-brand-on-primary))]"
					>
						{/* The fill fades in as its own layer. framer cannot mix a
						    colour out of a var(), and the literal cyan it started
						    from tinted every theme's bubble in mid-flight. */}
						<motion.span
							aria-hidden
							initial={{ opacity: 0 }}
							animate={{ opacity: 1 }}
							transition={{ duration: DUR.slow, ease: EASE }}
							className="absolute inset-0 [background:var(--chat-accent,var(--ws-brand-primary))]"
						/>
						<span className="relative">{flight.text}</span>
					</motion.div>
				)}
			</AnimatePresence>

			{/* New Conversation Modal */}
			<GifPicker
				open={showGifPicker}
				onClose={() => setShowGifPicker(false)}
				onPick={(url) => void sendGif(url)}
			/>
						{groupSheetOpen && activeConversation && isGroupThread && myProfileId && (
				<GroupSheet
					open={groupSheetOpen}
					onClose={() => setGroupSheetOpen(false)}
					conversationId={activeConversation._id}
					currentClerkId={user?.id || ""}
					myProfileId={myProfileId}
					// The sheet reads the group itself and stays open through
					// every action; the inbox row and header refetch behind it.
					onChanged={() => {
						void fetchConversations();
					}}
					onOpenRequests={() => setJoinRequestsFor(activeConversation)}
					epoch={groupEpoch}
					onLeft={() => {
						// Purge NOW — the refetch confirms, but stale local state
						// is exactly how a left group reopened with a live
						// composer (audit finding 3).
						const goneId = activeConversation._id;
            setConversations((prev) => prev.filter((c) => c._id !== goneId));
						setMessageCache((prev) => {
							const { [goneId]: _gone, ...rest } = prev;
							return rest;
						});
						void fetchConversations();
						closeThreadShallow();
					}}
				/>
			)}
			<GroupCreateModal
				isOpen={showGroupCreate}
				onClose={() => setShowGroupCreate(false)}
				currentUserId={user?.id || ""}
				onCreated={(cid) => {
					void fetchConversations();
					router.push(`/messages/${cid}`);
				}}
			/>
			<MessageSettingsSheet
				open={msgSettingsOpen}
				onClose={() => setMsgSettingsOpen(false)}
			/>
			{joinRequestsFor && (
				<JoinRequestsSheet
					open
					onClose={() => setJoinRequestsFor(null)}
					conversationId={joinRequestsFor._id}
					name={conversationIdentity(joinRequestsFor as never).title}
					onChanged={() => void fetchConversations()}
				/>
			)}
			{reportOpen && activeConversation?.otherParticipant?._id && (
				<ReportSheet
					targetType="user"
					targetId={activeConversation.otherParticipant._id}
					subject={`@${activeConversation.otherParticipant.username}`}
					canBlock
					onBlock={() => void blockPeer()}
					onClose={() => setReportOpen(false)}
				/>
			)}
			<ConfirmModal
				isOpen={blockConfirmOpen}
				onClose={() => setBlockConfirmOpen(false)}
				onConfirm={() => {
					setBlockConfirmOpen(false);
					void blockPeer();
				}}
				title={`Block @${activeConversation?.otherParticipant?.username ?? ""}?`}
				message="They won't be able to message you or see your posts."
				confirmText="Block"
				isDestructive
			/>
			{activeConversation && (
				<SendMoneySheet
					open={showSendMoney}
					onClose={() => {
						setShowSendMoney(false);
						setSendPrefill(null);
					}}
					initialAmountMinor={sendPrefill?.amountMinor}
					initialNote={sendPrefill?.note}
					conversationId={activeConversation._id}
					peerName={
						activeConversation.otherParticipant?.firstName ||
						activeConversation.otherParticipant?.username ||
						"them"
					}
					peerHandle={activeConversation.otherParticipant?.username}
					members={isGroupThread ? groupRoster : undefined}
					// The transfer is appended locally rather than waiting for
					// the Ably round-trip — the sender should see their own
					// receipt the instant it clears.
					onSent={(m) => {
						if (!m?._id) return;
						setMessageCache((prev) => ({
							...prev,
							[activeConversation._id]: [
								...(prev[activeConversation._id] || []),
								m,
							],
						}));
					}}
				/>
			)}
			{/* It had a CSS entrance and no exit: Keep and Delete both cut the
			    card and the scrim in one frame. The card unfolds from its
			    centre, the scrim only fades, and both leave quicker. */}
			<AnimatePresence>
			{pendingDeleteConv && (
				<div
					key="delete-confirm"
					className="fixed inset-0 z-modal flex items-center justify-center"
				>
					<motion.button
						{...fade}
						type="button"
						aria-label="Cancel"
						onClick={() => setPendingDeleteConv(null)}
						className="absolute inset-0 cursor-default bg-scrim"
					/>
					<motion.div
						role="alertdialog"
						aria-modal="true"
						{...menu("center")}
						className="relative w-[320px] rounded-xl bg-surface p-5 shadow-nav"
					>
						<p className="font-sans text-[calc(14.5px*var(--ws-fs))] font-semibold text-primary">
							{pendingDeleteConv.kind === "group"
								? pendingDeleteConv.myRole === "owner"
									? "Delete this group?"
									: "Leave this group?"
								: "Delete this conversation?"}
						</p>
						<p className="mt-1 font-sans text-[calc(12.5px*var(--ws-fs))] text-muted">
							{pendingDeleteConv.kind === "group"
								? pendingDeleteConv.myRole === "owner"
									? "The group and its messages are removed for everyone. This can't be undone."
									: "You'll stop receiving messages. The group keeps going without you."
								: "The whole thread is removed for both of you. This can't be undone."}
						</p>
						<div className="mt-4 flex justify-end gap-2">
							<button
								type="button"
								onClick={() => setPendingDeleteConv(null)}
								className="h-9 cursor-pointer rounded-pill bg-raised px-4 font-sans text-[calc(13px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/5"
							>
								Keep
							</button>
							<button
								type="button"
								onClick={() => {
									// Swipe on a group row means LEAVE unless you
									// own it — deletion is the owner's call
									// (audit finding 4, the platform norm).
									if (
										pendingDeleteConv.kind === "group" &&
										pendingDeleteConv.myRole !== "owner"
									) {
                    void leaveGroupFromList(pendingDeleteConv._id);
									} else {
										void declineRequest(pendingDeleteConv._id);
									}
									setPendingDeleteConv(null);
								}}
								className="h-9 cursor-pointer rounded-pill bg-danger px-4 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-white transition-colors hover:opacity-90"
							>
								{pendingDeleteConv.kind === "group" &&
								pendingDeleteConv.myRole !== "owner"
									? "Leave"
									: "Delete"}
							</button>
						</div>
					</motion.div>
				</div>
			)}
			</AnimatePresence>

			{/* Inside AnimatePresence, so the exits in menuStagger really run:
			    closing, reacting and Unsend used to cut the scrim, the bubble
			    and both menus in one frame. The 350ms grace and the click /
			    Escape handlers only ever set state, so they work unchanged,
			    and every button is live from the first frame of the cascade. */}
			<AnimatePresence>
				{msgMenu &&
					(() => {
						// Long-press grammar (owner pick, Instagram): the thread dims
						// and blurs; the PRESSED bubble is repainted sharp above the
						// scrim (its live DOM sits under the blur), with the reaction
						// bar hugging its top edge and the actions its bottom.
						const vw = window.innerWidth;
						const vh = window.innerHeight;
						const r = msgMenu.lift?.rect;
						const alignRight = msgMenu.lift?.mine ?? false;
						const barLeft = r
							? Math.max(
									8,
									Math.min(
										alignRight ? r.left + r.width - 292 : r.left,
										vw - 300,
									),
								)
							: Math.max(8, Math.min(msgMenu.x - 120, vw - 300));
						const barTop = r
							? Math.max(8, r.top - 54)
							: Math.max(8, msgMenu.y - 62);
						const menuLeft = r
							? Math.max(
									8,
									Math.min(
										alignRight ? r.left + r.width - 190 : r.left,
										vw - 198,
									),
								)
							: Math.min(msgMenu.x, vw - 200);
						const menuTop = r
							? Math.min(r.top + r.height + 8, vh - 260)
							: Math.min(msgMenu.y + 8, vh - 220);
						// The full picker adds about 330px to a menu whose top was
						// clamped for three rows (136px), so on a phone it ran off
						// the bottom. The menu rides up by the overflow, as a
						// transform, in step with the picker opening.
						const pickerLift = menuPicker
							? Math.max(
									0,
									Math.min(menuTop - 8, menuTop + 136 + 330 - (vh - 8)),
								)
							: 0;
						// Both unfold from the corner nearest the pressed bubble, and
						// their children cascade (owner 2026-09-20): emoji land one by
						// one with a touch of overshoot, actions rise in sequence.
						const reactionBar = menuStagger(
							alignRight ? "bottom-right" : "bottom-left",
							0.03,
						);
						const actionMenu = menuStagger(
							alignRight ? "top-right" : "top-left",
						);
						return (
							<div
								// One stable key: a reopen during the exit re-enters this
								// overlay instead of stacking a second one.
								key="msg-menu"
								// Painted outside the thread pane, so it carries the
								// chat's variables itself. Without them the lifted copy
								// resolved --chat-mine against the inbox theme and
								// changed colour in a per-chat themed thread.
								style={themeVars(chatTheme, themeMode)}
								className="fixed inset-0 z-modal"
								onClick={() => setMsgMenu(null)}
							>
								{/* The fade sits on the blurred element itself: under a
								    fading ancestor a backdrop blur has nothing to sample
								    and would snap on at the end. */}
								<motion.div
									{...fade}
									className="absolute inset-0 bg-scrim/50 backdrop-blur-[6px]"
								/>
								{msgMenu.lift && (
									// No entrance of its own. It sits exactly on the bubble
									// it copies, so holding still while the thread dims
									// under it IS the lift, and its text is never scaled
									// soft.
									<div
										aria-hidden
										className="pointer-events-none absolute"
										style={{
											left: r!.left,
											top: r!.top,
											width: r!.width,
											height: r!.height,
										}}
										// Our own already-rendered markup, captured verbatim:
										// React escaped the message text on first render.
										dangerouslySetInnerHTML={{ __html: msgMenu.lift.html }}
									/>
								)}
								{!msgMenu.message._id.startsWith("temp-") && (
									<motion.div
										{...reactionBar}
										style={{
											...reactionBar.style,
											left: barLeft,
											top: barTop,
										}}
										className="absolute flex items-center gap-0.5 rounded-pill bg-raised/75 [html[data-ws-theme=platform-light]_&]:bg-surface/90 p-1.5 shadow-pop backdrop-blur-2xl backdrop-saturate-150"
										onClick={(e) => e.stopPropagation()}
									>
										{QUICK_REACTIONS.map((emoji) => (
											<motion.button
												key={emoji}
												variants={staggerPop}
												whileTap={{ scale: 0.82 }}
												type="button"
												onClick={() => {
													reactTo(msgMenu.message, emoji);
													setMsgMenu(null);
												}}
												aria-label={`React ${emoji}`}
												className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill text-[calc(21px*var(--ws-fs))] transition-colors hover:bg-primary/[0.08]"
											>
												{emoji}
											</motion.button>
										))}
										<motion.button
											variants={staggerPop}
											// Same dip as its six siblings.
											whileTap={{ scale: 0.82 }}
											type="button"
											onClick={() => setMenuPicker((v) => !v)}
											aria-label="More reactions"
											aria-expanded={menuPicker}
											className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-pill text-muted transition-colors hover:bg-primary/[0.06] hover:text-primary"
										>
											<Plus className="h-4 w-4" />
										</motion.button>
									</motion.div>
								)}
								{/* Position lives on this wrapper so the ride-up is its
								    own transform and never fights the menu's unfold. */}
								<motion.div
									initial={false}
									animate={{ y: -pickerLift }}
									transition={{ duration: DUR.slow, ease: EASE }}
									style={{ left: menuLeft, top: menuTop }}
									className="absolute"
								>
									<motion.div
										role="menu"
										{...actionMenu}
										className="w-[230px] overflow-hidden rounded-2xl ring-1 ring-inset ring-hairline bg-raised/75 [html[data-ws-theme=platform-light]_&]:bg-surface/90 shadow-pop backdrop-blur-2xl backdrop-saturate-150"
										onClick={(e) => e.stopPropagation()}
									>
										{/* The picker used to snap 320px open and shove the
										    rows down in one frame. */}
										<AnimatePresence initial={false}>
											{menuPicker && (
												<motion.div
													key="picker"
													{...collapse}
													className="overflow-hidden"
												>
													<div className="border-b border-hairline p-1 ws-emoji-picker">
														<EmojiPicker
															skinTonesDisabled
															previewConfig={{ showPreview: false }}
															theme={
																resolvedTheme === "light"
																	? ("light" as Theme)
																	: ("dark" as Theme)
															}
															width="100%"
															height={320}
															lazyLoadEmojis
															onEmojiClick={(e) => {
																reactTo(msgMenu.message, e.emoji);
																setMsgMenu(null);
															}}
														/>
													</div>
												</motion.div>
											)}
										</AnimatePresence>
										{/* A plain wrapper: variants pass through DOM, so the
										    rows still follow the menu's cascade. */}
										<div className="p-1.5">
											<motion.button
												variants={staggerItem}
												type="button"
												role="menuitem"
												onClick={() => {
													setReplyTarget(msgMenu.message);
													setMsgMenu(null);
												}}
												className="flex h-11 w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 text-left font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/[0.06]"
											>
												<RiReplyLine size={16} />
												Reply
											</motion.button>
											{msgMenu.message.content && (
												<motion.button
													variants={staggerItem}
													type="button"
													role="menuitem"
													onClick={() => {
														void navigator.clipboard
															.writeText(msgMenu.message.content ?? "")
															.catch(() => {});
														setMsgMenu(null);
														toast.success("Copied");
													}}
													className="flex h-11 w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 text-left font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/[0.06]"
												>
													<RiFileCopyLine size={16} />
													Copy text
												</motion.button>
											)}
											{(() => {
												const mine =
													typeof msgMenu.message.sender === "string"
														? msgMenu.message.sender === myProfileId
														: (msgMenu.message.sender as any)?._id === myProfileId;
												const age = Date.now() - new Date(msgMenu.message.createdAt).getTime();
												const pinned = (activeConversation?.pins ?? []).includes(msgMenu.message._id);
												const temp = msgMenu.message._id.startsWith("temp-");
												const item =
													"flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3.5 py-2.5 text-left font-sans text-[calc(13px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/[0.06]";
												const dangerItem = item.replace("text-primary", "text-danger");
												const editable =
													mine &&
													!msgMenu.message.removedAt &&
													(msgMenu.message.type === "text" || msgMenu.message.type === "poll") &&
													age < 15 * 60_000;
												return (
													<>
														{!msgMenu.message.removedAt && !temp && (
															<motion.button
																variants={staggerItem}
																type="button"
																role="menuitem"
																onClick={() => {
																	void setPinned(msgMenu.message._id, !pinned);
																	setMsgMenu(null);
																}}
																className={item}
															>
																{pinned ? <RiUnpinLine size={16} /> : <RiPushpinLine size={16} />}
																{pinned ? "Unpin" : "Pin"}
															</motion.button>
														)}
														{mine && isGroupThread && !temp && (
															<motion.button
																variants={staggerItem}
																type="button"
																role="menuitem"
																onClick={() => {
																	setSeenByFor(msgMenu.message._id);
																	setMsgMenu(null);
																}}
																className={item}
															>
																<RiEyeLine size={16} />
																Seen by
															</motion.button>
														)}
														{editable && (
															<motion.button
																variants={staggerItem}
																type="button"
																role="menuitem"
																onClick={() => {
																	setEditFor({
																		id: msgMenu.message._id,
																		content:
																			msgMenu.message.type === "poll"
																				? (msgMenu.message.poll?.question ?? "")
																				: (msgMenu.message.content ?? ""),
																	});
																	setMsgMenu(null);
																}}
																className={item}
															>
																<RiEditLine size={16} />
																Edit
															</motion.button>
														)}
														{!temp && (
															<motion.button
																variants={staggerItem}
																type="button"
																role="menuitem"
																onClick={() => {
																	void hideForMe(msgMenu.message);
																	setMsgMenu(null);
																}}
																className={mine && age < 48 * 3600_000 ? item : dangerItem}
															>
																<RiDeleteBinLine size={16} />
																Delete for me
															</motion.button>
														)}
														{mine && !msgMenu.message.removedAt && age < 48 * 3600_000 && (
															<motion.button
																variants={staggerItem}
																type="button"
																role="menuitem"
																onClick={() => {
																	void unsendMessage(msgMenu.message);
																	setMsgMenu(null);
																}}
																className={dangerItem}
															>
																<RiRestartLine size={16} />
																Delete for everyone
															</motion.button>
														)}
													</>
												);
											})()}
										</div>
									</motion.div>
								</motion.div>
							</div>
						);
					})()}
			</AnimatePresence>

			<AttachSheet
				open={showAttachMenu && !!activeConversation}
				anchor={attachAnchor}
				onClose={() => setShowAttachMenu(false)}
				onPhoto={() => fileInputRef.current?.click()}
				onAudio={() => audioInputRef.current?.click()}
				onMoney={() => setShowSendMoney(true)}
				onContact={() => setContactPickerOpen(true)}
				onPhoneContact={() => void sendPhoneContact()}
				onPoll={() => setPollOpen(true)}
			/>
			<PollComposer open={pollOpen} onClose={() => setPollOpen(false)} onSubmit={sendPoll} />
			{activeConversation && (
				<ThreadMoreSheet
					open={moreOpen}
					onClose={() => {
						setMoreOpen(false);
						setMuteOpen(false);
					}}
					title={headerIdentity.title}
				>
					{moreBody(() => {
						setMoreOpen(false);
						setMuteOpen(false);
					})}
				</ThreadMoreSheet>
			)}
			<SeenBySheet open={seenByFor !== null} onClose={() => setSeenByFor(null)} messageId={seenByFor} />
			{activeConversation && (
				<ThreadSearchSheet
					open={searchOpen}
					onClose={() => setSearchOpen(false)}
					conversationId={activeConversation._id}
					onJump={jumpToMessage}
				/>
			)}
			<EditMessageSheet
				open={editFor !== null}
				onClose={() => setEditFor(null)}
				messageId={editFor?.id ?? null}
				initial={editFor?.content ?? ""}
				onSaved={(id, content, editedAt) => {
					const convId = activeIdRef.current;
					if (!convId) return;
					setMessageCache((prev) => ({
						...prev,
						[convId]: (prev[convId] ?? []).map((m) =>
							m._id !== id
								? m
								: m.type === "poll" && m.poll
									? { ...m, editedAt, poll: { ...m.poll, question: content } }
									: { ...m, content, editedAt },
						),
					}));
				}}
			/>
			<ContactPicker
				open={contactPickerOpen}
				onClose={() => setContactPickerOpen(false)}
				onPick={(u: PickedUser) => void sendContact(u)}
			/>
			{themeSheet === "gallery" && activeConversation && (
				<ThemeGallery
					mode={themeMode}
					current={chatTheme}
					isGroup={isGroupThread}
					saving={themeSaving}
					conversationId={activeConversation._id}
					onClose={() => setThemeSheet(null)}
					onApply={(t, scope) => void applyTheme(t, scope)}
					onReset={(scope) => void applyTheme(null, scope)}
					onAdvanced={(scope) => setThemeSheet({ studio: scope })}
					onDerived={(t, scope) => setThemeSheet({ studio: scope, draft: t })}
				/>
			)}
			{themeSheet && themeSheet !== "gallery" && activeConversation && (
				<ThemeStudio
					mode={themeMode}
					initial={themeSheet.draft ?? chatTheme}
					scope={themeSheet.studio}
					conversationId={activeConversation._id}
					isGroup={isGroupThread}
					saving={themeSaving}
					onClose={() => setThemeSheet(null)}
					onSave={(t, scope) => void applyTheme(t, scope)}
				/>
			)}
			<NewConversationModal
				isOpen={showNewConversationModal}
				onClose={() => setShowNewConversationModal(false)}
				currentUserId={user?.id || ""}
				onConversationStarted={(conversationId) => {
					fetchConversations();
					router.push(`/messages/${conversationId}`);
				}}
			/>
		</div>
	);
};

export default MessageBox;

/** The cascade below belongs to the first open. An empty inbox remounts
 *  SuggestedPeople on every refetch, and rows that cascade again read as
 *  the list reloading. Module scope, so it outlives the remount. */
let suggestedCascadePlayed = false;

/**
 * Empty inbox (owner pick): the people you follow, one tap from a first
 * message. Loads on first render, renders nothing while there's no one.
 */
function SuggestedPeople({
	myProfileId,
	people,
	onLoad,
	startingWith,
	onMessage,
}: {
	myProfileId: string;
	people: any[] | null;
	onLoad: () => void;
	startingWith: string | null;
	onMessage: (u: any) => void;
}) {
	useEffect(() => {
		onLoad();
		// biome-ignore lint/correctness/useExhaustiveDependencies: once
	}, [myProfileId]);
	const rows = (people ?? [])
		.filter((u) => u && u._id !== myProfileId)
		.slice(0, 12);
	return (
		<div className="px-2 pb-3 animate-pop">
			<div className="flex flex-col items-center px-4 pb-3 pt-4 text-center">
				<div className="relative h-24 w-full max-w-[220px]" aria-hidden="true">
					<Image
						src="/images/empty-states/start-chat.webp"
						alt=""
						fill
						sizes="220px"
						className="object-contain"
					/>
				</div>
				<h2 className="mt-1 font-display text-base font-semibold text-primary">
					Start a conversation
				</h2>
				<p className="mt-1 max-w-[30ch] font-sans text-[calc(12px*var(--ws-fs))] leading-relaxed text-muted">
					Message someone you follow or find a new connection.
				</p>
			</div>
			{/* Mounted only once the rows exist: a stagger parent that has
			    already played cannot cascade children that arrive later. */}
			{rows.length > 0 && (
				<motion.div
					variants={staggerParentFast}
					initial={suggestedCascadePlayed ? false : "hidden"}
					animate="show"
					onAnimationComplete={() => {
						suggestedCascadePlayed = true;
					}}
				>
					<motion.p
						variants={staggerItem}
						className="px-2 pb-1.5 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-primary"
					>
						People you follow
					</motion.p>
					{rows.map((u) => (
						<motion.div
							key={u._id}
							variants={staggerItem}
							className="flex items-center gap-3 rounded-xl px-2 py-2"
						>
							<span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-pill bg-raised">
								<SafeAvatar src={u.avatar} eager />
							</span>
							<span className="min-w-0 flex-1">
								<span className="block truncate font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-primary">
									{[u.firstName, u.lastName].filter(Boolean).join(" ") ||
										u.username}
								</span>
								{u.username && (
									<span className="block truncate font-sans text-[calc(12px*var(--ws-fs))] text-muted">
										@{u.username}
									</span>
								)}
							</span>
							<motion.button
								{...press}
								type="button"
								disabled={startingWith === u._id}
								onClick={() => onMessage(u)}
								className="h-8 shrink-0 cursor-pointer rounded-pill bg-raised px-3.5 font-sans text-[calc(12px*var(--ws-fs))] font-semibold text-primary transition-colors hover:bg-primary/5 disabled:opacity-60"
							>
								{startingWith === u._id ? "…" : "Message"}
							</motion.button>
						</motion.div>
					))}
				</motion.div>
			)}
		</div>
	);
}

/** The inbox's unread count beside the title. Same grammar as ui/Badge: a
 *  count that ARRIVES pops and the digits roll, because other people's
 *  messages move them. Small on purpose (owner 2026-12-06, X Chat). */
function UnreadCount({ n }: { n: number }) {
	return (
		<AnimatePresence initial={false}>
			{n > 0 && (
				<motion.span
					key="unread"
					{...pop}
					className="flex h-[18px] min-w-[18px] items-center justify-center overflow-hidden rounded-pill bg-brand px-1.5 font-sans text-[calc(11px*var(--ws-fs))] font-bold tabular-nums text-brand-on"
				>
					<span className="relative inline-flex">
						<AnimatePresence mode="popLayout" initial={false}>
							<motion.span key={n} {...swap} className="inline-block">
								{n}
							</motion.span>
						</AnimatePresence>
					</span>
				</motion.span>
			)}
		</AnimatePresence>
	);
}
