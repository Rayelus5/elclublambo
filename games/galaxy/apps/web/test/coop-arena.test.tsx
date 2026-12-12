import { type CoopGate, type CoopRunStart, type CoopServerMessage, coopRulesOf, parseConfig } from '@galaxy/shared';
import { DEFAULT_CONTENT, encodeLog, gainXp, type Sim, toBase64 } from '@galaxy/sim';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { describeOffer } from '../src/arena/hud/LevelUp';
import { radioLine } from '../src/arena/notices';
import { CoopArena } from '../src/coop/CoopArena';
import { copy } from '../src/copy/es';
import { parseRich } from '../src/perkins/rich';
import { richPlain } from '../src/perkins/RichText';

// A co-op run in the browser (multiplayer plan, phase 6): the play socket's hello builds the run, the world advances
// only up to the tick the server closed, my input goes out only when it changes, the cards are picked with a number
// key without pausing, and a run that is gone says so. The PixiJS stage is replaced (jsdom has no WebGL).

const stageFollow = vi.hoisted(() => vi.fn());
const sfx = vi.hoisted(() => ({ playEvents: vi.fn(), fallSound: vi.fn(), deathSound: vi.fn(), createBeaconClock: () => ({ update: vi.fn() }) }));
/** My probe's death as the fake stage plays it: each variant asked for, and how long it lasts (s; short for the tests). */
const deaths = vi.hoisted(() => ({ asked: [] as string[], length: 0.3, skip: null as number | null }));
vi.mock('../src/arena/arena-sfx', () => sfx);
vi.mock('../src/arena/stage/stage', () => ({
  TEAM_TINT: [0xffc94a, 0x45e3a6, 0xbfe3ff, 0xff6b7a],
  createStage: vi.fn(async () => ({
    app: {},
    render: vi.fn(),
    feed: vi.fn(),
    resize: vi.fn(),
    camera: () => ({ zoom: 2, worldW: 640, worldH: 360, bars: 0, x: 0, y: 0 }),
    aimShift: () => ({ x: 0, y: 0 }),
    view: () => ({ zoom: 2, posX: 640, posY: 360, w: 1280, h: 720, camX: 0, camY: 0, bars: 0 }),
    destroy: vi.fn(),
    follow: stageFollow,
    setInsets: vi.fn(),
    die: (variant: string) => {
      deaths.asked.push(variant);
      return deaths.length;
    },
    skipDeath: () => deaths.skip,
  })),
}));

const t = copy.coop.arena;
const RUN = '00000000-0000-4000-8000-0000000000c1';
const start: CoopRunStart = {
  id: RUN,
  seed: '424242',
  sector: 'outer-nebula',
  anomaly: null,
  content: DEFAULT_CONTENT,
  contentVersion: 0,
  rules: coopRulesOf(parseConfig('coop', {})),
  players: [
    { username: 'sonda_rayo', probe: 'lumen', relics: [], bonuses: [], variant: null },
    { username: 'vega', probe: 'lumen', relics: [], bonuses: [], variant: null },
  ],
  slot: 0,
  startedAt: '2026-11-09T10:00:00.000Z',
};

class FakeSocket {
  static last: FakeSocket | null = null;
  static OPEN = 1;
  readyState = 1;
  sent: unknown[] = [];
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.last = this;
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
  }
  push(msg: CoopServerMessage) {
    act(() => this.onmessage?.({ data: JSON.stringify(msg) }));
  }
}

function manualClock() {
  let now = 0;
  let queued: ((n: number) => void)[] = [];
  return {
    now: () => now,
    schedule: (cb: (n: number) => void) => {
      queued.push(cb);
    },
    frames(n: number) {
      for (let i = 0; i < n; i++) {
        now += 1000 / 60;
        const q = queued;
        queued = [];
        act(() => q.forEach((cb) => cb(now)));
      }
    },
  };
}

