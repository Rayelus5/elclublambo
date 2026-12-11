import type { OstManifest, OstTrack } from '@galaxy/shared';
import { act, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { claimMusicScene, musicChoices, musicKind, musicScene, ostRevealUrls, startMusic, stopMusic, useMusicScene } from '../src/audio/music';
import { setSettings } from '../src/audio/mixer';
import { ostLibrary } from '../src/audio/music/ost/library';
import { copy } from '../src/copy/es';
import { SettingsScreen } from '../src/hub/SettingsScreen';
import { getPrefs, resetPrefs, setPrefs } from '../src/settings/prefs';
import { proStems } from '../src/scanner/pro/sounds';
import { FakeAudioContext, fakeContext } from './fake-audio';
import { renderAt } from './render';

// The «OST» style in Ajustes (lote 1.1, PR13): offered only once the minimum the guide names is there (a menu piece, a
// sector with its 4 layers, a Núcleo theme and both results); chosen but not ready, Ambiente espacial plays. The screens
// say their context with useMusicScene: the innermost one mounted holds, and the menu is what is left.

const lib = vi.hoisted(() => ({ ids: [] as string[] }));
vi.mock('../src/audio/music/ost/found', async () => {
  const { ostLibrary: make } = await vi.importActual<typeof import('../src/audio/music/ost/library')>('../src/audio/music/ost/library');
  const build = () => {
    const found: Record<string, string> = {};
    const pistas: Record<string, OstTrack> = {};
    for (const id of lib.ids) {
      found[`ost/${id}.ogg`] = `/${id}.ogg`;
      pistas[id] = { bpm: 96, compas: '4/4', compases: 16, ganancia: 0 };
    }
    return make(found, { pistas } as OstManifest, 'ogg');
  };
  return { ostFound: build, ostManifestProblems: () => [] };
});

const MINIMUM = ['menu/menu-1', ...[0, 1, 2, 3].map((l) => `sectores/hielo-capa${l}`), 'nucleos/glaciar-capa0', 'nucleos/glaciar-capa3', 'resultados/extraccion', 'resultados/caida'];
const REVEAL = ['escaner/revelado-base', 'escaner/revelado-rara', 'escaner/revelado-epica', 'escaner/revelado-legendaria'];
const t = copy.settings;

beforeEach(() => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  setSettings({ music: 0.5, muted: false });
});
afterEach(() => {
  stopMusic();
  lib.ids = [];
  resetPrefs();
  localStorage.clear();
  vi.unstubAllGlobals();
});

test('Ajustes solo ofrece «OST» cuando está lo mínimo', async () => {
  expect(musicChoices()).not.toContain('ost');
  lib.ids = MINIMUM.slice(1);
  expect(musicChoices()).not.toContain('ost');
  lib.ids = MINIMUM;
  expect(musicChoices()).toContain('ost');
  expect(t.musicStyles.ost).toBe('OST');
  renderAt('/ajustes?seccion=sonido', { '/ajustes': <SettingsScreen /> });
  const row = screen.getByText(t.musicStyle).closest('.setting') as HTMLElement;
  setPrefs({ musicStyle: 'ost' });
  expect(await within(row).findByRole('combobox')).toHaveTextContent('OST');
});

test('elegida y no lista, suena Ambiente espacial; lista, suena la banda sonora', () => {
  setPrefs({ musicStyle: 'ost' });
  expect(getPrefs().musicStyle).toBe('ost');
  startMusic();
  expect(musicKind()).toBe('generated');
  stopMusic();
  lib.ids = MINIMUM;
  // A style change reaches the music from the next start (and at once while it plays).
  setPrefs({ musicStyle: 'ambient' });
  setPrefs({ musicStyle: 'ost' });
  startMusic();
  expect(musicKind()).toBe('ost');
  setPrefs({ musicStyle: 'lofi' });
  expect(musicKind()).toBe('generated');
});

