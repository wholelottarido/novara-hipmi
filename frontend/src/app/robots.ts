import type { MetadataRoute } from "next";

/** The site is not launched: block crawlers until the organizer approves publication. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
