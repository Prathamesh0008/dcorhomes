import schema from './curtains/supplier-catalogue.schema.json';
import { catalogueCategories } from '@/data/catalogue';
import type { FabricCategory } from './curtains/categories';
import { draftImageName, mapFabricImagePaths } from './fabric-images';

export type FabricData = Record<string, unknown>;
type Rule = { type?: string | string[]; enum?: string[]; items?: Rule; properties?: Record<string, Rule>; required?: string[] };
export type SheetCell = string | number | boolean | null | { formula: true };
export type FabricSheet = { headers: string[]; rows: { row: number; cells: SheetCell[] }[]; preserveText?: boolean };
export type ImportEntry = { row: number; token: string; payload: FabricData; revision?: number };
export type ImportCheck = { row: number; revision: number; duplicate?: 'draft' | 'published'; errors: string[]; categoryError?: string; category?: Pick<FabricCategory, 'id' | 'name'> };
export type ImportResult = { row: number; id: string; status: 'imported' | 'updated' | 'skipped' | 'failed'; message: string };
export const fabricBatchSize = 15;
export const fabricRecordBytes = 64000;
export const fabricImportDefaults = { maxBytes: 4_000_000, rows: 250 };
export const fabricIdPattern = /^[a-z0-9][a-z0-9-]{1,59}$/;

export function newFabricData(): FabricData {
  return { id: '', slug: '', name: '', category: '', categoryId: 'unclassified', description: '', source: 'supplier',
    active: true, usage: ['main'], compatibleHeadingStyles: [], images: [], colors: [] };
}

const fields = schema.items.properties as Record<string, Rule>;
const shadeFields = fields.colors.items!.properties!;
const aliases: Record<string, string[]> = {
  id: ['Fabric ID', 'Product ID', 'Item ID', 'Fabric Code'], name: ['Fabric Name', 'Product Name', 'Title'],
  category: ['Category Name', 'Material Category'], categoryId: ['Material Category ID'],
  composition: ['Material', 'Fibre', 'Fiber', 'Material Composition'], images: ['Image', 'Image URL', 'Image URLs', 'Image References', 'Image Paths', 'Photo', 'Photos'],
  colors: ['Colours', 'Colours JSON', 'Shades', 'Shade JSON'], description: ['Fabric Description', 'Details'],
  source: ['Fabric Source', 'Record Source'], sku: ['Fabric SKU', 'Product SKU'],
  patternRepeatCm: ['Pattern Repeat'], 'patternRepeatCm.horizontal': ['Horizontal Repeat', 'Pattern Repeat Width'],
  'patternRepeatCm.vertical': ['Vertical Repeat', 'Pattern Repeat Height'],
  'colors.name': ['Color', 'Colour', 'Shade', 'Shade Name', 'Colour Name', 'Color Name'],
  'colors.id': ['Shade ID', 'Colour ID', 'Color ID'], 'colors.colorCode': ['Color Code', 'Colour Code', 'Shade Code'],
  'colors.hexPreview': ['Hex', 'Hex Color', 'Hex Colour', 'Colour Hex', 'Color Hex'],
  'colors.family': ['Colour Family', 'Color Family', 'Shade Family'], 'colors.variantSku': ['Shade SKU', 'Colour SKU', 'Color SKU'],
};
const normalize = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const label = (key: string) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b(id|sku)\b/gi, key => key.toUpperCase()).replace(/^./, letter => letter.toUpperCase());
export const fabricColumns = [
  ...Object.entries(fields).map(([key, rule]) => [key, rule] as const),
  ...Object.entries(fields.patternRepeatCm.properties!).map(([key, rule]) => ['patternRepeatCm.' + key, rule] as const),
  ...Object.entries(shadeFields).map(([key, rule]) => ['colors.' + key, rule] as const),
].map(([key, rule]) => ({
  key, rule,
  label: key === 'id' ? 'Fabric ID' : key === 'name' ? 'Name' : key === 'colors' ? 'Colours JSON' :
    key.startsWith('colors.') ? 'Shade ' + label(key.split('.')[1]) :
    key.startsWith('patternRepeatCm.') ? 'Pattern Repeat ' + label(key.split('.')[1]) + ' (cm)' : label(key),
}));
const byHeader = new Map(fabricColumns.flatMap(column =>
  [column.key, column.label, ...(aliases[column.key] || [])].map(value => [normalize(value), column.key] as const)));

export function detectFabricColumns(headers: string[]) {
  const used = new Set<string>();
  return headers.map(header => {
    const key = byHeader.get(normalize(header));
    if (!key || used.has(key)) return '';
    used.add(key);
    return key;
  });
}

export function fabricSlug(name: string) {
  return name.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}

export const cleanCategoryText = (value: unknown) => typeof value === 'string' ? value.trim().replace(/\s+/gu, ' ') : '';
export const categoryKey = (value: unknown) => cleanCategoryText(value).normalize('NFKC').toLowerCase();

