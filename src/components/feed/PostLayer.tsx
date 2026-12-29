"use client";

import { atom, getDefaultStore, useAtomValue } from "jotai";
import { useRouter } from "next/navigation";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import PostPageScreen from "@/app/(main)/post/[id]/PostPageScreen";
import { overlaySelfPopInProgress } from "@/components/ui/Overlay";
import { useAppPathname } from "@/i18n/useAppPathname";
import { motionReduced } from "@/lib/motion";
import { EASE, EASE_IN, OPEN_FROM, cssEase } from "@/lib/motion-presets";
import {
	cancelAnimations,
	clipInset,
	liveRect,
	recentOrigin,
} from "@/lib/origin";

/**
 * A post opens as a layer over the column, never as a new page (owner
 * 2026-09-29: "the flow from feed to comment is terrible ... when a user
 * taps back it glitches").
 *
 * It used to be a route change. The feed and the post are sibling routes,
 * so opening a post UNMOUNTED the feed and back rebuilt it from nothing:
 * every card re-measured from its 420px content-visibility guess while the
 * scroll restore aimed at the old offset, so back landed short and the
 * column jumped as the cards settled. And the open waited on the server
 * (the route's payload goes through proxy.ts) while the replies sat
 * unloaded behind it.
 *
 * Now a tap draws the post over the column from the card's own data and
 * the replies start loading at once; the page underneath is never touched.
 * Each open mints a history entry, WITHOUT changing the URL, so the phone's
 * back gesture and the browser's back button close the layer (the
 * Overlay backSentinel pattern). The URL stays put on purpose: a manual
 * pushState to /post/<id> is synced into Next's router through a queued
 * update, and any router work already in flight (a server action, say)
 * lands on top of it and writes the old URL back (reproduced 2026-09-29).
 * A /post/<id> link still opens the real route, which renders the same
 * view the same way.
 *
 * It opens out of the card you tapped and goes back into it (owner
 * 2026-12-03, prototype port, PROTOTYPE-NOTES 3.2). The card is captured at
 * open time (`openOrigins`, keyed by post id; the atom keeps its shape); the
 * layer's clip grows from the card's rect to the column and the post fades
 * in a beat behind it. Back shrinks the clip onto the same card if it is
 * still on screen, else the layer fades and drops 12px. The feed stays
 * mounted underneath the whole time, so the card is really there.
 */

/** The card each open post grew out of, for its way back. */
const openOrigins = new Map<string, Element>();

/** Posts open in the layer, oldest first; the last one is on screen. */
const postLayerStackAtom = atom<string[]>([]);

/** True while a post is open in the layer: the phone's bottom bar and the
 *  create button step aside for it (owner 2026-10-16). */
export function usePostLayerOpen() {
	return useAtomValue(postLayerStackAtom).length > 0;
}

/** True inside MainShell, where the layer exists. */
export const PostLayerContext = createContext(false);

// One back listener for the whole page. The document can hold a second,
// hidden MainShell, and two listeners would pop two posts per back.
let popListening = false;
function listenForBack() {
	if (popListening) return;
	popListening = true;
	window.addEventListener("popstate", () => {
		// An overlay inside the post (a picture, a video, a story) closing
		// by its button steps back over its own sentinel entry; that pop
		// must not take the post with it.
		if (overlaySelfPopInProgress()) return;
		const store = getDefaultStore();
		const stack = store.get(postLayerStackAtom);
		if (stack.length > 0) store.set(postLayerStackAtom, stack.slice(0, -1));
	});
}

/** Open a post: in the layer where there is one, as a navigation anywhere
 *  else. `toReplies` scrolls the layer to the replies. */
export function useOpenPost() {
	const hasLayer = useContext(PostLayerContext);
	const router = useRouter();
	return useCallback(
		(id: string, hash = "") => {
			if (!hasLayer) {
				router.push(`/post/${id}${hash}`);
				return;
			}
			const store = getDefaultStore();
			const stack = store.get(postLayerStackAtom);
			if (stack[stack.length - 1] === id) return;
			listenForBack();
			if (hash === "#comments") pendingReplies = id;
			const card = recentOrigin("article");
			if (card) openOrigins.set(id, card);
			else openOrigins.delete(id);
			// Carry Next's own markers (__NA and its tree) into the entry.
			// Next copies them itself when its pushState patch is in the
			// chain, but not when another wrapper sits in front of it; an
			// entry without __NA makes Next RELOAD the page when back lands
			// on it (a nested post's back did exactly that, 2026-09-29).
			window.history.pushState(
				{
					...(window.history.state ?? {}),
					__NA: true,
					wsPostLayer: stack.length + 1,
				},
				"",
			);
			store.set(postLayerStackAtom, [...stack, id]);
		},
		[hasLayer, router],
	);
}

