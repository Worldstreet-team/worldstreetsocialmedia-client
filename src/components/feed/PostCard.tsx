import { usePreferences } from "@/components/providers/PreferencesProvider";
import { formatCompact } from "@/lib/utils";
import Link from "next/link";
import { haptic } from "@/lib/haptics";
import type { ProfileBadge } from "@/components/ui/UserBadges";
import Image from "next/image";
// 03-icons: `copy` for copy-link, `bar-chart-3` for activity (both in-set).
// Trash2/Ban/Pin have no in-set equivalents — kept as justified deviations.
import {
    Trash2,
    Link2,
    Copy,
    Flag,
    Ban,
    VolumeX,
    BarChart3,
    Pin,
} from "@/components/ui/icons";
import { UserBadges } from "@/components/ui/UserBadges";
// Remix set for the Social post-action row + overflow menu (locked plan of
// record 2026-09-02): matches the chat surfaces and the mobile app's reskin.
import {
	ArrowUpRight as PhArrowUpRight,
	BookmarkSimple as PhBookmarkSimple,
	ChatCircle as PhChatCircle,
	Check as PhCheck,
	CircleNotch as PhCircleNotch,
	DotsThree as PhDotsThree,
	Export as PhExport,
	Eye as PhEye,
	EyeSlash as PhEyeSlash,
	Heart as PhHeart,
	Image as PhImage,
	Lock as PhLock,
	Pulse as PhPulse,
	Quotes as PhQuotes,
	Repeat as PhRepeat,
	Sparkle as PhSparkle,
	Translate as PhTranslate,
	Users as PhUsers,
	VideoCamera as PhVideoCamera,
	Waveform as PhWaveform,
} from "@phosphor-icons/react";
import clsx from "clsx";
import {
    memo,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";

import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { selectAtom } from "jotai/utils";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { motion, AnimatePresence, useReducedMotionConfig } from "framer-motion";
import {
    bookmarkDrop,
    collapse,
    LIKE_BURST,
    likeSquash,
    menuStagger,
    press,
    repostSpin,
    staggerItem,
    swap,
    tapSettle,
    tapWash,
    pop,
} from "@/lib/motion-presets";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { useRouter } from "next/navigation";
import { userAtom } from "@/store/user.atom";
import { bookmarksAtom } from "@/store/bookmarks.atom";
import { liveSpaceByHostAtom, voiceSessionAtom } from "@/store/voice.atom";
import { updateSinglePostCacheAtom } from "@/store/postCache";
import {
    deletePostAction,
    likePostAction,
    unlikePostAction,
    bookmarkPostAction,
    unbookmarkPostAction,
} from "@/lib/post.actions";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { usePulse, useToast } from "@/components/ui/Toast/ToastContext";
import ImageModal from "@/components/ui/ImageModal";
import { FeedImage } from "@/components/ui/FeedImage";
import { PostPoll } from "@/components/feed/PostPoll";
import { ShareMenu, sharePost } from "@/components/feed/ShareMenu";
import { inFlowSideClass, useInFlowSide } from "@/lib/dropdown-place";
import { useAskVivid } from "@/components/vivid/ask-vivid";
import {
    EmbeddedPost,
    firstPlatformPostId,
} from "@/components/feed/EmbeddedPost";
import VerifiedIcon from "@/assets/icons/VerifiedIcon";
import { recordVideoPlayAction } from "@/lib/beacons";
import { track } from "@/lib/telemetry";
import { LikersModal } from "@/components/feed/LikersModal";
import { postJsonDirect } from "@/lib/upload-direct";
import { AudioCard } from "@/components/feed/AudioCard";
import { renderRichText } from "@/components/ui/RichText";
import {
    applyStats,
	applyMyEngagement,
	getMyEngagement,
	subscribeMyEngagement,
    getStats,
    seedStats,
    subscribeStats,
} from "@/lib/engagementStore";
import { VideoPlayer } from "@/components/ui/VideoPlayer";
import { useOpenPost } from "@/components/feed/PostLayer";
import { VotePill } from "@/components/votes/VotePill";
import { Radio } from "@/components/ui/icons";
import { repostPostAction } from "@/lib/post.actions";
import { QuoteModal } from "@/components/feed/QuoteModal";
import { Megaphone } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { useLiveEvents } from "@/hooks/useLiveNow";
import { translatePostAction } from "@/lib/translate.actions";
import { autoTranslateAtom, translationsAtom } from "@/store/translate.atom";
import { TranslatePanel } from "@/components/ui/TranslatePanel";
import ReportSheet from "@/components/safety/ReportSheet";
import { blockUserAction } from "@/lib/user.actions";
import { muteUserAction } from "@/lib/mute.actions";
import { SafeAvatar } from "@/components/ui/SafeAvatar";

/**
 * Does this post have anything to show?
 *
 * A card whose body is blank still paints its avatar, name, timestamp and the
 * whole action row, so it reads as a post someone made by accident — the
 * timeline looks broken rather than empty. Rows the gateway sends with no
 * substance are dropped by the LIST, not by the card: returning null from
 * PostCard would leave the wrapper's hairline behind as a stray divider.
 *
 * Media counts as substance on its own — a photo post has no text by design —
 * and so does a live block or a quoted post.
 */
export function hasRenderableBody(post: PostProps): boolean {
    return Boolean(
        post.content?.trim() ||
            post.images?.length ||
            post.videos?.length ||
            post.audio ||
            // A poll with no question text is still a whole post.
            post.poll ||
            post.live ||
            post.repostOf ||
            // A locked paid post is empty ON PURPOSE — the gateway strips its
            // body for anyone who has not bought it, which is exactly the
            // shape this guard was written to discard. Without this line the
            // paywall card was filtered out of every feed and profile, so a
            // seller's post simply did not exist for anyone else: the wall
            // worked perfectly and nobody could find the door.
            post.sale?.locked,
    );
}

export interface PostProps {
    id: string;
    author: {
        id: string;
        name: string;
        username: string;
        avatar: string;
        isVerified?: boolean;
        /** Membership tier behind the tick, so it renders in its own metal. */
        verification?: { tier?: "bronze" | "silver" | "gold" } | null;
        /** Earned marks rendered after the name, alongside the tick. */
        badges?: ProfileBadge[];
    };
    content: string;
    /**
     * Pre-formatted age. Kept for callers that only ever had a label, but
     * `createdAt` wins when present — see below.
     */
    timestamp: string;
    /**
     * The raw publish time.
     *
     * `timestamp` is a STRING formatted once, wherever the post was mapped,
     * and it never updates. A post held before being shown — the new-posts
     * pill batches for two minutes — kept saying "1s" long after it stopped
     * being true, and the post page disagreed with the card because it
     * formatted at its own moment. Carrying the instant and formatting at
     * render makes every surface agree, and makes the label correct whenever
     * the card next paints.
     */
    createdAt?: string;
    /** Server-side translation resolved before the page was sent. Present
     *  only when the post is not already in the reader's language. */
    translation?: { text: string; source?: string | null; target?: string };
    /** Denormalized @mention metadata (verified ticks on mention chips). */
    mentions?: { username: string; isVerified?: boolean }[];
    /** Paid post. When locked, the gateway has already stripped content and
     *  media — the glass layer here is presentation over an empty body, not
     *  the thing standing between a reader and the words. */
    sale?: {
        priceUsdMinor: number;
        locked: boolean;
        isSeller?: boolean;
        salesCount?: number;
        /** Storefront fields the gateway serves to non-buyers. */
        title?: string;
        teaser?: string;
        teaserTruncated?: boolean;
        media?: {
            imageCount?: number;
            hasVideo?: boolean;
            videoDurationSec?: number;
            audioDurationSec?: number;
            previewThumb?: string;
            audio?: { durationSec: number; peaks: number[] };
            previewAudioUrl?: string;
        };
    };
    images?: string[];
    videos?: string[];
    videoPlays?: number;
    /** Measured at publish: sizes the frame before the clip loads. */
    videoMeta?: { width?: number; height?: number; thumbhash?: string };
    /** Per photo, same order as `images`: its size, so the frame is held
     *  before the photo loads (gateway, 2026-10-11). */
    imageMeta?: { width?: number; height?: number; thumbhash?: string }[];
    /** Weekly Vote count for the open cycle. */
    votes?: number;
    /** Voice-note post: peaks are 64 ints (0-127) stored with the post. */
    audio?: {
        url: string;
        durationSec: number;
        peaks: number[];
        blurBg: boolean;
    };
    /** Poll, serialized by the gateway: counts + the viewer's own vote only
     *  (voter ids never leave the server). */
    poll?: {
        options: { text: string; count: number }[];
        endsAt: string;
        totalVotes: number;
        myVote: number | null;
        ended: boolean;
    };
    stats: {
        replies: number;
        bookmarks?: number;
        reposts: number;
        likes: number;
        views?: number;
    };
    isLiked?: boolean;
    type?: "post" | "live";
    promoted?: boolean;
    repostOf?: {
        id: string;
        authorName: string;
        username: string;
        avatar: string;
        isVerified?: boolean;
        tier?: "bronze" | "silver" | "gold";
        badges?: ProfileBadge[];
        content: string;
        image?: string;
        video?: string;
        timestamp: string;
        /** Same reasoning as the parent's — the instant, not a frozen label. */
        createdAt?: string;
    };
    /** The whole original post behind a repost (post-mapper, one level). */
    repostOfPost?: PostProps;
    live?: {
        streamId: string;
        status: "live" | "ended";
        title?: string;
        viewerPeak?: number;
    };
    isBookmarked?: boolean;
    isDetail?: boolean;
    /** Set when the post was written into a community, so the card can say so. */
    community?: {
        id: string;
        name: string;
        slug: string;
    };
    linkPreview?: {
        url: string;
        title: string;
        description: string;
        image: string;
        domain: string;
    };
}

/* Counts follow the app-wide rule now (owner 2026-09-02): compact from one
   thousand, lowercase k/m — formatCompact. Zero still renders as empty in
   the action row, so the wrapper only preserves that. */
const formatCount = (n: number) => (!n ? "" : formatCompact(n));

/**
 * A live count that rolls when it changes (the shared RollingNumber: old and
 * new move together in one clipped cell, in the direction of the change).
 * Other people's actions tick a number; they never pop. A card's first paint
 * and a remount stay still.
 */
function RollingCount({ value }: { value: number }) {
    const label = formatCount(value);
    return (
        // No number, no slot: an empty count would leave the pill's gap
        // hanging after the glyph.
        <span className={clsx("relative text-[calc(13px*var(--ws-fs))] font-medium font-sans tabular-nums md:text-[calc(14px*var(--ws-fs))]", !label && "hidden")}>
            <RollingNumber value={value} format={formatCount} />
        </span>
    );
}

/** The views metric never empties: zero reads "0". */
const formatViews = (n: number) => formatCount(n) || "0";

/**
 * The burst around the heart on the person's OWN like (owner 2026-12-03,
 * prototype port, PROTOTYPE-NOTES 3.5): one ring and eight small dots in the
 * danger ink, gone in about half a second. Keyed by the tap at the call
 * site, so each like plays it once; never rendered under reduced motion.
 */
function LikeBurst() {
    return (
        <span
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 size-0"
        >
            <motion.span
                className="absolute -left-[11px] -top-[11px] size-[22px] rounded-pill border-danger"
                initial={{ scale: 0.2, opacity: 1, borderWidth: 5 }}
                animate={{ scale: 1.5, opacity: 0, borderWidth: 0 }}
                transition={LIKE_BURST.ring}
            />
            {Array.from({ length: LIKE_BURST.dots }, (_, i) => {
                const a = (i / LIKE_BURST.dots) * Math.PI * 2 + 0.3;
                const r = LIKE_BURST.radius[i % 2];
                return (
                    <motion.span
                        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed ring of dots
                        key={i}
                        className="absolute -left-[2px] -top-[2px] size-1 rounded-pill bg-danger"
                        initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                        animate={{
                            x: Math.cos(a) * r,
                            y: Math.sin(a) * r,
                            scale: 0,
                            opacity: 0.2,
                        }}
                        transition={LIKE_BURST.dot}
                    />
                );
            })}
        </span>
    );
}

/** Who reposted the post this card shows (Threads style, owner 2026-09-28). */
type RepostedBy = { name: string; username: string };

/**
 * A plain repost (no words, no media of its own) IS the original post,
 * Threads style (owner pick 2026-09-28, concept B of
 * https://claude.ai/artifact/F7TZUbxYi8e8zd3CBTA4DJ): the original's author,
 * text, media and counts, with a repost badge on the avatar's corner and a
 * "Name reposted" line above the name. A quote keeps the quoter's words and
 * carries the original in a borderless card (below, in the card body).
 */
/** How a card sits: a full post, or a compact row in a thread's replies. */
type CardVariant = "post" | "reply";

export const PostCard = memo(
    ({
        post,
        replyingTo,
        variant = "post",
        onReply,
        fresh,
    }: {
        post: PostProps;
        replyingTo?: string;
        /** The post arrived during this session (your own new post, or the
         *  "N new posts" reveal): the card holds a brand wash and fades it
         *  (`ws-fresh`, owner 2026-12-03, prototype port). */
        fresh?: boolean;
        /** "reply": the compact row under a post (owner pick A + C,
         *  2026-09-28): a 36px avatar, name and time only, 15px text, and a
         *  smaller action row without bookmark, views or the vote. */
        variant?: CardVariant;
        /** Replaces the reply link: the thread aims its pinned reply box at
         *  this post instead of navigating away. */
        onReply?: (post: PostProps) => void;
    }) => {
        const plainRepost =
            post.repostOf &&
            post.repostOfPost &&
            !post.content?.trim() &&
            !post.images?.length &&
            !post.videos?.length &&
            !post.audio &&
            !post.poll;
        if (plainRepost && post.repostOfPost) {
            return (
                <PostCardBody
                    post={post.repostOfPost}
                    replyingTo={replyingTo}
                    repostedBy={{ name: post.author.name, username: post.author.username }}
                    variant={variant}
                    onReply={onReply}
                    fresh={fresh}
                />
            );
        }
        return (
            <PostCardBody
                post={post}
                replyingTo={replyingTo}
                variant={variant}
                onReply={onReply}
                fresh={fresh}
            />
        );
    },
);
PostCard.displayName = "PostCard";

const PostCardBody = memo(
    ({
        post: postProp,
        replyingTo,
        repostedBy,
        variant = "post",
        onReply,
        fresh,
    }: {
        post: PostProps;
        variant?: CardVariant;
        fresh?: boolean;
        onReply?: (post: PostProps) => void;
        /** Handle this card answers — renders the "Replying to @x" cue that
         *  turns a card sitting under a post into a visible reply to it. */
        replyingTo?: string;
        repostedBy?: RepostedBy;
    }) => {
    const t = useT();
    const compact = variant === "reply";
    // A paid unlock swaps the stripped post for the revealed one in place —
    // no refetch of the page, no scroll jump. Shadowing the prop means every
    // reference below sees the unlocked body the instant it lands.
    const [revealed, setRevealed] = useState<PostProps | null>(null);
    const post = revealed ?? postProp;
    const [unlocking, setUnlocking] = useState(false);
    const [isBuyModalOpen, setIsBuyModalOpen] = useState(false);
    // Set when an unlock bounced on balance — opens the fund-your-account
    // dialog with the gateway's balance-aware explanation.
    const [isPromoteOpen, setIsPromoteOpen] = useState(false);
    const [topUpMessage, setTopUpMessage] = useState<string | null>(null);
    const [likersOpen, setLikersOpen] = useState(false);
    const [repostMenuOpen, setRepostMenuOpen] = useState(false);
    // A card's body is a `relative z-10` layer, so a menu's own z-dropdown
    // only counts inside it, and the NEXT card's z-10 body (later in the
    // page) painted straight over an open menu: text and action icons on
    // top of "Delete post" (owner 2026-10-14: "why is there a see through
    // in the popups"). While a menu is open, and until its exit finishes,
    // the whole body is lifted to the dropdown layer instead.
    const [menuLifted, setMenuLifted] = useState(false);
    const [quoteOpen, setQuoteOpen] = useState(false);
    const [reposted, setReposted] = useState(false);
    const [repostDelta, setRepostDelta] = useState(0);
    // Bumped only by the viewer's own repost, so the glyph pops for their tap
    // and stays still when the shared store flips it on a remount.
    const [repostPulse, setRepostPulse] = useState(0);
    // The viewer's own like and save taps (owner 2026-12-03, prototype
    // port): `n` keys the one-shot motion, `on` says which way it went. A
    // count of 0 is a mount (or a remount), which stays still; a like or
    // save arriving from another device or the shared store never bumps it.
    const [likeTap, setLikeTap] = useState({ n: 0, on: false });
    const [bookmarkTap, setBookmarkTap] = useState({ n: 0, on: false });
    const [repostOn, setRepostOn] = useState(false);
    const reducedMotion = useReducedMotionConfig();
    const [isLiked, setIsLiked] = useState(post.isLiked);
    const [likeCount, setLikeCount] = useState(post.stats.likes);

    // The viewer's own toggles, shared session-wide. A recorded action beats
    // any payload: a cached profile-tab copy from before the tap used to
    // reset the heart to empty here — and one honest tap on that lying heart
    // UNLIKED the post, feeding the ranker a corrupted signal.
    const myEng = useSyncExternalStore(
        useCallback(
            (fn: () => void) => subscribeMyEngagement(post.id, fn),
            [post.id],
        ),
        useCallback(() => getMyEngagement(post.id), [post.id]),
        () => undefined,
    );

    // useState(prop) only reads its argument on the FIRST render, so a refetch
    // that returned a newer count left the card showing the old one forever.
    // Re-sync whenever the server's numbers actually change — but the
    // viewer's own recorded action always wins over the payload.
    useEffect(() => {
        setIsLiked(myEng?.liked ?? post.isLiked);
    }, [myEng?.liked, post.isLiked, post.id]);
    useEffect(() => {
        setIsBookmarked(myEng?.bookmarked ?? post.isBookmarked);
    }, [myEng?.bookmarked, post.isBookmarked, post.id]);
    useEffect(() => {
        if (myEng?.reposted !== undefined) setReposted(myEng.reposted);
    }, [myEng?.reposted, post.id]);
    useEffect(() => {
        setLikeCount(post.stats.likes);
        seedStats(post.id, {
            likes: post.stats.likes,
            replies: post.stats.replies,
            reposts: post.stats.reposts,
        });
    }, [post.id, post.stats.likes, post.stats.replies, post.stats.reposts]);

    // Live counts for THIS post, off the one shared feed subscription.
    const live = useSyncExternalStore(
        useCallback((fn: () => void) => subscribeStats(post.id, fn), [post.id]),
        useCallback(() => getStats(post.id), [post.id]),
        () => undefined,
    );

    // The optimistic local count wins for the viewer's own like, so their tap
    // never appears to bounce when their own event arrives back.
    const shownLikes = live?.likes ?? likeCount;
    const shownReplies = live?.replies ?? post.stats.replies;
    const shownReposts = live?.reposts ?? post.stats.reposts;
    const [isBookmarked, setIsBookmarked] = useState(post.isBookmarked);

    // Translation (X-style): tap to translate, or automatic when the
    // preference is on. The gateway caches by text-hash + target, so repeat
    // views of a translated post cost one indexed read.
    const [autoTranslate, setAutoTranslate] = useAtom(autoTranslateAtom);
    // This card's entry only. Subscribing to the whole map re-rendered every
    // mounted card each time any post's translation landed.
    const cachedTranslation = useAtomValue(
        useMemo(() => selectAtom(translationsAtom, (m) => m[post.id]), [post.id]),
    );
    // Seeded from the server's pre-translation: initial state, not an effect,
    // so the very first render is already in the reader's language. Without
    // this the post would paint in its original language and swap after a
    // round trip — the flicker this whole path exists to avoid.
    const [translation, setTranslation] = useState<string | null>(
        postProp.translation?.text ?? null,
    );
    const [translationSource, setTranslationSource] = useState<string | null>(
        postProp.translation?.source ?? null,
    );
    const [translating, setTranslating] = useState(false);
    const [showOriginal, setShowOriginal] = useState(false);
    const [translateChecked, setTranslateChecked] = useState(
        Boolean(postProp.translation?.text),
    );
    const [translateOpen, setTranslateOpen] = useState(false);
    // A live card that keeps its LIVE badge after the broadcast ends is the
    // most visible kind of stale state. Listen and flip it.
    const [liveEnded, setLiveEnded] = useState(false);
    useLiveEvents((event, data) => {
        if (
            event === "ended" &&
            post.live?.streamId &&
            data.streamId === post.live.streamId
        ) {
            setLiveEnded(true);
        }
    });
    const isLiveNow = post.live?.status === "live" && !liveEnded;

    const currentUser = useAtomValue(userAtom);
    const setUser = useSetAtom(userAtom);
    const setBookmarks = useSetAtom(bookmarksAtom);
    const seedPostCache = useSetAtom(updateSinglePostCacheAtom);
    // A post opens as a layer over the column, the page beneath untouched
    // (see PostLayer); a plain navigation where there is no layer.
    const openPost = useOpenPost();
    /** The card's overlay link: any tap on the card's open space is
     *  forwarded to it, so there is one opening path. */
    const openLinkRef = useRef<HTMLAnchorElement>(null);
    const { toast } = useToast();
    const { show: showPulse } = usePulse();

    // The author is in a live Space Voice room right now: their avatar gets
    // the live ring, and tapping it drops into the room (X's purple-ring
    // gesture, in house colours). The map is app-wide and derived from the
    // one directory fetcher, so this costs no request.
    const liveSpaceByHost = useAtomValue(liveSpaceByHostAtom);
    const setVoiceSession = useSetAtom(voiceSessionAtom);
    const authorLiveSpace = liveSpaceByHost.get(post.author.id);

    // Menu State
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    // Both menus open below their button when the panel fits and above it
    // when it does not (owner 2026-12-05: "dropdowns need to be dynamic
    // based on the space left"). Measured before paint from the real panel.
    const morePanelRef = useRef<HTMLDivElement>(null);
    const repostPanelRef = useRef<HTMLDivElement>(null);
    // While open they follow the scroll: flip when the side they are on
    // stops fitting, close when the button scrolls out of view.
    const moreDrop = useInFlowSide(isMenuOpen, morePanelRef, {
        onGone: () => setIsMenuOpen(false),
    });
    const repostDrop = useInFlowSide(repostMenuOpen, repostPanelRef, {
        onGone: () => setRepostMenuOpen(false),
    });

    // Delete State
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isDeleted, setIsDeleted] = useState(false);
    const [isReportOpen, setIsReportOpen] = useState(false);
    const [isBlockModalOpen, setIsBlockModalOpen] = useState(false);

    // Image Modal State
    /** The tapped thumbnail's rect, so the lightbox can morph from it. */
    const lightboxOriginRef = useRef<DOMRect | null>(null);
    const [selectedImageIndex, setSelectedImageIndex] = useState<number | null>(
        null,
    );

    // Share feedback: the paper plane briefly swaps to a success Check after copying.
    const [linkCopied, setLinkCopied] = useState(false);
    const [shareOpen, setShareOpen] = useState(false);
    // Which button the socials menu hangs from: the row's share button
    // (md up), or the more button on a phone, where Share lives in the menu.
    const [shareAt, setShareAt] = useState<"row" | "more">("row");
    const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(
        () => () => {
            if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        },
        [],
    );

    const isOwnPost = useMemo(
        () =>
            currentUser?.userId === post.author.id ||
            currentUser?._id === post.author.id,
        [currentUser, post.author.id],
    );

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (
                menuRef.current &&
                !menuRef.current.contains(event.target as Node)
            ) {
                setIsMenuOpen(false);
            }
        };

        if (isMenuOpen) {
            document.addEventListener("mousedown", handleClickOutside);
        }
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, [isMenuOpen]);

    const router = useRouter();
    // Double-tap detection on the card overlay: last tap stamp + the pending
    // single-tap navigation it may cancel.
    const lastTapRef = useRef(0);
    const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // The same double-tap grammar for the PHOTO. The card overlay owns
    // single-tap-open / double-tap-like, but an image sits above it and stops
    // propagation, so on the photo neither ever fired. Its own stamp + timer.
    const imgTapRef = useRef<{
        at: number;
        timer: ReturnType<typeof setTimeout> | null;
    }>({ at: 0, timer: null });
    // A double-tap like lands a heart on the photo: the viewer's own action,
    // so it may pop. Placed from the tapped tile's rect, relative to the
    // article, so it rides the scroll instead of hanging in the viewport.
    const articleRef = useRef<HTMLElement>(null);
    const [heartBurst, setHeartBurst] = useState<{
        x: number;
        y: number;
        n: number;
    } | null>(null);
    const heartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Mouse drag-to-scroll for the media strip (touch scrolls natively).
    // `moved` gates the tap handlers so releasing a drag never zooms.
    const stripDragRef = useRef({
        down: false,
        startX: 0,
        scrollLeft: 0,
        moved: false,
        el: null as HTMLElement | null,
    });
    // useRouter() hands back an app-wide singleton, so a timer that survives
    // its card navigates the whole app exactly as a live component would.
    // React will not cancel it for us.
    useEffect(
        () => () => {
            if (navTimerRef.current) {
                clearTimeout(navTimerRef.current);
                navTimerRef.current = null;
            }
            if (heartTimerRef.current) clearTimeout(heartTimerRef.current);
        },
        [],
    );

    const handleLike = useCallback(async () => {
        if (!currentUser) {
            toast("Please login to like posts", { type: "error" });
            return;
        }

        const newIsLiked = !isLiked;
        if (newIsLiked) haptic(8);
        setLikeTap((t) => ({ n: t.n + 1, on: newIsLiked }));
        // Optimistic, and written THROUGH to the shared store. Without that,
        // a like that had already arrived from someone else would keep winning
        // and the viewer's own tap would look like it did nothing.
        const optimistic = newIsLiked ? shownLikes + 1 : Math.max(0, shownLikes - 1);
        setIsLiked(newIsLiked);
        setLikeCount(optimistic);
        applyStats(post.id, { likes: optimistic });
        applyMyEngagement(post.id, { liked: newIsLiked });

        try {
            const res = newIsLiked
                ? await likePostAction(post.id)
                : await unlikePostAction(post.id);
            // Reconcile against the server's own number rather than trusting
            // the arithmetic: two devices liking at once would otherwise drift.
            const server = (res as any)?.likes;
            if (typeof server === "number") {
                setLikeCount(server);
                applyStats(post.id, { likes: server });
            }
        } catch (error) {
            console.error("Like error:", error);
            setIsLiked(!newIsLiked);
            setLikeCount(shownLikes);
            applyStats(post.id, { likes: shownLikes });
            applyMyEngagement(post.id, { liked: !newIsLiked });
            toast("Failed to update like", { type: "error" });
        }
    }, [currentUser, isLiked, post.id, shownLikes, toast]);

    /**
     * A tap on the photo itself: single tap zooms, double tap likes.
     * On touch the zoom waits ~260ms to see whether a second tap turns it
     * into a like (the rule every photo feed uses); a mouse zooms at once,
     * because a pointer has no double-tap idiom to protect.
     */
    const handleImageTap = (index: number, rect: DOMRect) => {
        const coarse =
            typeof window !== "undefined" &&
            window.matchMedia?.("(pointer: coarse)").matches;
        const openZoom = () => {
            lightboxOriginRef.current = rect;
            setSelectedImageIndex(index);
        };
        if (!coarse) {
            openZoom();
            return;
        }
        const state = imgTapRef.current;
        const now = Date.now();
        if (now - state.at < 300) {
            state.at = 0;
            if (state.timer) clearTimeout(state.timer);
            state.timer = null;
            // The heart answers the gesture even on an already-liked photo.
            // Clamped inside the card: a tile scrolled half off the strip
            // must not push a glyph past the page edge.
            const host = articleRef.current?.getBoundingClientRect();
            if (currentUser && host) {
                const cx = rect.left + rect.width / 2 - host.left;
                setHeartBurst({
                    x: Math.min(Math.max(cx, 40), host.width - 40),
                    y: rect.top + rect.height / 2 - host.top,
                    n: now,
                });
                if (heartTimerRef.current) clearTimeout(heartTimerRef.current);
                heartTimerRef.current = setTimeout(
                    () => setHeartBurst(null),
                    700,
                );
            }
            if (!isLiked) void handleLike();
            return;
        }
        state.at = now;
        if (state.timer) clearTimeout(state.timer);
        state.timer = setTimeout(() => {
            state.timer = null;
            openZoom();
        }, 260);
    };

    const handleBookmark = useCallback(async () => {
        if (!currentUser) {
            toast("Please login to bookmark posts", { type: "error" });
            return;
        }

        const newIsBookmarked = !isBookmarked;
        setBookmarkTap((t) => ({ n: t.n + 1, on: newIsBookmarked }));
        setIsBookmarked(newIsBookmarked);
        applyMyEngagement(post.id, { bookmarked: newIsBookmarked });

        try {
            if (newIsBookmarked) {
                setUser((prev: any) =>
                    prev
                        ? {
                              ...prev,
                              bookmarks: [...(prev.bookmarks || []), post.id],
                          }
                        : null,
                );
                setBookmarks((prev: any) => [
                    { ...post, isBookmarked: true },
                    ...prev,
                ]);

                await bookmarkPostAction(post.id);
                // Prototype "Saved to Bookmarks · View" (owner 2026-12-03,
                // prototype port, Round 2).
                showPulse({
                    key: `bookmark:${post.id}`,
                    text: t("pulse.savedToBookmarks"),
                    lead: (
                        <span className="flex pl-2.5">
                            <PhBookmarkSimple size={17} weight="fill" className="text-gold" />
                        </span>
                    ),
                    actions: [
                        { label: t("pulse.view"), onClick: () => router.push("/bookmarks") },
                    ],
                    dismissible: true,
                    hideClose: true,
                    duration: 3500,
                });
            } else {
                setUser((prev: any) =>
                    prev
                        ? {
                              ...prev,
                              bookmarks: (prev.bookmarks || []).filter(
                                  (id: string) => id !== post.id,
                              ),
                          }
                        : null,
                );
                setBookmarks((prev: any) =>
                    prev.filter((p: any) => p.id !== post.id),
                );

                await unbookmarkPostAction(post.id);
                toast("Post removed from bookmarks", { type: "success" });
            }
        } catch (error) {
            console.error("Bookmark error:", error);
            setIsBookmarked(!newIsBookmarked);
            applyMyEngagement(post.id, { bookmarked: !newIsBookmarked });
            toast("Failed to update bookmark", { type: "error" });
        }
    }, [currentUser, isBookmarked, post, setUser, setBookmarks, toast, showPulse, t, router]);

    // The repost toggle, lifted out of the menu row unchanged so the
    // Pulse's "Undo" can run it again (owner 2026-12-03, prototype port:
    // "Reposted to your allies · Undo"; the gateway's repost is a toggle,
    // so undo is the same call).
    const toggleRepost = async () => {
        const res = await repostPostAction(post.id);
        if (res.success) {
            setRepostOn(Boolean(res.reposted));
            setRepostPulse((n) => n + 1);
            setReposted(Boolean(res.reposted));
            applyMyEngagement(post.id, {
                reposted: Boolean(res.reposted),
            });
            setRepostDelta(res.reposted ? 1 : 0);
            if (res.reposted) {
                showPulse({
                    key: `repost:${post.id}`,
                    text: t("pulse.repostedToAllies"),
                    lead: (
                        <span className="flex pl-2.5">
                            <PhCheck size={17} weight="bold" className="text-primary" />
                        </span>
                    ),
                    actions: [
                        { label: t("pulse.undo"), onClick: () => void toggleRepost() },
                    ],
                    dismissible: true,
                    hideClose: true,
                    duration: 3500,
                });
            } else {
                showPulse({
                    key: `repost:${post.id}:off`,
                    text: t("post.unreposted"),
                    lead: (
                        <span className="flex pl-2.5">
                            <PhRepeat size={17} className="text-primary" />
                        </span>
                    ),
                    dismissible: true,
                    hideClose: true,
                    duration: 1600,
                });
            }
        }
    };

    const handleTranslate = useCallback(
        async (silent = false) => {
        if (translating || !post.content) return;
        if (!silent) setTranslating(true);
        try {
            const res = await translatePostAction(post.content);
            setTranslateChecked(true);
            if (res.success && res.translated && !res.sameLanguage) {
                setTranslation(res.translated);
                setTranslationSource(res.source ?? null);
                setShowOriginal(false);
            }
        } finally {
            if (!silent) setTranslating(false);
        }
    },
        [translating, post.content],
    );

    // The feed translates a page in the background as it loads, so by the
    // time a card is on screen its translation is usually already here —
    // adopt it and render translated on first paint, no spinner, no request.
    useEffect(() => {
        if (!cachedTranslation) return;
        setTranslateChecked(true);
        if (cachedTranslation.translated && !cachedTranslation.sameLanguage) {
            setTranslation(cachedTranslation.translated);
            setTranslationSource(cachedTranslation.source ?? null);
        }
    }, [cachedTranslation]);

    // Fallback for surfaces with no prefetch (post detail, profile). Runs
    // SILENTLY: an automatic translation the reader didn't ask for has no
    // business showing them a loading state.
    useEffect(() => {
        if (
            autoTranslate &&
            !translateChecked &&
            !translating &&
            !cachedTranslation &&
            post.content
        ) {
            handleTranslate(true);
        }
    }, [
        autoTranslate,
        translateChecked,
        translating,
        cachedTranslation,
        post.content,
        handleTranslate,
    ]);

    // "Translated from Spanish" in the reader's own language.
    const translatedFromLabel = useMemo(() => {
        if (!translationSource) return null;
        const code = translationSource.split("-")[0].toLowerCase();
        try {
            return (
                new Intl.DisplayNames([t.locale], { type: "language" }).of(
                    code,
                ) ?? code.toUpperCase()
            );
        } catch {
            return code.toUpperCase();
        }
    }, [translationSource, t.locale]);

    const handleDelete = useCallback(async () => {
        setIsDeleting(true);
        try {
            const res = await deletePostAction(post.id);
            if (res.success) {
                setIsDeleted(true);
                toast("Post deleted successfully", { type: "success" });
            } else {
                console.error("Failed to delete post");
                toast("Failed to delete post", { type: "error" });
            }
        } catch (err) {
            console.error(err);
            toast("Something went wrong", { type: "error" });
        } finally {
            setIsDeleting(false);
        }
    }, [post.id, toast]);

    // "Ask Vivid" (owner 2026-10-16): the post goes to Vivid's chat in
    // Messages, scanned while it reads.
    const askVivid = useAskVivid();

    const handleMenuAction = useCallback(
        (action: string) => {
            setIsMenuOpen(false);

            if (action === "delete") {
                setIsDeleteModalOpen(true);
            } else if (action === "copy_link") {
                const url = `${window.location.origin}/post/${post.id}`;
                navigator.clipboard
                    .writeText(url)
                    .then(() => {
                        toast("Link copied to clipboard", { type: "success" });
                    })
                    .catch((err) => {
                        console.error("Failed to copy link: ", err);
                        toast("Failed to copy link", { type: "error" });
                    });
            } else if (action === "report") {
                setIsReportOpen(true);
            } else if (action === "block") {
                setIsBlockModalOpen(true);
            } else if (action === "not_interested") {
                // Real negative feedback now, not a placebo: this lands in
                // the ranker's "rejected" bucket, which was unreachable
                // while the button only toasted (audit 2026-09-01).
                track({
                    action: "not_interested",
                    post: post.id,
                    author: post.author.id,
                    surface: "feed_foryou",
                });
                toast("Got it — less of this");
            } else {
                // Pin, activity and not-interested still have no gateway
                // support — say so instead of silently no-oping.
                toast("Not available yet coming soon", { type: "info" });
            }
        },
        [post.id, post.author.id, toast],
    );

    /** Mute from the post menu: the quiet option. The post leaves this
     *  render now; the gateway keeps their posts out of later pages. */
    const handleMuteAuthor = useCallback(async () => {
        setIsMenuOpen(false);
        const res = await muteUserAction(post.author.id);
        if (!res.success) {
            toast(res.message ?? "Could not mute", { type: "error" });
            return;
        }
        toast(`Muted @${post.author.username}. Unmute any time in Settings.`);
        setIsDeleted(true);
    }, [post.author.id, post.author.username, toast]);

    /** Block from the post menu, without leaving the feed. */
    const handleBlockAuthor = useCallback(async () => {
        const res = await blockUserAction(post.author.id);
        if (!res.success) {
            toast(res.message ?? "Could not block", { type: "error" });
            return;
        }
        toast(t("safety.blocked.toast"));
        // The post is now hidden server-side; drop it from this render too so
        // the feed doesn't keep showing what it just agreed to hide.
        setIsDeleted(true);
    }, [post.author.id, toast, t]);

    const MAX_LENGTH = 280;
    // Owner setting: a reader can ask for long posts open in the timeline
    // rather than stopping at See more.
    const { prefs: wsPrefs } = usePreferences();
    const shouldTruncate = useMemo(
        () =>
            !post.isDetail &&
            !wsPrefs.content.expandLongPosts &&
            post.content.length > MAX_LENGTH,
        [post.isDetail, post.content.length, wsPrefs.content.expandLongPosts],
    );

    // Paid post plumbing. `locked` drives the glass layer; the handler swaps
    // in the gateway's revealed copy on success. Errors speak in toasts, and
    // an empty wallet gets pointed at the wallet rather than a dead retry.
    // A seller always sees their own post unlocked — correct, but it leaves
    // them no way to confirm the paywall is actually up. This flips their view
    // to the buyer's, which is the difference between trusting a label and
    // seeing the wall.
    const [previewAsBuyer, setPreviewAsBuyer] = useState(false);
    const isSeller = Boolean(post.sale?.isSeller);
    const saleLocked = Boolean(post.sale?.locked) || (isSeller && previewAsBuyer);
    const salePriceLabel = post.sale
        ? `$${(post.sale.priceUsdMinor / 100).toFixed(2).replace(/\.00$/, "")}`
        : "";

    const handleUnlock = useCallback(async () => {
        if (unlocking) return;
        setUnlocking(true);
        try {
            // Direct to the gateway: an unlock must work even from a tab
            // older than the current deployment (server-action ids die on
            // redeploy — the "nobody can pay" incident, 2026-08-31).
            const res = await postJsonDirect(`/api/posts/${post.id}/unlock`);
            if (res.success && res.data) {
                const d: any = res.data;
                setRevealed({
                    ...postProp,
                    content: d.content ?? "",
                    images: d.images,
                    videos: d.videos,
                    videoMeta: d.videoMeta,
                    mentions: d.mentions,
                    linkPreview: d.linkPreview,
                    sale: d.sale,
                });
                toast(t("post.unlocked.toast"), { type: "success" });
            } else if (!res.success && res.code === "INSUFFICIENT_BALANCE") {
                // The gateway names the real gap (Dollar Account vs naira).
                // A toast alone strands them — the dialog carries the one
                // action that fixes it: funding the Dollar Account on the hub.
                setTopUpMessage(res.message ?? t("post.locked.insufficient"));
            } else {
                toast(t("post.locked.failed"), { type: "error" });
            }
        } finally {
            setUnlocking(false);
        }
    }, [unlocking, post.id, postProp, toast, t]);

    const displayedContent = useMemo(
        () =>
            shouldTruncate ? post.content.slice(0, MAX_LENGTH) : post.content,
        [shouldTruncate, post.content],
    );

    // A platform post link in the body embeds that post as a card below the
    // text (owner 2026-09-03). Never the post itself.
    const embeddedPostId = useMemo(
        () => firstPlatformPostId(post.content, post.id),
        [post.content, post.id],
    );

    // URLs, $cashtags, #hashtags and @mentions become links (RichText).
    const formattedContent = useMemo(
        () => renderRichText(displayedContent, { mentions: post.mentions }),
        [displayedContent, post.mentions],
    );
    const formattedTranslation = useMemo(
        () =>
            translation
                ? renderRichText(translation, { mentions: post.mentions })
                : null,
        [translation, post.mentions],
    );
    const showingTranslation = Boolean(translation) && !showOriginal;

    // Phones get the OS share sheet — every app the person has beats any
    // menu we could draw. Desktop gets the socials popover (owner
    // 2026-09-03: "not just copy") even where navigator.share exists; the
    // macOS sheet has no WhatsApp/X in it. `at` is the button the socials
    // menu hangs from when it is drawn: the row's share button from md up,
    // the more button on a phone (owner 2026-12-05).
    const handleShare = (at: "row" | "more") => {
        setShareAt(at);
        const coarse = window.matchMedia("(pointer: coarse)").matches;
        if (!coarse) {
            setShareOpen((v) => !v);
            return;
        }
        void sharePost({
            url: `${window.location.origin}/post/${post.id}`,
            text: post.content?.trim(),
        }).then((outcome) => {
            if (outcome === "unsupported") setShareOpen((v) => !v);
        });
    };
    const shareMenu = (
        <ShareMenu
            key="share-menu"
            url={`${typeof window !== "undefined" ? window.location.origin : ""}/post/${post.id}`}
            text={post.content?.trim()}
            onClose={() => setShareOpen(false)}
            onCopy={() => {
                handleMenuAction("copy_link");
                setLinkCopied(true);
                if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
                copiedTimerRef.current = setTimeout(() => setLinkCopied(false), 1500);
            }}
        />
    );

    /* Aspect ratios, not a fixed 290px height. At a 620px column 290px is
       roughly 2:1; at 320px it squashed every tile into a letterbox and
       cropped faces out of the frame. Ratios keep the same proportions at
       every width. */
    return (
        // Deleting or blocking folds the row shut instead of snapping it away.
        // Exit only: a card in a scrolling feed gets no entrance of its own.
        // The shell has no padding, so its height can reach zero, and it clips
        // only while it closes, so the menus above stay free at rest.
        // No initial={false} here: the shell has nothing to play on mount, and
        // that flag rides the presence context for the card's whole life,
        // where it would mute every pop inside (the repost glyph, for one).
        <AnimatePresence>
        {!isDeleted && (
        <motion.div
            key="card"
            exit={{ ...collapse.exit, overflow: "hidden" }}
        >
        {/* The Figma post card (WorldStreet DS, 2026-12-02): a rounded 20
            block on the sunken step, 8px apart. The gap is PADDING on this
            wrapper, never a margin (the virtuoso rule), and it lives inside
            the collapsing shell so a removed card still folds to zero. */}
        <div className="px-3 py-1">
        <article
            ref={articleRef}
            className={clsx(
                "relative block rounded-2xl bg-sunken",
                // The hover is an edge, not a lighter fill (ws-ds.css).
                !post.isDetail && "ws-card-hover",
                fresh && "ws-fresh",
                compact ? "px-3.5 pt-3.5 pb-3" : "px-4 pt-5 pb-4",
            )}
            // The whole card opens the post (owner 2026-09-28: "the entire
            // box of the post except the image should open a post"). Parts
            // of the card take pointer events (the action row's gaps, text
            // blocks), so a tap there never reached the overlay link. Any
            // tap that is not on a control, a link, a field or media is
            // handed to that link, which keeps its double-tap-to-like and
            // its cache seeding. Selecting text never opens anything.
            onClick={(e) => {
                if (post.isDetail) return;
                const el = e.target as HTMLElement;
                if (
                    el.closest(
                        'a,button,input,textarea,select,label,video,img,audio,[role="button"],[role="menu"],[role="dialog"],[data-no-open]',
                    )
                )
                    return;
                if (window.getSelection()?.toString()) return;
                openLinkRef.current?.click();
            }}
            // The route is fetched while the pointer is on its way, so the
            // open does not wait on the network.
            onPointerEnter={() => {
                if (!post.isDetail) router.prefetch(`/post/${post.id}`);
            }}
        >
            {/* ... Rest of the component remains the same ... */}
            <Link
                ref={openLinkRef}
                href={`/post/${post.id}`}
                onClick={(e) => {
                    // Double-tap (or double-click) likes; a single tap still
                    // opens the post after a 260ms beat — the price of telling
                    // the two apart on one surface.
                    e.preventDefault();
                    // Hand the detail page everything we already hold, so it
                    // paints instantly and revalidates behind the content —
                    // the feed was the only surface NOT seeding the post
                    // cache, so first open always skeletoned.
                    seedPostCache({ postId: post.id, post });
                    // Double-tap disambiguation is a touch concept; a mouse
                    // click should not pay the 260ms tax.
                    const coarse =
                        typeof window !== "undefined" &&
                        window.matchMedia("(pointer: coarse)").matches;
                    if (!coarse) {
                        openPost(post.id);
                        return;
                    }
                    const now = Date.now();
                    if (now - lastTapRef.current < 300) {
                        lastTapRef.current = 0;
                        if (navTimerRef.current)
                            clearTimeout(navTimerRef.current);
                        navTimerRef.current = null;
                        if (!isLiked) void handleLike();
                        return;
                    }
                    lastTapRef.current = now;
                    if (navTimerRef.current) clearTimeout(navTimerRef.current);
                    // Remember WHERE this tap happened. A deferred navigation
                    // that fires after the reader has already moved on is how
                    // "I opened a page and got dragged back" happened: the
                    // timer outlived its card and pushed anyway (found
                    // 2026-09-01). Two guards — this one, and the unmount
                    // cleanup below.
                    const armedAt =
                        typeof window === "undefined"
                            ? ""
                            : window.location.pathname;
                    navTimerRef.current = setTimeout(() => {
                        navTimerRef.current = null;
                        if (window.location.pathname !== armedAt) return;
                        openPost(post.id);
                    }, 260);
                }}
                className="absolute inset-0 z-0"
                aria-label="View post"
            />

            <ConfirmModal
                isOpen={isDeleteModalOpen}
                onClose={() => setIsDeleteModalOpen(false)}
                onConfirm={handleDelete}
                title="Delete Post?"
                message="This can't be undone and it will be removed from your profile, your Allies' timelines, and search results."
                confirmText={isDeleting ? "Deleting..." : "Delete"}
                isDestructive={true}
            />

            {/* Money leaves the wallet here, so it asks first. The confirm
                names the price and the seller — a dialog that only says "are
                you sure" gives the reader nothing to check, which is exactly
                how people confirm the wrong purchase. */}
            <ConfirmModal
                isOpen={isBuyModalOpen}
                onClose={() => setIsBuyModalOpen(false)}
                onConfirm={() => {
                    setIsBuyModalOpen(false);
                    void handleUnlock();
                }}
                title={t("post.buy.confirmTitle")}
                message={t("post.buy.confirmBody")
                    .replace("{price}", salePriceLabel)
                    .replace("{seller}", `@${post.author.username}`)}
                confirmText={t("post.buy.confirmCta")}
            />

            <ConfirmModal
                isOpen={isPromoteOpen}
                onClose={() => setIsPromoteOpen(false)}
                onConfirm={async () => {
                    setIsPromoteOpen(false);
                    // Direct to the gateway: a money write must survive
                    // deployment skew, same doctrine as post unlock.
                    const res = await postJsonDirect("/api/campaigns", {
                        postId: post.id,
                        // The consent flag: the gateway refuses to charge any
                        // client that has not shown the user the price.
                        confirmCharge: true,
                    });
                    if (res.success) {
                        toast(t("promo.created"), { type: "success" });
                        return;
                    }
                    if ((res as any).code === "INSUFFICIENT_BALANCE") {
                        setTopUpMessage(
                            (res as any).message ?? t("promo.failed"),
                        );
                        return;
                    }
                    toast((res as any).message ?? t("promo.failed"), {
                        type: "error",
                    });
                }}
                title={t("promo.confirmTitle")}
                message={t("promo.confirmBody")}
                confirmText={t("promo.confirmCta")}
            />

            <ConfirmModal
                isOpen={topUpMessage !== null}
                onClose={() => setTopUpMessage(null)}
                onConfirm={() => {
                    setTopUpMessage(null);
                    window.open(
                        "https://worldstreetgold.com/welcome",
                        "_blank",
                        "noopener",
                    );
                }}
                title="Fund your Dollar Account"
                message={topUpMessage ?? ""}
                confirmText="Fund Dollar Account"
            />

            <ConfirmModal
                isOpen={isBlockModalOpen}
                onClose={() => setIsBlockModalOpen(false)}
                onConfirm={handleBlockAuthor}
                title={`${t("safety.block")} @${post.author.username}?`}
                message="They will not be able to message you or see your posts, and you will not see theirs."
                confirmText={t("safety.block")}
                isDestructive
            />

            {isReportOpen && (
                <ReportSheet
                    /* The gateway derives comment-vs-post from `parentPost`,
                       so the client does not have to know which this is. */
                    targetType="post"
                    targetId={post.id}
                    canBlock={!isOwnPost}
                    onBlock={handleBlockAuthor}
                    onClose={() => setIsReportOpen(false)}
                />
            )}

            <ImageModal
                isOpen={selectedImageIndex !== null}
                onClose={() => setSelectedImageIndex(null)}
                images={post.images || []}
                initialIndex={selectedImageIndex || 0}
                originRect={lightboxOriginRef.current}
            />

            {/* Which community this came from, above the author row. In an
                aggregated feed the community is the first thing you need,
                not the last. z-10 + pointer-events-auto so it stays clickable
                above the card's overlay link. */}
            {post.community && (
                <Link
                    href={`/communities/${post.community.slug}`}
                    onClick={(e) => e.stopPropagation()}
                    className="relative z-10 mb-3 flex w-fit max-w-full items-center gap-2 pointer-events-auto font-sans text-[calc(13px*var(--ws-fs))] font-medium text-muted transition-colors hover:text-primary"
                >
                    <PhUsers size={14} className="shrink-0 text-gold" />
                    <span className="truncate">{post.community.name}</span>
                </Link>
            )}

            <div
                className={clsx(
                    "flex flex-col relative pointer-events-none",
                    isMenuOpen || repostMenuOpen || menuLifted ? "z-dropdown" : "z-10",
                )}
            >
                {repostedBy && (
                    <Link
                        href={`/profile/${repostedBy.username}`}
                        onClick={(e) => e.stopPropagation()}
                        className="relative z-10 mb-3 flex w-fit max-w-full items-center gap-1.5 pointer-events-auto font-sans text-[calc(13px*var(--ws-fs))] font-medium text-muted transition-colors hover:text-primary"
                    >
                        <PhRepeat size={14} className="shrink-0" />
                        <span className="truncate">{repostedBy.name} reposted</span>
                    </Link>
                )}
                <div className={clsx("flex items-center", compact ? "gap-2.5 mb-2" : "gap-3 mb-3")}>
                    <div className="relative shrink-0 pointer-events-auto">
                        {repostedBy && (
                            // The repost badge on the avatar's corner, ringed in the
                            // card so it reads as a mark ON the face.
                            <span
                                aria-hidden
                                className="absolute -bottom-1 -right-1 z-10 flex size-5 items-center justify-center rounded-pill bg-raised text-success ring-2 ring-sunken"
                            >
                                <PhRepeat size={12} weight="bold" />
                            </span>
                        )}
                        <Link
                            href={authorLiveSpace ? "/voice" : `/profile/${post.author.username}`}
                            onClick={
                                authorLiveSpace
                                    ? (e) => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          setVoiceSession({
                                              row: authorLiveSpace,
                                              minimized: false,
                                          });
                                      }
                                    : undefined
                            }
                            aria-label={
                                authorLiveSpace
                                    ? `${post.author.username}: live in a space`
                                    : undefined
                            }
                            title={authorLiveSpace ? authorLiveSpace.title : undefined}
                            className={clsx(
                                "relative block rounded-pill overflow-hidden transition-colors",
                                compact ? "size-9" : "size-12",
                                authorLiveSpace
                                    ? "border-2 border-danger"
                                    : "border border-hairline hover:border-brand",
                            )}
                        >
                            <SafeAvatar src={post.author.avatar} className="object-cover" alt={post.author.username} />
                        </Link>
                    </div>
                    {/* Identity, the Figma post header: name and seal on
                        the first line, handle and time under it, muted.
                        min-w-0 lets the truncating links shrink; the time
                        and the badges never do. */}
                    <div className="min-w-0 flex-1 pointer-events-auto">
                        <div className="flex min-w-0 items-center gap-1.5">
                            <Link
                                href={`/profile/${post.author.username}`}
                                className={clsx(
                                    "font-semibold leading-tight text-primary truncate font-sans hover:underline decoration-gold underline-offset-4",
                                    // Phones: the TYPE-SPEC "Phones" scale (owner
                                    // 2026-12-04), 15px names; md+ unchanged.
                                    compact
                                        ? "text-[calc(15px*var(--ws-fs))]"
                                        : "text-[calc(15px*var(--ws-fs))] md:text-[calc(16px*var(--ws-fs))]",
                                )}
                            >
                                {post.author.name}
                            </Link>
                            {/* The one seal everywhere; its metal is the author's
                                membership tier (bronze / silver / gold). */}
                            {/* Not gated on isVerified: UserBadges already
                                returns null for someone with neither a tick nor
                                an earned mark. Gating the block on the tick
                                meant an account with a W and no tick — every
                                brand account — showed nothing beside its name
                                anywhere except its own profile. */}
                            <span className="shrink-0 flex">
                                <UserBadges
                                    isVerified={post.author.isVerified}
                                    verification={post.author.verification}
                                    badges={post.author.badges}
                                    size={16}
                                />
                            </span>
                        </div>
                        <div
                            className={clsx(
                                "mt-0.5 flex min-w-0 items-center gap-1.5 text-muted font-sans",
                                compact
                                    ? "text-[calc(13px*var(--ws-fs))]"
                                    : "text-[calc(14px*var(--ws-fs))] md:text-[calc(13.5px*var(--ws-fs))]",
                            )}
                        >
                            {!compact && (
                                <>
                                    <Link
                                        href={`/profile/${post.author.username}`}
                                        className="min-w-0 truncate transition-colors hover:text-primary"
                                    >
                                        @{post.author.username}
                                    </Link>
                                    <span aria-hidden className="shrink-0">
                                        ·
                                    </span>
                                </>
                            )}
                            <span className="whitespace-nowrap shrink-0 tabular-nums">
                                <TimeAgo
                                    date={post.createdAt}
                                    fallback={post.timestamp}
                                />
                            </span>
                            {/* Views used to ride this meta line on a phone.
                                Since 2026-12-05 (owner: "too compacted on
                                mobile") they are the quiet first line of the
                                more menu there, and end the action row from md
                                up. */}
                            {/* The Weekly Vote rides beside the time (owner
                                pick V2, 2026-09-28); a tap opens the sheet,
                                never casts. Not on a reply row. */}
                            {!compact && (
                                <VotePill
                                    postId={post.id}
                                    votes={post.votes ?? 0}
                                    isMine={isOwnPost}
                                />
                            )}
                            {post.promoted && (
                                <span className="shrink-0 rounded-pill bg-primary/10 px-2 py-0.5 text-[calc(11px*var(--ws-fs))] font-medium text-muted font-sans">
                                    {t("promo.label")}
                                </span>
                            )}
                            {/* initial={false}: a card that mounts live is
                                still. The badge only ever leaves (the stream
                                ends), and it leaves as a badge, not a snap. */}
                            <AnimatePresence initial={false}>
                                {isLiveNow && (
                                    <motion.span
                                        key="live-badge"
                                        {...pop}
                                        className="shrink-0 flex items-center gap-1 rounded-pill bg-danger px-2 py-0.5 text-[calc(11px*var(--ws-fs))] font-semibold text-white font-sans"
                                    >
                                        <span className="w-1.5 h-1.5 rounded-pill bg-white animate-pulse" />
                                        {t("live.badge")}
                                    </motion.span>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>
                </div>
                <div className="min-w-0">
                    {/* Post Content */}
                    {/* UI/Body: Public Sans Regular 15 post text size per 02-typography. */}
                    {post.repostOf && !post.content && (
                        <span className="flex items-center gap-1.5 text-muted text-[calc(13px*var(--ws-fs))] font-sans mb-1">
                            <PhRepeat size={12} />
                            {t("post.reposted")}
                        </span>
                    )}
                    {/* Replays are hidden for now (owner call 2026-09-03):
                        the ended-stream card promised "Replay" but the live
                        player has no replay playback, so the link was a dead
                        end dressed as a feature. The attachment renders only
                        while the broadcast is actually on; the post's text
                        (the stream title) stays either way. Re-enable by
                        dropping the isLiveNow gate once replays exist. */}
                    {/* The stream ending folds the attachment away, so the
                        text below is not yanked up a row in one frame.
                        initial={false}: a card that mounts live is still. */}
                    <AnimatePresence initial={false}>
                        {post.live && isLiveNow && (
                            <motion.div
                                key="live-card"
                                {...collapse}
                                className="overflow-hidden"
                            >
                                <Link
                                    href={`/live?tab=live&s=${post.live.streamId}`}
                                    onClick={(e) => e.stopPropagation()}
                                    className="relative z-10 pointer-events-auto mb-3 flex items-center gap-3 rounded-xl bg-surface hover:bg-raised p-3 transition-colors"
                                >
                                    <span
                                        className={
                                            isLiveNow
                                                ? "flex size-12 items-center justify-center rounded-lg bg-danger/15 text-danger shrink-0"
                                                : "flex size-12 items-center justify-center rounded-lg bg-raised text-muted shrink-0"
                                        }
                                    >
                                        <Radio className="w-4.5 h-4.5" />
                                    </span>
                                    <span className="min-w-0">
                                        <span className="block text-[calc(15px*var(--ws-fs))] font-semibold text-primary font-sans truncate">
                                            {post.live.title || post.content}
                                        </span>
                                        <span className="mt-0.5 flex items-center gap-1.5 text-[calc(13px*var(--ws-fs))] text-muted font-sans">
                                            {isLiveNow && (
                                                <span aria-hidden className="size-1.5 shrink-0 rounded-pill bg-danger" />
                                            )}
                                            {isLiveNow
                                                ? t("live.watch")
                                                : `${t("live.replay")}${post.live.viewerPeak ? ` · ${post.live.viewerPeak} ${t("live.viewers")}` : ""}`}
                                        </span>
                                    </span>
                                </Link>
                            </motion.div>
                        )}
                    </AnimatePresence>
                    {/* The paywall. The gateway already stripped the body for
                        non-buyers, so the "blurred post" behind the glass is
                        staged — skeleton lines standing in for text nobody has
                        paid to see. The glass panel carries the ask; the 60/40
                        split is seller-facing copy in the composer, never shown
                        to the buyer here. */}
                    {saleLocked && (
                        /* The storefront (owner ruling): a paid post sells on
                           its title and a real taste, never an anonymous
                           "Paid post". Everything shown here was decided
                           server-side — teaser slice, 24px thumb, audio
                           peaks + 15s preview. No real asset is in the page. */
                        <SaleStorefront
                            sale={post.sale!}
                            priceLabel={salePriceLabel}
                            unlocking={unlocking}
                            isSeller={isSeller}
                            onUnlock={() => setIsBuyModalOpen(true)}
                        />
                    )}

                    {/* Seller's own view: the listing state, quietly. */}
                    {post.sale && isSeller && (
                        <div className="mb-1 flex items-center gap-2">
                            <span className="font-sans text-[calc(11.5px*var(--ws-fs))] font-semibold text-credit">
                                {t("post.forSale.selling").replace("{price}", salePriceLabel)}
                                {post.sale.salesCount
                                    ? ` · ${t("post.forSale.sold").replace("{count}", formatCompact(post.sale.salesCount))}`
                                    : ""}
                            </span>
                            <motion.button
                                {...press}
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setPreviewAsBuyer((v) => !v);
                                }}
                                className="relative z-10 pointer-events-auto flex h-7 items-center overflow-hidden rounded-pill bg-primary/5 px-2.5 font-sans text-[calc(12px*var(--ws-fs))] font-medium text-muted transition-colors hover:bg-primary/10 hover:text-primary cursor-pointer"
                            >
                                {/* Glyph and label change hands as one
                                    piece; the button itself stays put so
                                    keyboard focus survives the toggle. */}
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.span
                                        key={previewAsBuyer ? "exit" : "preview"}
                                        {...swap}
                                        className="flex items-center gap-1"
                                    >
                                        {previewAsBuyer ? (
                                            <PhEyeSlash size={12} />
                                        ) : (
                                            <PhEye size={12} />
                                        )}
                                        {previewAsBuyer
                                            ? t("post.forSale.exitPreview")
                                            : t("post.forSale.preview")}
                                    </motion.span>
                                </AnimatePresence>
                            </motion.button>
                        </div>
                    )}

                    {/* overflow-wrap:anywhere, not break-words: a caption like
                        "Worldstreet#SouthSouthRegion#BeninRepublicZone#TogosubZone"
                        is ONE unbreakable run, and break-word only breaks a word
                        that alone cannot fit. Without this the run pinned the line
                        and made the whole column scroll sideways. */}
                    {replyingTo && (
                        <p className="mb-1 font-sans text-[calc(13px*var(--ws-fs))] text-muted pointer-events-auto">
                            Replying to{" "}
                            <Link
                                href={`/profile/${replyingTo}`}
                                onClick={(e) => e.stopPropagation()}
                                className="relative z-10 font-medium text-gold hover:underline"
                            >
                                @{replyingTo}
                            </Link>
                        </p>
                    )}
                    <p
                        className={clsx(
                            "text-primary whitespace-pre-wrap [overflow-wrap:anywhere] font-normal font-sans tracking-tight pointer-events-none",
                            compact
                                ? "mb-1 leading-[1.4] text-[calc(15px*var(--ws-fs))] md:leading-[1.5]"
                                : // Phones: 15px / 1.4 in a list, 17px on the
                                  // post's own page (TYPE-SPEC "Phones").
                                  clsx(
                                      "mb-2 leading-[1.4] md:leading-[1.55] md:text-[calc(16.5px*var(--ws-fs))]",
                                      post.isDetail
                                          ? "text-[calc(17px*var(--ws-fs))]"
                                          : "text-[calc(15px*var(--ws-fs))]",
                                  ),
                        )}
                    >
                        {showingTranslation
                            ? formattedTranslation
                            : formattedContent}
                        {shouldTruncate && !showingTranslation && (
                            <span className="text-subtle pointer-events-auto">
                                ...{" "}
                                <Link
                                    href={`/post/${post.id}`}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        seedPostCache({ postId: post.id, post });
                                        openPost(post.id);
                                    }}
                                    className="text-gold hover:underline font-medium relative z-20"
                                >
                                    See more
                                </Link>
                            </span>
                        )}
                    </p>
                    {post.content &&
                        (translation || translating || !translateChecked) && (
                            <div className="relative z-10 pointer-events-auto -mt-0.5 mb-1.5">
                                {translation ? (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setShowOriginal((v) => !v);
                                        }}
                                        className="flex items-center gap-1.5 text-[calc(13px*var(--ws-fs))] font-sans text-muted hover:text-gold transition-colors cursor-pointer"
                                    >
                                        <PhTranslate size={13} />
                                        {/* Only the reader's own toggle rolls
                                            the label. The button stays mounted
                                            so focus holds, and a background
                                            translation landing stays still. */}
                                        <AnimatePresence mode="wait" initial={false}>
                                        <motion.span
                                            key={showOriginal ? "original" : "translated"}
                                            {...swap}
                                            className="inline-block"
                                        >
                                        {showOriginal ? (
                                            t("post.showTranslation")
                                        ) : (
                                            <>
                                                {/* "Translated from Spanish"
                                                    when the source is known;
                                                    plain "Translated" when it
                                                    is not — never a dangling
                                                    "Translated from ·". */}
                                                {translatedFromLabel
                                                    ? `${t("post.translatedFrom")} ${translatedFromLabel}`
                                                    : t("post.translated")}
                                                {" · "}
                                                {t("post.showOriginal")}
                                            </>
                                        )}
                                        </motion.span>
                                        </AnimatePresence>
                                    </button>
                                ) : translating ? (
                                    <span className="flex items-center gap-1.5 text-[calc(13px*var(--ws-fs))] font-sans text-muted">
                                        <PhCircleNotch
                                            size={13}
                                            className="animate-spin"
                                        />
                                        {t("post.translating")}
                                    </span>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setTranslateOpen(true);
                                        }}
                                        className="flex items-center gap-1.5 text-[calc(13px*var(--ws-fs))] font-sans text-muted hover:text-gold transition-colors cursor-pointer"
                                    >
                                        <PhTranslate size={13} />
                                        {t("post.translate")}
                                    </button>
                                )}
                            </div>
                        )}
                    {post.repostOf && (
                        <Link
                            href={`/post/${post.repostOf.id}`}
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (!post.repostOf) return;
                                if (post.repostOfPost) {
                                    seedPostCache({
                                        postId: post.repostOf.id,
                                        post: post.repostOfPost,
                                    });
                                }
                                openPost(post.repostOf.id);
                            }}
                            className="relative z-10 pointer-events-auto mt-3 mb-1 block overflow-hidden rounded-xl bg-page transition-colors hover:bg-primary/5"
                        >
                            <span className="flex items-center gap-2.5 px-4 pt-4 min-w-0">
                                <PhQuotes aria-hidden weight="fill" size={18} className="shrink-0 text-muted" />
                                <span className="relative size-8 rounded-pill overflow-hidden shrink-0 bg-raised">
                                    <SafeAvatar src={post.repostOf.avatar} className="object-cover" />
                                </span>
                                <span className="text-[calc(14px*var(--ws-fs))] font-semibold text-primary font-sans truncate">
                                    {post.repostOf.authorName}
                                </span>
                                {/* The tick travels with the repost — a
                                    verified author quoted wholesale must not
                                    arrive stripped of their mark. */}
                                <UserBadges
                                    isVerified={post.repostOf.isVerified}
                                    verification={{ tier: post.repostOf.tier }}
                                    badges={post.repostOf.badges}
                                    size={13}
                                />
                                <span className="text-[calc(13px*var(--ws-fs))] text-muted font-sans truncate shrink-0">
                                    @{post.repostOf.username} · {post.repostOf.timestamp}
                                </span>
                            </span>
                            {post.repostOf.content && (
                                <span className="block px-4 pt-2.5 pb-4 text-[calc(15px*var(--ws-fs))] leading-[1.4] md:text-[calc(16px*var(--ws-fs))] md:leading-[1.5] text-primary font-sans line-clamp-4 whitespace-pre-wrap">
                                    {post.repostOf.content}
                                </span>
                            )}
                            {post.repostOf.image ? (
                                // Full width at its real shape, the card's corners
                                // clipping it; tall pictures stop at 420px.
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    src={post.repostOf.image}
                                    alt=""
                                    loading="lazy"
                                    className="block h-auto max-h-[420px] w-full object-cover"
                                />
                            ) : post.repostOf.video ? (
                                <video
                                    src={`${post.repostOf.video}#t=0.1`}
                                    muted
                                    playsInline
                                    preload="metadata"
                                    className="block max-h-[420px] w-full bg-page object-cover"
                                />
                            ) : !post.repostOf.content ? (
                                <span className="block h-4" />
                            ) : null}
                        </Link>
                    )}

                    {/* Link Preview: the Figma Link Card. One target, raised
                        one step, borderless: the head (link glyph, title,
                        site, the gold arrow), a short description, then the
                        page image. */}
                    {post.linkPreview && !post.images?.length && !embeddedPostId && (
                        <a
                            href={post.linkPreview.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="relative z-10 mt-3 mb-1 flex flex-col gap-2 rounded-xl bg-surface p-4 transition-colors hover:bg-raised pointer-events-auto group"
                        >
                            <div className="flex items-start gap-2.5">
                                <Link2 aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 text-gold" />
                                <h3 className="min-w-0 flex-1 text-[calc(15px*var(--ws-fs))] font-semibold leading-snug text-primary line-clamp-2 font-sans">
                                    {post.linkPreview.title}
                                </h3>
                                <span className="mt-px max-w-[40%] shrink-0 truncate text-[calc(13px*var(--ws-fs))] text-muted font-sans">
                                    {post.linkPreview.domain}
                                </span>
                                <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-pill bg-brand text-brand-on">
                                    <PhArrowUpRight size={12} weight="bold" />
                                </span>
                            </div>
                            {post.linkPreview.description && (
                                <p className="text-[calc(14px*var(--ws-fs))] leading-[1.55] text-primary/85 line-clamp-2 font-sans">
                                    {post.linkPreview.description}
                                </p>
                            )}
                            {post.linkPreview.image && (
                                <div className="relative mt-1 aspect-[1.91/1] w-full overflow-hidden rounded-lg bg-raised">
                                    <img
                                        src={post.linkPreview.image}
                                        alt={post.linkPreview.title}
                                        className="absolute inset-0 w-full h-full object-cover"
                                        onError={(e) => {
                                            e.currentTarget.style.display =
                                                "none";
                                        }}
                                    />
                                </div>
                            )}
                        </a>
                    )}
                    {/* A lone video keeps the full-width player; a video that
                        shares the post with images rides the strip above. */}
                    {post.videos &&
                        post.videos.length > 0 &&
                        !(post.images && post.images.length > 0) && (
                        <div
                            // No fill, no border and no clip of its own: a
                            // portrait clip narrows the PLAYER (which brings
                            // its own black ground and 13px radius), so a
                            // full-width box here just repainted the bars
                            // that narrowing removed.
                            // Left, on the text's own edge (owner 2026-09-28):
                            // a centred portrait clip floated between the
                            // columns and read as a box that did not belong.
                            className="relative z-10 pointer-events-auto mb-1 flex justify-start"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                            {/* aspect-video is only the placeholder that holds
                                the space until the metadata lands; fitToMedia
                                then swaps in the clip's real shape, so portrait
                                video stops sitting between two black bars. */}
                            <VideoPlayer
                                src={post.videos[0]}
                                fitToMedia
                                ratioHint={
                                    post.videoMeta?.width && post.videoMeta?.height
                                        ? post.videoMeta.width / post.videoMeta.height
                                        : undefined
                                }
                                plays={post.videoPlays}
                                onDoubleTap={() => {
                                    if (!isLiked) void handleLike();
                                }}
                                onFirstPlay={() => {
                                    void recordVideoPlayAction(post.id).catch(
                                        () => {},
                                    );
                                }}
                                className="w-full aspect-video border border-hairline"
                            />
                        </div>
                    )}
                    {likersOpen && (
                        <LikersModal
                            postId={post.id}
                            onClose={() => setLikersOpen(false)}
                        />
                    )}
                    {post.audio && (
                        <AudioCard
                            audio={post.audio}
                            avatar={post.author.avatar}
                        />
                    )}
                    {post.poll && (
                        <PostPoll postId={post.id} poll={post.poll} />
                    )}
                    {/* A linked platform post renders AS the post (owner
                        2026-09-03), the quote-card grammar. */}
                    {embeddedPostId && (
                        <EmbeddedPost postId={embeddedPostId} />
                    )}
                    {post.images &&
                        post.images.length === 1 &&
                        !(post.videos && post.videos.length > 0) && (
                        // pointer-events-auto: the card body is
                        // pointer-events-none so the card-wide overlay link
                        // catches taps, and every interactive child has to opt
                        // back in. The multi-image grid and the video block
                        // already did; this one didn't, so single-image posts
                        // silently could not be tapped to zoom.
                        <div className="relative mb-1 w-fit max-w-full pointer-events-auto">
                            <FeedImage
                                src={post.images[0]}
                                alt="Post attachment"
                                className="relative z-10 w-fit max-w-full rounded-lg border border-hairline"
                                // object-contain, not cover: the box is already
                                // sized by the image itself, so cover only ever
                                // risked shaving an edge off a tall photo.
                                imgClassName="block h-auto w-auto max-w-full max-h-[520px] object-contain cursor-zoom-in hover:opacity-95"
                                // The final box before a byte loads, so a photo
                                // arriving never shoves the column (Safari has no
                                // scroll anchoring to hide it).
                                imgStyle={
                                    post.imageMeta?.[0]?.width && post.imageMeta[0].height
                                        ? {
                                              aspectRatio: `${post.imageMeta[0].width} / ${post.imageMeta[0].height}`,
                                              width: `min(100%, ${Math.round((520 * post.imageMeta[0].width) / post.imageMeta[0].height)}px)`,
                                          }
                                        : undefined
                                }
                                onClick={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    handleImageTap(
                                        0,
                                        (
                                            e.currentTarget as HTMLElement
                                        ).getBoundingClientRect(),
                                    );
                                }}
                            />
                        </div>
                    )}
                    {/* Multi-media = ONE draggable row (owner 2026-09-07,
                        replacing the carousel): images and any video sit side
                        by side at a shared height and the row scrolls
                        horizontally — native touch scroll, mouse drag via
                        stripDragRef. Double-tap on a photo still likes
                        (handleImageTap owns that grammar). */}
                    {post.images &&
                        post.images.length > 0 &&
                        (post.images.length > 1 ||
                            (post.videos && post.videos.length > 0)) && (
                        <div
                            className="relative z-10 mb-1 flex gap-1.5 overflow-x-auto scrollbar-none snap-x rounded-lg pointer-events-auto cursor-grab active:cursor-grabbing select-none"
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => {
                                if (e.pointerType !== "mouse") return;
                                const d = stripDragRef.current;
                                d.down = true;
                                d.moved = false;
                                d.startX = e.clientX;
                                d.el = e.currentTarget;
                                d.scrollLeft = e.currentTarget.scrollLeft;
                            }}
                            onPointerMove={(e) => {
                                const d = stripDragRef.current;
                                if (!d.down || !d.el) return;
                                const dx = e.clientX - d.startX;
                                if (Math.abs(dx) > 5) d.moved = true;
                                d.el.scrollLeft = d.scrollLeft - dx;
                            }}
                            onPointerUp={() => {
                                const d = stripDragRef.current;
                                d.down = false;
                                // Cleared next tick so the click this release
                                // fires can still see that a drag happened.
                                setTimeout(() => {
                                    d.moved = false;
                                }, 0);
                            }}
                            onPointerLeave={() => {
                                stripDragRef.current.down = false;
                            }}
                        >
                            {post.images.map((image, index) => (
                                <FeedImage
                                    key={`${image}-${index}`}
                                    src={image}
                                    alt={`Post attachment ${index + 1}`}
                                    className="h-[280px] shrink-0 snap-start rounded-lg border border-hairline sm:h-[340px]"
                                    imgClassName="h-full w-auto max-w-[75vw] sm:max-w-[420px] object-cover cursor-zoom-in hover:opacity-95"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        if (stripDragRef.current.moved) return;
                                        handleImageTap(
                                            index,
                                            (
                                                e.currentTarget as HTMLElement
                                            ).getBoundingClientRect(),
                                        );
                                    }}
                                />
                            ))}
                            {post.videos?.map((video, index) => (
                                <div
                                    key={`${video}-${index}`}
                                    className="h-[280px] shrink-0 snap-start sm:h-[340px]"
                                >
                                    <VideoPlayer
                                        src={video}
                                        // Same rule as a lone clip: the tile
                                        // takes the video's shape instead of
                                        // boxing a portrait one in 16:9.
                                        fitToMedia
                                        plays={
                                            index === 0
                                                ? post.videoPlays
                                                : undefined
                                        }
                                        onDoubleTap={() => {
                                            if (!isLiked) void handleLike();
                                        }}
                                        onFirstPlay={() => {
                                            void recordVideoPlayAction(
                                                post.id,
                                            ).catch(() => {});
                                        }}
                                        className="h-full w-auto aspect-video border border-hairline"
                                    />
                                </div>
                            ))}
                        </div>
                    )}
                    {/* Post actions the interaction cluster distributes across
                        the row like X: flex-1 + max-w + justify-between puts
                        reply/repost/like/bookmark/share at even intervals, each
                        count riding beside its glyph; impressions ride the right
                        edge, isolated (a metric, not a button). Idle glyphs are
                        regular weight — duotone's inner fill sits so close to
                        bg-surface that the row muted itself — and active stays
                        fill. 03-icons: this row is the ONE place Phosphor is
                        used instead of Lucide, matching mobile. */}
                    <div
                        // Empty stretches of this row belong to the card:
                        // clicking between buttons opens the post instead of
                        // dying on the container.
                        onClick={() => {
                            seedPostCache({ postId: post.id, post });
                            openPost(post.id);
                        }}
                        className={clsx(
                            "flex cursor-pointer items-center justify-between gap-2 text-primary/85 pointer-events-auto",
                            compact
                                ? // One size down for a reply row: 16px glyphs in
                                  // 32px pills beside 12.5px counts.
                                  "mt-2.5 [&_.h-9]:h-8 [&_.size-9]:size-8 [&_svg]:size-[calc(16px*var(--ws-fs))] [&_.tabular-nums]:text-[calc(12.5px*var(--ws-fs))]"
                                : "mt-3",
                        )}>
                        {/* The Figma action row: like, reply and repost as wash
                            pills with their counts at the left, FIXED gaps so the
                            rhythm holds at any card width; save, share, the views
                            metric (sm up) and the round more button at the right. */}
                        {/* Phones keep like, reply and repost with room
                            between them (owner 2026-12-05); save, share and
                            the views move into the more menu below md. */}
                        <div className="flex min-w-0 items-center gap-2.5 md:gap-2">
                        <button
                            type="button"
                            aria-label={isLiked ? "Unlike" : "Like"}
                            aria-pressed={isLiked}
                            onClick={(e) => {
                                e.stopPropagation();
                                handleLike();
                            }}
                            className={clsx(
                                // No overflow-hidden: the burst reaches a little
                                // past the pill. The wash is rounded itself.
                                "relative flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-pill bg-primary/5 px-3 transition-colors cursor-pointer active:translate-y-px",
                                isLiked ? "bg-danger/10 text-danger" : "hover:bg-primary/10 hover:text-danger",
                            )}
                        >
                            {/* One-shot danger wash on the viewer's own like,
                                opacity only, fading out and staying gone. */}
                            {likeTap.on && likeTap.n > 0 && (
                                <motion.span
                                    key={`like-wash-${likeTap.n}`}
                                    aria-hidden
                                    className="pointer-events-none absolute inset-0 rounded-pill bg-danger/20"
                                    {...tapWash}
                                />
                            )}
                            <span className="relative flex shrink-0 items-center justify-center">
                                {likeTap.on && likeTap.n > 0 && !reducedMotion && (
                                    <LikeBurst key={`like-burst-${likeTap.n}`} />
                                )}
                                {/* The viewer's own like squashes 0.55, overshoots
                                    1.3 and lands, with the burst; an unlike only
                                    settles (owner 2026-12-03, prototype port:
                                    this replaces the old 0.98-1 budget for the
                                    person's own tap). A like arriving from
                                    elsewhere changes the fill and nothing else. */}
                                <motion.span
                                    key={likeTap.n}
                                    initial={
                                        likeTap.n > 0
                                            ? likeTap.on && !reducedMotion
                                                ? likeSquash.initial
                                                : tapSettle.initial
                                            : false
                                    }
                                    animate={
                                        likeTap.on && !reducedMotion
                                            ? likeSquash.animate
                                            : tapSettle.animate
                                    }
                                    className="flex"
                                >
                                    {isLiked ? (
                                        <PhHeart weight="fill" size={19} className="size-[calc(19px*var(--ws-fs))]" />
                                    ) : (
                                        <PhHeart size={19} className="size-[calc(19px*var(--ws-fs))]" />
                                    )}
                                </motion.span>
                            </span>
                            {/* The number is a door: who liked this is general
                                info (owner ruling) — tap the count, not the
                                heart, to see them. */}
                            <span
                                role="button"
                                tabIndex={0}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    if ((shownLikes ?? 0) > 0) setLikersOpen(true);
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" && (shownLikes ?? 0) > 0)
                                        setLikersOpen(true);
                                }}
                                className={clsx("relative cursor-pointer text-[calc(13px*var(--ws-fs))] font-medium font-sans tabular-nums hover:underline md:text-[calc(14px*var(--ws-fs))]", !formatCount(shownLikes) && "hidden")}
                            >
                                {/* Rolls in the direction of change. */}
                                <RollingNumber value={shownLikes} format={formatCount} />
                            </span>
                        </button>
                        {onReply ? (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onReply(post);
                                }}
                                aria-label={`Reply to ${post.author.name}`}
                                className="relative flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-pill bg-primary/5 px-3 transition-colors cursor-pointer active:translate-y-px hover:bg-primary/10 hover:text-primary"
                            >
                            <span className="flex shrink-0 items-center justify-center">
                                <PhChatCircle size={19} className="size-[calc(19px*var(--ws-fs))]" />
                            </span>
                            <RollingCount value={shownReplies} />
                            </button>
                        ) : (
                        <Link
                            // #comments: the post page scrolls to the reply
                            // box instead of the post top (owner 2026-09-03 —
                            // tapping the comment icon landed you at the post).
                            href={`/post/${post.id}#comments`}
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                seedPostCache({ postId: post.id, post });
                                openPost(post.id, "#comments");
                            }}
                            aria-label="Reply"
                            className="relative flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-pill bg-primary/5 px-3 transition-colors cursor-pointer active:translate-y-px hover:bg-primary/10 hover:text-primary"
                        >
                            <span className="flex shrink-0 items-center justify-center">
                                <PhChatCircle size={19} className="size-[calc(19px*var(--ws-fs))]" />
                            </span>
                            <RollingCount value={shownReplies} />
                        </Link>
                        )}
                        <div className="relative">
                            <button
                                type="button"
                                aria-label={t("post.repost")}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setMenuLifted(true);
                                    setRepostMenuOpen((v) => !v);
                                }}
                                className={clsx(
                                    "relative flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-pill bg-primary/5 px-3 transition-colors cursor-pointer active:translate-y-px",
                                    reposted ? "bg-success/10 text-success" : "hover:bg-primary/10 hover:text-success",
                                )}
                            >
                                <span className="flex shrink-0 items-center justify-center">
                                    {/* The viewer's own repost turns the arrows
                                        half a revolution (owner 2026-12-03,
                                        prototype port); undoing it only
                                        settles. Pulse 0 is a mount, and a
                                        mount is still. */}
                                    <motion.span
                                        key={repostPulse}
                                        initial={
                                            repostPulse
                                                ? repostOn && !reducedMotion
                                                    ? repostSpin.initial
                                                    : tapSettle.initial
                                                : false
                                        }
                                        animate={
                                            repostOn && !reducedMotion
                                                ? repostSpin.animate
                                                : tapSettle.animate
                                        }
                                        className="flex"
                                    >
                                        {reposted ? (
                                            <PhRepeat weight="bold" size={19} className="size-[calc(19px*var(--ws-fs))]" />
                                        ) : (
                                            <PhRepeat size={19} className="size-[calc(19px*var(--ws-fs))]" />
                                        )}
                                    </motion.span>
                                </span>
                                <RollingCount
                                    value={(shownReposts ?? 0) + repostDelta}
                                />
                            </button>
                            {/* animate-rise is switched off once the intro has
                                played, so this used to snap open and had no
                                way out at all. */}
                            <AnimatePresence onExitComplete={() => setMenuLifted(false)}>
                            {repostMenuOpen && (
                                <motion.div
                                    key="repost-menu"
                                    ref={repostPanelRef}
                                    {...menuStagger(repostDrop.side === "below" ? "top-left" : "bottom-left")}
                                    style={{
                                        ...menuStagger(repostDrop.side === "below" ? "top-left" : "bottom-left").style,
                                        translate: repostDrop.shift ? `${repostDrop.shift}px 0` : undefined,
                                        maxHeight: repostDrop.maxHeight,
                                        overflowY: repostDrop.maxHeight ? "auto" : undefined,
                                    }}
                                    className={clsx(
                                        "absolute left-0 z-dropdown bg-surface border border-hairline shadow-pop rounded-xl overflow-hidden p-1.5 w-44",
                                        inFlowSideClass(repostDrop.side),
                                    )}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <motion.button
                                        variants={staggerItem}
                                        type="button"
                                        onClick={() => {
                                            setRepostMenuOpen(false);
                                            void toggleRepost();
                                        }}
                                        className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                    >
                                        <PhRepeat size={18} />
                                        {t("post.repost")}
                                    </motion.button>
                                    <motion.button
                                        variants={staggerItem}
                                        type="button"
                                        onClick={() => {
                                            setRepostMenuOpen(false);
                                            setQuoteOpen(true);
                                        }}
                                        className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                    >
                                        <PhChatCircle size={18} />
                                        {t("post.quote")}
                                    </motion.button>
                                </motion.div>
                            )}
                            </AnimatePresence>
                        </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                        {!compact && (
                        <button
                            type="button"
                            aria-label={isBookmarked ? "Remove bookmark" : "Bookmark"}
                            aria-pressed={isBookmarked}
                            onClick={(e) => {
                                e.stopPropagation();
                                handleBookmark();
                            }}
                            className={clsx(
                                "relative hidden h-9 md:flex min-w-9 shrink-0 items-center justify-center gap-1 overflow-hidden rounded-pill px-2 transition-colors cursor-pointer hover:bg-primary/5 active:translate-y-px",
                                isBookmarked ? "text-gold" : "text-muted hover:text-gold",
                            )}
                        >
                            <span className="flex shrink-0 items-center justify-center">
                                {bookmarkTap.on && bookmarkTap.n > 0 && (
                                    <motion.span
                                        key={`bookmark-wash-${bookmarkTap.n}`}
                                        aria-hidden
                                        className="pointer-events-none absolute inset-0 rounded-pill bg-gold/20"
                                        {...tapWash}
                                    />
                                )}
                                {/* The viewer's own save drops the bookmark in
                                    from 6px up (owner 2026-12-03, prototype
                                    port); un-saving only settles. */}
                                <motion.span
                                    key={bookmarkTap.n}
                                    initial={
                                        bookmarkTap.n > 0
                                            ? bookmarkTap.on && !reducedMotion
                                                ? bookmarkDrop.initial
                                                : tapSettle.initial
                                            : false
                                    }
                                    animate={
                                        bookmarkTap.on && !reducedMotion
                                            ? bookmarkDrop.animate
                                            : tapSettle.animate
                                    }
                                    className="flex"
                                >
                                    {isBookmarked ? (
                                        <PhBookmarkSimple weight="fill" size={19} className="size-[calc(19px*var(--ws-fs))]" />
                                    ) : (
                                        <PhBookmarkSimple size={19} className="size-[calc(19px*var(--ws-fs))]" />
                                    )}
                                </motion.span>
                            </span>
                            {(post.stats.bookmarks ?? 0) > 0 && (
                                <span className="text-[calc(13px*var(--ws-fs))] font-medium font-sans tabular-nums">
                                    <RollingNumber
                                        value={post.stats.bookmarks ?? 0}
                                        format={formatCount}
                                    />
                                </span>
                            )}
                        </button>
                        )}
                        <div className="relative hidden md:block">
                        <button
                            type="button"
                            aria-label="Share post"
                            aria-expanded={shareOpen && shareAt === "row"}
                            onClick={(e) => {
                                e.stopPropagation();
                                handleShare("row");
                            }}
                            className={clsx(
                                "flex size-9 shrink-0 items-center justify-center rounded-pill transition-colors cursor-pointer hover:bg-primary/5 active:translate-y-px",
                                linkCopied
                                    ? "text-success"
                                    : "text-muted hover:text-primary",
                            )}
                        >
                            <span className="flex shrink-0 items-center justify-center">
                                <AnimatePresence mode="wait" initial={false}>
                                    {linkCopied ? (
                                        <motion.span
                                            key="copied"
                                            initial={{ opacity: 0, y: 4 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{
                                                opacity: 0,
                                                transition: { duration: 0.12 },
                                            }}
                                            transition={{
                                                duration: 0.2,
                                                ease: [0.2, 0, 0, 1],
                                            }}
                                            className="flex"
                                        >
                                            <PhCheck size={16} />
                                        </motion.span>
                                    ) : (
                                        <motion.span
                                            key="share"
                                            initial={{ opacity: 0, y: 4 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{
                                                opacity: 0,
                                                transition: { duration: 0.12 },
                                            }}
                                            transition={{
                                                duration: 0.2,
                                                ease: [0.2, 0, 0, 1],
                                            }}
                                            className="flex"
                                        >
                                            <PhExport
                                                size={19} className="size-[calc(19px*var(--ws-fs))]"
                                            />
                                        </motion.span>
                                    )}
                                </AnimatePresence>
                            </span>
                        </button>
                        {/* ShareMenu carries an exit; it only plays from
                            inside a presence. */}
                        <AnimatePresence>
                        {shareOpen && shareAt === "row" && shareMenu}
                        </AnimatePresence>
                        </div>

                        {!compact && (
                        <div
                            // Impressions belong at the end of this row, beside
                            // the other numbers, the way every timeline shows
                            // them — they used to be exiled to the meta line on
                            // phones because five 40px buttons plus their counts
                            // overflowed a 343px card.
                            //
                            // This is a metric, not a button: nothing taps it,
                            // so it carries no hit target and costs only its own
                            // glyph and digits. The room came from the buttons
                            // narrowing to 36px below sm (they keep the full
                            // 40px height, and 40px at every width from sm up).
                            // Below md the views are the more menu's first
                            // line instead (owner 2026-12-05).
                            className="hidden shrink-0 cursor-default select-none items-center gap-1.5 px-1.5 text-muted md:flex"
                            title={t("post.views")}
                            aria-label={t("post.views")}
                        >
                            <PhPulse size={19} className="size-[calc(19px*var(--ws-fs))]" />
                            <span className="text-[calc(13px*var(--ws-fs))] font-medium font-sans tabular-nums">
                                <RollingNumber value={post.stats.views ?? 0} format={formatViews} />
                            </span>
                        </div>
                        )}
                        <div
                            className="relative pointer-events-auto shrink-0"
                            ref={menuRef}
                        >
                            <motion.button
                                {...press}
                                type="button"
                                aria-label={t("post.more")}
                                aria-haspopup="menu"
                                aria-expanded={isMenuOpen}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setMenuLifted(true);
                                    setIsMenuOpen(!isMenuOpen);
                                }}
                                className={clsx(
                                    "flex size-9 shrink-0 items-center justify-center rounded-pill transition-colors cursor-pointer",
                                    isMenuOpen
                                        ? "bg-primary/10 text-primary"
                                        : "bg-primary/5 text-primary/85 hover:bg-primary/10 hover:text-primary",
                                )}
                            >
                                <PhDotsThree size={20} className="size-[calc(20px*var(--ws-fs))]" />
                            </motion.button>

                            <AnimatePresence onExitComplete={() => setMenuLifted(false)}>
                                {isMenuOpen && (
                                    <motion.div
                                        // Unfolds from the dots' corner, under
                                        // them when it fits and over them when
                                        // the card sits low on the screen
                                        // (owner 2026-12-05), rows cascading
                                        // behind it. Clickable throughout.
                                        ref={morePanelRef}
                                        {...menuStagger(moreDrop.side === "below" ? "top-right" : "bottom-right")}
                                        style={{
                                            ...menuStagger(moreDrop.side === "below" ? "top-right" : "bottom-right").style,
                                            translate: moreDrop.shift ? `${moreDrop.shift}px 0` : undefined,
                                        maxHeight: moreDrop.maxHeight,
                                        overflowY: moreDrop.maxHeight ? "auto" : undefined,
                                        }}
                                        className={clsx(
                                            "absolute right-0 w-[232px] bg-surface rounded-xl border border-hairline shadow-pop z-dropdown overflow-hidden p-1.5",
                                            inFlowSideClass(moreDrop.side),
                                        )}
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        {/* Phones (below md): the views, Save and
                                            Share live here instead of the action
                                            row, which keeps only like, reply,
                                            repost and this button (owner
                                            2026-12-05: "too compacted on
                                            mobile"). Same actions, same
                                            feedback: Save runs handleBookmark
                                            and its "Saved to Bookmarks" pill. */}
                                        {!compact && (
                                            <motion.div
                                                variants={staggerItem}
                                                className="flex h-9 items-center gap-3 px-3 font-sans text-[calc(13px*var(--ws-fs))] text-muted tabular-nums md:hidden"
                                            >
                                                <PhPulse aria-hidden size={18} />
                                                {t("post.viewsCount").replace(
                                                    "{n}",
                                                    formatViews(post.stats.views ?? 0),
                                                )}
                                            </motion.div>
                                        )}
                                        {!compact && (
                                            <motion.button
                                                variants={staggerItem}
                                                type="button"
                                                aria-pressed={isBookmarked}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setIsMenuOpen(false);
                                                    void handleBookmark();
                                                }}
                                                className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer md:hidden"
                                            >
                                                <PhBookmarkSimple
                                                    size={18}
                                                    weight={isBookmarked ? "fill" : "regular"}
                                                    className={isBookmarked ? "text-gold" : undefined}
                                                />
                                                <span>
                                                    {isBookmarked ? t("post.saved") : t("post.save")}
                                                    {(post.stats.bookmarks ?? 0) > 0 && (
                                                        <span className="font-normal text-muted tabular-nums">
                                                            {" · "}
                                                            {formatCount(post.stats.bookmarks ?? 0)}
                                                        </span>
                                                    )}
                                                </span>
                                            </motion.button>
                                        )}
                                        <motion.button
                                            variants={staggerItem}
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setIsMenuOpen(false);
                                                handleShare("more");
                                            }}
                                            className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer md:hidden"
                                        >
                                            <PhExport size={18} />
                                            {t("post.share")}
                                        </motion.button>
                                        <div className="mx-2 my-1.5 border-t border-hairline md:hidden" />
                                        <motion.button
                                            variants={staggerItem}
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setIsMenuOpen(false);
                                                askVivid({
                                                    id: post.id,
                                                    author: post.author.username,
                                                    authorName: post.author.name,
                                                    avatar: post.author.avatar,
                                                    text: post.content ?? "",
                                                    image: post.images?.[0] ?? null,
                                                });
                                            }}
                                            className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                        >
                                            <PhSparkle size={18} />
                                            Ask Vivid
                                        </motion.button>
                                        {isOwnPost ? (
                                            <>
                                                <motion.button
                                                    variants={staggerItem}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleMenuAction(
                                                            "copy_link",
                                                        );
                                                    }}
                                                    className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                                >
                                                    <Copy className="w-[18px] h-[18px]" />
                                                    Copy link
                                                </motion.button>
                                                <motion.button
                                                    variants={staggerItem}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setIsMenuOpen(false);
                                                        setAutoTranslate(
                                                            (v) => !v,
                                                        );
                                                    }}
                                                    className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                                >
                                                    <PhTranslate size={18} />
                                                    {autoTranslate
                                                        ? t("post.autoTranslateOff")
                                                        : t("post.autoTranslateOn")}
                                                </motion.button>
                                                <motion.button
                                                    variants={staggerItem}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleMenuAction("pin");
                                                    }}
                                                    className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                                >
                                                    <Pin className="w-[18px] h-[18px]" />
                                                    Pin to profile
                                                </motion.button>
                                                <motion.button
                                                    variants={staggerItem}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleMenuAction(
                                                            "activity",
                                                        );
                                                    }}
                                                    className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                                >
                                                    <BarChart3 className="w-[18px] h-[18px]" />
                                                    View activity
                                                </motion.button>
                                                <div className="mx-2 my-1.5 border-t border-hairline" />
                                                <motion.button
                                                    variants={staggerItem}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleMenuAction(
                                                            "delete",
                                                        );
                                                    }}
                                                    className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-danger/10 text-danger flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium transition-colors font-sans cursor-pointer"
                                                >
                                                    <Trash2 className="w-[18px] h-[18px]" />
                                                    Delete post
                                                </motion.button>
                                                {/* Everyone may promote their own post
                                                    (owner ruling 2026-09-03) — the wallet
                                                    charge is the gate, not a membership
                                                    tier. */}
                                                <motion.button
                                                    variants={staggerItem}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setIsMenuOpen(false);
                                                        // Money asks first. The old one-tap
                                                        // flow silently created the campaign
                                                        // (and, once billing landed, would
                                                        // have silently charged $10).
                                                        setIsPromoteOpen(true);
                                                    }}
                                                    className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                                >
                                                    <Megaphone className="w-[18px] h-[18px]" />
                                                    {t("promo.menu")}
                                                </motion.button>
                                            </>
                                        ) : (
                                            <>
                                                <motion.button
                                                    variants={staggerItem}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleMenuAction(
                                                            "not_interested",
                                                        );
                                                    }}
                                                    className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                                >
                                                    <Ban className="w-[18px] h-[18px]" />
                                                    Not interested
                                                </motion.button>
                                                <motion.button
                                                    variants={staggerItem}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleMenuAction(
                                                            "copy_link",
                                                        );
                                                    }}
                                                    className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                                >
                                                    <Copy className="w-[18px] h-[18px]" />
                                                    Copy link
                                                </motion.button>
                                                <motion.button
                                                    variants={staggerItem}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setIsMenuOpen(false);
                                                        setAutoTranslate(
                                                            (v) => !v,
                                                        );
                                                    }}
                                                    className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                                >
                                                    <PhTranslate size={18} />
                                                    {autoTranslate
                                                        ? t("post.autoTranslateOff")
                                                        : t("post.autoTranslateOn")}
                                                </motion.button>
                                                <div className="mx-2 my-1.5 border-t border-hairline" />
                                                <motion.button
                                                    variants={staggerItem}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        void handleMuteAuthor();
                                                    }}
                                                    className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                                >
                                                    <VolumeX className="w-[18px] h-[18px]" />
                                                    Mute @
                                                    {post.author.username}
                                                </motion.button>
                                                <motion.button
                                                    variants={staggerItem}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleMenuAction(
                                                            "block",
                                                        );
                                                    }}
                                                    className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                                >
                                                    <Ban className="w-[18px] h-[18px]" />
                                                    Block @
                                                    {post.author.username}
                                                </motion.button>
                                                <motion.button
                                                    variants={staggerItem}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleMenuAction(
                                                            "report",
                                                        );
                                                    }}
                                                    className="w-full text-left px-3 h-10 rounded-[10px] hover:bg-primary/5 flex items-center gap-3 text-[calc(15px*var(--ws-fs))] font-medium text-primary transition-colors font-sans cursor-pointer"
                                                >
                                                    <Flag className="w-[18px] h-[18px]" />
                                                    Report post
                                                </motion.button>
                                            </>
                                        )}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                            {/* The socials menu, when Share was picked from
                                the more menu (a phone without a share sheet). */}
                            <AnimatePresence>
                                {shareOpen && shareAt === "more" && shareMenu}
                            </AnimatePresence>
                        </div>
                        </div>
                    </div>
                </div>
            </div>
            {translateOpen && (
                <TranslatePanel
                    content={post.content}
                    onClose={() => setTranslateOpen(false)}
                />
            )}
            {quoteOpen && (
                <QuoteModal
                    target={{
                        id: post.id,
                        authorName: post.author.name,
                        username: post.author.username,
                        avatar: post.author.avatar,
                        content: post.content || post.repostOf?.content || "",
                        timestamp: post.timestamp,
                        isVerified: post.author.isVerified,
                        verification: (post.author as any).verification,
                    }}
                    onClose={() => setQuoteOpen(false)}
                />
            )}
            {/* The double-tap heart, over the photo that was tapped. */}
            <AnimatePresence>
                {heartBurst && (
                    <motion.span
                        key={heartBurst.n}
                        {...pop}
                        aria-hidden
                        className="pointer-events-none absolute z-20 -ml-8 -mt-8 flex h-16 w-16 items-center justify-center text-danger"
                        style={{ left: heartBurst.x, top: heartBurst.y }}
                    >
                        <PhHeart weight="fill" size={64} />
                    </motion.span>
                )}
            </AnimatePresence>
        </article>
        </div>
        </motion.div>
        )}
        </AnimatePresence>
    );
});

