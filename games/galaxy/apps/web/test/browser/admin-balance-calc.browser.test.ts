import type { MeResponse } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { AdminLayout } from '../../src/admin/AdminLayout';
import { BalanceScreen } from '../../src/admin/BalanceScreen';
import '../../src/styles/app.css';

// «Equilibrio», tab «Calculadora», in a real browser (beta 1.2, E2): four players with their level fields, an anomaly,
// and a row per sector with every Núcleo form and (S2) the Núcleo's damage, at four desktop widths, with the owner's
// `coreAccount` values of 2026-12-09 in every sector. The page never grows sideways: the fields wrap, and the wide table
// scrolls inside its frame with the sector column kept at its left edge. Screenshots with VITE_EQ_SHOTS=1.

const me: MeResponse = { id: 'ad1', username: 'rayelus', roles: ['superadmin'], mfa: true, level: 30 };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const AT = '/admin/equilibrio?pestana=calculadora&minuto=18&capa=4&nivel=34&jugadores=4&cuentas=12,30,7,45&anomalia=iron-static';
/** The published content with the owner's Núcleo growth by account level (beta 1.2 S2), sector by sector. */
const CONTENT = structuredClone(DEFAULT_CONTENT);
const OWNER: [number, number, number, number][] = [
  [0.01, 0.25, 0, 0],
  [0.015, 0.375, 0.005, 0.125],
  [0.02, 0.5, 0.01, 0.25],
  [0.025, 0.625, 0.015, 0.375],
  [0.03, 0.75, 0.02, 0.5],
];
CONTENT.sectors.forEach((s, i) => {
  const [hpPerLevel, hpMax, damagePerLevel, damageMax] = OWNER[i] ?? OWNER[OWNER.length - 1]!;
  s.coreAccount = { hpPerLevel, hpMax, damagePerLevel, damageMax };
});

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`la calculadora del equilibrio a ${w}×${h}`, async () => {
    await page.viewport(w, h);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/auth/me')) return json(me);
        if (url.endsWith('/content')) return json({ version: 12, content: CONTENT });
        if (url.endsWith('/admin/config/coop')) return json({ key: 'coop', version: 3, data: {}, createdAt: null, author: null, note: null });
        return json({ error: 'internal' }, 503);
      }),
    );
    const host = document.createElement('div');
    document.body.style.margin = '0';
    document.body.appendChild(host);
    root = createRoot(host);
    root.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
        createElement(
          MemoryRouter,
          { initialEntries: [AT] },
          createElement(Routes, null, createElement(Route, { path: '/admin', element: createElement(AdminLayout) }, createElement(Route, { path: 'equilibrio', element: createElement(BalanceScreen) }))),
        ),
      ),
    );
    await expect.poll(() => document.querySelectorAll('.eq-calc-table tbody tr').length, { timeout: 10_000 }).toBe(DEFAULT_CONTENT.sectors.length);
    expect(document.querySelectorAll('.eq-accounts input')).toHaveLength(4);
    expect(document.querySelectorAll('.eq-calc-table .eq-now')).toHaveLength(DEFAULT_CONTENT.sectors.length);
    // S2: every sector's Núcleo damage, each below the first with its step from the one above.
    expect(document.querySelectorAll('.eq-calc-table [data-col="coreDamage"]')).toHaveLength(DEFAULT_CONTENT.sectors.length);
    expect(document.querySelectorAll('.eq-calc-table [data-col="coreDamage"] .eq-step')).toHaveLength(DEFAULT_CONTENT.sectors.length - 1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    // The fields wrap inside the page.
    for (const el of document.querySelectorAll<HTMLElement>('.eq-calc-inputs > *')) expect(el.getBoundingClientRect().right).toBeLessThanOrEqual(w);
    const table = document.querySelector<HTMLElement>('.eq-calc-table')!;
    const frame = table.closest<HTMLElement>('.admin-table-wrap')!;
    expect(frame.getBoundingClientRect().right).toBeLessThanOrEqual(w);
    // If the table is wider than its frame, it scrolls inside it and the sector column stays at the left edge.
    if (frame.scrollWidth > frame.clientWidth + 1) {
      const sector = table.querySelector<HTMLElement>('tbody th[scope="row"]')!;
      const before = sector.getBoundingClientRect().left;
      frame.scrollLeft = 240;
      await expect.poll(() => Math.round(sector.getBoundingClientRect().left)).toBe(Math.round(before));
      frame.scrollLeft = 0;
    }
    // Every figure keeps to one line: a chip never drops under its number.
    for (const fig of table.querySelectorAll<HTMLElement>('.eq-figure')) {
      const [value, chip] = [fig.querySelector('.eq-value')!, fig.querySelector('.eq-step')];
      if (chip) expect(Math.abs(chip.getBoundingClientRect().top - value.getBoundingClientRect().top)).toBeLessThan(8);
    }
    if (import.meta.env['VITE_EQ_SHOTS']) await page.screenshot({ path: `__shots__/admin-balance-calc-${w}.png` });
  }, 60_000);
}
