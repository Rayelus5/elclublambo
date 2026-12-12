import type { RunStart } from '@galaxy/shared';
import { DEFAULT_CONTENT, type Offer, offerFor, type Sim } from '@galaxy/sim';
import { act, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ArenaScreen, type RunEnd } from '../src/arena/ArenaScreen';
import { OUT_MS, RADIO_MS, radioLine } from '../src/arena/notices';
import { CARD_GUARD_MS } from '../src/ui/keys';
import { arenaZoom, markRadioSeen, radioSeen, setArenaZoom } from '../src/arena/settings';
import { createStage } from '../src/arena/stage/stage';
import { copy } from '../src/copy/es';
import { parseRich } from '../src/perkins/rich';
import { richPlain } from '../src/perkins/RichText';
import { keyLabels } from '../src/settings/keybinds';
import { useUi } from '../src/state/ui';

// The run in the browser (GDD §5.1–5.2, §15): the level-up choice, pause (also when the tab hides), abandoning with
// a confirmation, PERKINS on the radio once, an accessible HUD, and the end of the run. The PixiJS stage is replaced:
// jsdom has no WebGL, and the stage has its own browser test.

// The stage's zoom, as the fake stage keeps it: whole steps closer, from 0 to 2 (a 1280×720 screen).
const zoomed = { level: 0 };
/** The probe's death as the fake stage plays it: how long it lasts (0: not drawn), what a skip leaves, what it was asked. */
const dying = { length: 4.8, skip: null as number | null, variant: null as string | null };
vi.mock('../src/arena/stage/stage', () => ({
  createStage: vi.fn(async (_canvas: unknown, _content: unknown, opts: { zoom?: number }) => {
    zoomed.level = opts.zoom ?? 0;
    return {
      app: {},
      render: vi.fn(),
      feed: vi.fn(),
      resize: vi.fn(),
      camera: () => ({ zoom: 2, worldW: 640, worldH: 360, bars: 0, x: 0, y: 0 }),
      view: () => ({ zoom: 2, posX: 640, posY: 360, w: 1280, h: 720, camX: 0, camY: 0, bars: 0 }),
      zoom: (steps: number) => {
        zoomed.level = Math.min(2, Math.max(0, zoomed.level + steps));
      },
      zoomLevel: () => zoomed.level,
      aimShift: () => ({ x: 0, y: 0 }),
      die: (variant: string) => {
        dying.variant = variant;
        return dying.length;
      },
      skipDeath: () => dying.skip,
      destroy: vi.fn(),
    };
  }),
}));

const run: RunStart = {
  id: '00000000-0000-4000-8000-000000000001',
  seed: '424242',
  sector: 'outer-nebula',
  probe: 'lumen',
  relics: [],
  bonuses: [],
  variant: null,
  anomaly: null,
  skin: null,
  accountLevel: 1,
  content: DEFAULT_CONTENT,
  contentVersion: 0,
  startedAt: '2026-11-07T10:00:00.000Z',
};

/** A loop driven by hand: `frames(n)` runs n frames of 1/60 s. */
function manualClock() {
  let t = 0;
  let queued: ((now: number) => void)[] = [];
  return {
    now: () => t,
    schedule: (cb: (now: number) => void) => {
      queued.push(cb);
    },
    frames(n: number) {
      for (let i = 0; i < n; i++) {
        t += 1000 / 60;
        const q = queued;
        queued = [];
        act(() => q.forEach((cb) => cb(t)));
      }
    },
  };
}

let sim: Sim;
let ended: RunEnd | null;
let saved: RunEnd | null;
let clock: ReturnType<typeof manualClock>;

async function mount(r: RunStart = run) {
  ended = null;
  saved = null;
  clock = manualClock();
  const view = render(<ArenaScreen run={r} onEnd={(e) => (ended = e)} onSave={(e) => (saved = e)} clock={clock} onSim={(s) => (sim = s)} />);
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));
/** A radio line as PERKINS's channel reads it out: without «PERKINS: » and without its markup. */
const heard = (line: string) => richPlain(parseRich(radioLine(line).text));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  Object.assign(dying, { length: 4.8, skip: null, variant: null });
});
afterEach(() => {
  vi.useRealTimers();
});

