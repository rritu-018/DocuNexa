import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** Only the pages meant for search engines. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/product", "/workflow", "/about", "/privacy", "/terms"].map((path) => ({
    url: `${SITE_URL}${path || "/"}`,
  }));
}
