"use client";

import { captureAcquisition, readAcquisition } from "@/lib/acquisition";
import { UserBadges } from "@/components/ui/UserBadges";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { followUserDirect, unfollowUserDirect } from "@/lib/upload-direct";
import { ArrowRight } from "@/components/ui/icons";
import {
	Broadcast,
	Camera,
	Faders,
	Waveform,
	MonitorPlay,
	UsersThree,
} from "@phosphor-icons/react";
import clsx from "clsx";
import { REGIONS, MIN_INTERESTS, MAX_INTERESTS } from "@/data/categories";
import { InterestPicker } from "@/components/onboarding/InterestPicker";
import { BrandRitual } from "@/components/layout/BrandRitual";
import {
	checkUsernameAction,
	getWhoToFollowAction,
} from "@/lib/user.actions";
import { USERNAME_RE } from "@/lib/username";
import axios from "axios";
import { BACKEND_URL, DEFAULT_AVATAR } from "@/const";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useToast } from "@/components/ui/Toast/ToastContext";
import { useT } from "@/i18n/client";
import { useSetAtom } from "jotai";
import { userAtom } from "@/store/user.atom";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import {
	DUR,
	EASE,
	collapse,
	press,
	staggerItem,
	staggerParent,
	staggerParentFast,
	swap,
} from "@/lib/motion-presets";

const TOTAL_STEPS = 5;
/** The username status line: what it says, and in which tone. */
const HANDLE_LINE = {
	checking: { text: "Checking…", tone: "text-subtle" },
	ok: { text: "Available", tone: "text-success" },
	taken: { text: "That username is taken", tone: "text-danger" },
	invalid: {
		text: "3-20 letters, numbers or underscores",
		tone: "text-danger",
	},
} as const;
/**
 * Bio cap. The field had none, which is how a profile ends up with a bio long
 * enough to need a "See more" — this is the cheapest place to stop that, at
 * the point it is written rather than every place it is read.
 */
const BIO_MAX = 160;

/* What the tour announces. Order is deliberate: the surfaces someone can
   consume come before the ones that ask them to create. */
const WHATS_NEW = [
	{
		icon: MonitorPlay,
		title: "The Space",
		blurb: "A full-screen video feed. Swipe it like a reel, not a timeline.",
	},
	{
		icon: Waveform,
		title: "Space Voice",
		blurb: "Live audio rooms — drop in, listen, or ask for the mic.",
	},
	{
		icon: UsersThree,
		title: "Communities",
		blurb: "Rooms around one subject, with their own feed.",
	},
	{
		icon: Camera,
		title: "Stories",
		blurb: "24-hour posts, with a studio for text, photo and voice.",
	},
	{
		icon: Broadcast,
		title: "Go live",
		blurb: "Broadcast straight from the app; replays land on your profile.",
	},
	{
		icon: Faders,
		title: "Studio",
		blurb: "Your numbers: posts, reach and what's actually landing.",
	},
];