test('la rueda del ratón sobre el campo acerca y aleja la vista, sin pasar de sus límites, y la próxima incursión empieza igual', async () => {
  await mount();
  const canvas = document.querySelector<HTMLCanvasElement>('canvas.arena-canvas')!;
  // Up comes closer; the page itself never scrolls.
  expect(fireEvent.wheel(canvas, { deltaY: -100 })).toBe(false);
  expect(zoomed.level).toBe(1);
  expect(arenaZoom()).toBe(1);
  fireEvent.wheel(canvas, { deltaY: -100 });
  fireEvent.wheel(canvas, { deltaY: -100 });
  expect(zoomed.level).toBe(2);
  // At the limit the extra turn is dropped: one notch down goes back at once.
  fireEvent.wheel(canvas, { deltaY: 100 });
  expect(zoomed.level).toBe(1);
  expect(arenaZoom()).toBe(1);
  // Ctrl+wheel is the browser's own zoom: left alone.
  expect(fireEvent.wheel(canvas, { deltaY: -100, ctrlKey: true })).toBe(true);
  expect(zoomed.level).toBe(1);
});

test('la vista empieza donde el jugador dejó la rueda', async () => {
  setArenaZoom(2);
  await mount();
  expect(zoomed.level).toBe(2);
});

// The owner (2026-11-14): in solo, as in a group run, 1, 2 and 3 take a card at once; Space no longer picks (it was a
// dash key), and nothing counts in the cards' first moment (a dash or a shot pressed as they open).
test('el diálogo de mejora aparece con la oferta, 2 la elige al instante, y la partida sigue', async () => {
  await mount();
  clock.frames(2);
  const p = sim.probes[0]!;
  p.pendingLevels = 1;
  p.offer = offerFor(sim, p);
  sim.status = 'choosing';
  tick(150);
  const dialog = screen.getByRole('dialog', { name: copy.arena.levelUp });
  const options = within(dialog).getAllByRole('radio');
  expect(options).toHaveLength(3);
  const wanted = p.offer[1]!;
  // Too soon: the cards have just opened.
  fireEvent.keyDown(window, { key: '2', code: 'Digit2' });
  clock.frames(2);
  expect(sim.status).toBe('choosing');
  tick(400);
  // Space takes nothing (not even the focused card).
  fireEvent.keyDown(window, { key: ' ', code: 'Space' });
  fireEvent.keyUp(window, { key: ' ', code: 'Space' });
  clock.frames(2);
  expect(sim.status).toBe('choosing');
  fireEvent.keyDown(window, { key: '2', code: 'Digit2' });
  expect(options[1]).toHaveAttribute('aria-checked', 'true');
  clock.frames(2);
  tick(150);
  expect(sim.status).toBe('running');
  const owned = wanted.kind === 'weapon' ? p.weapons : p.passives;
  expect(owned).toContainEqual(expect.objectContaining({ id: wanted.id, level: wanted.level }));
  expect(screen.queryByRole('dialog', { name: copy.arena.levelUp })).toBeNull();
});

test('Escape abre la pausa, Continuar la cierra, y ocultar la pestaña también pausa', async () => {
  await mount();
  clock.frames(5);
  fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
  expect(screen.getByRole('dialog', { name: copy.arena.pause })).toBeInTheDocument();
  const t = sim.tick;
  clock.frames(30);
  expect(sim.tick).toBe(t);
  fireEvent.click(screen.getByRole('button', { name: copy.arena.resume }));
  expect(screen.queryByRole('dialog', { name: copy.arena.pause })).toBeNull();
  clock.frames(5);
  expect(sim.tick).toBeGreaterThan(t);

  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(screen.getByRole('dialog', { name: copy.arena.pause })).toBeInTheDocument();
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
});

// The installable app (galaxysurvivor.es plan, PR 3): leaving full screen in a run (Esc held, F11, another app) pauses
// it, like losing the focus; entering it does not.
test('salir de pantalla completa pausa la incursión; entrar no', async () => {
  await mount();
  clock.frames(5);
  let element: Element | null = document.documentElement;
  Object.defineProperty(document, 'fullscreenElement', { get: () => element, configurable: true });
  try {
    act(() => document.dispatchEvent(new Event('fullscreenchange')));
    expect(screen.queryByRole('dialog', { name: copy.arena.pause })).toBeNull();
    element = null;
    act(() => document.dispatchEvent(new Event('fullscreenchange')));
    expect(screen.getByRole('dialog', { name: copy.arena.pause })).toBeInTheDocument();
  } finally {
    delete (document as unknown as Record<string, unknown>)['fullscreenElement'];
  }
});

