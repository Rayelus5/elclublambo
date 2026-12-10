import { defaultGuideConfigs, guideFacts, guideFactsSchema } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CHAPTERS, titleOf } from '../src/guide/chapters';
import { GuideScreen } from '../src/guide/GuideScreen';
import { resetReadCache } from '../src/guide/read';
import { jsonResponse, mockApi, renderAt } from './render';

// How much a chapter says at first glance (Guía limpia; DESIGN_SYSTEM §8 octovicies). The owner asked for about a
// third of what it said before the cleanup: the words a player sees on a chapter's page (the folded sections, the
// index and the pager left out), measured on develop at 3fb7ea82 with the default content. Every chapter says at most a
// third of it (Guía limpia, G2 to G6).

/** Visible words per chapter before the cleanup. */
const BEFORE: Record<string, number> = {
  'primeros-pasos': 212,
  incursion: 213,
  mejoras: 393,
  'capas-y-nucleos': 240,
  sectores: 493,
  botin: 396,
  escaner: 191,
  reliquias: 653,
  estacion: 297,
  sondas: 416,
  'en-grupo': 273,
  temporada: 292,
  social: 232,
  'tu-cuenta': 220,
};

const FACTS = guideFacts(defaultGuideConfigs(DEFAULT_CONTENT), new Date('2026-11-20T12:00:00.000Z'));
const routes = { '/guia/:capitulo': <GuideScreen /> };
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;

beforeEach(() => {
  localStorage.clear();
  resetReadCache();
});
afterEach(() => vi.unstubAllGlobals());

/** The words a player sees in the chapter: hidden parts, the pager and decorative bits left out. */
function visibleWords(root: Element): number {
  const c = root.cloneNode(true) as Element;
  for (const n of c.querySelectorAll('[hidden], nav, [aria-hidden="true"], .gd-crumbs')) n.remove();
  return (c.textContent ?? '').match(WORD)?.length ?? 0;
}

test.each(CHAPTERS.map((c) => [c.slug, c] as const))('%s dice como mucho un tercio de lo que decía, con pocas marcas y sin etiquetas', async (slug, c) => {
  mockApi({
    'GET /galaxy/api/guide': () => jsonResponse(200, guideFactsSchema.parse(FACTS)),
    'GET /galaxy/api/content': () => jsonResponse(200, { version: 9, content: DEFAULT_CONTENT }),
    'GET /galaxy/api/hangar': () => jsonResponse(500, { error: 'x' }),
    'GET /galaxy/api/gacha': () => jsonResponse(500, { error: 'x' }),
    'GET /galaxy/api/boosts': () => jsonResponse(200, { boosts: [], anomaly: null }),
  });
  renderAt(`/guia/${slug}`, routes);
  await screen.findByRole('heading', { level: 2, name: titleOf(c.id) });
  const article = document.querySelector('.gd-chapter')!;
  const words = visibleWords(article);
  expect(words).toBeLessThanOrEqual(Math.ceil(BEFORE[slug]! / 3));
  // Colour marks a game term once, and few of them.
  const shownKw = [...article.querySelectorAll('.pk-kw')].filter((k) => !k.closest('[hidden]')).map((k) => k.textContent!.toLowerCase());
  expect(shownKw.length).toBeLessThanOrEqual(4);
  expect(new Set(shownKw).size).toBe(shownKw.length);
  expect([...article.querySelectorAll('.gd-tag')].filter((k) => !k.closest('[hidden]'))).toHaveLength(0);
});
