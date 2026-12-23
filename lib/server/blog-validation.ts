import 'server-only';
import { blogImagePrefix, blogSlug, type Blog, type BlogBlock } from '@/lib/blog';
import { HttpError } from './http';
import { originals } from './blog-originals';

export const imageIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function invalid(message: string): never { throw new HttpError(400, message); }

function field(value: unknown, name: string, limit: number, required = true) {
  if (typeof value !== 'string' || (required && !value.trim()) || value.length > limit || value.includes('\0'))
    invalid('Check ' + name + ' (maximum ' + limit + ' characters).');
  return value.trim();
}

export function blogIdentity(input: Record<string, unknown>) {
  const id = field(input.id, 'blog ID', 150, false);
  const revision = input.revision;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) invalid('Invalid revision.');
  const original = originals.find(b => b.id === id);
  if (!original && (id ? !imageIdPattern.test(id) || !revision : revision !== 0)) invalid('Invalid blog ID.');
  return { id, revision, original };
}

export function validateBlog(input: Record<string, unknown>): Blog {
  const { id, revision, original } = blogIdentity(input);
  const status = input.status;
  if (status !== 'published' && status !== 'draft') invalid('Choose Draft or Published.');
  const publish = status === 'published';
  const slug = field(input.slug, 'URL slug', 100);
  if (original ? slug !== original.slug : slug !== blogSlug(slug) || originals.some(b => b.slug.toLowerCase() === slug))
    invalid('Choose a unique slug using lowercase letters, numbers and hyphens.');
  function image(value: unknown) {
    const src = field(value, 'image', 150);
    if (!src.startsWith(blogImagePrefix) || !imageIdPattern.test(src.slice(blogImagePrefix.length)))
      invalid('Select an uploaded image.');
    return src;
  }
  if (!Array.isArray(input.blocks) || input.blocks.length > 200) invalid('Use up to 200 content blocks.');
  let included = false;
  const blocks = input.blocks.map((block): BlogBlock => {
    if (!block || typeof block !== 'object') invalid('Invalid content block.');
    const type = block.type;
    if (type === 'original' && original && !included) {
      included = true;
      return { type };
    }
    if (type === 'image') return { type, src: image(block.src), alt: field(block.alt, 'image description', 250, publish) };
    if (type !== 'heading' && type !== 'paragraph' && type !== 'list') invalid('Unsupported content block.');
    return { type, text: field(block.text, type, type === 'heading' ? 240 : 15000, publish) };
  });
  if (publish && !blocks.length) invalid('Add article content before publishing.');
  const cover = input.cover === original?.cover && original ? original.cover :
    !publish && input.cover === '' ? '' : image(input.cover);
  return {
    id, revision, slug, status, blocks, cover,
    title: field(input.title, 'blog title', 200),
    category: field(input.category, 'category', 80, publish),
    description: field(input.description, 'short description', 600, publish),
    author: field(input.author, 'author', 100, publish),
    seoTitle: field(input.seoTitle, 'SEO title', 200, false),
    metaDescription: field(input.metaDescription, 'meta description', 400, false),
  };
}
