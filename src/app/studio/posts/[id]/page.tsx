"use client";

import Link from "next/link";
import { use, useState } from "react";
import { ArrowLeft } from "@phosphor-icons/react";
import { useT } from "@/i18n/client";
import { PostStats } from "@/components/studio/PostStats";

/** Deep-link route for one post's stats; the posts list opens the same view
 *  as a modal instead of navigating here. */
export default function StudioPostDrilldown({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = use(params);
	const t = useT();
	const [title, setTitle] = useState("");

	return (
		<div>
			<div className="mb-5 flex items-center gap-3">
				<Link
					href="/studio/posts"
					aria-label={t("studio.back")}
					className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill border border-hairline glass-ink transition-colors hover:bg-primary/5"
				>
					<ArrowLeft size={20} />
				</Link>
				<h1 className="max-w-[48ch] truncate font-display text-[calc(18px*var(--ws-fs))] font-semibold glass-ink">
					{title || t("studio.mediaPost")}
				</h1>
			</div>
			<PostStats id={id} onTitle={setTitle} />
		</div>
	);
}
