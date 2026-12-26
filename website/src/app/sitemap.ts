import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/developers", "/products", "/compare", "/faq", "/pricing", "/solutions"].map((path) => ({
    url: `https://baseconsole.dev${path}`,
  }));
}
