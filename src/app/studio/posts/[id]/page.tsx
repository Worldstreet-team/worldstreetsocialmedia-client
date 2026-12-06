"use client";

import { use, useState } from "react";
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
				{/* The back arrow lives in the shell's header bar now (X's
				    header, owner 2026-12-06); this is the post's name. */}
				<h2 className="max-w-[48ch] truncate font-display text-[calc(18px*var(--ws-fs))] font-semibold glass-ink">
					{title || t("studio.mediaPost")}
				</h2>
			</div>
			<PostStats id={id} onTitle={setTitle} />
		</div>
	);
}
