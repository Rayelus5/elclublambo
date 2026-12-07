import type { OnboardingView, StationView, TutorialView } from '@galaxy/shared';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { copy } from '../src/copy/es';
import { parseRich } from '../src/perkins/rich';
import { richPlain } from '../src/perkins/RichText';
import { setPrefs } from '../src/settings/prefs';
import { setStationCelebrating } from '../src/station/celebrating';
import { emitTour } from '../src/tour/bus';
import { chapterSteps, resumeAt, type TourCtx } from '../src/tour/steps';
import { TourProvider } from '../src/tour/TourProvider';
import { jsonResponse, mockApi, renderAt } from './render';

// The guided tour (GDD §12.2; polish phase 3, tutorial v2): PERKINS's cards, one step at a time under the chapter's
// name, moved by «Siguiente», by what the player does or by where they go; skippable; a pill brings a wandering player
// back; a celebration at the end. With reduced motion the cards' text is there at once (one press moves on).
beforeEach(() => setPrefs({ motion: 'reduced' }));
afterEach(() => {
  vi.unstubAllGlobals();
  setPrefs({ motion: 'system' });
});

const t = copy.tour;
const me = { id: 'a1', username: 'nuevo', roles: [] };
const fresh: OnboardingView = { probeTest: true, firstRun: false, welcomePulls: false, repairRoom: false, equipRelic: false };

/** A new player's station: the refinery at level 1 and empty, the antenna broken, the material of their first run. */
function station(over: { refinery?: Partial<StationView['refinery']>; antenna?: Partial<StationView['antenna']>; material?: number } = {}): StationView {
  return {
    rooms: [
      { id: 'refinery', state: 'working', level: 1, maxLevel: 5, next: null },
      { id: 'antenna', state: over.antenna?.level ? 'working' : 'broken', level: over.antenna?.level ?? 0, maxLevel: 5, next: { cost: { components: 30, coins: 0 } } },
    ],
    refinery: { level: 1, rate: 20, capacity: 150, queue: 0, ready: 0, nextAt: null, ...over.refinery },
    antenna: { level: 0, rate: 0.125, capHours: 8, accrued: 0, fullAt: null, ...over.antenna },
    wallet: { coins: 0, dust: 0, signal: 0, material: over.material ?? 48, components: 30 } as StationView['wallet'],
  };
}

/** The tutorial's server. `puts` gets what the player did (skip, advance…); `saved`, each step the tour kept. */
function api(base: Pick<TutorialView, 'status' | 'chapter' | 'gift'> & Partial<TutorialView>, puts: unknown[] = [], extra: Parameters<typeof mockApi>[0] = {}, saved: unknown[] = []) {
  const view: TutorialView = { step: null, rush: true, tips: [], stationOffer: false, replay: null, ...base };
  return mockApi({
    'GET /galaxy/api/auth/me': () => jsonResponse(200, me),
    'GET /galaxy/api/tutorial': () => jsonResponse(200, view),
    'GET /galaxy/api/onboarding': () => jsonResponse(200, fresh),
    'GET /galaxy/api/station': () => jsonResponse(200, station()),
    'PUT /galaxy/api/tutorial': (body) => {
      const b = body as { action: string; chapter?: TutorialView['chapter'] };
      (b.action === 'step' ? saved : puts).push(body);
      return jsonResponse(200, b.action === 'skip' ? { ...view, status: 'skipped' } : { ...view, chapter: b.chapter ?? view.chapter });
    },
    ...extra,
  });
}

/** A screen with the marks the tour points at, and the tour over it. */
function Screen({ marks }: { marks: string[] }) {
  return (
    <>
      {marks.map((m) => (
        <button key={m} type="button" data-tour={m}>
          {m}
        </button>
      ))}
      <TourProvider />
    </>
  );
}

const card = () => screen.getByRole('dialog', { name: t.label });
/** A card's text as a screen reader hears it (the chips' words, without the marks). */
const plain = (text: string) => richPlain(parseRich(text));
const said = (text: string) => screen.findByText(plain(text), { selector: '.sr-only' });

