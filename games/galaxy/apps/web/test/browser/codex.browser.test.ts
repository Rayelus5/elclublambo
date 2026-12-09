import type { CodexProgress, ProbeCard, SectorCard } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { HANGAR_KEY } from '../../src/api/runs';
import { CodexScreen } from '../../src/codex/CodexScreen';
import { codexEntries } from '../../src/codex/entries';
import { probeScale } from '../../src/codex/ui/probe-scale';
import { resetPrefs } from '../../src/settings/prefs';
import '../../src/styles/app.css';

// The Códice wiki in a real browser (1.1, C1; DESIGN_SYSTEM §8 septvicies): the home, a section, a Núcleo's page, a
// creature's, a sector's, a record of the Crónica, a locked record and the search fit every screen with no sideways
// scroll; from 1600 px a record shows three panes (sections, the section's list, the page), below it the sections are
// tabs on top. VITE_CODEX_SHOTS=1 saves screenshots.

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  document.body.classList.remove('ready', 'settled');
  vi.unstubAllGlobals();
  localStorage.clear();
  resetPrefs();
});
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const DAY = 86_400_000;
const progress: CodexProgress = {
  level: 9,
  bossKills: 14,
  maxDepth: 8,
  runs: 40,
  extractions: 12,
  sectors: {
    'outer-nebula': { maxSeconds: 1500, bossKills: 8, maxBossKills: 3 },
    'frost-rings': { maxSeconds: 700, bossKills: 3, maxBossKills: 2 },
    'hollow-reef': { maxSeconds: 200, bossKills: 0 },
    'signal-rift': { maxSeconds: 500, bossKills: 1, maxBossKills: 1 },
  },
  seasons: [
    { id: 'season-1', name: 'Temporada 1', startsAt: '2026-11-10T00:00:00.000Z', current: false, played: true },
    { id: 'season-2', name: 'Temporada 2', startsAt: '2026-11-23T00:00:00.000Z', current: true, played: true },
  ],
};
const cards = DEFAULT_CONTENT.sectors.map((s, i) => ({ id: s.id, pay: 1 + i * 0.25, condition: i === 0 ? null : { sector: DEFAULT_CONTENT.sectors[i - 1]!.id, stat: 'bossKills', value: 3 }, season: !!s.season }) as unknown as SectorCard);
// The hangar's probes (C2): Lumen, Chispa and Cometa are yours (Cometa at level 5, with two skins, wearing Navidad);
// the rest on their way.
const OWNED: Record<string, { level: number; skins: string[]; skin?: string }> = {
  lumen: { level: 9, skins: ['skin-lumen-aurora'] },
  spark: { level: 2, skins: [] },
  comet: { level: 5, skins: ['skin-comet-chatarra', 'skin-comet-navidad'], skin: 'skin-comet-navidad' },
};
const probeCards = DEFAULT_CONTENT.probes.map((p, i) => {
  const own = OWNED[p.id];
  const variants = DEFAULT_CONTENT.weapons.filter((w) => w.variant?.of === p.weapon).map((w) => ({ id: w.id, name: w.name, description: w.description, icon: w.icon, unlockAt: w.variant!.unlockAt, unlocked: !!own && own.level >= w.variant!.unlockAt, element: w.element ?? null }));
  return { id: p.id, name: p.name, sprite: p.sprite, unlocked: !!own, level: own?.level ?? 1, maxLevel: 10, skins: own?.skins ?? [], skin: own?.skin ?? null, variants, condition: own ? null : { stat: (['runs', 'maxDepth', 'kills', 'bossKills', 'extractions'] as const)[i % 5], value: 10 * (i + 1) }, progress: 0.2 + (i % 4) * 0.2 } as unknown as ProbeCard;
});

