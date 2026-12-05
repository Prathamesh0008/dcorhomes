// components\admin\AdminData.tsx
"use client";

import { createContext, useContext, useState, type ReactNode } from 'react';

type Entry = { promise: Promise<unknown>; expires: number; controller: AbortController; data?: unknown };

function createAdminData(currentUserId: string) {
  const entries = new Map<string, Entry>();
  function invalidate(prefix = '') {
    for (const [url, entry] of entries) {
      if (!url.startsWith(prefix)) continue;
      entries.delete(url);
      entry.controller.abort();
    }
  }
  return {
    currentUserId,
    invalidate,
    cached<T>(url: string): T | undefined {
      const entry = entries.get(url);
      return entry && entry.expires > Date.now() ? entry.data as T | undefined : undefined;
    },
    read<T>(url: string, retainMs = 0): Promise<T> {
      const existing = entries.get(url);
      if (existing && existing.expires > Date.now()) return existing.promise as Promise<T>;

      // Entries live only in the authenticated layout. Account and enquiry reads
      // share pending requests but always fetch again after those requests settle.
      for (const [key, entry] of entries) {
        if (entry.expires <= Date.now()) entries.delete(key);
      }
      const controller = new AbortController();
      const entry: Entry = {
        controller,
        expires: Infinity,
        promise: fetch(url, { cache: 'no-store', signal: controller.signal }).then(async response => {
          if (!response.ok) {
            const error = await response.json().catch(() => null);
            if (response.status === 401 || response.status === 403) invalidate();
            throw Error(error?.error || 'Unable to load records.');
          }
          const data = await response.json();
          entry.data = data;
          entry.expires = Date.now() + retainMs;
          return data;
        }).finally(() => {
          if (entries.get(url) === entry && (entry.expires === Infinity || entry.expires <= Date.now())) entries.delete(url);
        }),
      };
      entries.set(url, entry);
      return entry.promise as Promise<T>;
    },
  };
}

const AdminDataContext = createContext<ReturnType<typeof createAdminData> | null>(null);

export function AdminDataProvider({ currentUserId, children }: { currentUserId: string; children: ReactNode }) {
  const [data] = useState(() => createAdminData(currentUserId));
  return <AdminDataContext.Provider value={data}>{children}</AdminDataContext.Provider>;
}

export function useAdminData() {
  const data = useContext(AdminDataContext);
  if (!data) throw Error('Admin data requires an authenticated layout.');
  return data;
}
