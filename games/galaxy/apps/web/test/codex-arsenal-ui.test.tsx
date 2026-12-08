import type { CodexProgress, ProbeCard } from '@galaxy/shared';
import { type Content, DEFAULT_CONTENT } from '@galaxy/sim';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CodexScreen } from '../src/codex/CodexScreen';
import { codexEntries } from '../src/codex/entries';
import { copy } from '../src/copy/es';
import { jsonResponse, mockApi, renderAt } from './render';

// The Códice's Arsenal and Sondas on screen (1.1, C2; DESIGN_SYSTEM §8 septvicies): the Arsenal always open with its
// filters by kind and element; a weapon's page with its live numbers, its table and its recipe leading to the passive
// and the evolution; a probe locked until the hangar says it is yours, and then its quirk, its numbers and its skins.

const t = copy.codex;
const a = t.arsenal;
const fresh: CodexProgress = { sectors: {}, bossKills: 0, maxDepth: 0, level: 1 };
const routes = { '/codice': <CodexScreen />, '/codice/:seccion': <CodexScreen />, '/codice/:seccion/:id': <CodexScreen /> };
const fmt = (n: number) => new Intl.NumberFormat('es-ES').format(n);

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

function card(id: string, over: Partial<ProbeCard> = {}): ProbeCard {
  const p = DEFAULT_CONTENT.probes.find((x) => x.id === id)!;
  return {
    id,
    name: p.name,
    description: p.description,
    sprite: p.sprite,
    hp: p.hp,
    speed: p.speed,
    weapon: { id: p.weapon, name: p.weapon, icon: '' },
    quirk: p.quirk,
    unlocked: false,
    condition: null,
    progress: 0,
    level: 1,
    maxLevel: 10,
    next: null,
    bonuses: [],
    variant: p.weapon,
    variants: [],
    skin: null,
    skins: [],
    runs: 0,
    ...over,
  };
}

function open(path: string, o: { content?: Content; probes?: ProbeCard[] } = {}) {
  mockApi({
    'GET /galaxy/api/codex': () => jsonResponse(200, fresh),
    ...(o.content ? { 'GET /galaxy/api/content': () => jsonResponse(200, { version: 9, content: o.content }) } : {}),
    ...(o.probes ? { 'GET /galaxy/api/hangar': () => jsonResponse(200, { sectors: [], probes: o.probes }) } : {}),
  });
  return renderAt(path, routes);
}

test('el Arsenal está abierto desde el principio y filtra por tipo y por elemento', async () => {
  open('/codice/arsenal');
  expect(await screen.findByRole('heading', { name: t.sections.arsenal!.name })).toBeInTheDocument();
  const chips = within(screen.getByRole('toolbar', { name: t.filter }));
  for (const label of [a.all, a.chips.weapon!, a.chips.evolution!, a.chips.variant!, a.chips.passive!, copy.hangar.elements.burn]) expect(chips.getByRole('button', { name: new RegExp(`^${label}`) })).toBeInTheDocument();
  const total = DEFAULT_CONTENT.weapons.length + DEFAULT_CONTENT.passives.length;
  expect(screen.getAllByRole('listitem')).toHaveLength(total);
  // Nothing locked: every card leads to its page.
  expect(screen.getByRole('link', { name: /^Pulso láser/ })).toHaveAttribute('href', '/codice/arsenal/pulse');
  expect(screen.queryByText(t.locked)).toBeNull();
  await userEvent.click(chips.getByRole('button', { name: new RegExp(`^${copy.hangar.elements.burn}`) }));
  const burning = DEFAULT_CONTENT.weapons.filter((w) => w.element === 'burn');
  expect(screen.getAllByRole('listitem')).toHaveLength(burning.length);
  expect(screen.getByRole('link', { name: /Onda ígnea/ })).toBeInTheDocument();
});