test('al entrar en la incursión se cierra el chat, y una tecla escrita en un campo no pausa ni se queda la sonda sin espacios', async () => {
  useUi.getState().openChat('global');
  await mount();
  expect(useUi.getState().chat).toBeNull();
  clock.frames(5);
  const field = document.createElement('textarea');
  document.body.appendChild(field);
  fireEvent.keyDown(field, { key: 'p', code: 'KeyP' });
  expect(screen.queryByRole('dialog', { name: copy.arena.pause })).toBeNull();
  const space = createEvent.keyDown(field, { key: ' ', code: 'Space' });
  fireEvent(field, space);
  expect(space.defaultPrevented).toBe(false);
  field.remove();
});

test('Abandonar incursión pide confirmación y termina como abandonada, con la grabación', async () => {
  await mount();
  clock.frames(20);
  fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: copy.arena.abandon }));
  const confirm = screen.getByRole('alertdialog', { name: copy.arena.abandon });
  expect(confirm).toHaveTextContent(copy.arena.abandonBody);
  expect(ended).toBeNull();
  fireEvent.click(within(confirm).getByRole('button', { name: copy.arena.abandonConfirm }));
  expect(ended).toMatchObject({ outcome: 'abandoned', summary: { ticks: sim.tick } });
  expect(ended!.inputs).toMatch(/^[A-Za-z0-9+/]+=*$/);
});

test('PERKINS habla por radio una sola vez por mensaje y la línea se va sola', async () => {
  const first = await mount();
  // His channel waits for the arena to be drawn, then speaks.
  tick(50);
  expect(screen.getByRole('status', { name: 'PERKINS' })).toHaveTextContent(heard(copy.arena.radio.start));
  tick(RADIO_MS + OUT_MS + 200);
  expect(screen.queryByRole('status', { name: 'PERKINS' })).toBeNull();
  first.unmount();
  await mount();
  expect(screen.queryByRole('status', { name: 'PERKINS' })).toBeNull();
});

// A slow first load does not eat his opening line: the channel waits, hidden and with its clock stopped, until the
// arena is drawn.
test('mientras la arena carga, el canal de PERKINS espera', async () => {
  vi.mocked(createStage).mockImplementationOnce(() => new Promise(() => {}));
  await mount();
  tick(RADIO_MS * 2);
  expect(document.querySelector('.rn-wrap')).toHaveClass('rn-hide');
  expect(screen.queryByRole('status', { name: 'PERKINS' })).toBeNull();
});

test('en un sector nuevo PERKINS lo presenta la primera vez, y no la segunda', async () => {
  markRadioSeen('start');
  const first = await mount({ ...run, sector: 'frost-rings' });
  tick(50);
  expect(screen.getByRole('status', { name: 'PERKINS' })).toHaveTextContent(heard(copy.arena.radio.sectors['frost-rings']!));
  first.unmount();
  await mount({ ...run, sector: 'frost-rings' });
  tick(50);
  expect(screen.queryByRole('status', { name: 'PERKINS' })).toBeNull();
});

test('la primera vez de cada Núcleo nuevo, PERKINS dice su línea', async () => {
  markRadioSeen('start');
  markRadioSeen('sector:frost-rings');
  // The satellite this seed brings early has its own line: not what this test looks at.
  markRadioSeen('satellite');
  await mount({ ...run, sector: 'frost-rings' });
  clock.frames(2);
  // The layer is over: the next tick brings its Core.
  sim.clocks['layerStart'] = sim.tick - 300 * 60;
  clock.frames(3);
  expect(sim.boss?.def).toBe('glacier');
  // The Núcleo's alert first (and the satellite's that came with it); his line waits for them.
  tick(50);
  expect(document.querySelector('.rn-card.t-danger')).not.toBeNull();
  tick(8000);
  expect(screen.getByRole('status', { name: 'PERKINS' })).toHaveTextContent(heard(copy.arena.radio.bosses['glacier']!));
});

