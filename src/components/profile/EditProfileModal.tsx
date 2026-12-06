"use client";

import dynamic from "next/dynamic";
import { compressImage } from "@/lib/image-compress";

import { useState, useRef, useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { collapse, pop, press, swap } from "@/lib/motion-presets";
import Image from "next/image";
import { sendFormDirect } from "@/lib/upload-direct";
import { updateMyProfileAction } from "@/lib/user.actions";
import { useSetAtom } from "jotai";
import { userAtom } from "@/store/user.atom";
import ConfirmModalPortal from "@/components/ui/ConfirmModalPortal";
import {
	OverlayHeader,
	OverlayPanel,
	OverlayScrim,
	useOverlayDismiss,
} from "@/components/ui/Overlay";
// Loaded on first open, not on page load: the editors are the heaviest
// client code in the app and they render only when someone opens one. The
// host renders them conditionally, so next/dynamic defers the chunk until
// that first render.
const MediaEditor = dynamic(
	() => import("@/components/editor/MediaEditor"),
	{ ssr: false },
);

import { useToast } from "@/components/ui/Toast/ToastContext";
import clsx from "clsx";
import { X, Camera, Link as LinkIcon, MapPin } from "@/components/ui/icons";
import { CaretDown } from "@phosphor-icons/react";
import { InterestPicker } from "@/components/onboarding/InterestPicker";
import { CATEGORIES, MAX_INTERESTS } from "@/data/categories";
import { normalizeCategoryIds } from "@/lib/categories";
import { cacheKeys, invalidatePrefix, writeCache } from "@/lib/cache";
import { SafeAvatar } from "@/components/ui/SafeAvatar";

interface EditProfileModalProps {
	user: any;
	onClose: () => void;
}

/* Field caps. Nothing was bounded before — not on the client, not on the
   gateway — while a story caption was capped at 280. */
const MAX_NAME = 50;
const MAX_BIO = 160;
const MAX_LOCATION = 50;
const MAX_WEBSITE = 100;

/* The panel follows the theme now, so fields and labels come from tokens —
   a fixed-white `glass-input` is a white block on the light frost. */
const INPUT =
	"w-full rounded-xl border border-[var(--cx-field-border)] bg-[var(--cx-field)] px-3.5 py-2 font-sans text-base text-primary outline-none md:px-4 md:py-3 md:text-[calc(15px*var(--ws-fs))] transition-[border-color,box-shadow] placeholder:text-subtle focus:border-[var(--cx-focus-border)] focus:shadow-[var(--cx-focus-halo)]";

const EYEBROW =
	"block font-sans text-[calc(14px*var(--ws-fs))] font-medium text-muted";

/** Label + optional counter above a borderless control. */
function Field({
	label,
	counter,
	counterWarn,
	children,
}: {
	label: string;
	counter?: string;
	counterWarn?: boolean;
	children: React.ReactNode;
}) {
	return (
		<div>
			<div className="flex items-baseline justify-between gap-3">
				<span className={EYEBROW}>{label}</span>
				{counter && (
					<span
						className={clsx(
							"font-sans text-[calc(13px*var(--ws-fs))] tabular-nums",
							counterWarn ? "text-primary" : "text-subtle",
						)}
					>
						{counter}
					</span>
				)}
			</div>
			<div className="mt-1.5">{children}</div>
		</div>
	);
}

export default function EditProfileModal({
	user,
	onClose,
}: EditProfileModalProps) {
	const setUser = useSetAtom(userAtom);
	const { toast } = useToast();
	const [isLoading, setIsLoading] = useState(false);

	const [formData, setFormData] = useState({
		firstName: user.firstName || "",
		lastName: user.lastName || "",
		bio: user.bio || "",
		location: user.location || "",
		website: user.website || "",
	});

	// Interests live here too now. "Edit topics" on the profile opened this
	// modal, which had no topics field — a visible control that could not do
	// the thing it named.
	const [interests, setInterests] = useState<string[]>(() =>
		normalizeCategoryIds(user.interests ?? []),
	);

	const [topicsOpen, setTopicsOpen] = useState(false);

	/** "AI & Machine Learning, Crypto Markets +1" — labels, not ids. */
	const topicSummary = useMemo(() => {
		if (interests.length === 0) return "Choose what shapes your feed";
		const labels = interests
			.map((id) => CATEGORIES.find((c) => c.id === id)?.label)
			.filter(Boolean) as string[];
		const shown = labels.slice(0, 2).join(", ");
		const rest = labels.length - 2;
		return rest > 0 ? `${shown} +${rest}` : shown;
	}, [interests]);

	const [avatarFile, setAvatarFile] = useState<File | null>(null);
	const [avatarPreview, setAvatarPreview] = useState<string>(user.avatar || "");

	const [bannerFile, setBannerFile] = useState<File | null>(null);
	const [bannerPreview, setBannerPreview] = useState<string>(user.banner || "");

	// A freshly picked file goes through the Studio sheet (locked aspect)
	// before it lands in avatarFile/bannerFile — avatars shipped un-cropped
	// before this.
	const [cropTarget, setCropTarget] = useState<{
		kind: "avatar" | "banner";
		file: File;
	} | null>(null);

	const avatarInputRef = useRef<HTMLInputElement>(null);
	const bannerInputRef = useRef<HTMLInputElement>(null);

	// Esc + the body scroll lock come from the overlay grammar now. Disarmed
	// while the crop sheet is up: it owns the screen and holds its own lock,
	// and one Escape must not also throw away the form underneath it.
	useOverlayDismiss(!cropTarget, onClose);

	const handleInputChange = (
		e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
	) => {
		const { name, value } = e.target;
		setFormData((prev) => ({ ...prev, [name]: value }));
	};

	const handleFileChange = (
		e: React.ChangeEvent<HTMLInputElement>,
		type: "avatar" | "banner",
	) => {
		const file = e.target.files?.[0];
		if (file) {
			// Animated GIFs bypass the crop sheet — canvas re-encode would
			// flatten them to one frame (the gateway stores files as-is).
			if (file.type === "image/gif") {
				applyPickedFile(type, file);
			} else {
				setCropTarget({ kind: type, file });
			}
		}
		// Reset so re-picking the same file re-fires onChange.
		e.target.value = "";
	};

	// Direct-set path: GIF picks and decode-failure fallbacks (e.g. HEIC on
	// Chrome) keep the old upload-the-original behavior instead of
	// dead-ending the pick.
	const applyPickedFile = async (kind: "avatar" | "banner", rawFile: File) => {
		// Same rule as every other intake: compress at the door, so the
		// crop preview, the upload and every future render ride light bytes.
		const file = await compressImage(rawFile);
		const previewUrl = URL.createObjectURL(file);
		if (kind === "avatar") {
			if (avatarPreview.startsWith("blob:")) {
				URL.revokeObjectURL(avatarPreview);
			}
			setAvatarFile(file);
			setAvatarPreview(previewUrl);
		} else {
			if (bannerPreview.startsWith("blob:")) {
				URL.revokeObjectURL(bannerPreview);
			}
			setBannerFile(file);
			setBannerPreview(previewUrl);
		}
	};

	const handleCropSave = (file: File) => {
		if (!cropTarget) return;
		const previewUrl = URL.createObjectURL(file);
		if (cropTarget.kind === "avatar") {
			if (avatarPreview.startsWith("blob:")) {
				URL.revokeObjectURL(avatarPreview);
			}
			setAvatarFile(file);
			setAvatarPreview(previewUrl);
		} else {
			if (bannerPreview.startsWith("blob:")) {
				URL.revokeObjectURL(bannerPreview);
			}
			setBannerFile(file);
			setBannerPreview(previewUrl);
		}
		setCropTarget(null);
	};

	const handleSave = async () => {
		setIsLoading(true);
		const data = new FormData();
		data.append("firstName", formData.firstName);
		data.append("lastName", formData.lastName);
		data.append("bio", formData.bio);
		data.append("location", formData.location);
		data.append("website", formData.website);
		// Ids only, JSON-encoded — labels never cross the wire.
		data.append("interests", JSON.stringify(interests));

		if (avatarFile) data.append("avatar", avatarFile);
		if (bannerFile) data.append("banner", bannerFile);

		// Files go straight to the gateway — a server action means the bytes
		// travel twice and must fit one function invocation, which is exactly
		// how big mobile uploads died app-wide (2026-08-30). The direct path
		// sets profile_stale itself: the cookie is non-httpOnly for this.
		let result: Awaited<ReturnType<typeof updateMyProfileAction>>;
		if (avatarFile || bannerFile) {
			result = (await sendFormDirect("/api/users/me", data, "PUT")) as any;
			if (result.success) {
				document.cookie = "profile_stale=1; path=/; max-age=60";
			}
		} else {
			result = await updateMyProfileAction(data);
		}

		if (result.success) {
			// Update local atom
			setUser(result.data);
			// The edited profile is cached under its handle and may be on
			// screen behind this modal; write the fresh copy in so it updates
			// without waiting for the TTL to lapse.
			if (result.data?.username) {
				writeCache(cacheKeys.profile(result.data.username), result.data);
			}
			// Any surface not reading the atom or that one cache key (older
			// cached copies under other keys, prefixed lists) re-reads fresh.
			invalidatePrefix(cacheKeys.profileAll);
			writeCache(cacheKeys.profile(result.data?.username ?? ""), result.data);
			toast("Profile updated successfully", { type: "success" });
			onClose();
		} else {
			toast(result.message || "Failed to update profile", { type: "error" });
		}
		setIsLoading(false);
	};

	return (
		<ConfirmModalPortal>
			<OverlayScrim onClose={onClose} />
			<OverlayPanel dragClose={onClose} variant="sheet" label="Edit profile">
				{/* Header. Save rides in the header row so it is reachable
				    without scrolling the form to its end. */}
				<OverlayHeader onClose={onClose}>
					<div className="min-w-0 flex-1">
						<h2 className="truncate font-display text-[calc(17px*var(--ws-fs))] font-semibold text-primary md:text-[calc(18px*var(--ws-fs))]">
							Edit profile
						</h2>
						<p className="truncate font-sans text-[calc(13px*var(--ws-fs))] text-muted">
							How you appear across WorldStreet.
						</p>
					</div>
					<motion.button
						{...press}
						type="button"
						onClick={handleSave}
						disabled={isLoading}
						className="h-10 shrink-0 cursor-pointer rounded-pill bg-brand px-5 font-sans text-[calc(14px*var(--ws-fs))] font-semibold text-brand-on transition-[background-color,box-shadow] hover:bg-brand-active hover:glow-cta disabled:cursor-not-allowed disabled:opacity-60"
					>
						<span className="relative inline-flex justify-center">
							<AnimatePresence mode="popLayout" initial={false}>
								<motion.span
									key={isLoading ? "saving" : "save"}
									{...swap}
									className="inline-block"
								>
									{isLoading ? "Saving…" : "Save"}
								</motion.span>
							</AnimatePresence>
						</span>
					</motion.button>
				</OverlayHeader>

				{/* Scrollable Content */}
				<div className="overflow-y-auto overscroll-contain flex-1 min-h-0 pb-safe">
					{/* Banner. A chip fill, not a black well: pure black reads
					    as a hole when no banner is set, and it would not
					    survive the light theme the frost panel follows. */}
					<div className="group relative mx-4 h-28 overflow-hidden rounded-2xl bg-chip sm:h-36">
						{bannerPreview ? (
							<Image
								src={bannerPreview}
								alt="Banner"
								fill
								className="object-cover"
							/>
						) : (
							// Flat well — gradient placeholders are off-system.
							<div className="h-full w-full" />
						)}
						{/* Reveal-on-hover made the banner and avatar pickers
						    literally unusable on touch there is no hover to
						    enter, so you could not change either on a phone.
						    Below sm the controls are always visible and the
						    scrim is dropped so the image still reads. */}
						<div className="absolute inset-0 bg-transparent sm:bg-page/40 flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity gap-4">
							<button
								type="button"
								onClick={() => bannerInputRef.current?.click()}
								aria-label="Change banner image"
								className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-pill glass-chip-canvas transition-colors sm:h-10 sm:w-10"
							>
								<Camera className="w-5 h-5" />
							</button>
							{/* The undo chip lands when a new banner is picked. */}
							<AnimatePresence initial={false}>
								{bannerPreview && bannerPreview !== user.banner && (
									<motion.button
										key="undo-banner"
										{...pop}
										type="button"
										onClick={() => {
											setBannerFile(null);
											setBannerPreview(user.banner || "");
										}}
										aria-label="Undo banner change"
										className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-pill glass-chip-canvas transition-colors sm:h-10 sm:w-10"
									>
										<X className="w-5 h-5" />
									</motion.button>
								)}
							</AnimatePresence>
						</div>
						<input
							type="file"
							ref={bannerInputRef}
							onChange={(e) => handleFileChange(e, "banner")}
							accept="image/*"
							className="hidden"
						/>
					</div>

					{/* Avatar */}
					<div className="relative mb-5 flex justify-center px-4">
						<div className="group relative -mt-[44px] h-[88px] w-[88px] overflow-hidden rounded-full bg-chip ring-4 ring-surface sm:-mt-[52px] sm:h-[104px] sm:w-[104px]">
							<SafeAvatar src={avatarPreview} className="object-cover" alt="Avatar" />
							<div className="absolute inset-0 bg-page/30 sm:bg-page/40 flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
								<button
									type="button"
									onClick={() => avatarInputRef.current?.click()}
									aria-label="Change profile photo"
									className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-pill glass-chip-canvas transition-colors"
								>
									<Camera className="h-[18px] w-[18px]" />
								</button>
							</div>
						</div>
						<input
							type="file"
							ref={avatarInputRef}
							onChange={(e) => handleFileChange(e, "avatar")}
							accept="image/*"
							className="hidden"
						/>
					</div>

					{/* Form Fields */}
					<div className="flex flex-col gap-4 px-4 pb-8">
						<div className="grid gap-3 sm:grid-cols-2">
							<Field label="First name">
								<input
									type="text"
									name="firstName"
									value={formData.firstName}
									onChange={handleInputChange}
									maxLength={MAX_NAME}
									className={INPUT}
									placeholder="First name"
								/>
							</Field>
							<Field label="Last name">
								<input
									type="text"
									name="lastName"
									value={formData.lastName}
									onChange={handleInputChange}
									maxLength={MAX_NAME}
									className={INPUT}
									placeholder="Last name"
								/>
							</Field>
						</div>

						<Field
							label="Bio"
							counter={`${formData.bio.length}/${MAX_BIO}`}
							counterWarn={formData.bio.length > MAX_BIO - 20}
						>
							<textarea
								name="bio"
								value={formData.bio}
								onChange={handleInputChange}
								maxLength={MAX_BIO}
								rows={3}
								className={`${INPUT} resize-none`}
								placeholder="Say what you're about"
							/>
						</Field>

						<Field label="Location">
							<div className="flex items-center gap-2 rounded-xl border border-[var(--cx-field-border)] bg-[var(--cx-field)] px-4 transition-[border-color,box-shadow] focus-within:border-[var(--cx-focus-border)] focus-within:shadow-[var(--cx-focus-halo)]">
								<MapPin className="h-[18px] w-[18px] shrink-0 text-muted" />
								<input
									type="text"
									name="location"
									value={formData.location}
									onChange={handleInputChange}
									maxLength={MAX_LOCATION}
									className="w-full bg-transparent py-3 font-sans text-[calc(15px*var(--ws-fs))] text-primary outline-none placeholder:text-subtle"
									placeholder="Where you're based"
								/>
							</div>
						</Field>

						<Field label="Website">
							<div className="flex items-center gap-2 rounded-xl border border-[var(--cx-field-border)] bg-[var(--cx-field)] px-4 transition-[border-color,box-shadow] focus-within:border-[var(--cx-focus-border)] focus-within:shadow-[var(--cx-focus-halo)]">
								<LinkIcon className="h-[18px] w-[18px] shrink-0 text-muted" />
								<input
									type="text"
									name="website"
									value={formData.website}
									onChange={handleInputChange}
									maxLength={MAX_WEBSITE}
									className="w-full bg-transparent py-3 font-sans text-[calc(15px*var(--ws-fs))] text-primary outline-none placeholder:text-subtle"
									placeholder="yoursite.com"
								/>
							</div>
						</Field>

						{/* Topics — the thing "Edit topics" always promised.
						    Collapsed by default: a hundred category chips
						    inlined under four text fields made the whole
						    sheet read as one undifferentiated pile. */}
						<div>
							<button
								type="button"
								onClick={() => setTopicsOpen((v) => !v)}
								aria-expanded={topicsOpen}
								className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-primary/5 px-4 py-3.5 text-left ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10"
							>
								<span className="min-w-0">
									<span className={EYEBROW}>Topics</span>
									<span className="mt-1 block truncate font-sans text-[calc(15px*var(--ws-fs))] text-primary">
										{topicSummary}
									</span>
								</span>
								<span className="flex shrink-0 items-center gap-2">
									<span
										className={clsx(
											"font-sans text-[calc(13px*var(--ws-fs))] tabular-nums",
											interests.length >= MAX_INTERESTS
												? "text-primary"
												: "text-subtle",
										)}
									>
										{interests.length}/{MAX_INTERESTS}
									</span>
									<CaretDown
										size={14}
										weight="bold"
										className={clsx(
											"transition-transform",
											topicsOpen && "rotate-180",
										)}
									/>
								</span>
							</button>

							{/* Opens with height, to match the caret that already
							    turns. The side padding keeps focus rings clear of
							    the clip. */}
							<AnimatePresence initial={false}>
								{topicsOpen && (
									<motion.div
										key="topics"
										{...collapse}
										className="-mx-1 overflow-hidden px-1"
									>
										<div className="mt-2.5">
											<InterestPicker
												selected={interests}
												onToggle={(id) =>
													setInterests((prev) =>
														prev.includes(id)
															? prev.filter((x) => x !== id)
															: prev.length >= MAX_INTERESTS
																? prev
																: [...prev, id],
													)
												}
											/>
										</div>
									</motion.div>
								)}
							</AnimatePresence>
						</div>
					</div>
				</div>
			</OverlayPanel>

			{/* Studio sheet portalled later in <body>, so it stacks above this
			    modal at the same z-modal tier. */}
			{cropTarget && (
				<MediaEditor
					file={cropTarget.file}
					lockAspect={cropTarget.kind === "avatar" ? 1 : 3}
					round={cropTarget.kind === "avatar"}
					title={
						cropTarget.kind === "avatar" ? "Crop profile photo" : "Crop banner"
					}
					onClose={() => setCropTarget(null)}
					onSave={({ file }) => handleCropSave(file)}
					onDecodeError={(file) => {
						if (cropTarget) applyPickedFile(cropTarget.kind, file);
					}}
				/>
			)}
		</ConfirmModalPortal>
	);
}
