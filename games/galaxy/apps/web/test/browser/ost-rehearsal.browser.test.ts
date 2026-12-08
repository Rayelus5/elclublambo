import { OST_CATALOG, type MeResponse, type OstManifest, type OstTrack } from '@galaxy/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { AdminLayout } from '../../src/admin/AdminLayout';
import { MusicRehearsal } from '../../src/admin/MusicRehearsal';
import '../../src/styles/app.css';

// The OST tab of the music Ensayo in a real browser (lote 1.1, PR13), inside the admin panel at four desktop widths:
// the page never grows sideways, every file name stays inside its folder and the meter marks the guide's −16 where the
// scale says. With half the tracks delivered (some lacking a format or their entry) and with none.
// VITE_MUSIC_SHOTS=1 saves the screenshots.

const lib = vi.hoisted(() => ({ files: [] as string[], pistas: [] as string[] }));
vi.mock('../../src/audio/music/ost/found', async () => {
  const { ostLibrary } = await vi.importActual<typeof import('../../src/audio/music/ost/library')>('../../src/audio/music/ost/library');
  const build = () => {
    const found: Record<string, string> = {};
    for (const f of lib.files) found[`ost/${f}`] = `/${f}`;
    const pistas: Record<string, OstTrack> = {};
    for (const id of lib.pistas) pistas[id] = { bpm: 96, compas: '4/4', compases: 32, ganancia: 0 };
    return ostLibrary(found, { pistas } as OstManifest, 'ogg');
  };
  return { ostFound: build, ostManifestProblems: () => [] };
});

const me: MeResponse = { id: 'ad1', username: 'rayelus', roles: ['superadmin'], mfa: true, level: 30 };
const DELIVERED = OST_CATALOG.filter((e, i) => !e.optional && (e.folder !== 'sectores' || e.name.startsWith('hielo') || e.name.startsWith('forja')) && i % 3 !== 2).map((e) => e.id);

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  lib.files = [];
  lib.pistas = [];
  vi.unstubAllGlobals();
});

async function show(w: number, h: number) {
  await page.viewport(w, h);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(me), { status: 200, headers: { 'content-type': 'application/json' } })));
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
        { initialEntries: ['/admin/musica?pestana=ost'] },
        createElement(Routes, null, createElement(Route, { path: '/admin', element: createElement(AdminLayout) }, createElement(Route, { path: 'musica', element: createElement(MusicRehearsal) }))),
      ),
    ),
  );
  await expect.poll(() => document.querySelectorAll('.ost-file').length, { timeout: 5000 }).toBe(OST_CATALOG.length);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
  for (const folder of document.querySelectorAll<HTMLElement>('.ost-folder')) {
    const box = folder.getBoundingClientRect();
    for (const row of folder.querySelectorAll<HTMLElement>('.ost-file')) expect(row.getBoundingClientRect().right).toBeLessThanOrEqual(box.right + 0.5);
  }
}

for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`la pestaña OST con media banda sonora a ${w}×${h}`, async () => {
    lib.files = [...DELIVERED.flatMap((id) => [`${id}.ogg`, `${id}.m4a`]), 'tienda/tienda.ogg', 'sala/sala.ogg', 'sala/sala.m4a'];
    lib.pistas = [...DELIVERED, 'tienda/tienda'];
    await show(w, h);
    // The meter's −16 mark sits where its scale writes it.
    const track = document.querySelector<HTMLElement>('.ost-meter-track')!.getBoundingClientRect();
    const target = document.querySelector<HTMLElement>('.ost-meter-target')!.getBoundingClientRect();
    expect((target.left - track.left) / track.width).toBeCloseTo(44 / 60, 1);
    // A level for the picture (it moves while something plays).
    const meter = document.querySelector<HTMLElement>('.ost-meter')!;
    meter.style.setProperty('--ost-rms', '0.7');
    meter.style.setProperty('--ost-peak', '0.83');
    await new Promise((r) => setTimeout(r, 200));
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    if (import.meta.env['VITE_MUSIC_SHOTS']) await page.screenshot({ path: `__shots__/ost-rehearsal-${w}.png` });
  }, 60_000);
}

test('la pestaña OST sin ninguna pista a 1280×720', async () => {
  await show(1280, 720);
  expect(document.querySelector('.ost-empty')).not.toBeNull();
  if (import.meta.env['VITE_MUSIC_SHOTS']) await page.screenshot({ path: '__shots__/ost-rehearsal-empty-1280.png' });
}, 60_000);
