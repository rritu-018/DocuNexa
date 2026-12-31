import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Sign-in and workspace pages are not blocked here: a crawler has to open them
// to see their noindex tag.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
