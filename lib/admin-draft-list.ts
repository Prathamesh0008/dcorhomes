// lib\admin-draft-list.ts
export type FabricListItem = {
  id: string;
  name: string;
  record: { category?: string; description?: string; images?: string[] };
  revision: number;
  status: 'draft' | 'published';
};

export type DesignListItem = {
  id: string;
  name: string;
  design: { sceneId?: string };
  revision?: number;
};

export type FabricList = { items: FabricListItem[]; publishedCount: number };
export type DesignList = { items: DesignListItem[] };
