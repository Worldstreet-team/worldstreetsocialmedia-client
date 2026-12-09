import type { MetadataRoute } from "next";

// Staging and local dev run on a Clerk test key (the same test proxy.ts and layout.tsx use): keep them out of search.
const nonProduction =
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_test_");

export default function robots(): MetadataRoute.Robots {
  if (nonProduction) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: "https://social.worldstreetgold.com/sitemap.xml",
  };
}
