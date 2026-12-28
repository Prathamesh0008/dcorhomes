import 'server-only';
import { createHash } from 'node:crypto';
import { Binary } from 'mongodb';
import sharp from 'sharp';
import {
  catalogueDescriptionLimit, catalogueImage, catalogueNameLimit, curtainCatalogueImage, legacyDesignFields,
  type CatalogueConfiguration, type CatalogueDesign, type CatalogueFabric, type CurtainCatalogueDesign, type PublishedCurtainSelection,
} from '@/lib/design-catalogue';
import type { DesignSelection } from '@/lib/design-options';
import { catalogueRecords } from '@/data/catalogue';
import { scenes } from '@/lib/manual-visualizer/manifest';
import { resolveLayer, validateDesign } from '@/lib/manual-visualizer/model';
import { visualizerFabric } from '@/lib/manual-visualizer/library';
import { draftImageName } from '@/lib/fabric-images';
import { renderCapability } from '@/lib/manual-visualizer/types';
import { accountSession } from './account-session';
import { failure, HttpError } from './http';
import { logDatabaseFailure } from './database-diagnostics';
import { mongoDatabase } from './mongodb';
import { ensureCurtainDisplayIds, newCurtainDisplayId } from './curtain-display-id';
import type { DraftDocument } from './admin-drafts';
import { savedFabricImage } from './fabric-draft-images';
import { studioRecordsForDesign } from './studio-fabrics';

type Document = Omit<CatalogueDesign, 'createdAt' | 'displayId'> & CatalogueConfiguration & {
  _id: string;
  kind: 'catalogue-design';
  owner: string;
  createdAt: Date;
  updatedAt: Date;
  image: Binary;
  thumbnail: Binary;
  displayId?: string;
  sourceDisplayId?: string;
};

const kind = 'catalogue-design' as const;
const metadata = { _id: 0, owner: 0, kind: 0, updatedAt: 0, image: 0, thumbnail: 0, design: 0, selection: 0 } as const;
let index: Promise<string> | undefined;

async function records() {
  const collection = (await mongoDatabase()).collection<Document>('admin_content_drafts');
  index ??= collection.createIndex({ kind: 1, owner: 1, createdAt: -1, id: 1 }).catch(error => {
    index = undefined;
    throw error;
  });
  await Promise.all([index, ensureCurtainDisplayIds()]);
  return collection;
}

export async function catalogueOwner() {
  const account = await accountSession();
  if (!account) throw new HttpError(401, 'Sign in to access your design catalogue.');
  return account.user.id;
}

export function catalogueFailure(error: unknown) {
  if (error instanceof HttpError) return failure(error);
  logDatabaseFailure('design_catalogue', error);
  return failure(new HttpError(503, 'The design catalogue is temporarily unavailable. Please try again.'));
}

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const ownerFilter = (owner: string) => ({ owner, kind });
function owned(owner: string, id: unknown) {
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) throw new HttpError(404, 'Design not found.');
  return { ...ownerFilter(owner), _id: `${kind}:${owner}:${id}` };
}

function view(row: Omit<CatalogueDesign, 'createdAt' | 'displayId'> & Pick<Document, 'createdAt' | 'displayId' | 'sourceDisplayId'>): CatalogueDesign {
  const { id, name, description, createdAt, revision, room, preview, fabrics, details } = row;
  const displayId = row.sourceDisplayId ?? row.displayId;
  if (!displayId) throw Error('Curtain display ID is missing.');
  return { id, displayId, name, description, createdAt: createdAt.toISOString(), revision, room, preview, fabrics, details };
}

export async function listCatalogue(owner: string) {
  const rows = await (await records()).find(ownerFilter(owner), { projection: metadata }).sort({ createdAt: -1, id: 1 }).toArray();
  return rows.map(view);
}

