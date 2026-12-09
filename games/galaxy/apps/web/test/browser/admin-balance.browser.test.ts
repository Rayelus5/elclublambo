import type { AdminBalance, BalanceBucket, BalanceGroup, MeResponse } from '@galaxy/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { AdminLayout } from '../../src/admin/AdminLayout';
import { BalanceScreen } from '../../src/admin/BalanceScreen';
import '../../src/styles/app.css';

// «Equilibrio» in a real browser (beta 1.2, E1): five sectors with their level buckets at four desktop widths. The page
// never grows sideways: the wide table scrolls inside its frame, with the level column kept at its left edge.
// Screenshots with VITE_EQ_SHOTS=1.

const me: MeResponse = { id: 'ad1', username: 'rayelus', roles: ['superadmin'], mfa: true, level: 30 };
const g = (i: number, over: Partial<BalanceGroup> = {}): BalanceGroup => ({
  runs: 40 + i * 37,
  players: 9 + i * 5,
  seconds: 380 + i * 211.5,
  depth: 1.5 + (i % 4) * 0.5,
  extracted: Math.min(1, 0.18 + i * 0.07),
  cores: Math.round((0.2 + i * 0.13) * 100) / 100,
  withCore: Math.min(1, 0.12 + i * 0.08),
  causes: [],
  ...over,
});
const NAMES = ['Nebulosa Exterior', 'Anillos de Escarcha', 'Arrecife Hueco', 'Forja Rota', 'Fisura de la Señal'];
const IDS = ['outer-nebula', 'frost-rings', 'hollow-reef', 'broken-forge', 'signal-rift'];
const BUCKETS: BalanceBucket[] = ['1-4', '5-9', '10-14', '15-19', '20-29', '30', 'none'];
const balance: AdminBalance = {
  from: '2026-12-03',
  to: '2026-12-09',
  mode: 'all',
  sectors: IDS.map((id, s) => ({
    id,
    name: NAMES[s]!,
    total: s === 4 ? null : g(s + 3, { runs: 1200 - s * 230, players: 140 - s * 21, seconds: 1460 + s * 380 }),
    buckets:
      s === 4
        ? []
        : BUCKETS.slice(s === 3 ? 3 : 0).map((bucket, i) => ({
            bucket,
            ...g(i + s, i === 0 && s === 0 ? { causes: [{ cause: 'fauna', source: 'mite', runs: 31 }, { cause: 'shot', source: 'ray', runs: 12 }, { cause: 'static', source: null, runs: 4 }] } : i === 2 ? { causes: [{ cause: 'core', source: 'hive', runs: 6 }] } : {}),
          })),
  })),
};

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
  test(`el equilibrio a ${w}×${h}`, async () => {
    await page.viewport(w, h);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/auth/me')) return new Response(JSON.stringify(me), { status: 200, headers: { 'content-type': 'application/json' } });
        if (url.includes('/admin/balance?')) return new Response(JSON.stringify(balance), { status: 200, headers: { 'content-type': 'application/json' } });
        return new Response(JSON.stringify({ error: 'internal' }), { status: 503, headers: { 'content-type': 'application/json' } });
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
          { initialEntries: ['/admin/equilibrio'] },
          createElement(Routes, null, createElement(Route, { path: '/admin', element: createElement(AdminLayout) }, createElement(Route, { path: 'equilibrio', element: createElement(BalanceScreen) }))),
        ),
      ),
    );
    await expect.poll(() => document.querySelectorAll('.eq-table tbody tr').length, { timeout: 5000 }).toBe(1 + 7 + 1 + 7 + 1 + 7 + 1 + 4 + 1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    const table = document.querySelector<HTMLElement>('.eq-table')!;
    const frame = table.closest<HTMLElement>('.admin-table-wrap')!;
    expect(frame.getBoundingClientRect().right).toBeLessThanOrEqual(w);
    // If the table is wider than its frame, it scrolls inside it and the level column stays at the left edge.
    if (frame.scrollWidth > frame.clientWidth + 1) {
      const level = table.querySelector<HTMLElement>('tbody th[scope="row"]')!;
      const before = level.getBoundingClientRect().left;
      frame.scrollLeft = 200;
      await expect.poll(() => Math.round(level.getBoundingClientRect().left)).toBe(Math.round(before));
      frame.scrollLeft = 0;
    }
    if (import.meta.env['VITE_EQ_SHOTS']) await page.screenshot({ path: `__shots__/admin-balance-${w}.png` });
  }, 60_000);
}