test('las tarjetas del inicio avanzan con Siguiente y dicen el capítulo, sin contar los pasos', async () => {
  api({ status: 'active', chapter: 'hub', gift: 0 });
  renderAt('/', { '/': <Screen marks={['wallet', 'play', 'home', 'scanner']} /> });
  expect(await said(t.hub.hello)).toBeInTheDocument();
  expect(within(card()).getByText(t.chapters.hub!)).toBeInTheDocument();
  expect(within(card()).queryByText(/\d+ de \d+/)).toBeNull();
  await userEvent.click(within(card()).getByRole('button', { name: t.next }));
  expect(await said(t.hub.wallet)).toBeInTheDocument();
  // Resources are chips with their icon, in their colour.
  expect(card().querySelector('.pk-typed .pk-res.k-dust')).not.toBeNull();
});

test('un paso de acción no tiene Siguiente y deja usar lo señalado', async () => {
  api({ status: 'active', chapter: 'hub', gift: 0 });
  renderAt('/', { '/': <Screen marks={['wallet', 'play', 'home', 'scanner']} /> });
  for (const text of [t.hub.hello, t.hub.wallet, t.hub.play, t.hub.home]) {
    await said(text);
    await userEvent.click(within(card()).getByRole('button', { name: t.next }));
  }
  const region = await screen.findByRole('region', { name: t.label });
  expect(within(region).getByText(plain(t.hub.scanner), { selector: '.sr-only' })).toBeInTheDocument();
  expect(within(region).getByText(t.hub.scannerHint)).toBeInTheDocument();
  expect(within(region).queryByRole('button', { name: t.next })).toBeNull();
});

test('saltar pide confirmación y lo guarda en el servidor', async () => {
  const puts: unknown[] = [];
  api({ status: 'active', chapter: 'hub', gift: 0 }, puts);
  renderAt('/', { '/': <Screen marks={[]} /> });
  await said(t.hub.hello);
  await userEvent.click(within(card()).getByRole('button', { name: t.skip }));
  const ask = screen.getByRole('alertdialog', { name: t.skipTitle });
  // The card steps aside while asking (its veil would cover the question).
  expect(screen.queryByRole('dialog', { name: t.label })).toBeNull();
  await userEvent.click(within(ask).getByRole('button', { name: t.skipConfirm }));
  await vi.waitFor(() => expect(puts).toEqual([{ action: 'skip' }]));
  await vi.waitFor(() => expect(screen.queryByText(t.hub.hello, { selector: '.sr-only' })).toBeNull());
});

// The exact step (tutorial v2, delivery E): each step reached is kept on the server, once, and a reload resumes there.
test('el tutorial guarda en el servidor cada paso al que llegas, una vez', async () => {
  const saved: unknown[] = [];
  api({ status: 'active', chapter: 'hub', gift: 0 }, [], {}, saved);
  renderAt('/', { '/': <Screen marks={['wallet', 'play']} /> });
  await said(t.hub.hello);
  await vi.waitFor(() => expect(saved).toEqual([{ action: 'step', chapter: 'hub', step: 'hub-hello' }]));
  await userEvent.click(within(card()).getByRole('button', { name: t.next }));
  await said(t.hub.wallet);
  await userEvent.click(within(card()).getByRole('button', { name: t.next }));
  await said(t.hub.play);
  await vi.waitFor(() =>
    expect(saved).toEqual([
      { action: 'step', chapter: 'hub', step: 'hub-hello' },
      { action: 'step', chapter: 'hub', step: 'hub-wallet' },
      { action: 'step', chapter: 'hub', step: 'hub-play' },
    ]),
  );
});

