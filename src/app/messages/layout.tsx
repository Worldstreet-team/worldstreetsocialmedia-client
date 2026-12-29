import { LeftSidebar } from "@/components/layout/LeftSidebar";
import { MobileNavigation } from "@/components/layout/MobileNavigation";
import { RouteTransitionMain } from "@/components/layout/useRouteTransition";
import { MessagesFeatureTour } from "@/components/messages/MessagesFeatureTour";

/**
 * Messages sits in the same centred desktop block as every other page, so
 * the sidebar never jumps between Home and Messages: 1316px, the
 * prototype's 276 + 660 + 380 (owner 2026-12-03, round 3, TYPE-SPEC). There is no Web Top
 * Bar (owner 2026-12-03, prototype port, Round 2): the inbox and thread
 * start at the top of the viewport and take its full height, and the
 * sidebar carries Notifications and the account row on every route.
 */
export default function MessagesLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<div className="mx-auto flex min-h-dvh w-full max-w-[1316px]">
			<LeftSidebar />
			{/* The phone drawer alone (owner 2026-12-05): the inbox draws its
			    own phone bar, whose avatar opens it. */}
			<MobileNavigation bar={false} />
			<div className="flex min-h-dvh min-w-0 flex-1 flex-col">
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
