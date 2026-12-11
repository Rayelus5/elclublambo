import type { TutorialView } from '@galaxy/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { copy } from '../../src/copy/es';
import { setPrefs } from '../../src/settings/prefs';
import { TipHost } from '../../src/tour/TipHost';
import '../../src/styles/app.css';

// PERKINS's tips in a real browser (tutorial v2, delivery F): the card beside the lit mark, whole on screen and never
// over what it points at. VITE_TOUR_SHOTS=1 saves each one for review.

const t = copy.tour.tips;
const tutorial: TutorialView = { status: 'done', chapter: 'done', gift: 0, step: null, rush: false, tips: [], stationOffer: false, replay: null };

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  setPrefs({ motion: 'system' });
});

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(get: () => T | null | undefined | false, ms = 4000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = get();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await wait(50);
  }
}
const overlap = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** A screen's look-alike: the mark where the real one sits (the Laboratorio's HUD at the top right, the market's tabs
 * under its header). */
const SCREENS = {
  '/laboratorio': { mark: 'lab-hud', style: { position: 'absolute', top: 24, right: 24, width: 280, height: 64 } },
  '/mercado': { mark: 'market-tabs', style: { position: 'absolute', top: 150, left: 40, right: 40, height: 52 } },
  // The title screen's «Jugar», for the veterans' offer.
  '/': { mark: 'play', style: { position: 'absolute', bottom: 120, left: 80, width: 320, height: 72 } },
} as const;

function mount(path: keyof typeof SCREENS, view: TutorialView = tutorial): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const p = String(url);
      if (p.endsWith('/auth/me')) return json({ id: 'a1', username: 'veterana', roles: [] });
      return json(view);
    }),
  );
  document.body.style.margin = '0';
  const host = document.createElement('div');
  document.body.appendChild(host);
  const s = SCREENS[path];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(host);
  root.render(
    createElement(
      QueryClientProvider,
      { client },
      createElement(
        MemoryRouter,
        { initialEntries: [path] },
        createElement(Fragment, null, createElement('div', { className: 'lip panel', 'data-tour': s.mark, style: s.style }, s.mark), createElement(TipHost)),
      ),
    ),
  );
}

for (const [w, h] of [
  [1280, 720],
  [1920, 1080],
] as const) {
  test(`la oferta a los veteranos a ${w}×${h}: en el centro, entera, con «Ver» y «Ahora no»`, async () => {
    setPrefs({ motion: 'full' });
    await page.viewport(w, h);
    mount('/', { ...tutorial, stationOffer: true });
    const card = await until(() => document.querySelector<HTMLElement>('.tour-card'));
    await Promise.all(card.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished));
    expect(card.getAttribute('aria-label')).toBe(copy.tour.offer.name);
    const buttons = [...card.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(buttons).toEqual(expect.arrayContaining([copy.tour.offer.see, copy.tour.offer.later]));
    const r = card.getBoundingClientRect();
    expect(r.left).toBeGreaterThanOrEqual(0);
    expect(r.top).toBeGreaterThanOrEqual(0);
    expect(r.right).toBeLessThanOrEqual(w);
    expect(r.bottom).toBeLessThanOrEqual(h);
    // In the middle of the screen.
    expect(Math.abs((r.left + r.right) / 2 - w / 2)).toBeLessThan(40);
    await wait(3000);
    if (import.meta.env['VITE_TOUR_SHOTS']) await page.screenshot({ path: `__shots__/tour-offer-${w}.png` });
  });

  for (const path of ['/laboratorio', '/mercado'] as const) {
    test(`el consejo de ${path} a ${w}×${h}: junto a lo que señala, entero y sin taparlo`, async () => {
      setPrefs({ motion: 'full' });
      await page.viewport(w, h);
      mount(path);
      const card = await until(() => document.querySelector<HTMLElement>('.tour-card'));
      await Promise.all(card.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished));
      expect(card.getAttribute('aria-label')).toBe(t.name);
      expect(card.textContent).toContain(t.label);
      const r = card.getBoundingClientRect();
      expect(r.left).toBeGreaterThanOrEqual(0);
      expect(r.top).toBeGreaterThanOrEqual(0);
      expect(r.right).toBeLessThanOrEqual(w);
      expect(r.bottom).toBeLessThanOrEqual(h);
      const mark = document.querySelector<HTMLElement>(`[data-tour="${SCREENS[path].mark}"]`)!;
      expect(overlap(r, mark.getBoundingClientRect())).toBe(false);
      // Typed out, for the picture.
      await wait(2500);
      if (import.meta.env['VITE_TOUR_SHOTS']) await page.screenshot({ path: `__shots__/tour-tip${path.replace('/', '-')}-${w}.png` });
    });
  }
}