test('al recargar, el tutorial sigue en el paso guardado sin volver a guardarlo', async () => {
  const saved: unknown[] = [];
  api({ status: 'active', chapter: 'hub', gift: 0, step: 'hub-play' }, [], {}, saved);
  renderAt('/', { '/': <Screen marks={['wallet', 'play', 'home']} /> });
  expect(await said(t.hub.play)).toBeInTheDocument();
  expect(screen.queryByText(plain(t.hub.hello), { selector: '.sr-only' })).toBeNull();
  await userEvent.click(within(card()).getByRole('button', { name: t.next }));
  await said(t.hub.home);
  await vi.waitFor(() => expect(saved).toEqual([{ action: 'step', chapter: 'hub', step: 'hub-home' }]));
});

test('si el paso guardado ya no toca (la revelación tras las tiradas de bienvenida), sigue en el siguiente', async () => {
  api({ status: 'active', chapter: 'scanner', gift: 0, step: 'scan-reveal' }, [], {
    'GET /galaxy/api/onboarding': () => jsonResponse(200, { ...fresh, welcomePulls: true }),
  });
  renderAt('/escaner', { '/escaner': <Screen marks={['odds', 'pity', 'pull10']} /> });
  expect(await screen.findByRole('button', { name: t.scanner.toHangar })).toBeInTheDocument();
});

test('un paso que espera algo avanza cuando la pantalla lo cuenta', async () => {
  api({ status: 'active', chapter: 'scanner', gift: 0 });
  renderAt('/escaner', { '/escaner': <Screen marks={['odds', 'pity', 'pull10']} /> });
  for (const text of [t.scanner.odds, t.scanner.pity]) {
    await said(text);
    await userEvent.click(within(card()).getByRole('button', { name: t.next }));
  }
  expect(await said(t.scanner.pull)).toBeInTheDocument();
  act(() => emitTour('scanner:pulled'));
  expect(await said(t.scanner.reveal)).toBeInTheDocument();
  act(() => emitTour('scanner:revealClosed'));
  expect(await screen.findByRole('button', { name: t.scanner.toHangar })).toBeInTheDocument();
});

test('terminar un capítulo lo cuenta al servidor y lo celebra', async () => {
  const puts: unknown[] = [];
  api({ status: 'active', chapter: 'run', gift: 0 }, puts);
  renderAt('/incursion', { '/incursion': <Screen marks={['loot']} /> });
  // The run's step is the arena's: no card, only the end of the run moves it.
  await new Promise((r) => setTimeout(r, 50));
  act(() => emitTour('run:ended'));
  await vi.waitFor(() => expect(puts).toEqual([{ action: 'advance', chapter: 'results' }]));
  expect(screen.getByRole('status')).toHaveTextContent(t.chapterDone(t.chapters.run ?? ''));
  expect(await said(t.results.loot)).toBeInTheDocument();
});

/** The station with its two machines: a room opens its panel (a dialog) with the marks the tour points at in it. */
function FakeStation() {
  const [open, setOpen] = useState<null | 'refinery' | 'antenna'>(null);
  const room = (id: 'refinery' | 'antenna') => () => {
    setOpen(id);
    emitTour(`station:opened:${id}`);
  };
  return (
    <>
      <button type="button" data-tour="room-refinery" onClick={room('refinery')}>
        Refinería
      </button>
      <button type="button" data-tour="room-antenna" onClick={room('antenna')}>
        Antena
      </button>
      {open ? (
        <div role="dialog" aria-label={`panel-${open}`}>
          {open === 'refinery' ? ['refinery-meter', 'refinery-load', 'refinery-collect'].map((m) => <span key={m} data-tour={m} />) : <span data-tour="antenna-meter" />}
          <button type="button" onClick={() => setOpen(null)}>
            Cerrar
          </button>
        </div>
      ) : null}
      <TourProvider />
    </>
  );
}
const rate = copy.station.refinery.rate(20);
const nextButton = () => screen.getByRole('button', { name: t.next });