beforeEach(() => {
  FakeSocket.last = null;
  vi.stubGlobal('WebSocket', FakeSocket);
  deaths.asked = [];
  deaths.length = 0.3;
  deaths.skip = null;
});
afterEach(() => vi.unstubAllGlobals());

async function mount(over: Partial<CoopRunStart> = {}, hello: { gate?: CoopGate; to?: number } = {}) {
  const clock = manualClock();
  let sim: Sim | null = null;
  render(<CoopArena runId={RUN} onExit={() => {}} onAbandon={() => {}} clock={clock} onSim={(s) => (sim = s)} />);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  const ws = FakeSocket.last!;
  expect(ws.url).toContain(`/galaxy/api/coop/play/ws?run=${RUN}`);
  ws.push({ t: 'hello', start: { ...start, ...over }, log: toBase64(encodeLog({ probes: 2, events: [] })), to: hello.to ?? 0, ...(hello.gate ? { gate: hello.gate } : {}) });
  await waitFor(() => expect(sim).not.toBeNull());
  // The stage loads asynchronously; the loop starts once it is ready.
  await act(async () => {});
  return { clock, ws, sim: () => sim! };
}

test('el saludo arma la partida con el equipo, y el mundo solo avanza hasta el tick cerrado', async () => {
  const { clock, ws, sim } = await mount();
  expect(screen.getByRole('complementary', { name: t.team })).toHaveTextContent('vega');
  expect(screen.getByRole('complementary', { name: t.team })).toHaveTextContent(t.you);
  clock.frames(30);
  expect(sim().tick).toBe(0);
  ws.push({ t: 'f', to: 40, ev: [5, 1, 0, 127, 0, -1] });
  clock.frames(120);
  expect(sim().tick).toBe(40);
  // Probe 1 moved right from tick 5, as the server sealed it.
  expect(sim().probes[1]!.x).toBeGreaterThan(sim().probes[0]!.x + 20);
});

test('mi entrada sale solo cuando cambia', async () => {
  const { clock, ws } = await mount();
  ws.push({ t: 'f', to: 100, ev: [] });
  clock.frames(3);
  const inputs = () => ws.sent.filter((m) => (m as { t: string }).t === 'in');
  const before = inputs().length;
  fireEvent.keyDown(window, { code: 'KeyD' });
  clock.frames(5);
  expect(inputs().slice(before)).toEqual([{ t: 'in', mx: 127, my: 0, aim: -1 }]);
  fireEvent.keyUp(window, { code: 'KeyD' });
  clock.frames(2);
  expect(inputs().at(-1)).toEqual({ t: 'in', mx: 0, my: 0, aim: -1 });
});

test('los sonidos y el destello de daño son de mi sonda, no de la que sigue la cámara', async () => {
  const { createStage } = await import('../src/arena/stage/stage');
  const { clock, ws, sim } = await mount({ slot: 1 });
  expect(vi.mocked(createStage).mock.lastCall?.[2]).toMatchObject({ probe: 1, me: 1 });
  ws.push({ t: 'f', to: 600, ev: [] });
  clock.frames(2);
  // A teammate levels up: the events reach the sounds with my slot, which keeps theirs silent.
  act(() => gainXp(sim(), sim().probes[0]!, sim().probes[0]!.xpNext));
  clock.frames(4);
  expect(sfx.playEvents).toHaveBeenCalled();
  for (const call of sfx.playEvents.mock.calls) expect(call[1]).toBe(1);
});

