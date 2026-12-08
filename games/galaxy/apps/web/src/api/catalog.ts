import type { CatalogSummary, CatalogView } from '@galaxy/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './client';

// The ECN Catalogue's light (polish): rewards reached and waiting, for the hub's Colección tile and the collection's
// Catálogo button. The album itself is fetched by its screen (collection/CatalogScreen.tsx).

export const CATALOG_KEY = ['catalog'] as const;
export const CATALOG_SUMMARY_KEY = ['catalog', 'summary'] as const;

export function useCatalogSummary() {
  return useQuery({ queryKey: CATALOG_SUMMARY_KEY, queryFn: () => api<CatalogSummary>('/catalog/summary'), staleTime: 60_000 });
}

/** The album (the same entry the Catálogo's screen fetches): the Códice reads what has been found (1.1, C3). */
export const CATALOG_ALBUM_KEY = ['catalog', 'album'] as const;

/** The album for the Códice: one try, so a failing request never holds the Códice back (it opens without it). */
export function useCatalogAlbum() {
  return useQuery({ queryKey: CATALOG_ALBUM_KEY, queryFn: () => api<CatalogView>('/catalog'), staleTime: 60_000, retry: false });
}
