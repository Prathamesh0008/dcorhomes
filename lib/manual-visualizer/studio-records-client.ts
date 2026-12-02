import type { FabricRecord } from '../curtains/catalogue';
import type { StudioFabric } from './published-material';

export async function loadStudioRecords(records: FabricRecord[], ids: string[], signal?: AbortSignal) {
  const unique = [...new Set(ids)];
  if (!unique.length) return records;
  const loaded: StudioFabric[] = [];
  for (let start = 0; start < unique.length; start += 2) {
    const query = new URLSearchParams(unique.slice(start, start + 2).map(id => ['id', id]));
    const response = await fetch('/api/fabrics/studio?' + query, { cache: 'no-store', signal });
    if (!response.ok) throw Error('Could not load the published fabric preview. Please try again.');
    loaded.push(...await response.json() as StudioFabric[]);
  }
  const replaced = new Set(loaded.map(fabric => fabric.id));
  return [...records.filter(fabric => !replaced.has(fabric.id)), ...loaded];
}
