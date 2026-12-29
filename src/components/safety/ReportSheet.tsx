"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { AnimatePresence, motion, useReducedMotionConfig } from "framer-motion";
import { ArrowLeft, Check, Prohibit, ShieldCheck, Warning } from "@phosphor-icons/react";
import ConfirmModalPortal from "@/components/ui/ConfirmModalPortal";
import {
	OverlayHeader,
	OverlayPanel,
	OverlayScrim,
	useOverlayDismiss,
} from "@/components/ui/Overlay";
import { useToast } from "@/components/ui/Toast/ToastContext";
import { reportAction } from "@/lib/report.actions";
import {
	REPORT_DETAILS_MAX,
	REPORT_REASONS,
	REPORT_TARGET_LABEL_KEY,
	type ReportReasonId,
	type ReportTargetType,
} from "@/lib/reports";
import { useT } from "@/i18n/client";
import { DUR, EASE, pop, press, swap } from "@/lib/motion-presets";

type Step = "reason" | "detail" | "done";

/**
 * The one report flow in the product, shared by every surface that can report
 * something — profiles, posts, comments, stories, rooms, communities.
 *
 * Three steps rather than one form, for a reason: picking a reason from a
 * list of twelve while also composing free text is a lot to hold at once, and
 * the third step exists because a report that vanishes into silence is what
 * makes people stop reporting. The confirmation says what actually happens
 * next and offers the block they probably also wanted.
 */
