import type { StationView, TutorialUpdate, TutorialView } from '@galaxy/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import { STATION_KEY } from './station';

// The guided tutorial (GDD §12.2; polish phase 3; tutorial plan, deliveries D–G): where the player is (chapter and exact
// step), and moving it: advance, skip, restart, the step reached, the tips seen, the station chapter's replay and its
// offer to veterans. Reaching the station pays components and material, so the wallets are read again after an
// update. PERKINS's sped-up first load answers with the station.

export const TUTORIAL_KEY = ['tutorial'] as const;

export function useTutorial(enabled = true) {
  return useQuery({ queryKey: TUTORIAL_KEY, queryFn: () => api<TutorialView>('/tutorial'), enabled, staleTime: 60_000, retry: false });
}

/** What an update leaves, before the server says so (its answer lands right after). */
function expected(v: TutorialView, body: TutorialUpdate): TutorialView {
  switch (body.action) {
    case 'skip':
      // Skipping a replay ends it; the server says whether the player had finished or skipped before.
      return { ...v, status: v.replay ? 'done' : 'skipped', replay: null, step: null };
    case 'restart':
      return { ...v, status: 'active', chapter: 'hub', step: null, tips: [], replay: null, stationOffer: false };
    case 'step':
      return v.status === 'active' && body.chapter === v.chapter ? { ...v, step: body.step } : v;
    case 'tip':
      return v.tips.includes(body.id) ? v : { ...v, tips: [...v.tips, body.id] };
    case 'tipsReset':
      return { ...v, tips: [] };
    case 'replay':
      return v.status === 'active' && !v.replay ? v : { ...v, status: 'active', chapter: 'station', step: null, replay: 'station', stationOffer: false };
    case 'offer':
      return { ...v, stationOffer: false };
    case 'advance':
      if (v.replay) return body.chapter === 'done' ? { ...v, status: 'done', chapter: 'done', step: null, replay: null } : v;
      return { ...v, chapter: body.chapter, step: body.chapter === v.chapter ? v.step : null, status: body.chapter === 'done' ? 'done' : v.status };
  }
}

export function useTutorialUpdate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TutorialUpdate) => api<TutorialView>('/tutorial', { method: 'PUT', body }),
    // The card moves at once; the server's answer (with the gift) lands right after.
    onMutate: (body) => {
      const prev = qc.getQueryData<TutorialView>(TUTORIAL_KEY);
      if (prev) qc.setQueryData(TUTORIAL_KEY, expected(prev, body));
      return { prev };
    },
    onError: (_err, _body, ctx) => {
      if (ctx?.prev) qc.setQueryData(TUTORIAL_KEY, ctx.prev);
    },
    onSuccess: (view) => {
      qc.setQueryData(TUTORIAL_KEY, view);
      void qc.invalidateQueries({ queryKey: ['gacha'] });
      void qc.invalidateQueries({ queryKey: ['station'] });
    },
  });
}

/**
 * The exact step the player reached (delivery E), so a reload resumes there. Its own mutation: saving a step never
 * holds the card back (the chapter's updates do, for the station's gift). The cache moves at once, so a step is sent
 * once.
 */
export function useTutorialStep() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { chapter: TutorialView['chapter']; step: string }) => api<TutorialView>('/tutorial', { method: 'PUT', body: { action: 'step', ...body } }),
    onMutate: (body) => {
      const prev = qc.getQueryData<TutorialView>(TUTORIAL_KEY);
      if (prev) qc.setQueryData(TUTORIAL_KEY, expected(prev, { action: 'step', ...body }));
    },
    // Nothing else to read: the answer could even be older than an advance sent meanwhile (a step is only kept while
    // its chapter is the current one), so it never replaces the view.
  });
}

/**
 * PERKINS speeds up the refinery's first load (delivery D): the whole queue is ready to collect at once. It answers with
 * the station; the station and the tutorial (its `rush` is spent) are read again either way. Errors:
 * `tutorial_rush_unavailable` (not in the station chapter, or already used) and `refinery_empty`.
 */
export function useTutorialRush() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<StationView>('/tutorial/rush', { method: 'POST', body: {} }),
    onSuccess: (view) => qc.setQueryData(STATION_KEY, view),
    // Also after a refusal: the view that offered the rush was stale.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: STATION_KEY });
      void qc.invalidateQueries({ queryKey: TUTORIAL_KEY });
    },
  });
}

/** The tour is running now (not skipped, not done; a replay of the station chapter counts). */
export const tourActive = (v: TutorialView | undefined) => !!v && v.status === 'active' && v.chapter !== 'done';
