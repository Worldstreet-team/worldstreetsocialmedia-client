"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
	OverlayHeader,
	OverlayPanel,
	OverlayScrim,
	useOverlayDismiss,
} from "@/components/ui/Overlay";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { UserBadges } from "@/components/ui/UserBadges";
import { useGatewayRead } from "@/hooks/useGateway";
import { press, staggerItem, staggerParentFast } from "@/lib/motion-presets";

/* Only the rows the sheet can show at once cascade. Everything past them,
   and every later page (a page is 50), is simply there. */
const CASCADE_ROWS = 10;

interface Liker {
	_id: string;
	username?: string;
	firstName?: string;
	lastName?: string;
	avatar?: string;
	isVerified?: boolean;
	verification?: any;
	badges?: any;
}

/**
 * Who liked a post — general information by owner ruling: the count was
 * always public and each like already names itself in the author's
 * notifications; this just lists them. Opens from the like COUNT (the
 * heart itself stays the toggle). Paged 50 at a time.
 */
export function LikersModal({
	postId,
	onClose,
}: {
	postId: string;
	onClose: () => void;
}) {
	const read = useGatewayRead();
	useOverlayDismiss(true, onClose);
	const [rows, setRows] = useState<Liker[]>([]);
	const [loading, setLoading] = useState(true);
	const [hasMore, setHasMore] = useState(false);

	const load = async (skip: number) => {
		const res = await read(
			`/api/posts/${postId}/likers?limit=50&skip=${skip}`,
			(b) => b,
		);
		if (res.success) {
			const page = (res.data as any)?.data ?? [];
			setRows((prev) => (skip === 0 ? page : [...prev, ...page]));
			setHasMore(Boolean((res.data as any)?.hasMore));
		}
		setLoading(false);
	};

	useEffect(() => {
		void load(0);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [postId]);

	// Portaled to <body>: rendered in place it sat inside the card's
	// transformed route template (so `fixed` anchored to the card, not the
	// viewport) and under the card's overlay link (so the scrim click
	// navigated instead of closing). The stopPropagation shield keeps
	// clicks inside the modal from reaching the card's React handlers.
	if (typeof document === "undefined") return null;
	return createPortal(
		<div
			onClick={(e) => e.stopPropagation()}
			onPointerDown={(e) => e.stopPropagation()}
		>
		<AnimatePresence>
			<OverlayScrim key="s" onClose={onClose} />
			<OverlayPanel key="p" dragClose={onClose} variant="anchored" desktop="dialog" label="Liked by">
				<OverlayHeader title="Liked by" onClose={onClose} />
				<div className="max-h-[60dvh] overflow-y-auto px-1.5 pb-3">
					{loading ? (
						<div className="flex flex-col gap-3 px-3 py-3">
							{[0, 1, 2].map((i) => (
								<div key={i} className="flex items-center gap-3">
									<span className="skeleton h-11 w-11 rounded-pill" />
									<span className="flex flex-1 flex-col gap-1.5">
										<span className="skeleton h-3.5 w-1/3 rounded-sm" />
										<span className="skeleton h-3 w-1/4 rounded-sm" />
									</span>
								</div>
							))}
						</div>
					) : rows.length === 0 ? (
						<p className="px-6 py-8 text-center font-sans text-[calc(14px*var(--ws-fs))] text-muted">
							No likes yet.
						</p>
					) : (
						<motion.div
							variants={staggerParentFast}
							initial="hidden"
							animate="show"
						>
							{rows.map((u, i) => (
								<motion.div
									key={u._id}
									variants={i < CASCADE_ROWS ? staggerItem : undefined}
								>
									<Link
										href={`/profile/${u.username}`}
										onClick={onClose}
										className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-primary/5"
									>
										<span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-pill bg-raised">
											<SafeAvatar src={u.avatar} eager />
										</span>
										<span className="min-w-0 flex-1">
											<span className="flex items-center gap-1.5">
												<span className="truncate font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-primary">
													{[u.firstName, u.lastName]
														.filter(Boolean)
														.join(" ") || u.username}
												</span>
												<UserBadges
													isVerified={u.isVerified}
													verification={u.verification}
													badges={u.badges}
													size={13}
												/>
											</span>
											<span className="block truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
												@{u.username}
											</span>
										</span>
									</Link>
								</motion.div>
							))}
						</motion.div>
					)}
					{hasMore && (
						<motion.button
							{...press}
							type="button"
							onClick={() => void load(rows.length)}
							className="mx-auto my-2 flex h-10 cursor-pointer items-center rounded-pill bg-primary/5 px-5 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
						>
							Show more
						</motion.button>
					)}
				</div>
			</OverlayPanel>
		</AnimatePresence>
		</div>,
		document.body,
	);
}
