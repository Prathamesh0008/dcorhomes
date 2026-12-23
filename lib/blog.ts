export type BlogBlock =
  | { type: 'paragraph' | 'heading' | 'list'; text: string }
  | { type: 'image'; src: string; alt: string }
  | { type: 'original' };

export type Blog = {
  id: string;
  revision: number;
  title: string;
  slug: string;
  category: string;
  description: string;
  cover: string;
  author: string;
  blocks: BlogBlock[];
  seoTitle: string;
  metaDescription: string;
  status: 'draft' | 'published';
  publishedAt?: string;
  updatedAt?: string;
};

export function blogSlug(title: string) {
  return title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 100).replace(/^-|-$/g, '');
}

export function blogPath(blog: Pick<Blog, 'id' | 'slug'>) {
  return blog.id.startsWith('inspiration:') ? '/inspiration/' + blog.slug : '/blog/' + blog.slug;
}

export const blogImagePrefix = '/api/blog-images/';
export const maxUpload = 4 * 1024 * 1024;