test('con la OST, el revelado del escáner usa sus capas; sin ella o sin las cuatro, no', () => {
  lib.ids = [...MINIMUM, ...REVEAL];
  expect(ostRevealUrls()).toBeNull();
  setPrefs({ musicStyle: 'ost' });
  expect(ostRevealUrls()).toEqual(REVEAL.map((id) => `/${id}.ogg`));
  lib.ids = [...MINIMUM, ...REVEAL, 'escaner/revelado-mitica'];
  expect(ostRevealUrls()).toHaveLength(5);
  lib.ids = [...MINIMUM, ...REVEAL.slice(0, 3)];
  expect(ostRevealUrls()).toBeNull();
});

test('el escáner pro toca el revelado de la OST cuando es el estilo', async () => {
  lib.ids = [...MINIMUM, ...REVEAL];
  setPrefs({ musicStyle: 'ost' });
  const fetch = vi.fn(async (_url: string) => new Response(new ArrayBuffer(8)));
  vi.stubGlobal('fetch', fetch);
  const ctx = fakeContext();
  const layers = await proStems(ctx);
  expect(layers).toHaveLength(4);
  expect(fetch.mock.calls.map(([u]) => u)).toEqual(REVEAL.map((id) => `/${id}.ogg`));
});

function Screen({ kind }: { kind: 'shop' | 'station' | 'lobby' }) {
  useMusicScene(kind === 'lobby' ? { kind, biome: 'reef' } : { kind });
  return null;
}

test('cada pantalla dice su contexto; la de dentro manda y al salir queda la de fuera, o el menú', () => {
  expect(musicScene()).toEqual({ kind: 'menu' });
  const { rerender, unmount } = render(<Screen kind="shop" />);
  expect(musicScene()).toEqual({ kind: 'shop' });
  rerender(<Screen kind="lobby" />);
  expect(musicScene()).toEqual({ kind: 'lobby', biome: 'reef' });
  // A run over the lobby, updated as it goes; when it ends the lobby is back.
  const claim = claimMusicScene(null);
  expect(musicScene()).toEqual({ kind: 'lobby', biome: 'reef' });
  act(() => claim.set({ kind: 'run', biome: 'reef', boss: null, intensity: 2, choosing: false, paused: false }));
  expect(musicScene()).toMatchObject({ kind: 'run', intensity: 2 });
  claim.release();
  expect(musicScene()).toEqual({ kind: 'lobby', biome: 'reef' });
  unmount();
  expect(musicScene()).toEqual({ kind: 'menu' });
});

// Beta 1.2: a screen whose context changes (the lobby choosing another sector) keeps its place in the stack: before,
// its claim was made anew and went on top of the screen inside it.
test('si cambia el contexto de una pantalla de fuera, la de dentro sigue mandando', () => {
  function Lobby({ biome }: { biome: 'reef' | 'ice' }) {
    useMusicScene({ kind: 'lobby', biome });
    return null;
  }
  const outer = render(<Lobby biome="reef" />);
  const inner = render(<Screen kind="shop" />);
  expect(musicScene()).toEqual({ kind: 'shop' });
  outer.rerender(<Lobby biome="ice" />);
  expect(musicScene()).toEqual({ kind: 'shop' });
  inner.unmount();
  // The outer one says its new context.
  expect(musicScene()).toEqual({ kind: 'lobby', biome: 'ice' });
  outer.unmount();
  expect(musicScene()).toEqual({ kind: 'menu' });
});

test('sin ninguna pista, la biblioteca de verdad está vacía y el juego sigue como siempre', async () => {
  const real = await vi.importActual<typeof import('../src/audio/music/ost/found')>('../src/audio/music/ost/found');
  expect(real.ostFound().count).toBe(0);
  expect(real.ostFound().ready).toBe(false);
  expect(real.ostManifestProblems()).toEqual([]);
  expect(ostLibrary({}, { pistas: {} }, 'ogg').ready).toBe(false);
});