// Lote 1.1: while the cards or the pause are open, PERKINS's channel hides and its clock stops; then it goes on, and the
// line about the first cards waits its turn.
test('con la elección de mejora o la pausa abiertas el canal de PERKINS se oculta y su reloj se para', async () => {
  await mount();
  clock.frames(2);
  tick(1000);
  const wrap = document.querySelector('.rn-wrap')!;
  expect(wrap).not.toHaveClass('rn-hide');
  const p = sim.probes[0]!;
  p.pendingLevels = 1;
  p.offer = offerFor(sim, p);
  sim.status = 'choosing';
  tick(150);
  expect(wrap).toHaveClass('rn-hide');
  // A long while choosing: his line is still there, where it was.
  tick(RADIO_MS * 2);
  expect(screen.getByRole('status', { name: 'PERKINS' })).toHaveTextContent(heard(copy.arena.radio.start));
  fireEvent.keyDown(window, { key: '1', code: 'Digit1' });
  clock.frames(2);
  tick(150);
  expect(sim.status).toBe('running');
  expect(wrap).not.toHaveClass('rn-hide');
  // The pause hides it too.
  fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
  tick(RADIO_MS * 2);
  expect(wrap).toHaveClass('rn-hide');
  expect(screen.getByRole('status', { name: 'PERKINS' })).toHaveTextContent(heard(copy.arena.radio.start));
  fireEvent.click(screen.getByRole('button', { name: copy.arena.resume }));
  // Its time runs out where it stopped, and the line about the cards comes after.
  tick(RADIO_MS - 1000 + OUT_MS);
  expect(screen.getByRole('status', { name: 'PERKINS' })).toHaveTextContent(heard(copy.arena.radio.levelup));
});

// The owner, 2026-12-10 (SIM 1.28.0): the first cards at the level cap, PERKINS says what they bring, once.
test('la primera vez que salen recursos al subir de nivel, PERKINS lo dice una vez', async () => {
  markRadioSeen('start');
  markRadioSeen('levelup');
  markRadioSeen('satellite');
  await mount();
  clock.frames(2);
  tick(1000);
  const p = sim.probes[0]!;
  const choose = (offer: Offer[]) => {
    p.pendingLevels = 1;
    p.offer = offer;
    sim.status = 'choosing';
    // The HUD shows the cards on its next beat; then the cards' guard against a key held from before.
    tick(150);
    expect(screen.getAllByRole('radio')).toHaveLength(offer.length);
    tick(CARD_GUARD_MS + 50);
    fireEvent.keyDown(window, { key: '1', code: 'Digit1' });
    clock.frames(2);
    tick(OUT_MS);
    expect(sim.status).toBe('running');
  };
  // Ordinary cards: nothing about resources.
  choose(offerFor(sim, p));
  expect(radioSeen('capRewards')).toBe(false);
  choose([{ kind: 'heal', id: 'heal', level: 0 }, { kind: 'loot', id: 'coins', level: 0, amount: 7 }, { kind: 'loot', id: 'dust', level: 0, amount: 11 }]);
  expect(radioSeen('capRewards')).toBe(true);
  tick(200);
  expect(screen.getByRole('status', { name: 'PERKINS' })).toHaveTextContent(heard(copy.arena.radio.capRewards));
});

test('el HUD muestra la vida y el nivel, y anuncia las subidas sin inundar la región viva', async () => {
  await mount();
  clock.frames(2);
  tick(150);
  const hp = screen.getByRole('progressbar', { name: copy.arena.hp });
  expect(hp).toHaveAttribute('aria-valuenow', '100');
  expect(screen.getByText(copy.arena.levelShort(1))).toBeInTheDocument();
  const live = document.querySelector('[aria-live="polite"]')!;
  expect(live.textContent).toBe('');
  sim.probes[0]!.level = 2;
  tick(150);
  expect(live.textContent).toBe(copy.arena.announce.level(2));
  tick(150);
  expect(live.textContent).toBe(copy.arena.announce.level(2));
});

/** My probe falls as the sim does it in solo: the run ends there. */
function lose() {
  const p = sim.probes[0]!;
  p.hp = 0;
  p.alive = false;
  sim.status = 'dead';
  clock.frames(1);
}

// The probe's death (the owner's storyboard, 2026-12-12): it plays whole on the stage, without the «Sonda perdida»
// sign over it (the results say it), and the results come when it ends.
test('al perder la sonda se ve su muerte entera y después el resultado, sin el letrero encima', async () => {
  await mount();
  clock.frames(3);
  lose();
  expect(dying.variant).toBe('solo');
  expect(document.querySelector('.arena-ending')).toBeNull();
  expect(document.querySelector('.arena')!.classList.contains('dying')).toBe(true);
  tick(4700);
  expect(ended).toBeNull();
  tick(200);
  expect(ended).toMatchObject({ outcome: 'died' });
});