export default function ReportSheet({
	targetType,
	targetId,
	subject,
	canBlock = false,
	alreadyBlocked = false,
	onBlock,
	onClose,
}: {
	targetType: ReportTargetType;
	targetId: string;
	/** How to name the thing in the heading — usually "@handle". */
	subject?: string;
	/** Offer "also block this account" on the confirmation step. */
	canBlock?: boolean;
	alreadyBlocked?: boolean;
	onBlock?: () => void | Promise<void>;
	onClose: () => void;
}) {
	const t = useT();
	const reduce = useReducedMotionConfig();
	const { toast } = useToast();

	const [step, setStep] = useState<Step>("reason");
	const [reason, setReason] = useState<ReportReasonId | null>(null);
	const [details, setDetails] = useState("");
	const [busy, setBusy] = useState(false);
	const [blocking, setBlocking] = useState(false);
	const [blocked, setBlocked] = useState(alreadyBlocked);

	// Esc + the body scroll lock come from the overlay grammar now.
	useOverlayDismiss(true, onClose);

	const targetLabel = t(REPORT_TARGET_LABEL_KEY[targetType]);
	const chosen = useMemo(
		() => REPORT_REASONS.find((r) => r.id === reason) ?? null,
		[reason],
	);

	const submit = async () => {
		if (!reason || busy) return;
		setBusy(true);
		const res = await reportAction({ targetType, targetId, reason, details });
		setBusy(false);

		if (!res.success) {
			toast(res.message ?? t("report.error"), { type: "error" });
			return;
		}
		setStep("done");
	};

	const blockNow = async () => {
		if (!onBlock || blocking || blocked) return;
		setBlocking(true);
		await onBlock();
		setBlocking(false);
		setBlocked(true);
	};

	const heading =
		step === "done"
			? t("report.done.title")
			: subject
				? `${t("report.title")} ${subject}`
				: `${t("report.title")} ${targetLabel}`;

	const subheading =
		step === "reason"
			? t("report.subtitle")
			: step === "detail"
				? t("report.detail.subtitle")
				: t("report.done.subtitle");

	return (
		<ConfirmModalPortal>
			<OverlayScrim onClose={onClose} label={t("common.close")} />
			<OverlayPanel dragClose={onClose} variant="sheet" label={heading}>
				{/* header */}
				<OverlayHeader onClose={onClose} closeLabel={t("common.close")}>
					<AnimatePresence initial={false}>
						{step === "detail" && (
							<motion.button
								key="back"
								type="button"
								{...pop}
								onClick={() => setStep("reason")}
								aria-label={t("common.back")}
								className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-pill bg-primary/5 text-primary ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
							>
								<ArrowLeft size={18} />
							</motion.button>
						)}
					</AnimatePresence>
					<div className="min-w-0 flex-1 overflow-hidden">
						{/* The title block turns over with the step beneath it. */}
						<AnimatePresence mode="wait" initial={false}>
							<motion.div key={step} {...swap}>
								<h2 className="truncate font-sans text-[calc(18px*var(--ws-fs))] font-semibold text-primary">
									{heading}
								</h2>
								<p className="truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
									{subheading}
								</p>
							</motion.div>
						</AnimatePresence>
					</div>
				</OverlayHeader>

				<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(20px+var(--ws-safe-bottom))]">
					<AnimatePresence mode="wait" initial={false}>
						{step === "reason" && (
							<motion.div
								key="reason"
								initial={reduce ? false : { opacity: 0, x: 8 }}
								animate={{ opacity: 1, x: 0 }}
								exit={reduce ? { opacity: 0 } : { opacity: 0, x: -8 }}
								transition={{ duration: DUR.base, ease: EASE }}
								className="-mx-1.5 flex flex-col gap-0.5"
								role="radiogroup"
								aria-label={t("report.subtitle")}
							>
								{REPORT_REASONS.map((r) => (
									<button
										key={r.id}
										type="button"
										role="radio"
										aria-checked={reason === r.id}
										onClick={() => {
											setReason(r.id);
											setStep("detail");
										}}
										className="flex cursor-pointer items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-primary/5"
									>
										<Warning
											size={22}
											aria-hidden
											className="mt-px shrink-0 text-muted"
										/>
										<span className="min-w-0 flex-1">
											<span className="flex items-center gap-2">
												<span className="font-sans text-[calc(16px*var(--ws-fs))] font-medium text-primary">
													{t(r.labelKey)}
												</span>
												{r.priority && (
													<span className="rounded-pill bg-danger/10 px-2 py-0.5 font-sans text-[calc(10px*var(--ws-fs))] font-semibold uppercase tracking-[0.08em] text-danger">
														{t("report.reason.urgent")}
													</span>
												)}
											</span>
											<span className="mt-0.5 block font-sans text-[calc(13px*var(--ws-fs))] text-muted">
												{t(r.descKey)}
											</span>
										</span>
									</button>
								))}
							</motion.div>
						)}

						{step === "detail" && (
							<motion.div
								key="detail"
								initial={reduce ? false : { opacity: 0, x: 8 }}
								animate={{ opacity: 1, x: 0 }}
								exit={reduce ? { opacity: 0 } : { opacity: 0, x: -8 }}
								transition={{ duration: DUR.base, ease: EASE }}
								className="flex flex-col gap-4"
							>
								{chosen && (
									<div className="rounded-2xl bg-primary/5 px-4 py-3.5 ring-1 ring-inset ring-hairline">
										<span className="block font-sans text-[calc(13px*var(--ws-fs))] font-medium text-muted">
											{t("report.detail.reasonLabel")}
										</span>
										<span className="mt-2 inline-flex items-center gap-1.5 rounded-pill bg-danger/10 px-3 py-1 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-danger ring-1 ring-inset ring-danger/30">
											<Warning size={15} aria-hidden className="shrink-0" />
											{t(chosen.labelKey)}
										</span>
										<span className="mt-2 block font-sans text-[calc(13px*var(--ws-fs))] text-muted">
											{t(chosen.descKey)}
										</span>
									</div>
								)}

								<div>
									<label
										htmlFor="report-details"
										className="block font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-primary"
									>
										{t("report.detail.label")}
									</label>
									<textarea
										id="report-details"
										value={details}
										onChange={(e) =>
											setDetails(
												e.target.value.slice(0, REPORT_DETAILS_MAX),
											)
										}
										rows={4}
										placeholder={t("report.detail.placeholder")}
										className="mt-2 w-full resize-none rounded-xl border border-[var(--cx-field-border)] bg-[var(--cx-field)] px-4 py-3 font-sans text-base text-primary caret-[var(--ws-brand-primary)] outline-none transition-[border-color,box-shadow] placeholder:text-subtle focus:border-[var(--cx-focus-border)] focus:shadow-[var(--cx-focus-halo)] sm:text-[calc(15px*var(--ws-fs))]"
									/>
									<div className="mt-1 flex justify-end">
										<span
											className={clsx(
												"font-sans text-[calc(12px*var(--ws-fs))] tabular-nums",
												details.length > REPORT_DETAILS_MAX - 60
													? "text-primary"
													: "text-muted",
											)}
										>
											{details.length}/{REPORT_DETAILS_MAX}
										</span>
									</div>
								</div>

								<motion.button
									type="button"
									onClick={submit}
									disabled={busy}
									{...press}
									className="h-12 w-full cursor-pointer overflow-hidden rounded-pill bg-brand font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-brand-on transition-[box-shadow,opacity] hover:glow-cta disabled:cursor-not-allowed disabled:opacity-60"
								>
									<AnimatePresence mode="wait" initial={false}>
										<motion.span
											key={busy ? "busy" : "idle"}
											{...swap}
											className="block"
										>
											{busy ? t("report.sending") : t("report.submit")}
										</motion.span>
									</AnimatePresence>
								</motion.button>

								<p className="text-center font-sans text-[calc(13px*var(--ws-fs))] text-muted">
									{t("report.anonymous")}
								</p>
							</motion.div>
						)}

						{step === "done" && (
							<motion.div
								key="done"
								initial={reduce ? false : { opacity: 0, y: 8 }}
								animate={{ opacity: 1, y: 0 }}
								transition={{ duration: 0.24, ease: EASE }}
								className="flex flex-col gap-4"
							>
								<div className="flex items-start gap-3 rounded-2xl bg-primary/5 px-4 py-3.5 ring-1 ring-inset ring-hairline">
									{/* The report went through: the one thing here that lands. */}
									<motion.span
										{...pop}
										className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-pill bg-success/10 text-success"
									>
										<ShieldCheck size={18} weight="fill" />
									</motion.span>
									<p className="font-sans text-[calc(14px*var(--ws-fs))] leading-relaxed text-muted">
										{t("report.done.body")}
									</p>
								</div>

								{canBlock && onBlock && (
									<motion.button
										type="button"
										onClick={blockNow}
										disabled={blocking || blocked}
										{...press}
										className={clsx(
											"flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-pill font-sans text-[calc(15px*var(--ws-fs))] font-medium ring-1 ring-inset ring-hairline transition-colors",
											blocked
												? "cursor-default bg-primary/5 text-muted"
												: "cursor-pointer bg-primary/5 text-danger hover:bg-danger/10",
										)}
									>
										<AnimatePresence mode="wait" initial={false}>
											{blocked ? (
												<motion.span
													key="blocked"
													{...swap}
													className="flex items-center gap-2"
												>
													<Check size={15} weight="bold" />
													{t("report.done.blocked")}
												</motion.span>
											) : (
												<motion.span
													key="block"
													{...swap}
													className="flex items-center gap-2"
												>
													<Prohibit size={15} weight="bold" />
													{blocking
														? t("report.done.blocking")
														: subject
															? `${t("report.done.blockCta")} ${subject}`
															: t("report.done.blockCta")}
												</motion.span>
											)}
										</AnimatePresence>
									</motion.button>
								)}

								<button
									type="button"
									onClick={onClose}
									className="h-12 w-full cursor-pointer rounded-pill bg-brand font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-brand-on transition-shadow hover:glow-cta"
								>
									{t("common.done")}
								</button>
							</motion.div>
						)}
					</AnimatePresence>
				</div>
			</OverlayPanel>
		</ConfirmModalPortal>
	);
}