/** The layer's own back arrow: the same as the system back. */
export function closePostLayer() {
	window.history.back();
}

// A post opened from its reply icon lands on the replies.
let pendingReplies: string | null = null;
export function takeRepliesJump(id: string): boolean {
	if (pendingReplies !== id) return false;
	pendingReplies = null;
	return true;
}

export function PostLayer() {
	const stack = useAtomValue(postLayerStackAtom);
	const id = stack[stack.length - 1] ?? null;
	const pathname = useAppPathname();
	// The column is this layer's sibling. Never getElementById: the document
	// can hold a second, hidden #ws-main-scroll (see mainScroller in utils).
	const anchorRef = useRef<HTMLSpanElement>(null);
	// Next can keep a second copy of the shell mounted inside a hidden
	// <div>; the layer there would fetch and subscribe for nothing.
	const [onScreen, setOnScreen] = useState(false);
	useLayoutEffect(() => {
		setOnScreen(!anchorRef.current?.parentElement?.closest("[hidden]"));
	}, []);

	// A popped post stays drawn while it goes back into its card. Derived
	// during render (not in an effect) so there is no frame without it.
	// `path` is where the stack last moved: a stack emptied by a real
	// navigation (the path moved first) leaves with the page, no exit.
	const [track, setTrack] = useState<{
		stack: string[];
		path: string;
		leaving: string | null;
		entering: string | null;
		/** A post opened from inside another: the one underneath stays
		 *  drawn until the new one has grown over it. */
		below: string | null;
	}>({ stack, path: pathname, leaving: null, entering: null, below: null });
	if (track.stack !== stack) {
		const prevTop = track.stack[track.stack.length - 1] ?? null;
		const popped =
			stack.length < track.stack.length && prevTop !== null && prevTop !== id;
		const pushed = stack.length > track.stack.length && id !== null;
		const leaving = popped && track.path === pathname ? prevTop : null;
		setTrack({
			stack,
			path: pathname,
			leaving,
			entering: pushed ? id : null,
			below: pushed && prevTop !== null ? prevTop : null,
		});
	}
	const leaving = track.leaving !== id ? track.leaving : null;
	const below =
		track.below !== id && track.below !== leaving ? track.below : null;

	const layers = useRef(new Map<string, HTMLDivElement>());
	const layerRef = (key: string) => (el: HTMLDivElement | null) => {
		if (el) layers.current.set(key, el);
		else layers.current.delete(key);
	};

	// Open: grow out of the card.
	useLayoutEffect(() => {
		const key = track.entering;
		if (!key || !onScreen) return;
		const settled = () =>
			setTrack((t) => (t.entering === key ? { ...t, below: null } : t));
		const el = layers.current.get(key);
		if (!el) {
			settled();
			return;
		}
		const content = el.firstElementChild;
		cancelAnimations(el, content);
		if (motionReduced()) {
			el.animate([{ opacity: 0 }, { opacity: 1 }], {
				duration: OPEN_FROM.fade,
			}).finished.then(settled, settled);
			return;
		}
		const to = el.getBoundingClientRect();
		const from = liveRect(openOrigins.get(key), to);
		let anim: Animation;
		if (from) {
			anim = el.animate(
				[
					{ clipPath: clipInset(from, to, 20), opacity: 0 },
					{ opacity: 1, offset: 0.3 },
					{ clipPath: "inset(0px 0px 0px 0px round 0px)", opacity: 1 },
				],
				{ duration: OPEN_FROM.postOpen, easing: cssEase(EASE) },
			);
		} else {
			anim = el.animate(
				[
					{ opacity: 0, transform: "translateY(12px)" },
					{ opacity: 1, transform: "none" },
				],
				{ duration: OPEN_FROM.postPlain, easing: cssEase(EASE) },
			);
		}
		content?.animate(
			[
				{ opacity: 0, transform: "translateY(8px)" },
				{ opacity: 1, transform: "none" },
			],
			{
				duration: OPEN_FROM.contentIn,
				delay: from ? OPEN_FROM.contentDelay : 0,
				easing: cssEase(EASE),
				fill: "backwards",
			},
		);
		anim.finished.then(settled, settled);
	}, [track.entering, onScreen]);

	// Back: shrink onto the same card, or fade and drop.
	useLayoutEffect(() => {
		if (!leaving) return;
		const el = layers.current.get(leaving);
		const done = () => {
			openOrigins.delete(leaving);
			setTrack((t) => (t.leaving === leaving ? { ...t, leaving: null } : t));
		};
		if (!el) {
			done();
			return;
		}
		const content = el.firstElementChild;
		cancelAnimations(el, content);
		let anim: Animation;
		if (motionReduced()) {
			anim = el.animate([{ opacity: 1 }, { opacity: 0 }], {
				duration: OPEN_FROM.fade,
				fill: "forwards",
			});
		} else {
			const box = el.getBoundingClientRect();
			const to = liveRect(openOrigins.get(leaving), box);
			if (to) {
				content?.animate([{ opacity: 1 }, { opacity: 0 }], {
					duration: OPEN_FROM.postClose * 0.4,
					easing: cssEase(EASE_IN),
					fill: "forwards",
				});
				anim = el.animate(
					[
						{ clipPath: "inset(0px 0px 0px 0px round 0px)", opacity: 1 },
						{ opacity: 1, offset: 0.45 },
						{ clipPath: clipInset(to, box, 20), opacity: 0 },
					],
					{
						duration: OPEN_FROM.postClose,
						easing: cssEase(EASE),
						fill: "forwards",
					},
				);
			} else {
				anim = el.animate(
					[
						{ opacity: 1, transform: "none" },
						{ opacity: 0, transform: "translateY(12px)" },
					],
					{
						duration: OPEN_FROM.postPlain,
						easing: cssEase(EASE_IN),
						fill: "forwards",
					},
				);
			}
		}
		anim.finished.then(done, done);
	}, [leaving]);

	// Esc closes the layer on a desktop, unless someone is typing.
	useEffect(() => {
		if (!id || !onScreen) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Escape" || e.defaultPrevented) return;
			const t = e.target as HTMLElement | null;
			if (t?.closest("input,textarea,[contenteditable=true],[role=dialog]")) return;
			closePostLayer();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [id, onScreen]);

	// A real navigation (a profile, a hashtag) replaces the whole view: the
	// layer goes with the page it was over.
	const lastPath = useRef(pathname);
	useEffect(() => {
		if (lastPath.current === pathname) return;
		lastPath.current = pathname;
		getDefaultStore().set(postLayerStackAtom, []);
		openOrigins.clear();
	}, [pathname]);

	// The column underneath stays mounted but must not be reachable: no
	// focus, no screen reader, no sound from a video left playing.
	useEffect(() => {
		const column =
			anchorRef.current?.parentElement?.querySelector<HTMLElement>(
				":scope > #ws-main-scroll",
			) ?? null;
		if (!column || !onScreen) return;
		if (!id) {
			column.removeAttribute("inert");
			return;
		}
		column.setAttribute("inert", "");
		for (const v of column.querySelectorAll("video")) v.pause();
	}, [id, onScreen]);

	// The post a new one is growing over, the open post, then (on top) the
	// one going back into its card. Keyed by id, so a post keeps its element
	// and its scroll while it is under or on its way out.
	const shown = onScreen
		? [
				...(below ? [{ key: below, out: true }] : []),
				...(id ? [{ key: id, out: false }] : []),
				...(leaving ? [{ key: leaving, out: true }] : []),
			]
		: [];

	return (
		<>
			<span ref={anchorRef} hidden />
			{shown.map(({ key, out }) => (
				<div
					key={key}
					ref={layerRef(key)}
					inert={out || undefined}
					aria-hidden={out || undefined}
					className={
						out
							? "pointer-events-none absolute inset-0 z-sticky flex flex-col bg-page"
							: "absolute inset-0 z-sticky flex flex-col bg-page"
					}
				>
					<PostPageScreen key={key} postId={key} onBack={closePostLayer} phoneBar={!out} />
				</div>
			))}
		</>
	);
}