test('las cartas salen sin pausar y se eligen con su número, nombrando la oferta', async () => {
  const { clock, ws, sim } = await mount();
  ws.push({ t: 'f', to: 600, ev: [] });
  clock.frames(2);
  act(() => gainXp(sim(), sim().probes[0]!, sim().probes[0]!.xpNext));
  clock.frames(4);
  const strip = await screen.findByRole('region', { name: t.cards }, { timeout: 2000 });
  expect(strip).toBeInTheDocument();
  expect(sim().status).toBe('running');
  // Like solo runs, each card says what it does (Nov plan A1).
  const offer = sim().probes[0]!.offer!;
  const cards = within(strip).getAllByRole('button');
  expect(cards).toHaveLength(offer.length);
  offer.forEach((o, i) => expect(cards[i]).toHaveTextContent(describeOffer(DEFAULT_CONTENT, o).text));
  // The cards listen to the number keys from an effect that runs just after they show: let it run before pressing
  // (a loaded CI machine pressed in between).
  await act(async () => {});
  // Nothing counts in the cards' first moment (a dash pressed as they open), then 2 takes the second.
  fireEvent.keyDown(window, { key: '2', code: 'Digit2' });
  expect(ws.sent.some((m) => (m as { t: string }).t === 'pick')).toBe(false);
  await act(() => new Promise((r) => setTimeout(r, 380)));
  fireEvent.keyDown(window, { key: '2', code: 'Digit2' });
  expect(ws.sent).toContainEqual({ t: 'pick', i: 1, seq: sim().probes[0]!.offerSeq & 255 });
  await waitFor(() => expect(screen.queryByRole('region', { name: t.cards })).not.toBeInTheDocument());
});

// The dash (SIM 1.12.0): its key (SHIFT by default) sends it to the referee, once per press (a held key repeats nothing), and the
// world plays it on the tick the server sealed it; with SHIFT held the number keys still pick a card.
test('SHIFT manda un dash, uno por pulsación, y el mundo lo hace en su tick', async () => {
  const { clock, ws, sim } = await mount();
  ws.push({ t: 'f', to: 30, ev: [] });
  clock.frames(30);
  const dashes = () => ws.sent.filter((m) => (m as { t: string }).t === 'dash');
  fireEvent.keyDown(window, { code: 'ShiftLeft', key: 'Shift' });
  fireEvent.keyDown(window, { code: 'ShiftLeft', key: 'Shift', repeat: true });
  expect(dashes()).toEqual([{ t: 'dash', a: -1 }]);
  // The server seals it on tick 31 for probe 0 (facing right, standing still: it goes right).
  const x0 = sim().probes[0]!.x;
  ws.push({ t: 'f', to: 60, ev: [31, 0, 4, -1, 0, 0] });
  clock.frames(60);
  expect(sim().probes[0]!.x).toBeGreaterThan(x0 + DEFAULT_CONTENT.dash.distance - 1);
  expect(sim().probes[0]!.dash.charges).toBe(0);
});

describe('avisos rápidos', () => {
  const m = copy.coop.marks;
  const sentMarks = (ws: FakeSocket) => ws.sent.filter((x) => (x as { t: string }).t === 'mark');

  test('un toque de Q avisa «Aquí» donde apunto', async () => {
    const { clock, ws } = await mount();
    ws.push({ t: 'f', to: 100, ev: [] });
    clock.frames(3);
    fireEvent.mouseMove(window, { clientX: 700, clientY: 300 });
    fireEvent.keyDown(window, { code: 'KeyQ' });
    fireEvent.keyUp(window, { code: 'KeyQ' });
    expect(sentMarks(ws)).toEqual([{ t: 'mark', kind: 'here', x: expect.any(Number), y: expect.any(Number) }]);
  });

  test('con Q pulsada sale la rueda; hacia arriba y soltar es «Ayuda»', async () => {
    const { clock, ws } = await mount();
    ws.push({ t: 'f', to: 100, ev: [] });
    clock.frames(3);
    fireEvent.mouseMove(window, { clientX: 700, clientY: 300 });
    fireEvent.keyDown(window, { code: 'KeyQ' });
    expect(screen.getByRole('menu', { name: m.wheel })).toBeInTheDocument();
    fireEvent.mouseMove(window, { clientX: 700, clientY: 220 });
    fireEvent.keyUp(window, { code: 'KeyQ' });
    expect(sentMarks(ws)).toEqual([expect.objectContaining({ kind: 'help' })]);
    expect(screen.queryByRole('menu', { name: m.wheel })).not.toBeInTheDocument();
  });

  test('el aviso de un compañero se ve con su nombre', async () => {
    const { ws } = await mount();
    ws.push({ t: 'mark', slot: 1, kind: 'danger', x: 40, y: 0 });
    expect(await screen.findByRole('img', { name: m.label('vega', m.kinds.danger) })).toBeInTheDocument();
  });
});

