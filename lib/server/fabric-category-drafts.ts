import 'server-only';
import { createHash } from 'node:crypto';
import { catalogueCategories } from '@/data/catalogue';
import type { FabricCategory } from '@/lib/curtains/categories';
import { categoryKey, cleanCategoryText, fabricSlug } from '@/lib/fabric-import';
import { validateCategory } from './fabric-records';
import { HttpError } from './http';
import { mongoDatabase } from './mongodb';

const kind = 'fabric-category';
type CategoryDraft = { _id: string; kind: typeof kind; payload: FabricCategory; id: string; name: string; revision: number; updatedAt: Date; updatedBy: string };
async function collection() {
  return (await mongoDatabase()).collection<CategoryDraft>('admin_content_drafts');
}

export async function adminFabricCategories() {
  const saved = await (await collection()).find({ kind }, { projection: { _id: 0, payload: 1 } }).toArray();
  const existing = new Set(catalogueCategories.map(category => category.id));
  return [...catalogueCategories, ...saved.map(row => row.payload).filter(category => !existing.has(category.id))];
}

export async function createFabricCategory(input: Record<string, unknown>, actor: string) {
  if (input.confirm !== true) throw new HttpError(400, 'Confirm creation of the private category first.');
  const name = cleanCategoryText(input.name);
  const key = categoryKey(name);
  const slug = fabricSlug(key);
  const id = slug.length >= 2 ? slug : 'category-' + createHash('sha256').update(key).digest('hex').slice(0, 20);
  const payload = validateCategory({ id, name, description: '' });
  const requested = new Set([key, categoryKey(id)]);
  const matches = (await adminFabricCategories()).filter(category =>
    requested.has(categoryKey(category.name)) || requested.has(categoryKey(category.id)));
  if (matches.length) throw new HttpError(409, 'A category with this name or ID already exists. Choose it from the list.');
  try {
    await (await collection()).insertOne({
      _id: kind + ':' + id, kind, payload, id, name, revision: 1, updatedAt: new Date(), updatedBy: actor,
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new HttpError(409, 'This category already exists. Choose it from the list.');
    throw error;
  }
  return payload;
}