test('una tecla o un clic tras el destello salta al resultado; antes no hace nada', async () => {
  await mount();
  clock.frames(3);
  lose();
  tick(1000);
  // Before the flash the stage says no: nothing changes.
  fireEvent.keyDown(window, { key: ' ', code: 'Space' });
  tick(2000);
  expect(ended).toBeNull();
  // After it, what is left of the mosaic and then the results.
  dying.skip = 0.6;
  fireEvent.pointerDown(document.querySelector('canvas.arena-canvas')!, { button: 0 });
  tick(599);
  expect(ended).toBeNull();
  tick(2);
  expect(ended).toMatchObject({ outcome: 'died' });
  // The first timer is gone: the results are never handed over twice.
  ended = null;
  tick(3000);
  expect(ended).toBeNull();
});

// Plan «pulir los detalles» (2026-12-12): what the death still did wrong around it.

test('mientras dura la muerte, un lector de pantalla oye «Sonda perdida» aunque no se vea el letrero', async () => {
  await mount();
  clock.frames(3);
  lose();
  expect(document.querySelector('.arena-ending')).toBeNull();
  expect(screen.getAllByRole('status').some((el) => el.textContent === copy.arena.ending.died && el.classList.contains('sr-only'))).toBe(true);
});

test('saltar nunca hace que el resultado llegue más tarde que sin saltar', async () => {
  await mount();
  clock.frames(3);
  lose();
  tick(4000);
  // The stage says more is left than the screen's own timer has (its clock fell behind): the timer wins.
  dying.skip = 1.5;
  fireEvent.pointerDown(document.querySelector('canvas.arena-canvas')!, { button: 0 });
  tick(801);
  expect(ended).toMatchObject({ outcome: 'died' });
});

test('mientras dura la muerte, F5, F11 y los atajos con Ctrl siguen funcionando y no la saltan', async () => {
  await mount();
  clock.frames(3);
  lose();
  tick(3000);
  dying.skip = 0.2;
  expect(fireEvent.keyDown(window, { key: 'F5', code: 'F5' })).toBe(true);
  expect(fireEvent.keyDown(window, { key: 'F11', code: 'F11' })).toBe(true);
  expect(fireEvent.keyDown(window, { key: 'r', code: 'KeyR', ctrlKey: true })).toBe(true);
  tick(300);
  expect(ended).toBeNull();
  // Any other key skips, and keeps the page still.
  expect(fireEvent.keyDown(window, { key: ' ', code: 'Space' })).toBe(false);
  tick(250);
  expect(ended).toMatchObject({ outcome: 'died' });
});

test('con mando, A o B saltan la muerte tras el destello', async () => {
  const pad = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
  Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true });
  try {
    await mount();
    clock.frames(3);
    lose();
    tick(3000);
    dying.skip = 0.3;
    pad.buttons[1]!.pressed = true;
    tick(50);
    pad.buttons[1]!.pressed = false;
    tick(320);
    expect(ended).toMatchObject({ outcome: 'died' });
  } finally {
    delete (navigator as { getGamepads?: unknown }).getGamepads;
  }
});

test('si la escena no dibuja la muerte, «Sonda perdida» sale como antes', async () => {
  dying.length = 0;
  await mount();
  clock.frames(3);
  lose();
  expect(screen.getByText(copy.arena.ending.died)).toBeInTheDocument();
  tick(1600);
  expect(ended).toMatchObject({ outcome: 'died' });
});

test('al extraer no hay muerte: «Extracción completada» y el resultado a los 1,5 s, como antes', async () => {
  await mount();
  clock.frames(3);
  sim.status = 'extracted';
  clock.frames(1);
  expect(dying.variant).toBeNull();
  expect(screen.getByText(copy.arena.ending.extracted)).toBeInTheDocument();
  tick(1400);
  expect(ended).toBeNull();
  tick(200);
  expect(ended).toMatchObject({ outcome: 'extracted' });
});

test('al terminar, el resultado sale al momento para guardarlo, antes de cambiar de pantalla', async () => {
  await mount();
  clock.frames(3);
  const p = sim.probes[0]!;
  p.hp = 0;
  p.alive = false;
  sim.status = 'dead';
  clock.frames(1);
  expect(saved).toMatchObject({ outcome: 'died' });
  expect(ended).toBeNull();
  tick(5000);
  expect(ended).toEqual(saved);
});

