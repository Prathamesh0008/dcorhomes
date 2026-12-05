// lib\admin-draft-list.ts
export type FabricListItem = {
  id: string;
  displayId: string;
  name: string;
  record: { category?: string; description?: string; images?: string[] };
  revision: number;
  status: 'draft' | 'published';
  canPublish?: boolean;
  canDelete?: boolean;
};

export type DesignListItem = {
  id: string;
  displayId: string;
  name: string;
  published: boolean;
  image?: string;
  images?: string[];
  design: { sceneId?: string };
  revision?: number;
};

export type FabricList = { items: FabricListItem[]; publishedCount: number };
export type DesignList = { items: DesignListItem[] };
