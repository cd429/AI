import type { MetadataRoute } from "next";
import { brand } from "@/config/brand";
import { DOCS } from "@/content/docs";
import { POSTS } from "@/content/blog";
import { LEGAL } from "@/content/legal";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = brand.url.replace(/\/$/, "");
  const pages = ["", "/product", "/features", "/pricing", "/demo", "/docs", "/integrations", "/security", "/about", "/contact", "/changelog", "/roadmap", "/blog", "/login", "/register"];
  return [
    ...pages.map((p) => ({ url: `${base}${p}`, changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.7 })),
    ...DOCS.map((d) => ({ url: `${base}/docs/${d.slug}`, priority: 0.5 })),
    ...POSTS.map((p) => ({ url: `${base}/blog/${p.slug}`, lastModified: p.date, priority: 0.5 })),
    ...LEGAL.map((l) => ({ url: `${base}/legal/${l.slug}`, priority: 0.2 })),
  ];
}