test('la página de un arma enseña sus números publicados, su tabla y su receta con enlaces', async () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.weapons.find((w) => w.id === 'pulse')!.levels[0]!.damage = 4321;
  open('/codice/arsenal/pulse', { content: live });
  expect(await screen.findByRole('heading', { name: 'Pulso láser' })).toBeInTheDocument();
  expect(await screen.findAllByText(fmt(4321))).toHaveLength(2);
  expect(screen.getByRole('link', { name: 'Volver a Arsenal' })).toHaveAttribute('href', '/codice/arsenal');
  expect(screen.getByRole('table')).toBeInTheDocument();
  const recipe = within(screen.getByRole('heading', { name: a.recipe.own }).closest('section')!);
  expect(recipe.getByRole('link', { name: /Condensador/ })).toHaveAttribute('href', '/codice/arsenal/capacitor');
  expect(recipe.getByRole('link', { name: /Tormenta de pulsos/ })).toHaveAttribute('href', '/codice/arsenal/pulse-storm');
  const variants = within(screen.getByRole('heading', { name: a.variants }).closest('section')!);
  expect(variants.getByRole('link', { name: /Pulso gélido/ })).toHaveAttribute('href', '/codice/arsenal/pulse-frost');
  expect(screen.getByRole('heading', { name: a.use })).toBeInTheDocument();
  expect(screen.getByText(a.kindTips.bolt!)).toBeInTheDocument();
});

test('una sonda que no es tuya no enseña su nombre ni sus números', async () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.probes.find((p) => p.id === 'anchor')!.hp = 4567;
  open('/codice/sondas/anchor', { content: live, probes: [card('lumen', { unlocked: true }), card('anchor', { condition: { stat: 'maxDepth', value: 4 }, progress: 0.5 })] });
  expect(await screen.findByText(t.probes.hints.maxDepth!(4))).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: t.locked })).toBeInTheDocument();
  expect(screen.getByText(t.probes.steps.maxDepth!(2, 4))).toBeInTheDocument();
  expect(screen.queryByText(/Áncora/)).toBeNull();
  expect(screen.queryByText(fmt(4567))).toBeNull();
});

test('una sonda tuya enseña su rasgo, sus números publicados, su arma y sus aspectos', async () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.probes.find((p) => p.id === 'lumen')!.hp = 1234;
  open('/codice/sondas/lumen', { content: live, probes: [card('lumen', { unlocked: true, level: 3, skins: ['skin-lumen-aurora'] })] });
  expect(await screen.findByRole('heading', { name: 'Lumen' })).toBeInTheDocument();
  expect(await screen.findByText(fmt(1234))).toBeInTheDocument();
  expect(screen.getByText(t.probes.quirks.magnet!)).toBeInTheDocument();
  const kit = within(screen.getByRole('heading', { name: t.probes.weapon }).closest('section')!);
  expect(kit.getByRole('link', { name: /^Pulso láser/ })).toHaveAttribute('href', '/codice/arsenal/pulse');
  const skins = within(screen.getByRole('list', { name: t.probes.skinsLabel('Lumen') }));
  expect(skins.getByText(t.probes.skinBase)).toBeInTheDocument();
  expect(skins.getByText('Lumen aurora', { exact: false })).toBeInTheDocument();
  // The ones you lack: a silhouette and where they come from, not their name.
  expect(skins.getAllByText(t.probes.skinLocked).length).toBeGreaterThan(0);
  expect(skins.queryByText(/de chatarra/)).toBeNull();
  expect(screen.getByText(t.probes.level(3, 10))).toBeInTheDocument();
});

test('las secciones nuevas no llenan lo nuevo de quien ya conocía el Códice', async () => {
  // A device that saw the Códice before C2: what was open then is marked, without section marks.
  const before = codexEntries().filter((e) => !['arsenal', 'probes'].includes(e.section) && e.open(fresh));
  localStorage.setItem('galaxy.codex.seen', JSON.stringify(Object.fromEntries(before.map((e) => [e.id, { at: 0, read: true }]))));
  // The hangar answers after the Códice: until then nobody knows which probes are yours.
  let release = () => {};
  const gate = new Promise<void>((r) => {
    release = r;
  });
  const hangar = () => gate.then(() => jsonResponse(200, { sectors: [], probes: [card('lumen', { unlocked: true })] }));
  mockApi({ 'GET /galaxy/api/codex': () => jsonResponse(200, fresh), 'GET /galaxy/api/hangar': hangar as unknown as () => Response });
  renderAt('/codice/arsenal', routes);
  expect(await screen.findByRole('link', { name: /^Pulso láser/ })).toBeInTheDocument();
  release();
  // The Sondas are noted once the hangar said which probes are yours: the one you have is known, not new.
  await waitFor(() => expect(localStorage.getItem('galaxy.codex.seen')).toContain('section:probes'));
  expect(JSON.parse(localStorage.getItem('galaxy.codex.seen')!)['probe-lumen']).toEqual({ at: 0, read: true });
  expect(screen.queryByText(t.isNew)).toBeNull();
  const nav = within(screen.getByRole('navigation', { name: t.nav }));
  expect(nav.queryByRole('img', { name: t.newDot })).toBeNull();
});