test('fuera hasta la siguiente capa, la cámara sigue a un compañero en pie (fase 6c), y vuelve al volver', async () => {
  const { clock, ws, sim } = await mount();
  ws.push({ t: 'f', to: 200, ev: [] });
  clock.frames(3);
  stageFollow.mockClear();
  act(() => {
    sim().probes[0]!.life = 'out';
  });
  clock.frames(3);
  expect(await screen.findByText(t.watching('vega'))).toBeInTheDocument();
  expect(stageFollow).toHaveBeenLastCalledWith(1);
  act(() => {
    sim().probes[0]!.life = 'up';
  });
  clock.frames(3);
  await waitFor(() => expect(screen.queryByText(t.watching('vega'))).not.toBeInTheDocument());
  expect(stageFollow).toHaveBeenLastCalledWith(0);
});

// Plan del lote 1.1, PR4: the lockstep stops with the world, but the stage keeps drawing while the ending fades in, so
// the beacon's lift-off plays out as in a solo run; then it stops.
test('al extraer, el escenario sigue dibujando un momento para que se vea el despegue', async () => {
  const { createStage } = await import('../src/arena/stage/stage');
  const { clock, ws, sim } = await mount();
  const drawn = (await vi.mocked(createStage).mock.results.at(-1)!.value) as { render: ReturnType<typeof vi.fn> };
  ws.push({ t: 'f', to: 20, ev: [] });
  clock.frames(30);
  expect(sim().tick).toBe(20);
  // A beacon round the whole team, one tick from full.
  act(() => {
    const p = sim().probes[0]!;
    sim().phase = 'beacon';
    sim().beacon = { x: p.x, y: p.y, t: 600, hold: 479, holdNeeded: 480, radius: 2000 };
  });
  ws.push({ t: 'f', to: 21, ev: [] });
  clock.frames(3);
  expect(sim().status).toBe('extracted');
  drawn.render.mockClear();
  clock.frames(30);
  expect(drawn.render.mock.calls.length).toBeGreaterThanOrEqual(25);
  clock.frames(90);
  drawn.render.mockClear();
  clock.frames(10);
  expect(drawn.render).not.toHaveBeenCalled();
});

test('cada 5 s manda la huella de su mundo y, si el árbitro dice que no coincide, se reconstruye desde el registro', async () => {
  const { clock, ws, sim } = await mount();
  ws.push({ t: 'f', to: 400, ev: [3, 1, 0, 127, 0, -1] });
  clock.frames(40);
  expect(sim().tick).toBe(400);
  const sums = ws.sent.filter((m) => (m as { t: string }).t === 'sum');
  expect(sums).toEqual([{ t: 'sum', tick: 300, h: expect.stringMatching(/^[0-9a-f]+$/) }]);
  const before = sim();
  const x = before.probes[1]!.x;
  ws.push({ t: 'desync', tick: 300 });
  // A fresh world from the start and the whole sealed log, caught up to where it was.
  await waitFor(() => expect(sim()).not.toBe(before));
  clock.frames(40);
  expect(sim().tick).toBe(400);
  expect(sim().probes[1]!.x).toBe(x);
});

