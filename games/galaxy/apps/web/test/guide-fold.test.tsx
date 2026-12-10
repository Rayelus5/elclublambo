import { defaultGuideConfigs, guideFacts, guideFactsSchema } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { copy } from '../src/copy/es';
import { CHAPTERS, chapterBySlug, titleOf } from '../src/guide/chapters';
import { GuideScreen } from '../src/guide/GuideScreen';
import { type GuideLive, guideSectors } from '../src/guide/live';
import { pauseFocus } from '../src/guide/pause';
import { resetReadCache } from '../src/guide/read';
import { plainText } from '../src/guide/text';
import { TIPS } from '../src/tour/tips';
import { jsonResponse, LocationProbe, locationOf, mockApi, renderAt } from './render';

// The Guide, cut down and folded (Guía limpia, G1; DESIGN_SYSTEM §8 octovicies): a chapter shows one or two sections
// open and folds the rest under «Detalles». An address to a section opens it, whoever sends there (the tour's tips, the
// pause, the novelties, the search, the Guide's own links), and opening or closing by hand never changes the address.

const t = copy.guide;
const FACTS = guideFacts(defaultGuideConfigs(DEFAULT_CONTENT), new Date('2026-11-20T12:00:00.000Z'));
const LIVE: GuideLive = { facts: FACTS, content: DEFAULT_CONTENT, sectors: guideSectors(DEFAULT_CONTENT, FACTS), banners: null, anomaly: null, level: null, wallet: null, daily: null, probes: null, boosts: null };
const BUILT = new Map(CHAPTERS.map((c) => [c.id, c.build(LIVE)]));

const screenAt = (
  <>
    <GuideScreen />
    <LocationProbe />
  </>
);
const routes = { '/guia': screenAt, '/guia/:capitulo': screenAt, '/guia/:capitulo/:seccion': screenAt };

beforeEach(() => {
  localStorage.clear();
  resetReadCache();
});
afterEach(() => vi.unstubAllGlobals());

async function open(path: string) {
  mockApi({
    'GET /galaxy/api/guide': () => jsonResponse(200, guideFactsSchema.parse(FACTS)),
    'GET /galaxy/api/content': () => jsonResponse(200, { version: 9, content: DEFAULT_CONTENT }),
    'GET /galaxy/api/hangar': () => jsonResponse(500, { error: 'x' }),
    'GET /galaxy/api/gacha': () => jsonResponse(500, { error: 'x' }),
    'GET /galaxy/api/boosts': () => jsonResponse(200, { boosts: [], anomaly: null }),
  });
  const r = renderAt(path, routes);
  const c = chapterBySlug(path.split('/')[2]);
  if (c) await screen.findByRole('heading', { level: 2, name: titleOf(c.id) });
  return r;
}

/** Whether an element shows: neither it nor anything around it is hidden. */
const shown = (el: Element | null) => !!el && !el.closest('[hidden]');
/** Only letters and digits: a section may draw a line in pieces (a name, then its text) that the search reads as one. */
const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

test('cada capítulo deja abiertas una o dos secciones y el resto plegado, sin la forma de antes', () => {
  for (const c of CHAPTERS) {
    const body = BUILT.get(c.id)!;
    const open = body.sections.filter((s) => s.show !== 'fold');
    expect(open.length, c.slug).toBeGreaterThanOrEqual(1);
    expect(open.length, c.slug).toBeLessThanOrEqual(2);
    for (const s of body.sections) {
      expect(['open', 'side', 'fold'], `${c.slug}/${s.slug}`).toContain(s.show);
      expect(Object.keys(s), `${c.slug}/${s.slug}`).not.toContain('place');
      expect(Object.keys(s), `${c.slug}/${s.slug}`).not.toContain('isNew');
    }
    expect(body.essentials, c.slug).toHaveLength(3);
    for (const line of body.essentials) expect(line.startsWith('!'), c.slug).toBe(false);
    expect(Object.keys(body), c.slug).not.toContain('cta');
    expect(Object.keys(c), c.slug).not.toContain('since');
  }
});

test('Botín y pago enseña «Extraer o caer» y pliega «Tus recursos» bajo «Detalles»', async () => {
  await open('/guia/botin');
  const article = document.querySelector('.gd-chapter')!;
  expect(shown(article.querySelector('#gd-extraer-o-caer'))).toBe(true);
  const details = screen.getByRole('region', { name: t.details });
  const fold = within(details).getByRole('button', { name: t.ch.loot.resources.title });
  expect(fold).toHaveAttribute('aria-expanded', 'false');
  expect(shown(article.querySelector('#gd-tus-recursos .gd-foldp'))).toBe(false);
  // The section's heading is the button: its name stays the title.
  expect(screen.getByRole('heading', { level: 3, name: t.ch.loot.resources.title })).toContainElement(fold);
});