test('la estación enseña el ciclo, se carga la refinería, PERKINS la acelera, se recoge y se repara la antena', async () => {
  const puts: unknown[] = [];
  const rushes: unknown[] = [];
  api({ status: 'active', chapter: 'station', gift: 30 }, puts, {
    'POST /galaxy/api/tutorial/rush': (body) => {
      rushes.push(body);
      return jsonResponse(200, station({ refinery: { queue: 0, ready: 48 }, material: 0 }));
    },
  });
  renderAt('/estacion', { '/estacion': <FakeStation /> });
  await said(t.station.gift(30));
  await userEvent.click(nextButton());
  // The cycle, piece by piece, and material against components, in a wide card.
  await said(t.station.cycle.text);
  expect(screen.getByRole('img', { name: t.station.cycle.label })).toBeInTheDocument();
  expect(card()).toHaveClass('wide');
  await userEvent.click(nextButton());
  await said(t.station.vs.text);
  expect(screen.getByText(t.station.vs.material.title)).toBeInTheDocument();
  expect(screen.getByText(t.station.vs.components.title)).toBeInTheDocument();
  await userEvent.click(nextButton());
  await said(t.station.openRefinery);
  await userEvent.click(screen.getByRole('button', { name: 'Refinería' }));
  // Inside the panel the card docks in a corner and lights up what to press.
  expect(await said(t.station.load(48))).toBeInTheDocument();
  expect(screen.getByText(t.station.loadHint)).toBeInTheDocument();
  await vi.waitFor(() => expect(document.querySelector('[data-tour="refinery-load"]')).toHaveClass('pk-glow'));
  act(() => emitTour('station:refinery:loaded'));
  // PERKINS speeds up the first load himself, and the components are ready at once.
  expect(await said(t.station.rush(rate))).toBeInTheDocument();
  // (He lets the player read it first.)
  await vi.waitFor(() => expect(rushes).toHaveLength(1), { timeout: 3000 });
  expect(await screen.findByText(plain(t.station.collect), { selector: '.sr-only' }, { timeout: 3000 })).toBeInTheDocument();
  act(() => emitTour('station:refinery:collected'));
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  await said(t.station.antenna);
  await userEvent.click(screen.getByRole('button', { name: 'Antena' }));
  await said(t.station.repair(30, true));
  // Only the antenna's repair moves it on.
  act(() => emitTour('station:repaired:lab'));
  await new Promise((r) => setTimeout(r, 30));
  expect(screen.getByText(plain(t.station.repair(30, true)), { selector: '.sr-only' })).toBeInTheDocument();
  act(() => emitTour('station:repaired:antenna'));
  await said(t.station.signals(8));
  await userEvent.click(nextButton());
  await said(t.station.bye);
  await userEvent.click(nextButton());
  await vi.waitFor(() => expect(puts).toEqual([{ action: 'advance', chapter: 'done' }]));
  const party = await screen.findByRole('dialog', { name: t.finished });
  expect(within(party).getByText(t.finishedText)).toBeInTheDocument();
  await userEvent.click(within(party).getByRole('button', { name: t.finishedOk }));
  expect(screen.queryByRole('dialog', { name: t.finished })).toBeNull();
});

// Station effects (lote 1.1, PR8): while the station celebrates a repair, the tour keeps its next card back, and
// PERKINS speaks once the party is over.
test('mientras la estación celebra una reparación, la tarjeta del tutorial espera', async () => {
  api({ status: 'active', chapter: 'station', gift: 30, step: 'station-signals' });
  renderAt('/estacion', { '/estacion': <FakeStation /> });
  await said(t.station.signals(8));
  act(() => setStationCelebrating(true));
  expect(screen.queryByText(plain(t.station.signals(8)), { selector: '.sr-only' })).toBeNull();
  act(() => setStationCelebrating(false));
  expect(await said(t.station.signals(8))).toBeInTheDocument();
});