function mount(path: string) {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  // The first visit saw everything but four records, opened since (today, yesterday, three and five days ago).
  const open = codexEntries().filter((e) => e.open(progress));
  const fresh = ['core-glacier-egg', 'beast-narwhal', 'chronicle-8', 'sector-signal-rift'];
  const marks = Object.fromEntries(open.map((e) => [e.id, { at: 0, read: true }]));
  fresh.forEach((id, i) => {
    marks[id] = { at: Date.now() - [0, 1, 3, 5][i]! * DAY, read: false };
  });
  localStorage.setItem('galaxy.codex.seen', JSON.stringify(marks));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['codex'], progress);
  client.setQueryData(HANGAR_KEY, { sectors: cards, probes: probeCards });
  document.body.classList.add('ready', 'settled');
  const host = document.createElement('div');
  host.id = 'root';
  document.body.append(host);
  root = createRoot(host);
  const screen = createElement(CodexScreen);
  flushSync(() =>
    root!.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(MemoryRouter, { initialEntries: [path] }, createElement(Routes, null, createElement(Route, { path: '/codice', element: screen }), createElement(Route, { path: '/codice/:seccion', element: screen }), createElement(Route, { path: '/codice/:seccion/:id', element: screen }))),
      ),
    ),
  );
}

const VIEWS: [name: string, path: string][] = [
  ['home', '/codice'],
  ['nucleos', '/codice/nucleos'],
  ['huevo', '/codice/nucleos/glacier-egg'],
  // Lote 1.1: a deep Núcleo with the pulse and the rain (the Huevo shows the replicas and the cross).
  ['eco', '/codice/nucleos/echo-core'],
  ['narval', '/codice/bestiario/narwhal'],
  ['sector', '/codice/sectores/frost-rings'],
  ['registro', '/codice/cronica/registro-9'],
  ['cerrado', '/codice/nucleos/anvil'],
  ['buscar', '/codice?q=hielo'],
  // The Arsenal and the Sondas (C2).
  ['arsenal', '/codice/arsenal'],
  ['arma', '/codice/arsenal/pulse'],
  ['evolucion', '/codice/arsenal/neutron-lance'],
  ['pasiva', '/codice/arsenal/capacitor'],
  ['sondas', '/codice/sondas'],
  ['sonda', '/codice/sondas/comet'],
  ['sonda-cerrada', '/codice/sondas/anchor'],
];

for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`el Códice cabe a ${w}×${h} en cada vista, con tres paneles desde 1600`, async () => {
    await page.viewport(w, h);
    for (const [name, path] of VIEWS) {
      mount(path);
      await wait(name === 'home' || path.split('/').length > 3 ? 1400 : 700);
      expect(document.querySelector('.cx-body'), name).not.toBeNull();
      expect(document.documentElement.scrollWidth, name).toBeLessThanOrEqual(w);
      for (const el of document.querySelectorAll<HTMLElement>('.cx-scroll, .cx-list ul')) expect(el.scrollWidth, `${name} scroll`).toBeLessThanOrEqual(el.clientWidth + 1);
      const nav = document.querySelector<HTMLElement>('.cx-nav')!.getBoundingClientRect();
      const main = document.querySelector<HTMLElement>('.cx-main')!.getBoundingClientRect();
      expect(main.right, name).toBeLessThanOrEqual(w + 1);
      if (w >= 1600) expect(nav.right, `${name}: the rail beside the page`).toBeLessThanOrEqual(main.left);
      else expect(nav.bottom, `${name}: the tabs above the page`).toBeLessThanOrEqual(main.top);
      const list = document.querySelector<HTMLElement>('.cx-list');
      if (path.split('/').length > 3) {
        expect(list, `${name}: the list beside the page`).not.toBeNull();
        const l = list!.getBoundingClientRect();
        expect(l.right).toBeLessThanOrEqual(main.left);
        if (w >= 1600) expect(nav.right).toBeLessThanOrEqual(l.left);
      }
      if (import.meta.env['VITE_CODEX_SHOTS']) {
        await page.screenshot({ path: `__shots__/codex-${name}-${w}.png` });
        // The Núcleo's phases and attacks, with their diagrams moving.
        const phases = document.querySelector<HTMLElement>('.cx-phases');
        if (phases) {
          phases.scrollIntoView({ block: 'start' });
          await wait(900);
          await page.screenshot({ path: `__shots__/codex-${name}-fases-${w}.png` });
          // The last phase: every attack lit and its combo.
          const last = [...phases.querySelectorAll<HTMLElement>('[role="tab"]')].at(-1);
          if (last && (name === 'eco' || name === 'huevo')) {
            last.click();
            await wait(900);
            await page.screenshot({ path: `__shots__/codex-${name}-fase3-${w}.png` });
          }
        }
        // A weapon's recipe and variants, a probe's skins.
        const lower = document.querySelector<HTMLElement>('.cx-ars-recipes, .cx-son-skins');
        if (lower) {
          lower.scrollIntoView({ block: 'center' });
          await wait(400);
          await page.screenshot({ path: `__shots__/codex-${name}-abajo-${w}.png` });
        }
      }
      root?.unmount();
      root = null;
      document.body.innerHTML = '';
    }
    // Saving the screenshots at 2560 takes longer than checking the layout.
  }, import.meta.env['VITE_CODEX_SHOTS'] ? 600_000 : 180_000);
}

