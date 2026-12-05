"use client";

import { useEffect, useMemo, useState } from "react";
import {
	Bell,
	BellSlash,
	Broadcast,
	Monitor,
	Star,
	Trash,
	VideoCamera,
} from "@phosphor-icons/react";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { useT } from "@/i18n/client";
import { useToast } from "@/components/ui/Toast/ToastContext";
import GlassSelect from "@/components/ui/GlassSelect";
import { PageHead } from "@/components/studio/studio-ui";
import {
	createPresetAction,
	deletePresetAction,
	listPresetsAction,
	updatePresetAction,
} from "@/lib/creator.actions";
import { CATEGORIES as TAXONOMY, VERTICALS } from "@/data/categories";
import {
	pop,
	press,
	reveal,
	snappySpring,
	staggerItem,
	staggerParent,
	thumbSpring,
} from "@/lib/motion-presets";

/**
 * Rows saved before the taxonomy hold the old six-item values. Map them for
 * display so an existing preset reads "Stocks & Equities", not "markets" —
 * the same table the Go Live sheet uses, kept in step with it.
 */
const LEGACY_CATEGORY: Record<string, string> = {
	markets: "Stocks & Equities",
	crypto: "Crypto Markets",
	forex: "Forex",
	stocks: "Stocks & Equities",
	general: "Just Chatting",
};

function categoryLabel(value: string) {
	const mapped = LEGACY_CATEGORY[value?.toLowerCase()] ?? value;
	return TAXONOMY.find((c) => c.label === mapped)?.label ?? mapped;
}

interface Preset {
	id: string;
	name: string;
	category: string;
	source: "camera" | "obs";
	notifyFollowers: boolean;
	isDefault: boolean;
}

/**
 * Live presets: the answers the Go Live sheet asks for every single stream
 * and then forgets.
 *
 * It used to save a name, a stream title and one of six hardcoded
 * categories. Two of those were dead: the sheet deliberately never prefills
 * a title (a stale title is worse than none), and its category picker reads
 * the 100-category taxonomy, not that six-item list — so a saved preset
 * pointed at a vocabulary nothing used.
 *
 * What a preset holds now is exactly what the sheet asks and forgets:
 * category (same taxonomy), capture source, and whether followers get
 * pinged. Nothing here is invented — every field prefills a real control.
 */
