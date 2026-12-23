import 'server-only';
import seo from '@/data/site/seo.json';
import guides from '@/data/site/guides.json';
import type { Blog } from '@/lib/blog';
import { CURTAIN_TRENDS_SLUG, MODERN_FLATS_SLUG } from './content';

const hotel = seo.pages['/blog/curtain-fabrics-for-hotels-and-resorts-in-India'];
const visualizer = seo.pages['/blog/ai-curtain-visualizers'];

function original(section: string, article: {
  slug: string; title: string; description: string; image: string; seoTitle?: string; publishedAt?: string;
}): Blog {
  return {
    id: section + ':' + article.slug, slug: article.slug, revision: 0,
    title: article.title, description: article.description, cover: article.image,
    category: 'Curtains', author: 'Dcorhome', status: 'published',
    blocks: [{ type: 'original' }], seoTitle: article.seoTitle || article.title,
    metaDescription: article.description, publishedAt: article.publishedAt,
  };
}

// These four cards predate the editor. Their routes and custom layouts stay intact.
export const originals = [
  original('blog', { ...hotel, slug: 'curtain-fabrics-for-hotels-and-resorts-in-India',
    title: 'Curtain Fabric Selection for Hotels and Resorts in India', seoTitle: hotel.title }),
  original('blog', { ...visualizer, slug: 'ai-curtain-visualizers' }),
  ...guides.filter(g => [CURTAIN_TRENDS_SLUG, MODERN_FLATS_SLUG].includes(g.slug))
    .map(g => original('inspiration', g)),
];