test('un registro cerrado no enseña su ficha ni su nombre', async () => {
  await page.viewport(1600, 900);
  mount('/codice/nucleos/anvil');
  await wait(500);
  const article = document.querySelector<HTMLElement>('.cx-entry')!;
  expect(article.querySelector('.cx-stats')).toBeNull();
  expect(article.textContent).not.toContain('El Yunque');
  expect(article.querySelector('.cx-art.cx-locked img')).not.toBeNull();
});

test('una sonda cerrada no enseña su nombre ni sus números, y una tuya sí', async () => {
  await page.viewport(1600, 900);
  mount('/codice/sondas/anchor');
  await wait(500);
  let article = document.querySelector<HTMLElement>('.cx-entry')!;
  expect(article.querySelector('.cx-stats')).toBeNull();
  expect(article.textContent).not.toContain('Áncora');
  expect(article.querySelector('.cx-art.cx-locked img')).not.toBeNull();
  root?.unmount();
  document.body.innerHTML = '';
  mount('/codice/sondas/comet');
  await wait(500);
  article = document.querySelector<HTMLElement>('.cx-entry')!;
  expect(article.querySelector('h2')?.textContent).toBe('Cometa');
  expect(article.querySelectorAll('.cx-son-skin').length).toBeGreaterThan(2);
  expect(article.querySelectorAll('.cx-son-skin.cx-son-have')).toHaveLength(3);
});

/** The scales the probe images were drawn at: natural width over the drawing's 24 px (a silhouette's outline adds 2). */
async function scales(imgs: HTMLImageElement[], locked: (img: HTMLImageElement) => boolean): Promise<number[]> {
  await Promise.all(imgs.map((i) => i.decode().catch(() => {})));
  return [...new Set(imgs.map((i) => i.naturalWidth / (locked(i) ? 26 : 24)))];
}

// Beta 1.2, P1: Chispa and Cometa, the smallest drawings, used to come out twice as big as the other probes.
for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`todas las sondas del Códice van a la misma escala a ${w}×${h}, y Cometa lleva su skin equipada`, async () => {
    await page.viewport(w, h);
    mount('/codice/sondas');
    await wait(900);
    const cards = [...document.querySelectorAll<HTMLImageElement>('.cx-main .cx-art img.cx-art-sprite')];
    expect(cards).toHaveLength(DEFAULT_CONTENT.probes.length);
    const grid = await scales(cards, (i) => !!i.closest('.cx-locked'));
    expect(grid).toHaveLength(1);
    expect(grid[0]).toBeGreaterThanOrEqual(2);
    if (import.meta.env['VITE_CODEX_SHOTS']) await page.screenshot({ path: `__shots__/codex-p1-sondas-${w}.png` });
    root?.unmount();
    document.body.innerHTML = '';

    mount('/codice/sondas/comet');
    await wait(1400);
    // The list beside the page, one scale for all; the skins block, one scale for the drawings and the silhouettes.
    const rows = [...document.querySelectorAll<HTMLImageElement>('.cx-list .cx-art img.cx-art-sprite')];
    expect(rows).toHaveLength(DEFAULT_CONTENT.probes.length);
    expect(await scales(rows, (i) => !!i.closest('.cx-locked'))).toHaveLength(1);
    const skins = [...document.querySelectorAll<HTMLImageElement>('.cx-son-skins img')];
    expect(skins.length).toBeGreaterThan(3);
    expect(await scales(skins, (i) => !i.closest('.cx-son-have'))).toEqual([probeScale(72, 72)]);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    if (import.meta.env['VITE_CODEX_SHOTS']) {
      await page.screenshot({ path: `__shots__/codex-p1-sonda-${w}.png` });
      document.querySelector<HTMLElement>('.cx-son-skins')!.scrollIntoView({ block: 'center' });
      await wait(400);
      await page.screenshot({ path: `__shots__/codex-p1-sonda-skins-${w}.png` });
    }
  }, 120_000);
}

