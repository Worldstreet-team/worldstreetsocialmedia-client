import type { MetadataRoute } from "next";

// Every page needs a session, so the home page is the one entry.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://social.worldstreetgold.com/",
      changeFrequency: "daily",
      priority: 1,
    },
  ];
}