test('si cierras la refinería a medias, PERKINS te pide que la abras otra vez', async () => {
  api({ status: 'active', chapter: 'station', gift: 30 });
  renderAt('/estacion', { '/estacion': <FakeStation /> });
  for (const text of [t.station.gift(30), t.station.cycle.text, t.station.vs.text]) {
    await said(text);
    await userEvent.click(nextButton());
  }
  await said(t.station.openRefinery);
  await userEvent.click(screen.getByRole('button', { name: 'Refinería' }));
  await said(t.station.load(48));
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(await said(t.station.reopenRefinery)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Refinería' }));
  expect(await said(t.station.load(48))).toBeInTheDocument();
});

test('si ya usó el acelerón, la refinería trabaja sola y no se espera a recoger', async () => {
  const rushes: unknown[] = [];
  api({ status: 'active', chapter: 'station', gift: 30, rush: false }, [], {
    'POST /galaxy/api/tutorial/rush': () => {
      rushes.push(1);
      return jsonResponse(409, { error: 'tutorial_rush_unavailable' });
    },
  });
  renderAt('/estacion', { '/estacion': <FakeStation /> });
  for (const text of [t.station.gift(30), t.station.cycle.text, t.station.vs.text]) {
    await said(text);
    await userEvent.click(nextButton());
  }
  await said(t.station.openRefinery);
  await userEvent.click(screen.getByRole('button', { name: 'Refinería' }));
  await said(t.station.load(48));
  act(() => emitTour('station:refinery:loaded'));
  expect(await said(t.station.wait(rate))).toBeInTheDocument();
  await userEvent.click(nextButton());
  expect(await said(t.station.antenna)).toBeInTheDocument();
  expect(rushes).toEqual([]);
});

test('quien repite la estación no oye lo del regalo y acaba sin celebración, con su aviso', async () => {
  const puts: unknown[] = [];
  api({ status: 'active', chapter: 'station', gift: 30, replay: 'station', rush: false }, puts, {
    'GET /galaxy/api/station': () => jsonResponse(200, station({ antenna: { level: 2 }, material: 0 })),
  });
  renderAt('/estacion', { '/estacion': <FakeStation /> });
  expect(await said(t.station.again)).toBeInTheDocument();
  for (const text of [t.station.again, t.station.cycle.text, t.station.vs.text]) {
    await said(text);
    await userEvent.click(nextButton());
  }
  await said(t.station.openRefinery);
  await userEvent.click(screen.getByRole('button', { name: 'Refinería' }));
  // Nothing to load and no rush left: how the refinery works, then (the antenna works already) what signals are for.
  expect(await said(t.station.wait(rate))).toBeInTheDocument();
  await userEvent.click(nextButton());
  expect(await said(t.station.signals(8))).toBeInTheDocument();
  await userEvent.click(nextButton());
  await said(t.station.bye);
  await userEvent.click(nextButton());
  await vi.waitFor(() => expect(puts).toEqual([{ action: 'advance', chapter: 'done' }]));
  expect(screen.getByRole('status')).toHaveTextContent(t.chapterDone(t.chapters.station ?? ''));
  expect(screen.queryByRole('dialog', { name: t.finished })).toBeNull();
});

test('si el jugador se va a otra pantalla, una píldora le lleva de vuelta', async () => {
  api({ status: 'active', chapter: 'station', gift: 10 });
  renderAt('/coleccion', { '/coleccion': <Screen marks={[]} /> });
  const pill = await screen.findByRole('link', { name: t.pill(t.places.station ?? '') });
  expect(pill).toHaveAttribute('href', '/estacion');
  expect(screen.queryByRole('dialog', { name: t.label })).toBeNull();
});

test('el tour no aparece si se saltó ni en el panel de administración', async () => {
  const fetch = api({ status: 'skipped', chapter: 'hub', gift: 0 });
  renderAt('/', { '/': <Screen marks={[]} /> });
  await vi.waitFor(() => expect(fetch.mock.calls.some(([url]) => url === '/galaxy/api/tutorial')).toBe(true));
  expect(screen.queryByText(t.hub.hello, { selector: '.sr-only' })).toBeNull();
  vi.unstubAllGlobals();
  api({ status: 'active', chapter: 'hub', gift: 0 });
  renderAt('/admin', { '/admin': <Screen marks={[]} /> });
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.queryByText(t.hub.hello, { selector: '.sr-only' })).toBeNull();
});

