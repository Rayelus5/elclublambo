import type { LiveContentView } from '@galaxy/shared';
import { type Content, DEFAULT_CONTENT } from '@galaxy/sim';
import { useQuery } from '@tanstack/react-query';
import { api } from './client';
import { readContent } from './content-read';

export { readContent, singularityOf } from './content-read';

// The content published on PRE (plan «escáner pro», part D): what the web tells about relics and sets is told with it,
// so a relic retuned from the admin reads right without a deploy. The built-in content stands in while it loads (or
// if it cannot). The server answers an unchanged version with a 304 (ETag). The body is read through the content's
// schema (content-read.ts; review of PR #180): one the browser cached before a deploy that added fields takes their
// defaults, as the server's own reading does, instead of breaking what reads them.

export const CONTENT_KEY = ['content'] as const;

/** `enabled` false: what is cached, or the built-in content, without asking (a screen that may not need it). */
export function useLiveContent(enabled = true): Content {
  return useLiveContentState(enabled).content;
}

/**
 * The same, and whether it has settled (the published content arrived, or it could not and the built-in one stands): a
 * screen that resolves addresses against the content waits for it, or a record that only the published content has
 * would be lost on a cold load.
 */
export function useLiveContentState(enabled = true): { content: Content; settled: boolean } {
  const q = useQuery({
    enabled,
    queryKey: CONTENT_KEY,
    queryFn: async () => {
      const view = await api<LiveContentView>('/content');
      return { ...view, content: readContent(view.content) };
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
  return { content: q.data?.content ?? DEFAULT_CONTENT, settled: !enabled || q.status !== 'pending' };
}
