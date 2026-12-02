import type { DesignSelection } from './design-options';
import type { VisualizerDesign } from './manual-visualizer/model';

export const catalogueNameLimit = 100;
export const catalogueDescriptionLimit = 420;
export const studioConfigurationKey = 'dcorhome-visualizer-v1';
export const catalogueChanged = 'dcorhome-catalogue-changed';
export const curtainCatalogueChanged = 'dcorhome-curtain-catalogue-changed';

export function notifyCurtainCatalogueChanged() {
  window.dispatchEvent(new Event(curtainCatalogueChanged));
  try { localStorage.setItem(curtainCatalogueChanged, crypto.randomUUID()); } catch { /* The catalogue refreshes on navigation and focus. */ }
}

export const legacyDesignFields = {
  fabric: 'Fabric', color: 'Colour', pattern: 'Pattern', roomType: 'Room', style: 'Style',
  heading: 'Heading', curtainLength: 'Curtain length', fullness: 'Fullness', layers: 'Layers',
  sheerColor: 'Sheer colour', sheerFabric: 'Sheer fabric', sheerHeading: 'Sheer heading',
  windowArea: 'Window area', configuratorFabric: 'Selected fabric', configuratorStyle: 'Selected style',
  mainEnabled: 'Main curtain enabled', sheerEnabled: 'Sheer enabled', manual: 'Manual configuration',
  inspirationPattern: 'Pattern inspiration',
} satisfies Record<keyof DesignSelection, string>;

export type CatalogueFabric = {
  label: string;
  fabric: string;
  shade?: string;
  colour?: string;
  pattern?: string;
  image?: string;
};

export type CatalogueDesign = {
  id: string;
  displayId: string;
  name: string;
  description: string;
  createdAt: string;
  revision: number;
  room: string;
  preview: 'visualization' | 'reference';
  fabrics: CatalogueFabric[];
  details: { label: string; value: string }[];
};

export type CurtainCatalogueDesign = Pick<CatalogueDesign, 'id' | 'displayId' | 'name' | 'room' | 'fabrics' | 'details'> & {
  category: string;
  image?: string;
  images?: string[];
  personal?: boolean;
  published: boolean;
};

export type PublishedCurtainSelection = Pick<CurtainCatalogueDesign, 'displayId' | 'name'> & { design: VisualizerDesign };

export type CatalogueConfiguration =
  | { design: VisualizerDesign; selection?: never }
  | { design?: never; selection: Partial<DesignSelection> };

export class CatalogueRequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function catalogueRequest<T>(path = '', options?: RequestInit): Promise<T> {
  const response = await fetch('/api/design-catalogue' + path, { cache: 'no-store', ...options });
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new CatalogueRequestError(data?.error || 'The design catalogue is temporarily unavailable. Please try again.', response.status);
  }
  return data;
}

export function catalogueMutation<T>(method: string, body: unknown, path = '') {
  return catalogueRequest<T>(path, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

export function catalogueImage(id: string, thumbnail = false) {
  return '/api/design-catalogue/' + encodeURIComponent(id) + '/image' + (thumbnail ? '?thumbnail=1' : '');
}

export function curtainCatalogueImage(id: string, thumbnail = false, admin = false, revision?: number) {
  const encoded = encodeURIComponent(id);
  const image = admin ? '/api/admin/drafts?kind=design&image=' + encoded + (thumbnail ? '' : '&full=1')
    : '/api/design-catalogue/published?id=' + encoded + '&image=' + (thumbnail ? 'thumbnail' : 'full');
  return revision === undefined ? image : image + '&revision=' + revision;
}

export function matchesDesign(item: CatalogueDesign, query: string) {
  return [item.name, item.displayId, item.description, item.room, ...item.fabrics.flatMap(fabric => [
    fabric.fabric, fabric.shade, fabric.pattern,
  ])].join(' ').toLowerCase().includes(query.trim().toLowerCase());
}