test('perder el foco mientras carga la arena la deja en pausa al terminar de cargar', async () => {
  ended = null;
  clock = manualClock();
  render(<ArenaScreen run={run} onEnd={(e) => (ended = e)} clock={clock} onSim={(s) => (sim = s)} />);
  act(() => {
    window.dispatchEvent(new Event('blur'));
  });
  await act(async () => {
    await Promise.resolve();
  });
  clock.frames(30);
  expect(sim.tick).toBe(0);
  expect(screen.getByRole('dialog', { name: copy.arena.pause })).toBeInTheDocument();
});

test('con mando: la cruceta y el stick mueven la selección de mejora y A la elige', async () => {
  const pad = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
  Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true });
  try {
    await mount();
    clock.frames(2);
    const p = sim.probes[0]!;
    p.pendingLevels = 1;
    p.offer = offerFor(sim, p);
    sim.status = 'choosing';
    tick(150);
    const options = within(screen.getByRole('dialog', { name: copy.arena.levelUp })).getAllByRole('radio');
    pad.buttons[15]!.pressed = true;
    tick(50);
    pad.buttons[15]!.pressed = false;
    tick(50);
    expect(options[1]).toHaveAttribute('aria-checked', 'true');
    pad.axes[0] = 0.9;
    tick(50);
    pad.axes[0] = 0;
    tick(50);
    expect(options[2]).toHaveAttribute('aria-checked', 'true');
    const wanted = p.offer[2]!;
    tick(200);
    pad.buttons[0]!.pressed = true;
    tick(50);
    pad.buttons[0]!.pressed = false;
    clock.frames(2);
    tick(150);
    expect(sim.status).toBe('running');
    const owned = wanted.kind === 'weapon' ? p.weapons : p.passives;
    expect(owned).toContainEqual(expect.objectContaining({ id: wanted.id, level: wanted.level }));
  } finally {
    delete (navigator as { getGamepads?: unknown }).getGamepads;
  }
});

test('la carta de evolución sale primera, dorada, y deja el arma evolucionada en el kit', async () => {
  await mount();
  clock.frames(2);
  const p = sim.probes[0]!;
  p.weapons = [{ id: 'pulse', level: 5, t: 0 }];
  p.passives = [{ id: 'capacitor', level: 1 }];
  p.pendingLevels = 1;
  p.offer = offerFor(sim, p);
  sim.status = 'choosing';
  tick(500);
  const dialog = screen.getByRole('dialog', { name: copy.arena.levelUp });
  const first = within(dialog).getAllByRole('radio')[0]!;
  expect(first).toHaveClass('evolve');
  expect(first).toHaveTextContent(copy.arena.evolution);
  expect(first).toHaveTextContent('Tormenta de pulsos');
  expect(first).toHaveTextContent(copy.arena.evolves('Pulso láser'));
  // The cards ignore everything in their first moment.
  tick(400);
  fireEvent.keyDown(window, { key: '1', code: 'Digit1' });
  clock.frames(2);
  tick(150);
  const kit = screen.getByRole('list', { name: copy.arena.weapons });
  const item = within(kit).getByText(/Tormenta de pulsos/).closest('li')!;
  expect(item).toHaveClass('evolved');
});

test('un Enter rápido en dos subidas seguidas elige de la oferta que está en pantalla, no de la siguiente', async () => {
  await mount();
  clock.frames(2);
  const p = sim.probes[0]!;
  p.pendingLevels = 2;
  p.offer = offerFor(sim, p);
  sim.status = 'choosing';
  tick(500);
  tick(400);
  const shown = p.offer;
  fireEvent.keyDown(window, { key: 'Enter', code: 'Enter' });
  clock.frames(2);
  const next = p.offer;
  expect(sim.status).toBe('choosing');
  expect(next).not.toBe(shown);
  // The dialog still shows the first offer: this Enter belongs to it, so it must not take from the next one.
  fireEvent.keyDown(window, { key: 'Enter', code: 'Enter' });
  clock.frames(2);
  expect(sim.status).toBe('choosing');
  expect(p.offer).toBe(next);
  tick(500);
  tick(400);
  fireEvent.keyDown(window, { key: 'Enter', code: 'Enter' });
  clock.frames(2);
  expect(sim.status).toBe('running');
});