test('un admin mira en directo: su socket es el de mirar, no manda nada, cambia de cámara y al acabar ve al equipo (fase 7)', async () => {
  const clock = manualClock();
  let sim: Sim | null = null;
  const exit = vi.fn();
  render(<CoopArena runId={RUN} viewer onExit={exit} onAbandon={() => {}} clock={clock} onSim={(s) => (sim = s)} />);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  const ws = FakeSocket.last!;
  expect(ws.url).toContain(`/galaxy/api/admin/coop/watch/ws?run=${RUN}`);
  ws.push({ t: 'hello', start, log: toBase64(encodeLog({ probes: 2, events: [] })), to: 0 });
  await waitFor(() => expect(sim).not.toBeNull());
  await act(async () => {});
  ws.push({ t: 'f', to: 400, ev: [] });
  // Keys do nothing and nothing is ever sent (no input, no hash, no menu).
  fireEvent.keyDown(window, { code: 'KeyD' });
  fireEvent.keyDown(window, { code: 'Escape' });
  clock.frames(40);
  expect(ws.sent).toEqual([]);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const cams = screen.getByRole('radiogroup', { name: t.camera });
  stageFollow.mockClear();
  fireEvent.click(within(cams).getByRole('radio', { name: 'vega' }));
  expect(within(cams).getByRole('radio', { name: 'vega' })).toHaveAttribute('aria-checked', 'true');
  expect(stageFollow).toHaveBeenLastCalledWith(1);
  // The end: the group's table, and back to the rooms.
  ws.push({ t: 'end', outcome: 'died', result: null });
  ws.push({ t: 'f', to: 500, ev: [] });
  act(() => {
    sim!.status = 'dead';
  });
  clock.frames(3);
  expect(await screen.findByText(t.watchEnded, {}, { timeout: 4000 })).toBeInTheDocument();
  expect(screen.getByRole('table', { name: copy.coop.results.title })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: t.watchBack }));
  expect(exit).toHaveBeenCalled();
});

// Lote 1.1: PERKINS's channel in a group, as in solo. His line once per player, only at the live edge; staff watching
// never get his lines.
test('en grupo PERKINS habla por su canal al ponerse al día, una sola vez por jugador', async () => {
  localStorage.clear();
  const first = await mount();
  first.ws.push({ t: 'f', to: 40, ev: [] });
  first.clock.frames(60);
  const heard = richPlain(parseRich(radioLine(copy.arena.radio.start).text));
  await waitFor(() => expect(screen.getByRole('status', { name: 'PERKINS' })).toHaveTextContent(heard));
  cleanup();
  const again = await mount();
  again.ws.push({ t: 'f', to: 40, ev: [] });
  again.clock.frames(60);
  await act(() => new Promise((r) => setTimeout(r, 100)));
  expect(document.querySelector('.rn-wrap')).toBeInTheDocument();
  expect(screen.queryByRole('status', { name: 'PERKINS' })).toBeNull();
});

test('quien mira en directo no oye la radio de PERKINS', async () => {
  localStorage.clear();
  const clock = manualClock();
  render(<CoopArena runId={RUN} viewer onExit={() => {}} onAbandon={() => {}} clock={clock} />);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  const ws = FakeSocket.last!;
  ws.push({ t: 'hello', start, log: toBase64(encodeLog({ probes: 2, events: [] })), to: 0 });
  await act(async () => {});
  ws.push({ t: 'f', to: 40, ev: [] });
  clock.frames(60);
  await act(() => new Promise((r) => setTimeout(r, 100)));
  expect(screen.queryByRole('status', { name: 'PERKINS' })).toBeNull();
});

test('una partida que ya no está lo dice y deja volver a la sala', async () => {
  const onExit = vi.fn();
  render(<CoopArena runId={RUN} onExit={onExit} onAbandon={() => {}} />);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  act(() => FakeSocket.last!.onclose?.({ code: 4404 }));
  fireEvent.click(await screen.findByRole('button', { name: t.back }));
  expect(onExit).toHaveBeenCalledOnce();
});

