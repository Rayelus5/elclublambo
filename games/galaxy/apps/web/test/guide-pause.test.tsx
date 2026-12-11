import { defaultGuideConfigs, guideFacts, type RunStart } from '@galaxy/shared';
import { DEFAULT_CONTENT, type Sim } from '@galaxy/sim';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CONTENT_KEY } from '../src/api/content';
import { GUIDE_KEY } from '../src/api/guide';
import { ArenaScreen } from '../src/arena/ArenaScreen';
import { copy } from '../src/copy/es';
import { resetReadCache } from '../src/guide/read';

// The Guide from the run's pause (beta 1.2, G2; approved demo «La Guía desde la pausa»): it opens inside the pause, on
// what is in front of the player, and the run does not move while it is open; Esc and «Volver a la pausa» go back to
// the pause (not to the run), «Continuar» resumes. The PixiJS stage is replaced, as in arena.test.

vi.mock('../src/arena/stage/stage', () => ({
  createStage: vi.fn(async () => ({
    app: {},
    render: vi.fn(),
    feed: vi.fn(),
    resize: vi.fn(),
    camera: () => ({ zoom: 2, worldW: 640, worldH: 360, bars: 0, x: 0, y: 0 }),
    view: () => ({ zoom: 2, posX: 640, posY: 360, w: 1280, h: 720, camX: 0, camY: 0, bars: 0 }),
    zoom: vi.fn(),
    zoomLevel: () => 0,
    aimShift: () => ({ x: 0, y: 0 }),
    destroy: vi.fn(),
  })),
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
let clock: ReturnType<typeof manualClock>;

async function mount() {
  clock = manualClock();
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(GUIDE_KEY, guideFacts(defaultGuideConfigs(DEFAULT_CONTENT)));
  client.setQueryData(CONTENT_KEY, { version: 0, content: DEFAULT_CONTENT });
  render(
    <QueryClientProvider client={client}>
      <ArenaScreen run={run} onEnd={() => {}} onSave={() => {}} clock={clock} onSim={(s) => (sim = s)} />
    </QueryClientProvider>,
  );
  await act(async () => {
    await Promise.resolve();
  });
}

const r = copy.guide.reader;
const pauseDialog = () => screen.queryByRole('dialog', { name: copy.arena.pause });
const reader = () => screen.queryByRole('dialog', { name: copy.guide.title });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  resetReadCache();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('la Guía se abre en la pausa por lo que tienes delante, la incursión no se mueve y Esc vuelve a la pausa', async () => {
  await mount();
  clock.frames(5);
  fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
  const pause = pauseDialog()!;
  // New for this browser until it is opened once.
  const open = within(pause).getByRole('button', { name: new RegExp(`^${r.open}`) });
  expect(open).toHaveTextContent(r.fresh);
  const t = sim.tick;
  fireEvent.click(open);

  const guide = reader()!;
  expect(guide).toBeInTheDocument();
  expect(pauseDialog()).toBeNull();
  // At the start of a run: «La incursión», what is in front is the first layer.
  expect(within(guide).getByRole('heading', { level: 3, name: copy.guide.chapters['run']!.title })).toBeInTheDocument();
  expect(within(guide).getByText(r.things.layer(1))).toBeInTheDocument();
  const index = within(guide).getByRole('navigation', { name: copy.guide.nav });
  expect(within(index).getAllByRole('button')).toHaveLength(14);
  expect(within(index).getByRole('button', { current: true })).toHaveTextContent(copy.guide.chapters['run']!.title);
  expect(within(index).getByRole('button', { current: true })).toHaveTextContent(r.here);
  expect(localStorage.getItem('galaxy.guide.pause')).toBe('1');
  expect(JSON.parse(localStorage.getItem('galaxy.guide.read') ?? '[]')).toContain('run');

  // The run stays where it was while reading.
  clock.frames(30);
  expect(sim.tick).toBe(t);

  // A chapter from the index, and a Guide link inside a chapter, open in the reader itself.
  fireEvent.click(within(index).getByRole('button', { name: new RegExp(copy.guide.chapters['station']!.title) }));
  expect(within(guide).getByRole('heading', { level: 3, name: copy.guide.chapters['station']!.title })).toBeInTheDocument();
  fireEvent.click(within(index).getByRole('button', { name: new RegExp(copy.guide.chapters['run']!.title) }));
  fireEvent.click(within(guide).getByRole('button', { name: copy.guide.ch.run.end.title }));
  fireEvent.click(within(guide).getByRole('button', { name: new RegExp(copy.guide.ch.run.end.link) }));
  expect(within(guide).getByRole('heading', { level: 3, name: copy.guide.chapters['loot']!.title })).toBeInTheDocument();
  clock.frames(30);
  expect(sim.tick).toBe(t);

  // Esc goes back to the pause, never to the run, and the focus returns to the Guide's button.
  fireEvent.keyDown(guide, { key: 'Escape', code: 'Escape' });
  expect(reader()).toBeNull();
  const again = within(pauseDialog()!).getByRole('button', { name: r.open });
  expect(again).toHaveFocus();
  expect(again).not.toHaveTextContent(r.fresh);
  clock.frames(30);
  expect(sim.tick).toBe(t);

  // «Volver a la pausa» too; «Continuar» resumes the run.
  fireEvent.click(again);
  fireEvent.click(within(reader()!).getByRole('button', { name: r.back }));
  expect(pauseDialog()).toBeInTheDocument();
  fireEvent.click(within(pauseDialog()!).getByRole('button', { name: r.open }));
  fireEvent.click(within(reader()!).getByRole('button', { name: copy.arena.resume }));
  expect(reader()).toBeNull();
  expect(pauseDialog()).toBeNull();
  clock.frames(5);
  expect(sim.tick).toBeGreaterThan(t);
});
