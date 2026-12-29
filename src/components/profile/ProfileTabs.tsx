"use client";

import { SegTabs } from "@/components/ui/PageHeader";
import { useT } from "@/i18n/client";

export type ProfileTab = "posts" | "replies" | "street" | "media" | "likes";

// Media leads (owner ruling 2026-09-03): a profile opens on what the person
// has MADE visually, then the words.
const KEYS: ProfileTab[] = ["media", "posts", "replies", "street", "likes"];

/**
 * The prototype's profile `.seg` (owner 2026-12-03, round 3): a full-width
 * strip of equal 50px tabs with one sliding 3px brand underline and a
 * hairline under it, flush with the column, in place of the pill row.
 */
export function ProfileTabs({
  active,
  onChange,
}: {
  active: ProfileTab;
  onChange: (tab: ProfileTab) => void;
}) {
  const t = useT();
  return (
    <SegTabs
      items={KEYS.map((key) => ({ key, label: t(`profile.tab.${key}`) }))}
      value={active}
      onChange={onChange}
      ariaLabel={t("profile.tabsLabel")}
      // Phones keep the Figma pill row (mobile first, owner 2026-12-04).
      phone={{ wrap: "mt-3 pb-2", size: "lg" }}
    />
  );
}
