"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
// EmptyState's contract is a Lucide glyph; Ban is the documented stand-in
// for "blocked" since the 74-icon set has no equivalent.
import { Ban } from "@/components/ui/icons";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast/ToastContext";
import { getBlockedUsersAction } from "@/lib/report.actions";
import { unblockUserAction } from "@/lib/user.actions";
import { useT } from "@/i18n/client";
import { DEFAULT_AVATAR } from "@/const";
import { collapse, staggerItem, staggerParentFast } from "@/lib/motion-presets";

type BlockedUser = {
	_id: string;
	username: string;
	firstName?: string;
	lastName?: string;
	avatar?: string;
};

/**
 * The list of accounts you have blocked.
 *
 * Until this existed, blocking was one-way discoverable: the only route back
 * to an unblock was navigating to that person's profile, which is exactly the
 * place you blocked them to stop visiting. Note it lists only who *you*
 * blocked — who blocked you is deliberately not shown, and the gateway does
 * not send it.
 */
export function BlockedAccounts() {
	const t = useT();
	const { toast } = useToast();
	const [users, setUsers] = useState<BlockedUser[] | null>(null);
	const [busyId, setBusyId] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		void getBlockedUsersAction().then((res) => {
			if (cancelled) return;
			setUsers(res.success ? (res.data as BlockedUser[]) : []);
			if (!res.success) {
				toast(res.message ?? t("settings.blocked.error"), { type: "error" });
			}
		});
		return () => {
			cancelled = true;
		};
	}, [toast, t]);

	const unblock = async (user: BlockedUser) => {
		setBusyId(user._id);
		const res = await unblockUserAction(user._id);
		setBusyId(null);
		if (!res.success) {
			toast(res.message ?? t("settings.blocked.error"), { type: "error" });
			return;
		}
		setUsers((prev) => (prev ?? []).filter((u) => u._id !== user._id));
		toast(t("safety.unblocked.toast"));
	};

	if (users === null) {
		return (
			<div className="flex flex-col">
				{[0, 1, 2].map((i) => (
					<div key={i} className="flex min-h-[60px] items-center gap-3 border-b border-hairline py-2.5 last:border-b-0">
						<Skeleton className="h-10 w-10 rounded-full" />
						<div className="flex flex-1 flex-col gap-1.5">
							<Skeleton className="h-3 w-32" />
							<Skeleton className="h-3 w-20" />
						</div>
					</div>
				))}
			</div>
		);
	}

	if (users.length === 0) {
		return (
			<EmptyState
				icon={Ban}
				title={t("settings.blocked.emptyTitle")}
				caption={t("settings.blocked.emptyBody")}
			/>
		);
	}

	return (
		// The list lands once, when the fetch resolves; an unblock only filters
		// it, so the cascade never replays. The presence is here for the exit
		// only (no initial={false}: that would block the rows' entrance too).
		<motion.ul
			variants={staggerParentFast}
			initial="hidden"
			animate="show"
			className="flex flex-col"
		>
			<AnimatePresence>
			{users.map((user) => {
				const name =
					[user.firstName, user.lastName].filter(Boolean).join(" ") ||
					user.username;
				return (
					// The li carries the height so an unblocked row folds shut
					// and the rows below glide up; the padding sits on the inner
					// div because a padded box cannot collapse to zero.
					<motion.li
						key={user._id}
						variants={staggerItem}
						exit={collapse.exit}
						className="overflow-hidden"
					>
					<div className="flex min-h-[60px] items-center gap-3 border-b border-hairline py-2.5">
						<Link
							href={`/profile/${user.username}`}
							className="flex min-w-0 flex-1 items-center gap-3"
						>
							{/* SafeAvatar renders with `fill`, so it needs a
							    positioned box to fill. */}
							<span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-pill bg-sunken">
								<SafeAvatar src={user.avatar || DEFAULT_AVATAR} />
							</span>
							<span className="flex min-w-0 flex-col">
								<span className="truncate font-sans text-[calc(15px*var(--ws-fs))] font-medium text-primary">
									{name}
								</span>
								<span className="truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
									@{user.username}
								</span>
							</span>
						</Link>
						<button
							type="button"
							onClick={() => unblock(user)}
							disabled={busyId === user._id}
							className="h-10 shrink-0 cursor-pointer rounded-pill border border-hairline bg-primary/5 px-4 font-sans text-[calc(13.5px*var(--ws-fs))] font-medium text-primary transition-colors hover:bg-primary/10 active:translate-y-px disabled:opacity-50"
						>
							{busyId === user._id
								? t("settings.blocked.unblocking")
								: t("safety.unblock")}
						</button>
					</div>
					</motion.li>
				);
			})}
			</AnimatePresence>
		</motion.ul>
	);
}
