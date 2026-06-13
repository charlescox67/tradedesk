import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/utils";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Keep crawlers out of the app shell and customer capability links.
      disallow: ["/api/", "/dashboard", "/jobs", "/customers", "/messages",
        "/estimates", "/invoices", "/lead-sources", "/maintenance",
        "/automations", "/settings", "/e/", "/i/", "/r/"],
    },
    sitemap: `${appUrl()}/sitemap.xml`,
  };
}