// Beta 1.2, M2: below 1600 the sections are a row of tabs that scrolls sideways; at 1280 its last tabs were cut with no
// sign. Now the edge with more beyond it fades (none from 1600, where they are a rail) and the wheel moves it. And long
// names (Cazarrecompensas) break with a hyphen where Spanish allows.
for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`a ${w}×${h} las pestañas se difuminan donde hay más y los nombres largos se parten con guion`, async () => {
    await page.viewport(w, h);
    mount('/codice/nucleos/hive');
    await wait(1000);
    const tabs = document.querySelector<HTMLElement>('.cx-navscroll')!;
    const fades = () => [tabs.classList.contains('cx-fade-start'), tabs.classList.contains('cx-fade-end')];
    if (w < 1600) {
      expect(tabs.scrollWidth, 'the row is wider than its place').toBeGreaterThan(tabs.clientWidth + 1);
      expect(getComputedStyle(tabs).maskImage).toContain('linear-gradient');
      expect(fades()).toEqual([false, true]);
      if (import.meta.env['VITE_CODEX_SHOTS']) await page.screenshot({ path: `__shots__/codex-m2-pestanas-${w}.png` });
      tabs.dispatchEvent(new WheelEvent('wheel', { deltaY: 240, bubbles: true, cancelable: true }));
      await wait(150);
      expect(tabs.scrollLeft, 'the wheel moves it').toBeGreaterThan(0);
      tabs.scrollLeft = tabs.scrollWidth;
      // The browser sends «scroll» with its next frame, which a busy CI may not draw in time: it is sent here too.
      tabs.dispatchEvent(new Event('scroll'));
      await expect.poll(fades, { timeout: 5_000 }).toEqual([true, false]);
      if (import.meta.env['VITE_CODEX_SHOTS']) await page.screenshot({ path: `__shots__/codex-m2-pestanas-fin-${w}.png` });
    } else {
      expect(fades()).toEqual([false, false]);
      expect(getComputedStyle(tabs).maskImage).toBe('none');
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    // «Relacionado»: the Núcleos there say no «Núcleos»; the records of other sections say theirs.
    const related = [...document.querySelectorAll<HTMLElement>('.cx-entry .cx-mini')];
    expect(related.length).toBeGreaterThan(0);
    if (import.meta.env['VITE_CODEX_SHOTS']) {
      related[0]!.scrollIntoView({ block: 'center' });
      await wait(300);
      await page.screenshot({ path: `__shots__/codex-m2-relacionado-${w}.png` });
    }
    root?.unmount();
    document.body.innerHTML = '';

    mount('/codice/sucesos/cazarrecompensas');
    await wait(1000);
    const title = document.querySelector<HTMLElement>('.cx-hero-txt h2')!;
    expect(title.textContent).toBe('Cazarrecompensas');
    for (const el of [title, ...document.querySelectorAll<HTMLElement>('.cx-li span, .cx-mini b')]) expect(getComputedStyle(el).hyphens).toBe('auto');
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    if (import.meta.env['VITE_CODEX_SHOTS']) await page.screenshot({ path: `__shots__/codex-m2-cazarrecompensas-${w}.png` });
  }, 120_000);
}
