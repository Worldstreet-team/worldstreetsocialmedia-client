import { LeftSidebar } from "@/components/layout/LeftSidebar";
import { WebTopBar } from "@/components/layout/WebTopBar";
import { RouteTransitionMain } from "@/components/layout/useRouteTransition";
import { MessagesFeatureTour } from "@/components/messages/MessagesFeatureTour";

/**
 * Messages sits in the same desktop shell as every other page (owner
 * 2026-12-03, Figma "Web Top Bar ... for every product, beside the
 * sidebar"): the sidebar, then a column of the 64px top bar over the inbox
 * and thread. The top bar is md+ only, so on a phone the chat still owns
 * the whole screen; MessageBox and the loading skeleton take
 * `md:h-[calc(100dvh-4rem)]` to leave room for it. The block is the same
 * centred width as the (main) shell, so the sidebar never jumps between
 * Home and Messages.
 */
export default function MessagesLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<div className="mx-auto flex min-h-dvh w-full max-w-[calc(264px+var(--ws-feed-width)+350px)]">
			<LeftSidebar />
			<div className="flex min-h-dvh min-w-0 flex-1 flex-col">
				<WebTopBar />
				{/* Page transition on arrival from another page (owner
				    2026-12-03, prototype port); moving between chats is a pane
				    change and never animates. */}
				<RouteTransitionMain id="main-content" className="min-h-0 min-w-0 flex-1">
					{children}
				</RouteTransitionMain>
			</div>
			<MessagesFeatureTour />
		</div>
	);
}
