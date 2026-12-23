import 'server-only';
import { cache } from 'react';
import { randomUUID } from 'node:crypto';
import { Binary } from 'mongodb';
import { blogImagePrefix, type Blog } from '@/lib/blog';
import { mongoConfigured, mongoDatabase } from './mongodb';
import { HttpError } from './http';
import { logDatabaseFailure } from './database-diagnostics';
import { originals } from './blog-originals';
import { blogIdentity, imageIdPattern, validateBlog } from './blog-validation';

type Stored = { _id: string; slug: string; revision: number; post: Blog | null; imageIds: string[]; images: Record<string, Binary>; editor: string };
type Pending = { _id: string; owner: string; expiresAt: Date; bytes: Binary };
const posts = async () => (await mongoDatabase()).collection<Stored>('blogs');
const uploads = async () => (await mongoDatabase()).collection<Pending>('blog_uploads');
let indexes: Promise<unknown> | undefined;
async function prepare() {
  indexes ??= Promise.all([
    posts().then(c => c.createIndexes([
      { key: { slug: 1 }, unique: true },
      { key: { imageIds: 1 }, unique: true, partialFilterExpression: { 'imageIds.0': { $exists: true } } },
    ])),
    uploads().then(c => c.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })),
  ]).catch(error => { indexes = undefined; throw error; });
  await indexes;
}

export async function stageImage(owner: string, bytes: Buffer) {
  await prepare();
  const id = randomUUID();
  await (await uploads()).insertOne({ _id: id, owner, bytes: new Binary(bytes), expiresAt: new Date(Date.now() + 86400000) });
  return blogImagePrefix + id;
}

export async function blogImage(id: string, admin?: string) {
  if (!imageIdPattern.test(id)) return null;
  const key = 'images.' + id;
  const doc = await (await posts()).findOne({
    imageIds: id, 'imageIds.0': { $exists: true }, ...(admin ? {} : { 'post.status': 'published' }),
  }, { projection: { [key]: 1 } });
  const image = doc?.images[id];
  if (image || !admin) return image;
  return (await (await uploads()).findOne({ _id: id, owner: admin, expiresAt: { $gt: new Date() } }))?.bytes;
}

// Store the article and all its rendered images atomically. Replacing or deleting a
// post also removes old image bytes without relying on a separate cleanup job.
export async function writeBlog(input: Record<string, unknown>, editor: string, remove: boolean) {
  const { id, revision, original } = blogIdentity(input);
  const post = remove ? null : validateBlog(input);
  if (!id && remove) throw new HttpError(400, 'Select a blog to delete.');
  await prepare();
  const collection = await posts();
  const conflict = () => new HttpError(409, 'This article changed. Reload the list and try again.');
  const previous = revision ? await collection.findOne({ _id: id, revision }) : null;
  if (revision && !previous?.post) throw conflict();
  if (remove && !original) {
    if (!(await collection.deleteOne({ _id: id, revision })).deletedCount) throw conflict();
    return;
  }
  const saved: Stored = {
    _id: id || randomUUID(), revision: revision + 1, slug: post?.slug || original!.slug,
    post, editor, imageIds: [], images: {},
  };
  const staged: string[] = [];
  if (post) {
    const now = new Date().toISOString();
    post.id = saved._id;
    post.revision = saved.revision;
    post.updatedAt = now;
    post.publishedAt = previous?.post?.publishedAt || original?.publishedAt || (post.status === 'published' ? now : undefined);
    const sources = [post.cover, ...post.blocks.flatMap(b => b.type === 'image' ? [b.src] : [])];
    const ids = [...new Set(sources.filter(s => s.startsWith(blogImagePrefix)).map(s => s.slice(blogImagePrefix.length)))];
    if (ids.length > 32) throw new HttpError(400, 'Use up to 32 images per article.');
    saved.imageIds = ids;
    let size = 0;
    for (const key of ids) {
      const existing = previous?.images[key];
      const image = existing || (await (await uploads()).findOne({ _id: key, owner: editor, expiresAt: { $gt: new Date() } }))?.bytes;
      if (!image) throw new HttpError(400, 'Image unavailable. Upload it again.');
      if (!existing) staged.push(key);
      size += image.length();
      if (size > 12 * 1024 * 1024) throw new HttpError(413, 'Combined optimized images must be under 12 MB.');
      saved.images[key] = image;
    }
  }
  try {
    if (!revision) await collection.insertOne(saved);
    else if (!(await collection.replaceOne({ _id: id, revision }, saved)).matchedCount) throw conflict();
  } catch (error) {
    if ((error as {code?: number})?.code === 11000) throw new HttpError(409, 'This slug is already in use. Refresh the list or choose another.');
    throw error;
  }
  // Pending copies also have a TTL if this best-effort cleanup fails.
  if (staged.length) await (await uploads()).deleteMany({ _id: { $in: staged }, owner: editor }).catch(() => {});
  return post;
}

function merge(rows: Pick<Stored, '_id' | 'post'>[]) {
  const overrides = new Map(rows.map(row => [row._id, row.post]));
  const existing = originals.flatMap(b => overrides.has(b.id) ? overrides.get(b.id) || [] : [b]);
  return [...rows.flatMap(r => r.post && !originals.some(b => b.id === r._id) ? [r.post] : []), ...existing];
}

export async function adminBlogs() {
  const collection = await posts();
  return merge(await collection.find({}, { projection: { post: 1 } }).sort({ 'post.updatedAt': -1 }).toArray());
}

// Only a hidden ID, never a draft's contents, participates in the public merge.
export const publishedBlogs = cache(async () => {
  if (!mongoConfigured()) return originals;
  try {
    const collection = await posts();
    const rows = await collection.aggregate<Pick<Stored, '_id' | 'post'>>([
      { $match: { $or: [{ 'post.status': 'published' }, { _id: { $in: originals.map(b => b.id) } }] } },
      { $project: { post: { $cond: [
        { $eq: ['$post.status', 'published'] },
        // Only the bundled guides display their bodies inline on listing pages.
        { $cond: [{ $in: ['$_id', originals.map(b => b.id)] }, '$post', { $mergeObjects: ['$post', { blocks: [] }] }] },
        null,
      ] } } },
      { $sort: { 'post.publishedAt': -1 } },
    ], { maxTimeMS: 3000 }).toArray();
    return merge(rows);
  } catch (error) {
    // A configured store may contain unpublish/delete overrides for bundled guides.
    logDatabaseFailure('published_blogs', error);
    return [];
  }
});

export const publishedBlog = cache(async (slug: string) => {
  const original = originals.find(post => post.slug === slug);
  if (!mongoConfigured()) return original;
  try {
    const collection = await posts();
    const row = await collection.findOne({ slug }, { projection: { post: 1 }, maxTimeMS: 3000 });
    if (!row) return original;
    return row.post?.status === 'published' ? row.post : undefined;
  } catch (error) {
    logDatabaseFailure('published_blog', error);
    return undefined;
  }
});
