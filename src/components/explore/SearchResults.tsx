"use client";

import type { ProfileBadge } from "@/components/ui/UserBadges";

import Link from "next/link";
import { motion } from "framer-motion";
import { Search } from "@/components/ui/icons";
import { PostCard, type PostProps } from "@/components/feed/PostCard";
import { ImpressionSensor } from "@/components/feed/ImpressionSensor";
import { PostSkeleton } from "@/components/feed/PostSkeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { SafeAvatar } from "@/components/ui/SafeAvatar";
import { UserBadges } from "@/components/ui/UserBadges";
import { CATEGORIES } from "@/data/categories";
import { useT } from "@/i18n/client";
import { press } from "@/lib/motion-presets";

export interface UserResult {
  userId: string;
  username: string;
  firstName: string;
  lastName: string;
  avatar: string;
  isVerified: boolean;
  isFollowing: boolean;
  badges?: ProfileBadge[];
}

export type SearchTab = "top" | "users" | "posts";

function UserRow({ user }: { user: UserResult }) {
  return (
    <Link
      href={`/profile/${user.username}`}
      // A list row: 16px sides, 44px face (prototype list rows), md and up;
      // phones keep the Figma rounded 48px row (mobile first, owner 2026-12-04).
      className="mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-primary/5 md:mx-0 md:rounded-none md:px-4 md:py-3 md:hover:bg-primary/[0.02]"
    >
      <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-pill bg-raised md:h-11 md:w-11">
        <SafeAvatar src={user.avatar} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-1">
          <span className="truncate font-sans text-[calc(15px*var(--ws-fs))] font-semibold text-primary hover:underline">
            {`${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.username}
          </span>
          {/* Not gated on isVerified: UserBadges already returns null when
              a person has neither a tick nor an earned mark, and the gate
              meant an account with a W and no tick rendered nothing. */}
          <span className="shrink-0">
            <UserBadges
              isVerified={user.isVerified}
              verification={(user as any).verification}
              badges={user.badges}
              size={14}
            />
          </span>
        </span>
        <span className="truncate font-sans text-[calc(14px*var(--ws-fs))] text-muted md:text-[calc(13px*var(--ws-fs))]">
          @{user.username}
        </span>
      </span>
    </Link>
  );
}

function UserRowSkeleton() {
  return (
    <div className="mx-2 flex items-center gap-3 px-2 py-2.5 md:mx-0 md:px-4 md:py-3">
      <div className="skeleton h-12 w-12 shrink-0 rounded-pill md:h-11 md:w-11" />
      <div className="flex-1">
        <div className="skeleton mb-1.5 h-3.5 w-32 rounded-sm" />
        <div className="skeleton h-3 w-24 rounded-sm" />
      </div>
    </div>
  );
}

/**
 * Search replaces the whole discovery stack rather than interleaving with it.
 *
 * Topic hits are matched locally against the taxonomy, so they cost nothing
 * and appear before either network result lands.
 */
export function SearchResults({
  query,
  tab,
  users,
  usersLoading,
  posts,
  postsLoading,
  onPickTopic,
}: {
  query: string;
  tab: SearchTab;
  users: UserResult[];
  usersLoading: boolean;
  posts: PostProps[];
  postsLoading: boolean;
  onPickTopic: (label: string) => void;
}) {
  const t = useT();
  const q = query.trim().toLowerCase();

  const topicHits = CATEGORIES.filter(
    (c) => c.label.toLowerCase().includes(q) || c.keywords.some((k) => k.includes(q)),
  ).slice(0, 6);

  const topics = topicHits.length > 0 && (
    <div className="flex flex-wrap gap-2 px-4 py-3 md:pb-3.5 md:pt-3.5">
      {/* Press only. These re-filter on every keystroke, so an entrance
          here would replay while the person is still typing. */}
      {topicHits.map((c) => (
        <motion.button
          key={c.id}
          type="button"
          onClick={() => onPickTopic(c.label)}
          {...press}
          // The prototype's .chip: 36px, 0 15px, 14px 500, surface + hairline
          // (md and up; phones keep the Figma 40px wash chip).
          className="flex h-10 cursor-pointer items-center rounded-pill bg-primary/5 px-4 font-sans text-[calc(14px*var(--ws-fs))] font-medium text-primary/85 ring-1 ring-inset ring-hairline transition-colors hover:bg-primary/10 hover:text-primary md:h-9 md:border md:border-hairline md:bg-surface md:px-[15px] md:text-primary/80 md:ring-0 md:hover:border-primary/20 md:hover:bg-surface"
        >
          {c.label}
        </motion.button>
      ))}
    </div>
  );

  const userList = usersLoading
    ? [0, 1, 2].map((i) => <UserRowSkeleton key={i} />)
    : users.map((u) => <UserRow key={u.userId} user={u} />);

  const postList = postsLoading
    ? [0, 1, 2].map((i) => <PostSkeleton key={i} />)
    : posts.map((post, i) => (
        <ImpressionSensor key={post.id} meta={{ post: post.id, author: post.author?.id ?? "", surface: "search", position: i }}>
          <PostCard post={post} />
        </ImpressionSensor>
      ));

  if (tab === "users") {
    return (
      <div className="flex flex-col">
        {!usersLoading && users.length === 0 ? (
          <EmptyState
            icon={Search}
            title={`No people match "${query.trim()}"`}
            caption="Check the spelling, or try a name or username."
          />
        ) : (
          userList
        )}
      </div>
    );
  }

  if (tab === "posts") {
    return (
      <div className="flex flex-col">
        {topics}
        {!postsLoading && posts.length === 0 ? (
          <EmptyState
            icon={Search}
            title={`No posts match "${query.trim()}"`}
            caption="Try a different word, a $cashtag or a topic."
          />
        ) : (
          postList
        )}
      </div>
    );
  }

  // Top: topics, then the first three people, then every post.
  const topPeople = usersLoading ? userList : users.slice(0, 3).map((u) => (
    <UserRow key={u.userId} user={u} />
  ));
  const nothing =
    !usersLoading && !postsLoading && users.length === 0 && posts.length === 0 && topicHits.length === 0;

  return (
    <div className="flex flex-col">
      {topics}
      {nothing ? (
        <EmptyState
          icon={Search}
          title={`Nothing matches "${query.trim()}"`}
          caption="Check the spelling, or try a name, a $cashtag or a topic."
        />
      ) : (
        <>
          {(usersLoading || users.length > 0) && (
            <>
              <h2 className="px-4 pb-2 pt-5 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-primary md:mx-4 md:mb-1.5 md:mt-2.5 md:px-0 md:pb-0 md:pt-0 md:font-sans md:text-[calc(12px*var(--ws-fs))] md:font-bold md:text-muted">
                {t("explore.tab.users")}
              </h2>
              {topPeople}
            </>
          )}
          {(postsLoading || posts.length > 0) && (
            <>
              <h2 className="px-4 pb-2 pt-5 font-sans text-[calc(13px*var(--ws-fs))] font-semibold text-primary md:mx-4 md:mb-1.5 md:mt-[18px] md:px-0 md:pb-0 md:pt-0 md:font-sans md:text-[calc(12px*var(--ws-fs))] md:font-bold md:text-muted">
                {t("explore.tab.posts")}
              </h2>
              {postList}
            </>
          )}
        </>
      )}
    </div>
  );
}