export default function Onboarding({ initialUser }: { initialUser: any }) {
	const { getToken } = useAuth();
	const [step, setStep] = useState(1);
	const [username, setUsername] = useState("");
	const [bio, setBio] = useState("");
	const router = useRouter();
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	/**
	 * Handle availability, resolved as they type. `idle` before they have typed
	 * anything legal — an empty field is not an error, it is just empty.
	 */
	const [handleState, setHandleState] = useState<
		"idle" | "checking" | "ok" | "taken" | "invalid"
	>("idle");
	const [suggestedUsers, setSuggestedUsers] = useState<any[]>([]);
	const [loadingSuggestions, setLoadingSuggestions] = useState(false);
	const { toast } = useToast();
	const t = useT();
	const [followedUsers, setFollowedUsers] = useState<string[]>([]);
	const setActiveUser = useSetAtom(userAtom);
	// A step's cascade is for the first look at it; coming Back replays
	// nothing. Marked on the way OUT, so a re-render while the step is still
	// waiting to mount cannot cancel its one cascade.
	const seenSteps = useRef(new Set<number>());
	useEffect(
		() => () => {
			seenSteps.current.add(step);
		},
		[step],
	);

	const [formData, setFormData] = useState({
		id: "",
		firstName: "",
		lastName: "",
		email: "",
		role: "",
		username: "",
		bio: "",
		// Branded fallback — never a third-party stock photo (DEFAULT_AVATAR is
		// the single missing-avatar asset).
		avatar: DEFAULT_AVATAR,
		// Ids, never labels: both are permanent algorithm keys the ranking
		// service stores against. Region is a SEPARATE axis from interests —
		// a post is `football-soccer` + `africa`, never "African football".
		region: "worldwide",
		interests: [] as string[],
	});

	useEffect(() => {
		if (initialUser) {
			setFormData((prev) => ({
				...prev,
				id: initialUser?.id || "",
				avatar: initialUser?.avatar || DEFAULT_AVATAR,
				firstName: initialUser?.firstName || "",
				lastName: initialUser?.lastName || "",
				email: initialUser?.email || "",
				role: "user",
			}));
		}
	}, [initialUser]);

	useEffect(() => {
		const fetchSuggestions = async () => {
			if (step === TOTAL_STEPS) {
				setLoadingSuggestions(true);
				try {
					const res = await getWhoToFollowAction();
					if (res.success && Array.isArray(res.data)) {
						setSuggestedUsers(res.data.slice(0, 3));
					}
				} catch (err) {
					console.error("Failed to fetch suggestions:", err);
				} finally {
					setLoadingSuggestions(false);
				}
			}
		};

		fetchSuggestions();
	}, [step]);

	// Debounced: 400ms after they stop typing, not per keystroke. The response
	// is discarded if the field moved on while it was in flight, so a slow
	// answer for "sara" can never label "sarah_codes" as taken.
	useEffect(() => {
		const handle = username.replace(/^@+/, "");
		if (!handle) {
			setHandleState("idle");
			return;
		}
		if (!USERNAME_RE.test(handle)) {
			setHandleState("invalid");
			return;
		}
		setHandleState("checking");
		let cancelled = false;
		const timer = setTimeout(async () => {
			const res = await checkUsernameAction(handle);
			if (cancelled) return;
			setHandleState(
				res.reason === "taken"
					? "taken"
					: res.reason === "invalid"
						? "invalid"
						: "ok",
			);
		}, 400);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [username]);

	const toggleInterest = (id: string) => {
		setFormData((prev) => ({
			...prev,
			interests: prev.interests.includes(id)
				? prev.interests.filter((i) => i !== id)
				: prev.interests.length >= MAX_INTERESTS
					? prev.interests
					: [...prev.interests, id],
		}));
	};

	const submitProfile = async (overrideToken?: string) => {
		setLoading(true);
		setError("");

		try {
			const token = await getToken();
			const res = await axios.post(
				`${BACKEND_URL}/api/users/onboard`,
				// How they arrived, captured on first landing — the one moment
				// this is knowable.
				{ ...formData, acquisition: readAcquisition() },
				{
					headers: { Authorization: `Bearer ${token}` },
				},
			);

			if (res.data) {
				setActiveUser(res.data);
				toast("Welcome to WorldStreet!", { type: "success" });
			}

			setStep(4); // → what's new
		} catch (err: any) {
			// A 401 used to hit an empty branch (the retry was commented out), so
			// an expired token showed NOTHING: no toast, no message, loading off,
			// and a Continue button that did nothing forever. Every failure now
			// says something, and a stale session says what to do about it.
			const status = err.response?.status;
			const errorMsg =
				status === 401
					? "Your session expired. Refresh the page and try again."
					: status === 409
						? "That username was just taken. Go back and pick another."
						: err.response?.data?.message ||
							err.message ||
							"Failed to create profile";
			setError(errorMsg);
			toast(errorMsg, { type: "error" });
			// Send them back to the field that is actually wrong.
			if (status === 409) setStep(1);
		} finally {
			setLoading(false);
		}
	};

	const handleFollow = async (userId: string) => {
		const isFollowing = followedUsers.includes(userId);

		if (isFollowing) {
			setFollowedUsers((prev) => prev.filter((id) => id !== userId));
			toast("Unfollowed user", { type: "info", position: "bottom-left" });
		} else {
			setFollowedUsers((prev) => [...prev, userId]);
			await followUserDirect(userId);
			toast("Following user", { type: "success", position: "bottom-left" });
		}
	};

	const finishOnboarding = () => {
		router.push("/");
		router.refresh();
	};

	const handleContinue = () => {
		if (step === 1) {
			if (!username) return;
			if (!USERNAME_RE.test(username)) {
				toast("Username must be 3-20 letters, numbers or underscores", {
					type: "error",
				});
				return;
			}
			if (handleState === "taken") {
				toast("That username is taken", { type: "error" });
				return;
			}
			const cleanedUsername = username.replace(/^@+/, "");
			setFormData((prev) => ({ ...prev, username: cleanedUsername, bio }));
			setStep(2);
		}
	};

	// One definition for both fields: the DS Input (Figma "Inputs"), the field
	// wash with its 1px field border, radius 16, the gold focus border and
	// halo. `text-base` on mobile is load-bearing: anything under 16px makes
	// iOS zoom the card and hide the CTA.
	const fieldShell =
		"w-full rounded-xl border border-[color:var(--cx-field-border)] bg-[var(--cx-field)] px-4 font-sans text-base text-primary outline-none transition-[border-color,box-shadow,background-color] placeholder:text-muted hover:bg-[var(--cx-field-hover)] focus:border-[color:var(--cx-focus-border)] focus:[box-shadow:var(--cx-focus-halo)] sm:text-[calc(15px*var(--ws-fs))]";
	// The DS Field label: sentence case, primary ink, medium weight.
	const fieldLabel =
		"block text-left font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary";

	// The one gold primary on the card: a 48px pill, the DS glow on hover,
	// pressed sinks 1px (never a scale).
	const primaryBtn =
		"group w-full bg-brand text-brand-on h-12 cursor-pointer px-6 rounded-pill flex items-center justify-center gap-2 transition-[background-color,box-shadow] hover:bg-brand-active hover:glow-cta active:translate-y-px font-sans text-[calc(15px*var(--ws-fs))] font-medium disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:shadow-none";
	// Secondary: the neutral wash pill with a hairline rim.
	const backBtn =
		"flex-1 h-12 rounded-pill bg-primary/5 text-primary/85 ring-1 ring-inset ring-hairline font-medium hover:bg-primary/10 hover:text-primary transition-colors cursor-pointer font-sans text-[calc(15px*var(--ws-fs))]";
	const stepTitle =
		"font-display text-[calc(24px*var(--ws-fs))] font-medium leading-tight tracking-[-0.02em] text-balance text-primary";
	const stepCaption =
		"font-sans text-[calc(14px*var(--ws-fs))] leading-relaxed text-muted";

	return (
		// Real artwork behind the glass, in a light and a dark cut. A blurred
		// pane over a flat colour is just a grey box, which is what the radial
		// `ambient-field` stand-in was compensating for.
		<div className="onboarding-backdrop flex min-h-dvh items-center justify-center p-4 py-8">
			<div className="animate-rise glass-card relative isolate w-full max-w-[420px] overflow-hidden rounded-2xl p-6 shadow-sheet ring-1 ring-inset ring-hairline backdrop-blur-lg backdrop-saturate-150 sm:p-8">
				<div className="relative z-10 flex flex-col items-center gap-7 text-center">
					<BrandRitual size={34} wordSize={18} />

					{/* Progress */}
					<div
						className="flex w-full max-w-[220px] gap-1.5"
						role="progressbar"
						aria-valuemin={1}
						aria-valuemax={TOTAL_STEPS}
						aria-valuenow={step}
						aria-label={`Step ${step} of ${TOTAL_STEPS}`}
					>
						{Array.from({ length: TOTAL_STEPS }, (_, i) => i + 1).map((s) => (
							<span
								key={s}
								className="h-1 flex-1 overflow-hidden rounded-pill bg-primary/12"
							>
								{/* The fill sweeps in from the left; the colour used to
								    flip. scaleX, so it is still transform only. */}
								<motion.span
									className="block h-full origin-left rounded-pill bg-brand"
									initial={false}
									animate={{ scaleX: step >= s ? 1 : 0 }}
									transition={{ duration: DUR.slow, ease: EASE }}
								/>
							</span>
						))}
					</div>

					{/* The error was stored and never rendered — every failure relied
					    on a toast, which is exactly the wrong surface for a blocked
					    submit: it disappears, and it can be missed entirely. This
					    stays until the next attempt.
					    -mb-7 outside, pb-7 inside: a wrapper at height 0 would still
					    claim one of the column's gaps, and the card would jump by it
					    before the alert had opened at all. */}
					<AnimatePresence initial={false}>
						{error && (
							<motion.div
								key="error"
								{...collapse}
								className="-mb-7 w-full overflow-hidden"
							>
								<div className="pb-7">
									<p
										role="alert"
										className="w-full rounded-xl bg-danger/10 px-4 py-3 text-left font-sans text-[calc(13px*var(--ws-fs))] text-danger ring-1 ring-inset ring-danger/25"
									>
										{error}
									</p>
								</div>
							</motion.div>
						)}
					</AnimatePresence>

					{/* Steps hand over through framer: animate-rise is switched off
					    1.6s into the session, so every Continue was a hard cut.
					    initial={false}: step 1 already rises with the card. */}
					<AnimatePresence mode="wait" initial={false}>
						{/* STEP 1: IDENTITY */}
						{step === 1 && (
							<motion.div key="step-1" {...swap} className="space-y-8 w-full">
								<div className="space-y-2">
									<h1 className={stepTitle}>
										Who are you?
									</h1>
									<p className={stepCaption}>
										Pick a username and tell people what you're about.
									</p>
								</div>

								<div className="w-full space-y-6">
									<div className="space-y-2 text-left">
										<label
											htmlFor="username"
											className={fieldLabel}
										>
											Username
										</label>
										<div className="relative">
											<span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted font-medium font-sans">
												@
											</span>
											<input
												id="username"
												type="text"
												value={username}
												onChange={(e) => {
													const val = e.target.value;
													if (/^[a-zA-Z0-9_]*$/.test(val)) setUsername(val);
												}}
												placeholder="sarah_codes"
												aria-describedby="username-status"
												aria-invalid={
													handleState === "taken" || handleState === "invalid"
												}
												className={clsx(fieldShell, "h-12 pl-8 font-medium")}
											/>
										</div>
										{/* Says WHY Continue is disabled. aria-live because this is
										    the one field that can block the whole flow, and
										    min-h-4 so the card does not jump as it changes. */}
										<p
											id="username-status"
											aria-live="polite"
											className="relative min-h-4 font-sans text-[calc(13px*var(--ws-fs))]"
										>
											<AnimatePresence mode="popLayout" initial={false}>
												{handleState !== "idle" && (
													<motion.span
														key={handleState}
														{...swap}
														// Only the verdict rises. "Checking" and
														// "invalid" answer a keystroke, and typing
														// never waits on motion: they cut in.
														initial={
															handleState === "ok" || handleState === "taken"
																? swap.initial
																: false
														}
														// The tone rides the line, so the outgoing one
														// keeps its own colour while it leaves.
														className={clsx(
															"block",
															HANDLE_LINE[handleState].tone,
														)}
													>
														{HANDLE_LINE[handleState].text}
													</motion.span>
												)}
											</AnimatePresence>
										</p>
									</div>

									<div className="space-y-2 text-left">
										<label
											htmlFor="bio"
											className={clsx(fieldLabel, "flex items-baseline justify-between")}
										>
											<span>Bio</span>
											{/* tabular-nums: any number that changes, per 02-typography.
											    A proportional counter jitters as it counts. */}
											<span
												className={clsx(
													"font-sans text-[calc(13px*var(--ws-fs))] font-normal tabular-nums",
													bio.length >= BIO_MAX ? "text-danger" : "text-muted",
												)}
											>
												{bio.length}/{BIO_MAX}
											</span>
										</label>
										<textarea
											id="bio"
											value={bio}
											onChange={(e) => setBio(e.target.value)}
											placeholder="Markets, code, and everything in between"
											rows={3}
											maxLength={BIO_MAX}
											className={clsx(fieldShell, "resize-none py-3.5")}
										/>
									</div>
								</div>

								<button
									onClick={handleContinue}
									disabled={
										!username ||
										handleState === "taken" ||
										handleState === "invalid" ||
										handleState === "checking"
									}
									className={primaryBtn}
									type="button"
								>
									<span>Continue</span>
									<ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
								</button>
							</motion.div>
						)}

						{/* STEP 2: REGION */}
						{step === 2 && (
							<motion.div key="step-2" {...swap} className="space-y-8 w-full">
								<div className="space-y-2">
									<h1 className={stepTitle}>
										Where are you?
									</h1>
									<p className={stepCaption}>
										We surface what's happening near you. This is separate from
										your topics. You'll still see the world.
									</p>
								</div>

								<motion.div
									variants={staggerParentFast}
									initial={seenSteps.current.has(2) ? false : "hidden"}
									animate="show"
									className="grid grid-cols-2 gap-2 max-h-[min(360px,42dvh)] overflow-y-auto overscroll-contain pr-1"
								>
									{REGIONS.map((r) => {
										const on = formData.region === r.id;
										return (
											<motion.button
												key={r.id}
												variants={staggerItem}
												{...press}
												type="button"
												onClick={() =>
													setFormData((prev) => ({ ...prev, region: r.id }))
												}
												aria-pressed={on}
												className={clsx(
													"min-h-12 px-3 rounded-xl font-sans text-[calc(14px*var(--ws-fs))] font-medium ring-1 ring-inset transition-colors cursor-pointer",
													on
														? "bg-primary text-page ring-transparent"
														: "bg-primary/5 text-primary/85 ring-hairline hover:bg-primary/10 hover:text-primary",
												)}
											>
												{r.label}
											</motion.button>
										);
									})}
								</motion.div>

								<div className="flex gap-3">
									<motion.button
										{...press}
										onClick={() => setStep(1)}
										className={backBtn}
										type="button"
									>
										Back
									</motion.button>
									<button
										onClick={() => setStep(3)}
										className={clsx(primaryBtn, "flex-[2] w-auto")}
										type="button"
									>
										<span>Continue</span>
										<ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
									</button>
								</div>
							</motion.div>
						)}

						{/* STEP 3: INTERESTS */}
						{step === 3 && (
							<motion.div key="step-3" {...swap} className="space-y-6 w-full">
								<div className="space-y-2">
									<h1 className={stepTitle}>
										What are you into?
									</h1>
									<p className={stepCaption}>
										Pick at least {MIN_INTERESTS}. These tune your feed and you
										can change them any time.
									</p>
								</div>

								<InterestPicker
									selected={formData.interests}
									onToggle={toggleInterest}
								/>

								<p className="font-sans text-[calc(13px*var(--ws-fs))] text-muted tabular-nums">
									<span className="relative inline-block">
										<AnimatePresence mode="popLayout" initial={false}>
											<motion.span
												key={formData.interests.length}
												{...swap}
												className="inline-block"
											>
												{formData.interests.length}
											</motion.span>
										</AnimatePresence>
									</span>{" "}
									/ {MAX_INTERESTS} selected
								</p>

								<div className="flex gap-3">
									<motion.button
										{...press}
										onClick={() => setStep(2)}
										className={backBtn}
										type="button"
									>
										Back
									</motion.button>
									<button
										onClick={() => submitProfile()}
										disabled={
											loading || formData.interests.length < MIN_INTERESTS
										}
										className={clsx(primaryBtn, "flex-[2] w-auto")}
										type="button"
									>
										<AnimatePresence mode="wait" initial={false}>
											{loading ? (
												// The wrapper moves, the ring inside spins: both
												// want the transform, so they cannot share a box.
												<motion.span key="busy" {...swap} className="flex">
													<span className="w-5 h-5 border-2 border-brand-on/30 border-t-brand-on rounded-full animate-spin" />
												</motion.span>
											) : (
												<motion.span
													key="label"
													{...swap}
													className="inline-block"
												>
													Create profile
												</motion.span>
											)}
										</AnimatePresence>
									</button>
								</div>
							</motion.div>
						)}

						{/* STEP 4: WHAT'S NEW */}
						{step === 4 && (
							<motion.div key="step-4" {...swap} className="space-y-6 w-full">
								<div className="space-y-2">
									<h1 className={stepTitle}>
										The Space has a new look
									</h1>
									<p className={stepCaption}>
										WorldStreet is more than a timeline now. Here's what's
										waiting for you.
									</p>
								</div>

								<motion.div
									variants={staggerParent}
									initial="hidden"
									animate="show"
									className="space-y-2 text-left max-h-[min(360px,42dvh)] overflow-y-auto overscroll-contain pr-1"
								>
									{WHATS_NEW.map((f) => (
										<motion.div
											key={f.title}
											variants={staggerItem}
											className="rounded-xl bg-primary/5 p-3 ring-1 ring-inset ring-hairline flex items-start gap-3"
										>
											<span className="shrink-0 flex h-10 w-10 items-center justify-center rounded-pill bg-primary/5 ring-1 ring-inset ring-hairline text-gold">
												<f.icon size={18} weight="duotone" />
											</span>
											<div className="min-w-0">
												<p className="font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary">
													{f.title}
												</p>
												<p className="font-sans text-[calc(12.5px*var(--ws-fs))] text-muted leading-snug">
													{f.blurb}
												</p>
											</div>
										</motion.div>
									))}
								</motion.div>

								<button
									onClick={() => setStep(5)}
									className={primaryBtn}
									type="button"
								>
									<span>Nice. Who should I follow?</span>
									<ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
								</button>
							</motion.div>
						)}

						{/* STEP 5: FOLLOW */}
						{step === 5 && (
							<motion.div key="step-5" {...swap} className="space-y-8 w-full">
								<div className="space-y-2">
									<h1 className={stepTitle}>
										Follow people
									</h1>
									<p className={stepCaption}>
										Build your community.
									</p>
								</div>

								<div className="space-y-3">
									{loadingSuggestions ? (
										Array.from({ length: 3 }).map((_, i) => (
											<div
												key={i}
												className="flex items-center justify-between rounded-xl bg-primary/5 p-3 ring-1 ring-inset ring-hairline"
											>
												<div className="flex items-center gap-3">
													<div className="w-10 h-10 rounded-full skeleton" />
													<div className="space-y-2">
														<div className="h-3 w-24 skeleton rounded-sm" />
														<div className="h-2 w-16 skeleton rounded-sm" />
													</div>
												</div>
												<div className="h-8 w-20 skeleton rounded-pill" />
											</div>
										))
									) : (
										// Mounted with its rows, so they cascade in as the
										// skeletons hand over.
										<motion.div
											variants={staggerParent}
											initial="hidden"
											animate="show"
											className="space-y-3"
										>
											{suggestedUsers.map((user) => {
												const following = followedUsers.includes(user._id);
												return (
													<motion.div
														key={user._id}
														variants={staggerItem}
														className="flex items-center justify-between rounded-xl bg-primary/5 p-3 ring-1 ring-inset ring-hairline transition-colors"
													>
														<div className="flex items-center gap-3 min-w-0">
															<div className="relative w-10 h-10 shrink-0 rounded-full overflow-hidden bg-raised ring-1 ring-hairline">
																<SafeAvatar src={user.avatar} className="object-cover" alt={user.username} />
															</div>
															<div className="text-left min-w-0">
																<p className="flex items-center gap-1 font-medium text-primary text-[calc(15px*var(--ws-fs))] font-sans truncate">
																	<span className="min-w-0 truncate">{user.firstName}</span>
																	<UserBadges
																		isVerified={(user as any).isVerified}
																		verification={(user as any).verification}
																		badges={(user as any).badges}
																		size={13}
																	/>
																</p>
																<p className="text-[calc(13px*var(--ws-fs))] text-muted font-sans truncate">
																	@{user.username}
																</p>
															</div>
														</div>
														<motion.button
															{...press}
															onClick={() => handleFollow(user._id)}
															className={clsx(
																"relative shrink-0 px-4 h-9 rounded-pill text-[calc(13px*var(--ws-fs))] font-medium ring-1 ring-inset transition-colors font-sans cursor-pointer",
																following
																	? "bg-primary/5 text-primary ring-hairline hover:bg-primary/10"
																	: "bg-primary text-page ring-transparent hover:opacity-90",
															)}
															type="button"
														>
															<AnimatePresence mode="popLayout" initial={false}>
																<motion.span
																	key={following ? "on" : "off"}
																	{...swap}
																	className="inline-block"
																>
																	{following
																		? t("profile.followingState")
																		: t("profile.follow")}
																</motion.span>
															</AnimatePresence>
														</motion.button>
													</motion.div>
												);
											})}
										</motion.div>
									)}
								</div>

								<button
									onClick={finishOnboarding}
									className={primaryBtn}
									type="button"
								>
									<span>Go to your feed</span>
									<ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
								</button>
							</motion.div>
						)}
					</AnimatePresence>
				</div>
			</div>
		</div>
	);
}