// The start (2026-11-17, the owner: the loading screen must really hide the start): it waits for the team (who is in),
// counts 3-2-1 on the server's clock over the arena already drawn (see-through), and goes when the first ticks run.
describe('la pantalla de carga tapa la salida', () => {
  const L = copy.coop.loading;
  const loading = () => screen.queryByRole('status', { name: L.label });

  test('espera al equipo diciendo quién está, cuenta atrás sobre la arena y se va cuando empieza de verdad', async () => {
    const { clock, ws } = await mount({}, { gate: { connected: [true, false], startsIn: null } });
    const card = loading()!;
    expect(within(card).getByText(L.steps.team).closest('li')).toHaveAttribute('aria-current', 'step');
    const team = within(card).getByRole('list', { name: L.team });
    const [me, vega] = within(team).getAllByRole('listitem');
    expect(me).toHaveTextContent(L.online);
    expect(vega).toHaveTextContent(L.joining);
    // The arena is drawn behind it: the screen lets it show through.
    expect(card).toHaveClass('see');
    clock.frames(120);
    expect(loading()).not.toBeNull();
    // Vega is in: three seconds to the first tick.
    ws.push({ t: 'gate', connected: [true, true], startsIn: 3000 });
    clock.frames(2);
    expect(within(loading()!).getByLabelText(L.countLabel(3))).toHaveTextContent('3');
    expect(vega).toHaveTextContent(L.online);
    clock.frames(62);
    expect(within(loading()!).getByLabelText(L.countLabel(2))).toHaveTextContent('2');
    clock.frames(120);
    // The countdown is over but no tick has come yet: it stays.
    expect(loading()).not.toBeNull();
    ws.push({ t: 'f', to: 8, ev: [] });
    clock.frames(20);
    await waitFor(() => expect(loading()).toBeNull(), { timeout: 3000 });
  });

  test('al volver a una partida en marcha no hay cuenta atrás, y se va al ponerse al día', async () => {
    const { clock } = await mount({}, { gate: { connected: [true, true], startsIn: -5_000 }, to: 300 });
    expect(loading()).not.toBeNull();
    expect(screen.queryByLabelText(/^Despegue en/)).toBeNull();
    // Not the start: it says it is syncing (review).
    expect(within(loading()!).getByText(L.steps.sync).closest('li')).toHaveAttribute('aria-current', 'step');
    clock.frames(30);
    await waitFor(() => expect(loading()).toBeNull(), { timeout: 3000 });
  });

  test('si la partida se pierde durante la espera, la pantalla de carga se va y deja ver «Volver» (revisión)', async () => {
    const { ws } = await mount({}, { gate: { connected: [true, false], startsIn: null } });
    expect(loading()).not.toBeNull();
    act(() => ws.onclose?.({ code: 4404 }));
    await waitFor(() => expect(loading()).toBeNull(), { timeout: 3000 });
    expect(screen.getByRole('button', { name: t.back })).toBeInTheDocument();
  });

  test('si el mundo acaba mientras se pone al día, la pantalla de carga no se queda encima', async () => {
    // Twenty seconds without moving: the probes fall while it catches up.
    const { clock, sim } = await mount({}, { gate: { connected: [true, true], startsIn: -20_000 }, to: 1200 });
    clock.frames(30);
    expect(sim().status).toBe('dead');
    await waitFor(() => expect(loading()).toBeNull(), { timeout: 3000 });
  });
});

