import type { OstManifest, OstTrack } from '@galaxy/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MusicRehearsal } from '../src/admin/MusicRehearsal';
import { copy } from '../src/copy/es';
import { FakeAudioContext } from './fake-audio';
import { pickOption } from './pick';
import { LocationProbe, renderAt } from './render';

// The OST tab of the music Ensayo (lote 1.1, PR13): always there, with or without tracks. It says which of the guide's
// files are there and which are missing (or lack a format, or their pistas.json entry), whether Ajustes offers the
// style yet, plays any piece with its layers by intensity or alone, fires the stingers, jumps to the seam and shows
// the output level.

const lib = vi.hoisted(() => ({ files: [] as string[], pistas: [] as string[], problems: [] as string[] }));
vi.mock('../src/audio/music/ost/found', async () => {
  const { ostLibrary } = await vi.importActual<typeof import('../src/audio/music/ost/library')>('../src/audio/music/ost/library');
  const build = () => {
    const found: Record<string, string> = {};
    for (const f of lib.files) found[`ost/${f}`] = `/${f}`;
    const pistas: Record<string, OstTrack> = {};
    for (const id of lib.pistas) pistas[id] = { bpm: 120, compas: '4/4', compases: 8, ganancia: 0 };
    return ostLibrary(found, { pistas } as OstManifest, 'ogg');
  };
  return { ostFound: build, ostManifestProblems: () => lib.problems };
});

// Every engine the deck makes is counted as it is disposed (the real engine underneath).
const engines = vi.hoisted(() => ({ disposed: 0 }));
vi.mock('../src/audio/music/ost', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/audio/music/ost')>();
  return {
    ...real,
    createOstEngine: (...args: Parameters<typeof real.createOstEngine>) => {
      const e = real.createOstEngine(...args);
      const dispose = e.dispose.bind(e);
      return Object.assign(e, {
        dispose: () => {
          engines.disposed++;
          dispose();
        },
      });
    },
  };
});

const t = copy.admin.music.ost;
const both = (ids: string[]) => ids.flatMap((id) => [`${id}.ogg`, `${id}.m4a`]);
const SECTOR = [0, 1, 2, 3].map((l) => `sectores/hielo-capa${l}`);
const MINIMUM = ['menu/menu-1', ...SECTOR, 'nucleos/glaciar-capa0', 'nucleos/glaciar-capa3', 'resultados/extraccion', 'resultados/caida'];
const STINGERS = ['remates/capa', 'remates/extraccion', 'remates/nucleo-cayendo', 'remates/nucleo-derrotado'];