// The welcome pulls are made by the very step that waits for the reveal to close: when the onboarding says they are
// done, that step must not vanish under the player (the chapter used to end, or restart on a reload).
const ctx = (over: Partial<TourCtx> = {}): TourCtx => ({ gift: 30, replay: false, rush: true, onboarding: fresh, station: station(), ...over });

test('el paso en el que estás no se salta aunque su condición se cumpla mientras', () => {
  const done = ctx({ onboarding: { ...fresh, welcomePulls: true } });
  expect(chapterSteps('scanner', null, done).map((s) => s.id)).toEqual(['scan-odds', 'scan-pity', 'scan-relics']);
  expect(chapterSteps('scanner', 'scan-reveal', done).map((s) => s.id)).toEqual(['scan-odds', 'scan-pity', 'scan-reveal', 'scan-relics']);
  expect(chapterSteps('scanner', 'scan-reveal', ctx()).map((s) => s.id)).toEqual(['scan-odds', 'scan-pity', 'scan-pull', 'scan-reveal', 'scan-relics']);
});

test('un paso guardado se retoma en su sitio, o en el primero que le sigue si este jugador ya no lo tiene', () => {
  const all = chapterSteps('station', null, ctx());
  expect(resumeAt(all, null)).toBe(0);
  expect(resumeAt(all, 'no-existe')).toBe(0);
  expect(all[resumeAt(all, 'station-load')]!.id).toBe('station-load');
  // Without material to load there is no loading step: it resumes at the next one the player has.
  const empty = chapterSteps('station', null, ctx({ station: station({ material: 0 }) }));
  expect(empty.map((s) => s.id)).not.toContain('station-load');
  const at = empty[resumeAt(empty, 'station-load')]!;
  expect(empty.indexOf(at)).toBeGreaterThan(empty.findIndex((s) => s.id === 'station-open-refinery'));
  // A step of another chapter, earlier in the tour, starts this one from its beginning.
  expect(resumeAt(all, 'hub-hello')).toBe(0);
});

test('los pasos de la estación siguen a la refinería y a la antena de cada jugador', () => {
  const ids = (c: TourCtx, here: string | null = null) => chapterSteps('station', here, c).map((s) => s.id.replace('station-', ''));
  const head = ['gift', 'cycle', 'vs', 'open-refinery'];
  const tail = ['open-antenna', 'repair', 'signals', 'bye'];
  // A new player: load, the rush, collect.
  expect(ids(ctx())).toEqual([...head, 'load', 'rush', 'collect', ...tail]);
  // The rush already used: the refinery works on its own and there is nothing to collect yet.
  expect(ids(ctx({ rush: false }))).toEqual([...head, 'load', 'wait', ...tail]);
  // Components waiting already: collect them.
  expect(ids(ctx({ rush: false, station: station({ refinery: { ready: 12 } }) }))).toEqual([...head, 'load', 'collect', ...tail]);
  // No material and a full queue: no load, the rush speeds up what is queued.
  expect(ids(ctx({ station: station({ refinery: { queue: 150 }, material: 0 }) }))).toEqual([...head, 'rush', 'collect', ...tail]);
  // Nothing at all to refine: how it works, and nothing to wait for.
  expect(ids(ctx({ station: station({ material: 0 }) }))).toEqual([...head, 'wait', ...tail]);
  // The antenna works already: straight to what signals are for.
  expect(ids(ctx({ station: station({ antenna: { level: 1 } }) }))).toEqual([...head, 'load', 'rush', 'collect', 'signals', 'bye']);
  // The step the player is on never vanishes (the rush used up under them).
  expect(ids(ctx({ rush: false, station: station({ refinery: { queue: 0, ready: 0 }, material: 0 }) }), 'station-rush')).toContain('rush');
});