// The probe's death in a group (the owner's storyboard and choices, 2026-12-12): each player sees only their own. My fall
// is a short version and my probe stays down; the burst comes when the whole group is down, my own probe bursting
// where it lies; a player already watching a teammate only sees the mosaic. Never while catching up.
describe('la muerte de mi sonda en grupo', () => {
  /** At the live edge, `n` ticks on. */
  const onTo = (ws: FakeSocket, clock: { frames: (n: number) => void }, to: number) => {
    ws.push({ t: 'f', to, ev: [] });
    clock.frames(6);
  };
  const fall = (p: Sim['probes'][number]) => {
    p.hp = 0;
    p.alive = false;
    p.life = 'down';
    p.downT = 10_000;
  };

  test('al caer yo veo la caída corta; la de un compañero no sale en mi pantalla', async () => {
    const { clock, ws, sim } = await mount();
    onTo(ws, clock, 20);
    act(() => fall(sim().probes[1]!));
    onTo(ws, clock, 21);
    expect(deaths.asked).toEqual([]);
    act(() => fall(sim().probes[0]!));
    onTo(ws, clock, 22);
    expect(deaths.asked).toEqual(['fall']);
    expect(sfx.deathSound).toHaveBeenLastCalledWith('fall', expect.any(Boolean));
    // The run goes on: no ending.
    expect(document.querySelector('.arena-ending')).toBeNull();
  });

  test('si cae todo el grupo estando yo en el suelo, mi sonda estalla donde está y el resultado espera a que acabe', async () => {
    const { clock, ws, sim } = await mount();
    onTo(ws, clock, 20);
    act(() => fall(sim().probes[0]!));
    onTo(ws, clock, 21);
    act(() => {
      fall(sim().probes[1]!);
      sim().status = 'dead';
    });
    onTo(ws, clock, 22);
    expect(deaths.asked).toEqual(['fall', 'wipe']);
    // No «Sonda perdida» sign over it while it plays; then the wait for the server's result as before.
    expect(document.querySelector('.arena-ending')).toBeNull();
    expect(document.querySelector('.coop-arena')!.classList.contains('dying')).toBe(true);
    expect(await screen.findByText(t.waitResult, {}, { timeout: 3000 })).toBeInTheDocument();
  });

  test('si caigo el último, veo la muerte entera', async () => {
    const { clock, ws, sim } = await mount();
    onTo(ws, clock, 20);
    act(() => fall(sim().probes[1]!));
    onTo(ws, clock, 21);
    act(() => {
      fall(sim().probes[0]!);
      sim().status = 'dead';
    });
    onTo(ws, clock, 22);
    expect(deaths.asked).toEqual(['solo']);
  });

  test('si ya miraba a un compañero cuando cae el grupo, solo veo el mosaico', async () => {
    const { clock, ws, sim } = await mount();
    onTo(ws, clock, 20);
    act(() => {
      sim().probes[0]!.life = 'out';
      sim().probes[0]!.alive = false;
    });
    onTo(ws, clock, 21);
    act(() => {
      fall(sim().probes[1]!);
      sim().status = 'dead';
    });
    onTo(ws, clock, 22);
    expect(deaths.asked).toEqual(['watch']);
  });

  test('con el resultado en pantalla, Tab y Enter vuelven a ser de la página', async () => {
    const { clock, ws, sim } = await mount();
    onTo(ws, clock, 20);
    act(() => fall(sim().probes[0]!));
    onTo(ws, clock, 21);
    act(() => {
      fall(sim().probes[1]!);
      sim().status = 'dead';
    });
    onTo(ws, clock, 22);
    expect(await screen.findByText(t.waitResult, {}, { timeout: 3000 })).toBeInTheDocument();
    for (const code of ['Tab', 'Enter']) {
      const key = new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true });
      window.dispatchEvent(key);
      expect(key.defaultPrevented).toBe(false);
    }
  });

  test('una tecla pulsada justo cuando sale el resultado ya es de la página', async () => {
    const { clock, ws, sim } = await mount();
    onTo(ws, clock, 20);
    act(() => fall(sim().probes[0]!));
    onTo(ws, clock, 21);
    // The moment the result is in the DOM (a microtask after React writes it, before its effects run), Tab.
    const pressed: boolean[] = [];
    const watch = new MutationObserver(() => {
      if (pressed.length || !document.body.textContent?.includes(t.waitResult)) return;
      const key = new KeyboardEvent('keydown', { code: 'Tab', key: 'Tab', bubbles: true, cancelable: true });
      window.dispatchEvent(key);
      pressed.push(key.defaultPrevented);
    });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    act(() => {
      fall(sim().probes[1]!);
      sim().status = 'dead';
    });
    onTo(ws, clock, 22);
    await screen.findByText(t.waitResult, {}, { timeout: 3000 });
    watch.disconnect();
    expect(pressed).toEqual([false]);
  });

  test('al agotarse mi cuenta atrás, la cámara se queda en mi sonda mientras se deshace y después sigue a un compañero', async () => {
    const { clock, ws, sim } = await mount();
    onTo(ws, clock, 20);
    act(() => fall(sim().probes[0]!));
    onTo(ws, clock, 21);
    stageFollow.mockClear();
    deaths.length = 0.6;
    act(() => {
      sim().probes[0]!.life = 'out';
    });
    onTo(ws, clock, 22);
    expect(deaths.asked).toEqual(['fall', 'out']);
    await new Promise((r) => setTimeout(r, 350));
    expect(stageFollow).not.toHaveBeenCalled();
    await waitFor(() => expect(stageFollow).toHaveBeenLastCalledWith(1), { timeout: 2000 });
  });

  /** I fall, then the last teammate: my probe bursts where it lies (the wipe). */
  const wipe = (ws: FakeSocket, clock: { frames: (n: number) => void }, sim: () => Sim) => {
    onTo(ws, clock, 20);
    act(() => fall(sim().probes[0]!));
    onTo(ws, clock, 21);
    act(() => {
      fall(sim().probes[1]!);
      sim().status = 'dead';
    });
    onTo(ws, clock, 22);
  };

  test('el resultado espera lo que dura la muerte, no el plazo de siempre', async () => {
    deaths.length = 2;
    const { clock, ws, sim } = await mount();
    wipe(ws, clock, sim);
    await act(() => new Promise((r) => setTimeout(r, 1700)));
    expect(screen.queryByText(t.waitResult)).toBeNull();
    expect(await screen.findByText(t.waitResult, {}, { timeout: 2000 })).toBeInTheDocument();
  });

  test('mientras dura, un lector de pantalla oye «Sonda perdida», y F5 o Ctrl siguen funcionando sin saltarla', async () => {
    deaths.length = 3;
    deaths.skip = 0.05;
    const { clock, ws, sim } = await mount();
    wipe(ws, clock, sim);
    expect(screen.getAllByRole('status').some((el) => el.textContent === copy.arena.ending.died && el.classList.contains('sr-only'))).toBe(true);
    for (const init of [{ code: 'F5', key: 'F5' }, { code: 'KeyR', key: 'r', ctrlKey: true }]) {
      const key = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      window.dispatchEvent(key);
      expect(key.defaultPrevented).toBe(false);
    }
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(screen.queryByText(t.waitResult)).toBeNull();
  });

  test('con mando, A o B saltan mi muerte tras el destello', async () => {
    const pad = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true });
    try {
      deaths.length = 3;
      deaths.skip = 0.05;
      const { clock, ws, sim } = await mount();
      wipe(ws, clock, sim);
      pad.buttons[0]!.pressed = true;
      await act(() => new Promise((r) => setTimeout(r, 100)));
      pad.buttons[0]!.pressed = false;
      expect(await screen.findByText(t.waitResult, {}, { timeout: 1000 })).toBeInTheDocument();
    } finally {
      delete (navigator as { getGamepads?: unknown }).getGamepads;
    }
  });

  test('mientras se pone al día no se ve ninguna caída', async () => {
    const { clock, ws, sim } = await mount();
    ws.push({ t: 'f', to: 900, ev: [] });
    clock.frames(1);
    expect(900 - sim().tick).toBeGreaterThan(20);
    act(() => fall(sim().probes[0]!));
    clock.frames(1);
    expect(deaths.asked).toEqual([]);
  });
});