export default function StudioLive() {
	const t = useT();
	const { toast } = useToast();
	const [presets, setPresets] = useState<Preset[]>([]);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);

	const [name, setName] = useState("");
	const [vertical, setVertical] = useState<string>(VERTICALS[0].id);
	const [category, setCategory] = useState("");
	const [source, setSource] = useState<"camera" | "obs">("camera");
	const [notify, setNotify] = useState(true);

	// 100 categories in one dropdown is a scroll; the vertical narrows it to
	// the handful that vertical actually contains.
	const inVertical = useMemo(
		() => TAXONOMY.filter((c) => c.vertical === vertical),
		[vertical],
	);

	// Keep the category valid whenever the vertical moves under it.
	useEffect(() => {
		if (!inVertical.some((c) => c.label === category)) {
			setCategory(inVertical[0]?.label ?? "");
		}
	}, [inVertical, category]);

	const load = async () => {
		const res = await listPresetsAction();
		if (res.success) setPresets(res.presets as Preset[]);
		setLoading(false);
	};

	useEffect(() => {
		void load();
	}, []);

	const create = async () => {
		if (!name.trim() || saving) return;
		setSaving(true);
		const res = await createPresetAction({
			name: name.trim(),
			category,
			source,
			notifyFollowers: notify,
			isDefault: presets.length === 0,
		});
		if (res.success) {
			setName("");
			await load();
			toast(t("studio.live.saved"), { type: "success" });
		} else toast(res.message ?? "Failed", { type: "error" });
		setSaving(false);
	};

	const SOURCES = [
		{ id: "camera" as const, label: t("studio.live.camera"), Icon: VideoCamera },
		{ id: "obs" as const, label: t("studio.live.obs"), Icon: Monitor },
	];

	return (
		<div>
			<PageHead
				title={t("studio.nav.live")}
				caption={t("studio.live.caption")}
			/>

			{/* composer */}
			<section className="rounded-2xl bg-surface p-5">
				<h2 className="mb-3 font-sans text-[calc(13px*var(--ws-fs))] font-medium glass-ink-dim">{t("studio.live.new")}</h2>

				<div className="grid gap-2.5 md:grid-cols-[1.2fr_1fr_1fr]">
					<input
						value={name}
						onChange={(e) => setName(e.target.value)}
						placeholder={t("studio.live.name")}
						maxLength={60}
						className="h-10 rounded-xl border border-[var(--cx-field-border)] bg-[var(--cx-field)] px-3.5 font-sans text-base sm:h-12 sm:px-4 outline-none glass-ink transition-[background-color,border-color,box-shadow] placeholder:text-subtle focus:border-[var(--cx-focus-border)] focus:shadow-[var(--cx-focus-halo)] sm:text-[calc(15px*var(--ws-fs))]"
					/>
					<GlassSelect
						label={t("studio.live.vertical")}
						value={vertical}
						options={VERTICALS.map((v) => ({ id: v.id, label: v.label }))}
						onChange={setVertical}
					/>
					<GlassSelect
						label={t("studio.live.category")}
						value={category}
						options={inVertical.map((c) => ({ id: c.label, label: c.label }))}
						onChange={setCategory}
					/>
				</div>

				<div className="mt-3 flex flex-wrap items-center gap-3">
					{/* capture source */}
					<div className="flex h-10 items-center gap-0.5 rounded-pill border border-hairline bg-[var(--cx-surface)] p-[3px]">
						{SOURCES.map(({ id, label, Icon }) => (
							<button
								key={id}
								type="button"
								onClick={() => setSource(id)}
								aria-pressed={source === id}
								className={clsx(
									"relative flex h-full cursor-pointer items-center rounded-pill px-3.5 font-sans text-[calc(13.5px*var(--ws-fs))] font-medium transition-colors",
									source === id
										? "glass-ink"
										: "glass-ink-dim hover:glass-ink",
								)}
							>
								{/* The fill is one shared thumb, so it slides between
								    the two sources. Page singleton: a fixed id is safe. */}
								{source === id && (
									<motion.span
										layoutId="studio-live-source"
										transition={thumbSpring}
										className="absolute inset-0 rounded-pill bg-[var(--cx-surface-3)]"
									/>
								)}
								<span className="relative flex items-center gap-1.5">
									<Icon size={15} />
									{label}
								</span>
							</button>
						))}
					</div>

					{/* notify followers */}
					<motion.button
						{...press}
						type="button"
						onClick={() => setNotify((v) => !v)}
						aria-pressed={notify}
						className={clsx(
							"flex h-10 cursor-pointer items-center gap-1.5 rounded-pill border px-4 font-sans text-[calc(13.5px*var(--ws-fs))] font-medium transition-colors",
							notify
								? "border-transparent bg-primary/10 glass-ink"
								: "border-hairline glass-ink-dim hover:bg-primary/5 hover:glass-ink",
						)}
					>
						{/* Their own toggle, so the glyph may land with a pop. */}
						<span className="relative flex">
							<AnimatePresence mode="popLayout" initial={false}>
								<motion.span key={notify ? "on" : "off"} {...pop} className="flex">
									{notify ? (
										<Bell size={15} weight="fill" className="text-gold" />
									) : (
										<BellSlash size={15} />
									)}
								</motion.span>
							</AnimatePresence>
						</span>
						{t("studio.live.notify")}
					</motion.button>

					<motion.button
						{...press}
						type="button"
						onClick={create}
						disabled={!name.trim() || saving}
						className="ml-auto h-10 cursor-pointer rounded-pill bg-brand px-5 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-brand-on transition-[background-color,box-shadow] hover:bg-brand-active hover:glow-cta disabled:opacity-40 disabled:hover:bg-brand disabled:hover:shadow-none"
					>
						{t("studio.live.save")}
					</motion.button>
				</div>
			</section>

			{/* saved presets */}
			{loading ? (
				<div className="mt-3 flex flex-col gap-2.5">
					{[1, 2].map((i) => (
						<div
							key={i}
							className="skeleton h-[72px] rounded-2xl"
						/>
					))}
				</div>
			) : presets.length === 0 ? (
				<motion.div
					{...reveal(0)}
					className="mt-3 rounded-2xl bg-surface p-10 text-center"
				>
					<span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-pill bg-primary/5 glass-ink-dim">
						<Broadcast size={22} />
					</span>
					<p className="font-sans text-[calc(14px*var(--ws-fs))] glass-ink-dim">
						{t("studio.live.empty")}
					</p>
				</motion.div>
			) : (
				// Mounted with its first rows, so the cascade is first load only:
				// load() after a save or a delete keeps the keys and replays
				// nothing, and a preset saved later rises alone.
				<motion.div
					variants={staggerParent}
					initial="hidden"
					animate="show"
					className="mt-3 flex flex-col gap-2.5"
				>
					<AnimatePresence>
						{presets.map((p) => (
							<motion.div
								key={p.id}
								variants={staggerItem}
								// An object, not the "exit" label: a label would make the
								// row own its variants and drop out of the cascade.
								exit={staggerItem.exit}
								// A short list, so the rows below may glide up on delete.
								layout="position"
								transition={{ layout: snappySpring }}
								className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-3.5"
							>
								<span
									className={clsx(
										"flex h-10 w-10 shrink-0 items-center justify-center rounded-pill",
										p.isDefault
											? "bg-primary/10 text-gold"
											: "bg-primary/5 glass-ink-dim",
									)}
								>
									{p.source === "obs" ? (
										<Monitor size={20} />
									) : (
										<VideoCamera size={20} />
									)}
								</span>

								<div className="min-w-0 flex-1">
									<p className="flex items-center gap-2 font-sans text-[calc(15px*var(--ws-fs))] font-medium glass-ink">
										<span className="truncate">{p.name}</span>
										{/* initial={false}: it pops when they star a preset,
										    not on every load. */}
										<AnimatePresence initial={false}>
											{p.isDefault && (
												<motion.span
													key="default"
													{...pop}
													className="shrink-0 rounded-pill bg-primary/10 px-2 py-0.5 font-sans text-[calc(10.5px*var(--ws-fs))] font-semibold uppercase tracking-[0.04em] text-gold"
												>
													{t("studio.live.default")}
												</motion.span>
											)}
										</AnimatePresence>
									</p>
									{/* Every attribute the preset will hand the sheet. */}
									<p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-sans text-[calc(13px*var(--ws-fs))] glass-ink-dim">
										<span>{categoryLabel(p.category)}</span>
										<span aria-hidden>·</span>
										<span>
											{p.source === "obs"
												? t("studio.live.obs")
												: t("studio.live.camera")}
										</span>
										<span aria-hidden>·</span>
										<span className="flex items-center gap-1">
											{p.notifyFollowers ? (
												<Bell size={13} weight="fill" />
											) : (
												<BellSlash size={13} />
											)}
											{p.notifyFollowers
												? t("studio.live.notifyOn")
												: t("studio.live.notifyOff")}
										</span>
									</p>
								</div>

								{!p.isDefault && (
									<motion.button
										{...press}
										type="button"
										onClick={async () => {
											await updatePresetAction(p.id, { isDefault: true });
											await load();
										}}
										aria-label={t("studio.live.makeDefault")}
										title={t("studio.live.makeDefault")}
										className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill glass-ink-dim transition-colors hover:bg-primary/5 hover:text-gold"
									>
										<Star size={20} />
									</motion.button>
								)}
								<motion.button
									{...press}
									type="button"
									onClick={async () => {
										await deletePresetAction(p.id);
										await load();
									}}
									aria-label={t("studio.live.delete")}
									className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill glass-ink-dim transition-colors hover:bg-danger/10 hover:text-danger"
								>
									<Trash size={20} />
								</motion.button>
							</motion.div>
						))}
					</AnimatePresence>
				</motion.div>
			)}
		</div>
	);
}
