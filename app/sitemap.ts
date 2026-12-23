import type { MetadataRoute } from "next";
import { canonicalUrl, indexingAllowed } from "@/lib/seo";
import { seoInventory } from '@/lib/server/seo-inventory';
import { blogPath } from '@/lib/blog';
import { originals } from '@/lib/server/blog-originals';
import { publishedBlogs } from '@/lib/server/blogs';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!indexingAllowed()) return [];
  const inventory = await seoInventory();
  const fixed = new Set(originals.map(blogPath));
  const urls = inventory.filter(item => !fixed.has(item.path));
  for (const post of await publishedBlogs()) {
    urls.push({ path: blogPath(post), lastModified: post.updatedAt || post.publishedAt });
  }
  return urls.map(item => ({ url: canonicalUrl(item.path), ...(item.lastModified ? {lastModified:item.lastModified} : {}) }));
}