export async function listManualCurtainDesigns(owner: string) {
  return (await records()).find({
    ...ownerFilter(owner),
    $or: [
      { design: { $type: 'object' } },
      { 'selection.manual': { $type: 'string', $ne: '' } },
    ],
  }, { projection: { _id: 0, id: 1, name: 1 } })
    .sort({ createdAt: -1, id: 1 })
    .toArray();
}

export async function catalogueRecord(owner: string, id: string) {
  const row = await (await records()).findOne(owned(owner, id), { projection: { design: 1, selection: 1 } });
  if (!row) throw new HttpError(404, 'Design not found.');
  return { design: row.design, selection: row.selection };
}

export async function catalogueBytes(owner: string, id: string, thumbnail: boolean) {
  const field = thumbnail ? 'thumbnail' : 'image';
  const row = await (await records()).findOne(owned(owner, id), { projection: { [field]: 1 } });
  if (!row?.[field]) throw new HttpError(404, 'Design preview unavailable.');
  return new Uint8Array(row[field].value());
}

function designText(input: Record<string, unknown>) {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const description = input.description === undefined ? '' : input.description;
  if (name.length < 2 || name.length > catalogueNameLimit) throw new HttpError(400, 'Enter a design name of 2 to 100 characters.');
  if (typeof description !== 'string' || description.length > catalogueDescriptionLimit) throw new HttpError(400, 'Use 420 characters or fewer for the description.');
  return { name, description: description.trim() };
}

function configuration(input: Record<string, unknown>, fabrics = catalogueRecords): CatalogueConfiguration {
  if (input.design !== undefined) {
    try { return { design: validateDesign(input.design, fabrics) }; }
    catch { throw new HttpError(400, 'This design uses unavailable room or fabric settings. Reopen it in Studio and check the selections.'); }
  }
  if (!input.selection || typeof input.selection !== 'object' || Array.isArray(input.selection)) throw new HttpError(400, 'Choose a saved design.');
  const selection: Partial<DesignSelection> = {};
  for (const key of Object.keys(legacyDesignFields) as (keyof DesignSelection)[]) {
    const value = (input.selection as Record<string, unknown>)[key];
    if (typeof value === 'string' && value.trim()) selection[key] = value.trim().slice(0, key === 'manual' ? 4000 : 120);
  }
  return { selection };
}