test('abrir y cerrar una sección plegada no cambia la dirección', async () => {
  const user = userEvent.setup();
  await open('/guia/botin');
  const fold = screen.getByRole('button', { name: t.ch.loot.resources.title });
  await user.click(fold);
  expect(fold).toHaveAttribute('aria-expanded', 'true');
  expect(shown(document.querySelector('#gd-tus-recursos .gd-foldp'))).toBe(true);
  expect(locationOf(screen.getByTestId('location')).pathname).toBe('/guia/botin');
  await user.click(fold);
  expect(fold).toHaveAttribute('aria-expanded', 'false');
  expect(locationOf(screen.getByTestId('location')).pathname).toBe('/guia/botin');
});

/** Every address the game sends to a section: the tour's tips, the pause, the novelties and every section. */
function addresses(): string[] {
  const out = new Set<string>();
  for (const tip of TIPS) if (tip.guide) out.add(tip.guide);
  const huds = [
    { fall: true, boss: null, beacon: null, still: { level: 0 }, events: [], keep: { coins: 1 }, layer: 1 },
    { fall: false, boss: {}, beacon: null, still: { level: 0 }, events: [], keep: { coins: 1 }, layer: 1 },
    { fall: false, boss: null, beacon: {}, still: { level: 0 }, events: [], keep: { coins: 1 }, layer: 1 },
    { fall: false, boss: null, beacon: null, still: { level: 1 }, events: [], keep: { coins: 1 }, layer: 1 },
    { fall: false, boss: null, beacon: null, still: { level: 0 }, events: [], keep: { coins: 0.5 }, layer: 1 },
    { fall: false, boss: null, beacon: null, still: { level: 0 }, events: [], keep: { coins: 1 }, layer: 1 },
  ];
  for (const hud of huds) {
    const f = pauseFocus(hud as never);
    const slug = CHAPTERS.find((c) => c.id === f.chapter)!.slug;
    for (const s of f.sections) if (BUILT.get(f.chapter)!.sections.some((x) => x.slug === s)) out.add(`/guia/${slug}/${s}`);
  }
  for (const c of CHAPTERS) for (const s of BUILT.get(c.id)!.sections) out.add(`/guia/${c.slug}/${s.slug}`);
  return [...out];
}

test('cada dirección a una sección la abre y la enseña', async () => {
  for (const path of addresses()) {
    const { unmount } = await open(path);
    const slug = path.split('/')[3]!;
    const el = document.querySelector(`#gd-${slug}`);
    expect(el, path).not.toBeNull();
    expect(shown(el), path).toBe(true);
    const panel = el!.querySelector('.gd-foldp');
    if (panel) expect(shown(panel), path).toBe(true);
    unmount();
    vi.unstubAllGlobals();
  }
}, 60_000);

/** Sections that draw one thing at a time behind a switch (a sector, a tree, a probe) or only while there is an anomaly. */
const SWITCHED = ['sectores/como-crecen', 'sectores/lo-que-cambia', 'estacion/laboratorio', 'sondas/las-sondas', 'temporada/anomalia'];

test('cada línea que encuentra la búsqueda está escrita en su sección', async () => {
  const missing: string[] = [];
  for (const c of CHAPTERS) {
    const { unmount } = await open(`/guia/${c.slug}`);
    for (const s of BUILT.get(c.id)!.sections) {
      if (SWITCHED.includes(`${c.slug}/${s.slug}`)) continue;
      const text = squash(document.querySelector(`#gd-${s.slug}`)?.textContent ?? '');
      for (const f of s.find) if (!text.includes(squash(plainText(f)))) missing.push(`${c.slug}/${s.slug}: ${plainText(f)}`);
    }
    unmount();
    vi.unstubAllGlobals();
  }
  expect(missing).toEqual([]);
}, 60_000);

test('un capítulo no lleva etiquetas, posición ni leyenda: los números van limpios y una línea al pie lo dice', async () => {
  await open('/guia/botin');
  const article = document.querySelector('.gd-chapter')!;
  expect(article.querySelectorAll('.gd-tag')).toHaveLength(0);
  expect(document.querySelector('.gd-pos')).toBeNull();
  expect(document.querySelector('.gd-livenote')).toBeNull();
  expect(document.querySelectorAll('.gd-stepb')).toHaveLength(0);
  const values = [...article.querySelectorAll('.gd-v')];
  expect(values.length).toBeGreaterThan(0);
  for (const v of values) {
    expect(v.tagName).toBe('B');
    expect(v).not.toHaveAttribute('title');
  }
  expect(screen.getByText(t.liveFoot)).toBeInTheDocument();
});
