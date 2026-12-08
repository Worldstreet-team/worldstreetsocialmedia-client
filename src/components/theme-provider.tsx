"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";

export function ThemeProvider({
	children,
	...props
}: React.ComponentProps<typeof NextThemesProvider>) {
	// Joshua Miller's WorldStreet DS switches its tokens on html.dark; next-themes drives data-ws-theme here.
	// Keep the class in step with the attribute (the layout's pre-paint script covers the first frame).
	React.useEffect(() => {
		const html = document.documentElement;
		const sync = () =>
			html.classList.toggle(
				"dark",
				html.getAttribute("data-ws-theme") !== "platform-light",
			);
		sync();
		const observer = new MutationObserver(sync);
		observer.observe(html, {
			attributes: true,
			attributeFilter: ["data-ws-theme"],
		});
		return () => observer.disconnect();
	}, []);

	return <NextThemesProvider {...props}>{children}</NextThemesProvider>;
}