// The first run ever (tutorial v2): the briefing says the controls, so nothing talks behind it, and once the player
// takes off PERKINS's first coaching line (how to move) plays: the run's opening line used to mark it as heard and
// time out unseen behind the briefing.
test('en la primera incursión de la cuenta nada habla tras el briefing y al despegar PERKINS dice cómo moverse', async () => {
  clock = manualClock();
  render(<ArenaScreen run={run} onEnd={(e) => (ended = e)} onSave={(e) => (saved = e)} clock={clock} onSim={(s) => (sim = s)} coached />);
  await act(async () => {
    await Promise.resolve();
  });
  const briefing = screen.getByRole('dialog', { name: copy.tour.run.briefingTitle });
  tick(150);
  expect(screen.queryByRole('status', { name: 'PERKINS' })).toBeNull();
  fireEvent.click(within(briefing).getByRole('button', { name: copy.tour.run.launch }));
  clock.frames(5);
  tick(150);
  expect(screen.getByRole('status', { name: 'PERKINS' })).toHaveTextContent(copy.tour.coach.move(keyLabels()));
  // His opening line is not for later runs either: the briefing said it.
  expect(radioSeen('start')).toBe(true);
});

test('la primera incursión del tutorial espera tras la tarjeta de controles y PERKINS la guía', async () => {
  markRadioSeen('start');
  let skipped = 0;
  clock = manualClock();
  render(<ArenaScreen run={run} onEnd={(e) => (ended = e)} onSave={(e) => (saved = e)} clock={clock} onSim={(s) => (sim = s)} coached onSkipTutorial={() => skipped++} />);
  await act(async () => {
    await Promise.resolve();
  });
  const briefing = screen.getByRole('dialog', { name: copy.tour.run.briefingTitle });
  const t = sim.tick;
  clock.frames(30);
  expect(sim.tick).toBe(t);
  fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
  expect(screen.queryByRole('dialog', { name: copy.arena.pause })).toBeNull();
  fireEvent.click(within(briefing).getByRole('button', { name: copy.tour.run.launch }));
  expect(screen.queryByRole('dialog', { name: copy.tour.run.briefingTitle })).toBeNull();
  clock.frames(5);
  tick(150);
  expect(sim.tick).toBeGreaterThan(t);
  expect(screen.getByRole('status', { name: 'PERKINS' })).toHaveTextContent(copy.tour.coach.move(keyLabels()));
  // The pause offers to leave the tutorial and keep playing.
  fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: copy.tour.skip }));
  expect(skipped).toBe(1);
  expect(screen.queryByRole('dialog', { name: copy.arena.pause })).toBeNull();
});

// The Windows app (plan «Galaxy Survivor para Windows»): closing it during a run asks first, as the browser does with
// the tab. The arena tells the shell's bridge when a run is on, and when it is not any more.
test('en la app de Windows, la incursión avisa de que está en marcha hasta que termina', async () => {
  const guard = vi.fn();
  (window as unknown as { galaxyDesktop?: unknown }).galaxyDesktop = {
    version: '1.0.0',
    fullscreen: async () => true,
    setFullscreen: async (on: boolean) => on,
    guard,
  };
  try {
    const view = await mount();
    clock.frames(3);
    expect(guard).toHaveBeenLastCalledWith(true);
    lose();
    expect(guard).toHaveBeenLastCalledWith(false);
    view.unmount();
    expect(guard).toHaveBeenLastCalledWith(false);
  } finally {
    delete (window as unknown as { galaxyDesktop?: unknown }).galaxyDesktop;
  }
});

test('en la app de Windows, abandonar también deja de avisar, y al salir de la arena nunca queda puesto', async () => {
  const guard = vi.fn();
  (window as unknown as { galaxyDesktop?: unknown }).galaxyDesktop = {
    version: '1.0.0',
    fullscreen: async () => true,
    setFullscreen: async (on: boolean) => on,
    guard,
  };
  try {
    const view = await mount();
    clock.frames(20);
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: copy.arena.abandon }));
    fireEvent.click(within(screen.getByRole('alertdialog', { name: copy.arena.abandon })).getByRole('button', { name: copy.arena.abandonConfirm }));
    expect(guard).toHaveBeenLastCalledWith(false);
    view.unmount();
    const again = await mount();
    clock.frames(3);
    expect(guard).toHaveBeenLastCalledWith(true);
    again.unmount();
    expect(guard).toHaveBeenLastCalledWith(false);
  } finally {
    delete (window as unknown as { galaxyDesktop?: unknown }).galaxyDesktop;
  }
});