export function matchFabricCategory(payload: FabricData, categories: readonly FabricCategory[] = catalogueCategories) {
  const id = cleanCategoryText(payload.categoryId), name = cleanCategoryText(payload.category);
  const lookup = (value: string) => value ? categories.filter(category => category.active !== false &&
    (categoryKey(category.id) === categoryKey(value) || categoryKey(category.name) === categoryKey(value))) : [];
  const fromId = lookup(id), fromName = lookup(name);
  // Resolve a recognized input even when the other column contains a stale label or ID.
  if (fromId.length > 1 || fromName.length > 1) {
    return { error: 'This category matches more than one entry. Choose a category from the list.' };
  }
  if (fromId[0] && fromName[0] && fromId[0].id !== fromName[0].id) {
    return { error: 'Category ID “' + id + '” and Category “' + name + '” refer to different categories.' };
  }
  const category = fromId[0] || fromName[0];
  if (category) return { category };
  const supplied = [...new Set([id, name].filter(Boolean))].join(' / ').slice(0, 180);
  return { error: supplied ? 'Category “' + supplied + '” was not found. Choose an existing category or create it.' : 'Choose a category. This row has no category ID or name.' };
}

export function assignFabricCategory(payload: FabricData, category: Pick<FabricCategory, 'id' | 'name'>): FabricData {
  return { ...payload, categoryId: category.id, category: category.name };
}

export function resolveFabricCategory(payload: FabricData, categories?: readonly FabricCategory[]) {
  const { category } = matchFabricCategory(payload, categories);
  return category ? assignFabricCategory(payload, category) : payload;
}

function convert(cell: Exclude<SheetCell, null | object>, rule: Rule, preserveText = false): unknown {
  const text = String(cell).trim();
  if (rule.enum) return rule.enum.find(value => normalize(value) === normalize(text)) || text;
  if (rule.type === 'number') {
    return /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(text) && Number.isFinite(Number(text)) ? Number(text) : text;
  }
  if (rule.type === 'boolean' || Array.isArray(rule.type)) {
    if (/^(true|yes|1|available)$/i.test(text)) return true;
    if (/^(false|no|0|unavailable)$/i.test(text)) return false;
    if (Array.isArray(rule.type) && /^(null|unknown)$/i.test(text)) return null;
    return text;
  }
  if (rule.type === 'object' || (rule.type === 'array' && /^\s*\[/.test(text))) {
    try { return JSON.parse(text); } catch { return text; }
  }
  if (rule.type === 'array' && rule.items?.type !== 'object') {
    return text.split(/[\n;,]+/).map(value => value.trim()).filter(Boolean).map(value => convert(value, rule.items || {}));
  }
  return preserveText && rule.type === 'string' ? String(cell) : text;
}

export function approvedImagePath(value: string, origin: string) {
  if (value.startsWith('https://') || value.startsWith('http://')) {
    try {
      const url = new URL(value);
      if (url.origin === origin && !url.search && !url.hash && !url.username && !url.password) return url.pathname;
    } catch { /* Keep the original so validation can point to it. */ }
  }
  return value;
}

export function fabricPreviewImage(value: string | undefined) {
  if (!value) return undefined;
  return draftImageName(value) || (/^\/images\/[a-zA-Z0-9_./-]+\.(jpg|jpeg|png|webp|avif)$/.test(value) &&
    !value.split('/').some(segment => segment === '..' || segment === '.')) ? value : undefined;
}

export function mapFabricRows(sheet: FabricSheet, mapping: string[], origin: string, categories?: readonly FabricCategory[]) {
  const fieldsByKey = new Map(fabricColumns.map(column => [column.key, column]));
  const mappedRows = sheet.rows.map(source => {
    const payload = newFabricData(), errors: string[] = [], shade: FabricData = {}, repeat: FabricData = {};
    delete payload.categoryId;
    if (sheet.preserveText) delete payload.active;
    source.cells.forEach((cell, index) => {
      const key = mapping[index], column = fieldsByKey.get(key);
      if (!column || cell == null || cell === '') return;
      if (typeof cell === 'object') { errors.push(column.label + ' contains a formula. Enter its value as plain data.'); return; }
      const value = convert(cell, column.rule, sheet.preserveText);
      if (key.startsWith('colors.')) shade[key.split('.')[1]] = value;
      else if (key.startsWith('patternRepeatCm.')) repeat[key.split('.')[1]] = value;
      else payload[key] = value;
    });
    if (Object.keys(shade).length) {
      if (Array.isArray(payload.colors) && !payload.colors.length) payload.colors = [{ available: null, ...shade }];
      else errors.push('Use either Colours JSON or the individual Shade columns.');
    }
    if (Object.keys(repeat).length) payload.patternRepeatCm = { horizontal: 0, vertical: 0, ...repeat };
    if (payload.publishedAt && /^\d{4}-\d{2}-\d{2}$/.test(String(payload.publishedAt))) payload.publishedAt += 'T00:00:00.000Z';
    return { row: source.row, payload: mapFabricImagePaths(resolveFabricCategory(payload, categories), path => approvedImagePath(path, origin)) as FabricData, errors };
  });
  return mappedRows.map(row => {
    const data = row.payload;
    if (!data.id && typeof data.name === 'string') {
      const base = fabricSlug(data.name);
      // The same name must produce the same ID on re-import, so the existing duplicate checks can run.
      if (base.length >= 2) data.id = base;
    }
    if (!data.slug) data.slug = data.id;
    return row;
  });
}