function documentDetails(config: CatalogueConfiguration, records = catalogueRecords): Pick<CatalogueDesign, 'room' | 'fabrics' | 'preview' | 'details'> {
  if (!config.design) {
    const selection = config.selection;
    const record = catalogueRecords.find(fabric => fabric.id === selection.fabric || fabric.id === selection.configuratorFabric);
    const shade = record?.colors.find(colour => [colour.id, colour.hexPreview, colour.name].includes(selection.color));
    const fabrics = selection.fabric || record ? [{
      label: 'Main curtain', fabric: record?.name || selection.fabric || '',
      shade: shade?.name || selection.color, colour: shade?.hexPreview || selection.color,
      pattern: selection.pattern || record?.pattern,
      image: shade?.swatchImage || shade?.textureImage || record?.images[0],
    }] : [];
    const details = Object.entries(selection)
      .filter(([key]) => !['fabric', 'color', 'pattern', 'roomType', 'manual'].includes(key))
      .map(([key, value]) => ({ label: legacyDesignFields[key as keyof DesignSelection], value }));
    return { room: selection.roomType || 'Saved room', preview: 'visualization', fabrics, details };
  }
  const design = config.design;
  const scene = scenes.find(item => item.id === design.sceneId)!;
  const fabrics: CatalogueFabric[] = [];
  for (const key of ['main', 'sheer'] as const) {
    const layer = design[key];
    const label = key === 'main' ? 'Main curtain' : 'Sheer';
    if (!layer.enabled) {
      fabrics.push({ label, fabric: 'Not included' });
    } else {
      try {
        const { fabric, shadeName, hex, variant, material } = resolveLayer(layer, records);
        fabrics.push({
          label, fabric: fabric.name, shade: shadeName, colour: variant?.hexPreview || hex,
          pattern: fabric.pattern || (material.patternTexture || material.surface === 'patterned' ? material.name : material.library ? 'Plain' : undefined),
          image: material.patternTexture || variant?.swatchImage || variant?.textureImage ||
            (material.published ? variant?.mainImage || fabric.images[0] : undefined) || material.texture || fabric.images[0],
        });
      } catch {
        fabrics.push({ label, fabric: scene.photo ? 'Original room curtain' : 'Fabric selection incomplete' });
      }
    }
  }
  const details = [];
  if (design.measurements) {
    const { width, drop, unit } = design.measurements;
    details.push({ label: 'Measurements', value: `Track ${width} ${unit} · Drop ${drop} ${unit}` });
  }
  if (design.installation) {
    const { heading, sheerHeading, panels, curtainLength, fullness } = design.installation;
    if (design.main.enabled && heading) details.push({ label: 'Main heading', value: heading });
    if (design.sheer.enabled && sheerHeading) details.push({ label: 'Sheer heading', value: sheerHeading });
    details.push({ label: 'Panels', value: panels === 'Pair' ? 'Two panels' : 'One panel' });
    if (curtainLength) details.push({ label: 'Curtain length', value: curtainLength });
    if (fullness) details.push({ label: 'Fullness', value: fullness + '×' });
  }
  if (design.sheer.enabled && design.sheerColorMode) details.push({ label: 'Sheer colour mode', value: design.sheerColorMode === 'auto' ? 'Automatic' : 'Manual' });
  if (design.inspiration) {
    for (const [label, value] of Object.entries(design.inspiration)) {
      if (value.trim()) details.push({ label: `Inspiration · ${label}`, value });
    }
  }
  const preview = renderCapability(scene).mode === 'live-study' ? 'visualization' : 'reference';
  return { room: scene.name, preview, fabrics, details };
}

async function previews(input: unknown) {
  const uploaded = input instanceof Uint8Array;
  if (!uploaded && (typeof input !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(input))) throw new HttpError(400, 'A room preview is required.');
  try {
    const source = sharp(uploaded ? Buffer.from(input) : Buffer.from(input as string, 'base64'), { limitInputPixels: uploaded ? 40_000_000 : 12_000_000, failOn: 'warning' });
    const { format } = await source.metadata();
    if (!format || !['jpeg', 'webp', 'png'].includes(format)) throw Error('Unsupported image');
    const image = await source.rotate().resize(1800, 1800, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#f5f6f2' }).jpeg({ quality: 91 }).toBuffer();
    const thumbnail = await sharp(image).resize(480, 360, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 83 }).toBuffer();
    return { image, thumbnail };
  } catch { throw new HttpError(400, 'The room preview could not be read. Please try again.'); }
}

export async function curtainDraftPreviews(input: unknown) {
  const { image, thumbnail } = await previews(input);
  return { image: new Binary(image), thumbnail: new Binary(thumbnail) };
}

async function curtainDrafts() {
  return (await mongoDatabase()).collection<DraftDocument>('admin_content_drafts');
}

function publishedFilter(displayId: string) {
  if (!/^DCR-CT-\d{4,}$/.test(displayId)) throw new HttpError(404, 'Curtain design not found.');
  return { kind: 'design', displayId, published: true, image: { $exists: true }, thumbnail: { $exists: true } } as const;
}

function eligibleCurtain(payload: unknown) {
  try { validateDesign(payload, catalogueRecords); return true; }
  catch { return false; }
}

async function publishedCurtain(displayId: string, projection?: Record<string, number>) {
  const row = await (await curtainDrafts()).findOne(publishedFilter(displayId), { projection: projection && { ...projection, payload: 1 } });
  if (!row || !eligibleCurtain(row.payload)) throw new HttpError(404, 'Curtain design not found.');
  return row;
}