PostCardBody.displayName = "PostCardBody";

/**
 * The locked paid post as a STOREFRONT — Option B from owner review.
 * Title first, then the truest tease the medium allows: the text's own
 * opening lines fading into the wall, a 24px-thumb peek for visuals, the
 * waveform plus a 15-second listen for voice, chips when a post mixes.
 * Everything rendered here arrived from the gateway's gate — the real
 * content is not in the page.
 */
function SaleStorefront({
    sale,
    priceLabel,
    unlocking,
    isSeller,
    onUnlock,
}: {
    sale: NonNullable<PostProps["sale"]>;
    priceLabel: string;
    unlocking: boolean;
    isSeller: boolean;
    onUnlock: () => void;
}) {
    const media = sale.media ?? {};
    const hasText = Boolean(sale.teaser?.trim());
    const imageCount = media.imageCount ?? 0;
    const hasVisual = imageCount > 0 || media.hasVideo;
    const hasAudio =
        Boolean(media.audio) || Boolean(media.audioDurationSec);
    // Mixed post: text leads, media collapses to chips. Media-only post:
    // the visual/audio tease IS the body.
    const mixed = hasText && (hasVisual || hasAudio);
    const vidClock = media.videoDurationSec
        ? `${Math.floor(media.videoDurationSec / 60)}:${String(media.videoDurationSec % 60).padStart(2, "0")}`
        : null;

    return (
        <div className="relative z-10 mb-2 overflow-hidden rounded-xl bg-surface pointer-events-auto">
            <div className="px-4 pt-4">
                {sale.title && (
                    <p className="font-sans text-[calc(15px*var(--ws-fs))] font-semibold leading-snug text-primary md:text-[calc(15.5px*var(--ws-fs))]">
                        {sale.title}
                    </p>
                )}
                {hasText && (
                    <div className="relative mt-1.5">
                        <p className="font-sans text-[calc(13.5px*var(--ws-fs))] leading-relaxed text-muted">
                            {sale.teaser}
                            {sale.teaserTruncated ? "…" : ""}
                        </p>
                        {/* the fade into the wall */}
                        <span
                            aria-hidden
                            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-surface to-transparent"
                        />
                    </div>
                )}
            </div>

            {mixed ? (
                <div className="flex gap-1.5 px-4 pt-2.5">
                    {imageCount > 0 && (
                        <span className="flex items-center gap-1 rounded-pill bg-primary/5 px-2.5 py-1 font-sans text-[calc(12px*var(--ws-fs))] text-muted">
                            <PhImage size={12} /> {imageCount}{" "}
                            {imageCount === 1 ? "image" : "images"}
                        </span>
                    )}
                    {media.hasVideo && (
                        <span className="flex items-center gap-1 rounded-pill bg-primary/5 px-2.5 py-1 font-sans text-[calc(12px*var(--ws-fs))] text-muted">
                            <PhVideoCamera size={12} /> {vidClock ?? "video"}
                        </span>
                    )}
                    {hasAudio && (
                        <span className="flex items-center gap-1 rounded-pill bg-primary/5 px-2.5 py-1 font-sans text-[calc(12px*var(--ws-fs))] text-muted">
                            <PhWaveform size={12} />{" "}
                            {Math.floor(((media.audio?.durationSec ?? media.audioDurationSec) ?? 0) / 60)}:
                            {String(((media.audio?.durationSec ?? media.audioDurationSec) ?? 0) % 60).padStart(2, "0")}{" "}
                            voice
                        </span>
                    )}
                </div>
            ) : hasVisual ? (
                <div className="relative mt-3 h-44 w-full overflow-hidden">
                    {media.previewThumb ? (
                        // The 24px thumb stretched: real colours, detail that
                        // never existed at this size. NOT a blurred original.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            src={media.previewThumb}
                            alt=""
                            aria-hidden
                            draggable={false}
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <div className="h-full w-full bg-gradient-to-br from-brand/15 via-raised to-sunken" />
                    )}
                    <span aria-hidden className="absolute inset-0 bg-page/25" />
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5">
                        <span className="flex h-11 w-11 items-center justify-center rounded-pill bg-primary text-page">
                            <PhLock weight="fill" size={17} />
                        </span>
                        <span className="font-sans text-[calc(11.5px*var(--ws-fs))] font-medium text-white [text-shadow:0_1px_2px_rgba(0,0,0,.6)]">
                            {media.hasVideo
                                ? vidClock
                                    ? `Video · ${vidClock}`
                                    : "Video inside"
                                : `${imageCount} ${imageCount === 1 ? "image" : "images"} inside`}
                        </span>
                    </div>
                </div>
            ) : media.audio || media.previewAudioUrl ? (
                <div className="px-4 pt-2.5">
                    {media.previewAudioUrl ? (
                        <>
                            <AudioCard
                                audio={{
                                    url: media.previewAudioUrl,
                                    durationSec: media.audio?.durationSec ?? 0,
                                    peaks: media.audio?.peaks ?? [],
                                    blurBg: false,
                                }}
                            />
                            <p className="-mt-1.5 mb-1 font-sans text-[calc(11px*var(--ws-fs))] text-subtle">
                                First 15 seconds — unlock for the rest
                            </p>
                        </>
                    ) : (
                        <div className="flex h-12 items-center gap-[2px] rounded-lg bg-sunken px-3">
                            {(media.audio?.peaks ?? []).map((v, i) => (
                                <span
                                    key={i}
                                    className="w-full flex-1 rounded-pill bg-primary/30"
                                    style={{ height: `${Math.max(8, (v / 127) * 100)}%` }}
                                />
                            ))}
                        </div>
                    )}
                </div>
            ) : hasAudio ? (
                <div className="px-4 pt-2.5">
                    <span className="flex w-fit items-center gap-1 rounded-pill bg-primary/5 px-2.5 py-1 font-sans text-[calc(12px*var(--ws-fs))] text-muted">
                        <PhWaveform size={12} />{" "}
                        {Math.floor((media.audioDurationSec ?? 0) / 60)}:
                        {String((media.audioDurationSec ?? 0) % 60).padStart(2, "0")}{" "}
                        voice inside
                    </span>
                </div>
            ) : null}

            <div className="mt-3 flex items-center justify-between gap-3 border-t border-hairline px-4 py-3">
                <span className="flex items-center gap-1.5 font-sans text-[calc(13px*var(--ws-fs))] text-muted tabular-nums">
                    <PhLock weight="fill" size={13} className="text-credit" />
                    {(sale.salesCount ?? 0) > 0
                        ? `${(sale.salesCount ?? 0).toLocaleString()} unlocked`
                        : "Locked"}
                </span>
                <motion.button
                    {...press}
                    type="button"
                    disabled={unlocking || isSeller}
                    onClick={(e) => {
                        e.stopPropagation();
                        if (isSeller) return;
                        onUnlock();
                    }}
                    // Money CTA in money green; text-page flips with the theme
                    // (near-black on the bright dark-mode green, white-ish on
                    // the deep light-mode green) so it reads on both.
                    className="h-10 cursor-pointer overflow-hidden rounded-pill bg-credit px-5 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-page transition-colors hover:opacity-90 disabled:opacity-60"
                >
                    {/* The label hands over once the wallet is being asked:
                        proof the tap was heard before the network answers. */}
                    <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                            key={unlocking ? "busy" : "idle"}
                            {...swap}
                            className="inline-block"
                        >
                            {unlocking ? "Unlocking…" : `Unlock for ${priceLabel}`}
                        </motion.span>
                    </AnimatePresence>
                </motion.button>
            </div>
        </div>
    );
}
