import type { MeResponse } from '@galaxy/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useBoosts } from '../api/boosts';
import { useLiveContentState } from '../api/content';
import { useGacha } from '../api/economy';
import { useGuideFacts } from '../api/guide';
import { useHangar } from '../api/runs';
import { ME_KEY } from '../auth/useMe';
import { CHAPTERS } from './chapters';
import { type GuideLive, guideSectors } from './live';
import type { ChapterBody, ChapterId } from './model';

// What the Guide reads live, gathered once for its page and for the pause's reader (beta 1.2, G1–G2; DESIGN_SYSTEM §8
// octovicies): the facts (GET /guide), the content, the hangar's sectors and day, the Escáner's banners and wallet, the
// season's anomaly and the account's level. The chapters are built from it; null until the facts arrive.

export interface GuideData {
  live: GuideLive | null;
  built: ReadonlyMap<ChapterId, ChapterBody> | null;
  error: unknown;
  account: string | undefined;
}

/** The Guide's live data and its chapters, built. */
export function useGuideLive(): GuideData {
  const qc = useQueryClient();
  const me = qc.getQueryData<MeResponse | null>(ME_KEY);
  const facts = useGuideFacts();
  const { content } = useLiveContentState();
  const hangar = useHangar();
  const gacha = useGacha();
  const boosts = useBoosts();
  const cards = hangar.data?.sectors;
  const live = useMemo<GuideLive | null>(() => {
    if (!facts.data) return null;
    return {
      facts: facts.data,
      content,
      sectors: guideSectors(content, facts.data, cards),
      banners: gacha.data?.banners ?? null,
      anomaly: boosts.data ? boosts.data.anomaly : undefined,
      level: me?.level ?? null,
      wallet: gacha.data ? (gacha.data.wallet as Record<string, number>) : null,
      daily: hangar.data?.daily ?? null,
      probes: hangar.data?.probes ?? null,
      boosts: boosts.data?.boosts ?? null,
    };
  }, [facts.data, content, cards, gacha.data, boosts.data, me?.level, hangar.data?.daily, hangar.data?.probes]);
  const built = useMemo(() => (live ? new Map<ChapterId, ChapterBody>(CHAPTERS.map((c) => [c.id, c.build(live)])) : null), [live]);
  return { live, built, error: facts.error, account: me?.id };
}