export async function publicCurtainConfiguration(displayId: string): Promise<PublishedCurtainSelection> {
  const row = await publishedCurtain(displayId, { payload: 1, name: 1 });
  return { displayId, name: row.name, design: row.payload as PublishedCurtainSelection['design'] };
}

export async function curtainDraftImage(displayId: string, thumbnail: boolean, admin = false) {
  if (!/^DCR-CT-\d{4,}$/.test(displayId)) throw new HttpError(404, 'Curtain design not found.');
  const field = thumbnail ? 'thumbnail' : 'image';
  const row = admin
    ? await (await curtainDrafts()).findOne({ kind: 'design', displayId }, { projection: { [field]: 1 } })
    : await publishedCurtain(displayId, { [field]: 1 });
  if (!row?.[field]) throw new HttpError(404, 'Design preview unavailable.');
  return new Uint8Array(row[field].value());
}

export async function publicCurtainGalleryImage(displayId: string, index: number) {
  const row = await publishedCurtain(displayId, { gallery: 1, id: 1 });
  const name = Number.isSafeInteger(index) && index >= 0 ? draftImageName(row.gallery?.[index]) : undefined;
  if (!name) throw new HttpError(404, 'Design preview unavailable.');
  return savedFabricImage(name, 'design:' + row.id);
}

export async function listCurtainDesigns(adminOwner?: string): Promise<CurtainCatalogueDesign[]> {
  const admin = Boolean(adminOwner);
  if (admin) await ensureCurtainDisplayIds();
  const rows = await (await curtainDrafts()).aggregate<DraftDocument & { hasThumbnail: boolean }>([
    { $match: { kind: 'design', ...(admin ? {} : { published: true, image: { $exists: true }, thumbnail: { $exists: true } }) } },
    { $sort: { updatedAt: -1, _id: -1 } },
    { $project: { id: 1, displayId: 1, name: 1, payload: 1, revision: 1, published: 1, gallery: 1, hasThumbnail: { $ne: [{ $type: '$thumbnail' }, 'missing'] } } },
  ]).toArray();
  const designs = rows.flatMap((row): CurtainCatalogueDesign[] => {
    if (!row.displayId || !admin && !eligibleCurtain(row.payload)) return [];
    const design = row.payload as NonNullable<CatalogueConfiguration['design']>;
    const scene = scenes.find(item => item.id === design?.sceneId);
    const details = scene && design.main && design.sheer ? documentDetails({ design }) : { room: scene?.name || 'Saved room', fabrics: [], details: [] };
    const fabricId = design?.main?.enabled && design.main.fabricId ? design.main.fabricId : design?.sheer?.enabled ? design.sheer.fabricId : undefined;
    const category = visualizerFabric(fabricId, catalogueRecords)?.category || design?.inspiration?.style || 'Curtain design';
    const image = row.hasThumbnail
      ? curtainCatalogueImage(row.displayId, true, admin, row.revision)
      : scene?.thumbnail || scene?.base;
    const images = row.gallery?.length ? admin ? row.gallery : row.gallery.map((_, index) =>
      '/api/design-catalogue/published?id=' + encodeURIComponent(row.displayId!) + '&gallery=' + index + '&revision=' + row.revision)
      : row.hasThumbnail ? [curtainCatalogueImage(row.displayId, false, admin, row.revision)] : image ? [image] : [];
    return [{ id: row.id, displayId: row.displayId, name: row.name, room: details.room, fabrics: details.fabrics, details: details.details,
      category, image, images, published: row.published === true }];
  });
  if (!adminOwner) return designs;
  const saved = await listCatalogue(adminOwner);
  const seen = new Set(designs.map(design => design.displayId));
  for (const item of saved) {
    if (seen.has(item.displayId)) continue;
    const category = catalogueRecords.find(record => item.fabrics.some(fabric => fabric.fabric === record.name))?.category || 'Curtain design';
    designs.push({ ...item, category, image: catalogueImage(item.id, true), images: [catalogueImage(item.id)], personal: true, published: false });
  }
  return designs;
}

