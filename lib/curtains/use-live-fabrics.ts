'use client';

import { useEffect, useState } from 'react';
import { fabricCatalogueChanged } from './swatch-query';

export function useLiveFabrics<T>(query?: string) {
  const [live, setLive] = useState<{ query: string; value: T }>();

  useEffect(() => {
    if (query === undefined) return;
    const activeQuery = query;
    let request: AbortController | undefined;
    let refreshPending = false;

    async function refresh() {
      if (request) return;
      const current = new AbortController();
      request = current;
      try {
        const response = await fetch('/api/fabrics?live=1&' + activeQuery, { cache: 'no-store', signal: current.signal });
        if (!response.ok) return;
        const value: T = await response.json();
        if (!current.signal.aborted) setLive({ query: activeQuery, value });
      } catch {
        // Repository content remains available if the live request fails.
      } finally {
        request = undefined;
        if (refreshPending && !current.signal.aborted) {
          refreshPending = false;
          void refresh();
        }
      }
    }

    function onPublication() {
      if (request) refreshPending = true;
      else void refresh();
    }

    void refresh();
    const channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(fabricCatalogueChanged);
    channel?.addEventListener('message', onPublication);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const interval = window.setInterval(refresh, 15000);
    return () => {
      request?.abort();
      channel?.close();
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(interval);
    };
  }, [query]);

  return live && live.query === query ? live.value : undefined;
}