beforeEach(() => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new ArrayBuffer(8))));
  // jsdom has no media playback: the menu's stream just reports it plays.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
});
afterEach(() => {
  lib.files = [];
  lib.pistas = [];
  lib.problems = [];
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const open = () => renderAt('/admin/musica?pestana=ost', { '/admin/musica': <><MusicRehearsal /><LocationProbe /></> });

test('sin pistas, la pestaña OST está y dice todo lo que falta', async () => {
  const user = userEvent.setup();
  renderAt('/admin/musica', { '/admin/musica': <><MusicRehearsal /><LocationProbe /></> });
  expect(screen.getByRole('tab', { name: copy.admin.music.tab.generated })).toHaveAttribute('aria-selected', 'true');
  await user.click(screen.getByRole('tab', { name: copy.admin.music.tab.ost }));
  expect(screen.getByTestId('location')).toHaveTextContent('pestana=ost');
  expect(screen.getByText(t.count(0, 51))).toBeInTheDocument();
  const state = screen.getByRole('note');
  expect(state).toHaveTextContent(t.notReady);
  for (const part of Object.values(t.minimum)) expect(state).toHaveTextContent(part);
  const files = screen.getByRole('region', { name: t.files });
  expect(within(files).getAllByText(t.status.missing)).toHaveLength(51);
  expect(within(files).getByText(`${t.status.missing}. ${t.status.optional}`)).toBeInTheDocument();
  expect(within(files).getByText('nucleo-cayendo')).toBeInTheDocument();
  expect(screen.getByText(t.empty)).toBeInTheDocument();
  // Back to the generated music, with its own controls.
  await user.click(screen.getByRole('tab', { name: copy.admin.music.tab.generated }));
  expect(screen.getByTestId('location')).not.toHaveTextContent('pestana');
  expect(screen.getByRole('button', { name: copy.admin.music.reseed })).toBeInTheDocument();
});

test('distingue lo que está, lo que le falta un formato o su entrada y los nombres que no son de la guía', () => {
  lib.files = [...both(MINIMUM), 'tienda/tienda.ogg', 'sala/sala.ogg', 'sala/sala.m4a', 'menu/menu-9.ogg'];
  lib.pistas = [...MINIMUM, 'tienda/tienda'];
  lib.problems = ['tienda/tienda: un bucle necesita bpm y compases'];
  open();
  expect(screen.getByText(t.count(MINIMUM.length, 51))).toBeInTheDocument();
  expect(screen.getByRole('note')).toHaveTextContent(t.ready);
  const files = screen.getByRole('region', { name: t.files });
  expect(within(files).getByText('tienda').closest('li')).toHaveTextContent(t.status.oneFormat('m4a'));
  expect(within(files).getByText('sala').closest('li')).toHaveTextContent(t.status.noEntry);
  expect(within(files).getByText('hielo-capa2').closest('li')).toHaveTextContent(t.status.ok);
  expect(screen.getByRole('alert')).toHaveTextContent('tienda/tienda: un bucle necesita bpm y compases');
  expect(screen.getByText('menu/menu-9')).toBeInTheDocument();
});

test('toca una pieza con sus capas por intensidad o una sola, lanza los remates y mide el nivel', async () => {
  const user = userEvent.setup();
  lib.files = both([...MINIMUM, ...STINGERS]);
  lib.pistas = [...MINIMUM, ...STINGERS];
  open();
  const deck = screen.getByRole('region', { name: t.deck });
  await pickOption(user, within(deck).getByRole('combobox', { name: t.piece }), t.names.sector(t.places.hielo!));
  await user.click(within(deck).getByRole('radio', { name: t.intensities[3] }));
  // Nothing plays yet: the stingers and the seam wait for it.
  expect(within(deck).getByRole('button', { name: t.seam })).toBeDisabled();
  await user.click(within(deck).getByRole('button', { name: copy.admin.music.play }));
  const status = within(deck).getByRole('status');
  await waitFor(() => expect(status).toHaveTextContent(t.names.sector(t.places.hielo!)));
  await user.click(within(deck).getByRole('radio', { name: t.layer(2) }));
  await user.click(within(deck).getByRole('button', { name: t.seam }));
  await user.click(within(deck).getByRole('button', { name: t.stinger.layer }));
  // Its file is not there: the button says so by being off.
  expect(within(deck).getByRole('button', { name: t.stinger.death })).toBeDisabled();
  await user.click(within(deck).getByRole('radio', { name: t.seconds(5) }));
  await user.click(within(deck).getByRole('button', { name: t.fall }));
  const meter = within(deck).getByRole('meter', { name: t.meter });
  expect(meter).toHaveAttribute('aria-valuemin', '-60');
  await waitFor(() => expect(meter.getAttribute('aria-valuetext')).toContain('dBFS'));
  // A Núcleo: its phase instead of the intensity.
  await pickOption(user, within(deck).getByRole('combobox', { name: t.piece }), t.names.nucleo(t.places.glaciar!));
  expect(within(deck).getByRole('radiogroup', { name: t.phase })).toBeInTheDocument();
  expect(within(deck).queryByRole('radiogroup', { name: t.intensity })).toBeNull();
  await user.click(within(deck).getByRole('button', { name: copy.admin.music.stop }));
  expect(within(deck).getByRole('status')).toHaveTextContent(t.idle);
});

// Beta 1.2, M2: stopping lets the take fade out before its engine goes, on a timer nobody kept: leaving the page with a
// piece playing left it to fire later. Leaving disposes it at once, and only once.
test('al salir del ensayo con una pieza sonando, su motor se libera al momento y una sola vez', async () => {
  const user = userEvent.setup();
  lib.files = both([...MINIMUM, ...STINGERS]);
  lib.pistas = [...MINIMUM, ...STINGERS];
  const view = open();
  const deck = screen.getByRole('region', { name: t.deck });
  await user.click(within(deck).getByRole('button', { name: copy.admin.music.play }));
  await waitFor(() => expect(within(deck).getByRole('button', { name: copy.admin.music.stop })).toBeInTheDocument());
  const before = engines.disposed;
  view.unmount();
  expect(engines.disposed).toBe(before + 1);
  await new Promise((r) => setTimeout(r, 1400));
  expect(engines.disposed).toBe(before + 1);
});