export async function addCatalogueDesign(owner: string, input: Record<string, unknown>) {
  const collection = await records();
  let fields: ReturnType<typeof designText>;
  let content: CatalogueConfiguration & Pick<Document, 'image' | 'thumbnail' | 'room' | 'preview' | 'fabrics' | 'details'>;
  let id: string;
  let sourceDisplayId: string | undefined;
  if (typeof input.publishedId === 'string') {
    const source = await publishedCurtain(input.publishedId);
    if (!source.image || !source.thumbnail) throw new HttpError(404, 'Design preview unavailable.');
    const config = { design: source.payload as NonNullable<CatalogueConfiguration['design']> };
    fields = { name: source.name, description: '' };
    sourceDisplayId = source.displayId!;
    id = hash(JSON.stringify(['published', sourceDisplayId]));
    content = { ...config, ...documentDetails(config), image: source.image, thumbnail: source.thumbnail };
  } else if (input.copyId !== undefined) {
    fields = designText(input);
    const source = await collection.findOne(owned(owner, input.copyId));
    if (!source) throw new HttpError(404, 'Design not found.');
    if (typeof input.operation !== 'string' || !/^[0-9a-f-]{36}$/.test(input.operation)) throw new HttpError(400, 'Retry duplicating this design.');
    id = hash(JSON.stringify(['copy', source.id, input.operation]));
    const { design, selection, image, thumbnail, room, preview, fabrics, details } = source;
    content = { ...(design ? { design } : { selection: selection! }), image, thumbnail, room, preview, fabrics, details };
  } else {
    fields = designText(input);
    const fabrics = await studioRecordsForDesign(input.design, catalogueRecords);
    const config = configuration(input, fabrics);
    const bytes = await curtainDraftPreviews(input.image);
    id = hash(config.design ? JSON.stringify(config.design) : JSON.stringify([config.selection, hash(Buffer.from(bytes.image.value()).toString('base64'))]));
    content = { ...config, ...documentDetails(config, fabrics), ...bytes };
  }
  const filter = owned(owner, id);
  const existing = await collection.findOne(filter, { projection: metadata });
  if (existing) return { item: view(existing), existing: true };
  const now = new Date();
  const sourceDate = input.copyId === undefined && typeof input.sourceCreated === 'number' &&
    Number.isSafeInteger(input.sourceCreated) && input.sourceCreated > 0 && input.sourceCreated <= now.getTime()
    ? new Date(input.sourceCreated) : now;
  try {
    const identity = sourceDisplayId ? { sourceDisplayId } : { displayId: await newCurtainDisplayId() };
    const row = { ...filter, ...fields, ...content, ...identity, id, revision: 1, createdAt: sourceDate, updatedAt: now };
    await collection.insertOne(row);
    return { item: view(row), existing: false };
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    const row = await collection.findOne(filter, { projection: metadata });
    if (!row) throw new HttpError(409, 'The design changed. Please try again.');
    return { item: view(row), existing: true };
  }
}

export async function changeCatalogueDesign(owner: string, id: string, input: Record<string, unknown>, remove: boolean) {
  if (!Number.isSafeInteger(input.revision) || Number(input.revision) < 1) throw new HttpError(400, 'Reload this design and try again.');
  const collection = await records();
  const identity = owned(owner, id);
  const filter = { ...identity, revision: Number(input.revision) };
  if (remove) {
    const result = await collection.deleteOne(filter);
    if (result.deletedCount) return { success: true };
  } else {
    const row = await collection.findOneAndUpdate(filter, {
      $set: { ...designText(input), updatedAt: new Date() }, $inc: { revision: 1 },
    }, { returnDocument: 'after', projection: metadata });
    if (row) return { item: view(row) };
  }
  if (!await collection.findOne(identity, { projection: { _id: 1 } })) throw new HttpError(404, 'Design not found.');
  throw new HttpError(409, 'This design has changed. Reload the catalogue and try again.');
}
