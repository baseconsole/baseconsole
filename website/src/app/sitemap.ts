import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/developers", "/platform", "/products", "/compare", "/faq", "/pricing", "/solutions", "/terms", "/privacy"].map((path) => ({
    url: `https://baseconsole.dev${path}`,
  }));
}
