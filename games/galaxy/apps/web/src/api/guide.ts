import type { GuideFacts } from '@galaxy/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './client';

// The Guide's live numbers (beta 1.2, G1): GET /guide, read from the live configuration on the server. Kept a few
// minutes and asked again while the Guide is open, so a value retuned from the panel reaches an open Guide.

export const GUIDE_KEY = ['guide'] as const;

export function useGuideFacts() {
  return useQuery({ queryKey: GUIDE_KEY, queryFn: () => api<GuideFacts>('/guide'), staleTime: 60_000, refetchInterval: 5 * 60_000 });
}
