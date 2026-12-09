import type { OstManifest, OstTrack } from '@galaxy/shared';
import { expect, test, vi } from 'vitest';
import type { MusicScene } from '../src/audio/music/engine';
import { createOstEngine, type MediaLike } from '../src/audio/music/ost';
import { ostLibrary } from '../src/audio/music/ost/library';
import { fakeContext } from './fake-audio';

// The OST's engine (lote 1.1, PR13; the composer's guide, sections 4 to 7): decoded loops, sample-locked layers that
// follow the intensity on the next bar line, the menu streamed, a change of piece that settles for 400 ms and crossfades
// on the bar (1.5 s at most), the shop and the market on one track, stingers over a bed ducked 8 dB (no synthesized ones),
// the Núcleo's fall with «Núcleo cayendo» cut at the burst, the music hushed at the end of a run, and a fallback chain
// that ends in the generated music.

const P = '../../assets/audio/musica/ost';
// 120 bpm in 4/4: a 2 s bar and a 0.5 s beat; 8 bars, a 16 s loop.
const LOOP: OstTrack = { bpm: 120, compas: '4/4', compases: 8, ganancia: 0 };
const SECTOR = (s: string) => [0, 1, 2, 3].map((l) => `sectores/${s}-capa${l}`);
const CORE = (c: string) => [`nucleos/${c}-capa0`, `nucleos/${c}-capa3`];
const STINGERS = ['remates/capa', 'remates/extraccion', 'remates/sonda-caida', 'remates/nucleo-cayendo', 'remates/nucleo-derrotado'];
const ALL = ['menu/menu-1', 'menu/menu-2', 'tienda/tienda', 'sala/sala', ...SECTOR('hielo'), ...SECTOR('forja'), ...CORE('glaciar'), ...CORE('yunque'), 'resultados/extraccion', 'resultados/caida', ...STINGERS];

class FakeMedia implements MediaLike {
  currentTime = 0;
  duration = 150;
  ended = false;
  paused = true;
  preload = '';
  error: unknown = null;
  /** What let go of its file: the attributes taken away and the reloads asked for. */
  removed: string[] = [];
  loads = 0;
  constructor(readonly src: string) {}
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  removeAttribute(name: string) {
    this.removed.push(name);
  }
  load() {
    this.loads++;
  }
}

function library(ids: string[], over: Record<string, Partial<OstTrack>> = {}) {
  const found: Record<string, string> = {};
  const pistas: Record<string, OstTrack> = {};
  for (const id of ids) {
    found[`${P}/${id}.ogg`] = `/${id}.ogg`;
    pistas[id] = { ...(id.startsWith('remates/') ? { compas: '4/4', ganancia: 0 } : id.startsWith('menu/') ? { bpm: 70, compas: '4/4', ganancia: 0 } : LOOP), ...over[id] } as OstTrack;
  }
  return ostLibrary(found, { pistas } as OstManifest, 'ogg');
}

function setup(opts: { ids?: string[]; over?: Record<string, Partial<OstTrack>>; fail?: (url: string) => boolean; cacheBytes?: number; scene?: MusicScene } = {}) {
  const ctx = fakeContext();
  const out = ctx.createGain();
  const media: FakeMedia[] = [];
  // Stingers last 3 s, loops 16 s, at the fake's 8 kHz.
  const load = vi.fn(async (url: string) => {
    if (opts.fail?.(url)) throw new Error('404');
    return ctx.createBuffer(2, 8_000 * (url.includes('remates/') ? 3 : 16), 8_000) as unknown as AudioBuffer;
  });
  const fallback = { setScene: vi.fn(), start: vi.fn(), stop: vi.fn(), tick: vi.fn(), setLookahead: vi.fn() };
  const engine = createOstEngine(ctx, out as unknown as AudioNode, {
    library: library(opts.ids ?? ALL, opts.over),
    seed: 3,
    load,
    media: (url) => {
      const m = new FakeMedia(url);
      media.push(m);
      return m;
    },
    cacheBytes: opts.cacheBytes,
    fallback: () => fallback,
  });
  engine.setScene(opts.scene ?? { kind: 'menu' });
  engine.start();
  const run = async (seconds: number, every = 0.025) => {
    for (let t = 0; t < seconds - 1e-9; t += every) {
      ctx.currentTime = Math.round((ctx.currentTime + every) * 1e6) / 1e6;
      for (const m of media) if (!m.paused && !m.ended) m.currentTime += every;
      engine.tick();
      await Promise.resolve();
      await Promise.resolve();
    }
  };
  /** The buffer sources started for a file (by its length: loops 16 s, stingers 3 s). */
  const loops = () => ctx.sources.filter((s) => s.buffer && s.buffer.length === 8_000 * 16 && s.started !== null);
  return { ctx, engine, run, load, media, fallback, loops };
}

const run = (over: Partial<Extract<MusicScene, { kind: 'run' }>> = {}): MusicScene => ({ kind: 'run', biome: 'ice', boss: null, intensity: 1, choosing: false, paused: false, ...over });
const loaded = (load: ReturnType<typeof vi.fn>, id: string) => load.mock.calls.some(([u]) => u === `/${id}.ogg`);

test('el menú suena en streaming desde su principio, y al acabar una pieza entra la siguiente', async () => {
  const { ctx, engine, run: tick, media } = setup();
  await tick(0.2);
  expect(media).toHaveLength(1);
  expect(ctx.elements).toHaveLength(1);
  expect(media[0]!.paused).toBe(false);
  expect(media[0]!.preload).toBe('auto');
  expect(engine.state()).toMatchObject({ source: 'ost', key: 'menu' });
  const first = media[0]!.src;
  media[0]!.ended = true;
  await tick(0.2);
  expect(media).toHaveLength(2);
  expect(media[1]!.src).not.toBe(first);
  expect(media[1]!.paused).toBe(false);
});

// Beta 1.2: a menu piece that has played out lets go of its file (its element kept it, buffered, for as long as the
// page lived).
test('una pieza del menú que acaba suelta su archivo', async () => {
  const { run: tick, media } = setup();
  await tick(0.2);
  media[0]!.ended = true;
  await tick(0.5);
  expect(media[0]!.paused).toBe(true);
  expect(media[0]!.removed).toContain('src');
  expect(media[0]!.loads).toBe(1);
  expect(media[1]!.removed).toEqual([]);
});

// Beta 1.2: a streamed piece that cannot start leaves nothing held for the piece that was loading before it.
test('si el menú no puede sonar, lo que se estaba cargando no se queda retenido', async () => {
  const ctx = fakeContext();
  const engine = createOstEngine(ctx, ctx.createGain() as unknown as AudioNode, {
    library: library(['menu/menu-1', ...SECTOR('hielo')]),
    seed: 3,
    // The sector never finishes loading; the menu's element cannot be made.
    load: () => new Promise<AudioBuffer>(() => {}),
    media: () => null,
    fallback: () => ({ setScene: vi.fn(), start: vi.fn(), stop: vi.fn(), tick: vi.fn(), setLookahead: vi.fn() }),
  });
  engine.setScene(run({ biome: 'ice' }));
  engine.start();
  const tick = async (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.025) {
      ctx.currentTime = Math.round((ctx.currentTime + 0.025) * 1e6) / 1e6;
      engine.tick();
      await Promise.resolve();
    }
  };
  await tick(0.6);
  expect(engine.state().loading).toBe(true);
  engine.setScene({ kind: 'menu' });
  await tick(0.6);
  expect(engine.state().loading).toBe(false);
});

test('los bucles: todas sus capas arrancan a la vez, en bucle, y con sus puntos de bucle si los tiene', async () => {
  const { loops, run: tick, engine } = setup({ scene: { kind: 'shop' }, over: { 'tienda/tienda': { bucle: { desde: 2, hasta: 8 } } } });
  await tick(0.5);
  const shop = loops();
  expect(shop).toHaveLength(1);
  expect(shop[0]).toMatchObject({ loop: true, loopStart: 4, loopEnd: 16 });
  engine.setScene(run({ biome: 'forge' }));
  await tick(3);
  const sector = loops().slice(1);
  expect(sector).toHaveLength(4);
  expect(new Set(sector.map((s) => s.started)).size).toBe(1);
  expect(sector.every((s) => s.loop && s.loopStart === 0 && s.loopEnd === 0)).toBe(true);
});

test('sin rebotes: un contexto pedido menos de 400 ms no suena, y la tienda y el mercado siguen con la misma pista', async () => {
  const { engine, run: tick, loops } = setup({ scene: { kind: 'shop' } });
  await tick(1);
  expect(loops()).toHaveLength(1);
  // Through the lobby and back in 300 ms: nothing new.
  engine.setScene({ kind: 'lobby' });
  await tick(0.3);
  engine.setScene({ kind: 'shop' });
  await tick(2);
  expect(loops()).toHaveLength(1);
  // The market is the shop's scene too: the same track, never restarted.
  engine.setScene({ kind: 'shop' });
  await tick(2);
  expect(loops()).toHaveLength(1);
  expect(engine.state().key).toBe('tienda/tienda');
});

test('el cambio de pieza espera a la barra de compás de la que suena (como mucho 1,5 s) y funde con potencia constante', async () => {
  const { engine, run: tick, loops, ctx } = setup({ scene: run({ biome: 'ice' }) });
  await tick(1);
  const origin = loops()[0]!.started!;
  await tick(1.3);
  const asked = ctx.currentTime;
  engine.setScene(run({ biome: 'ice', intensity: 2, boss: { deep: false, form: 1, sector: 'ice' } }));
  await tick(3);
  const core = loops().filter((s) => s.started! > origin);
  expect(core).toHaveLength(2);
  const at = core[0]!.started!;
  // After the 400 ms, on a beat or a bar of the sector, within 1.5 s.
  expect(at).toBeGreaterThanOrEqual(asked + 0.4 - 1e-6);
  expect(at - (asked + 0.4)).toBeLessThanOrEqual(1.5 + 0.05);
  const beats = (at - origin) / 0.5;
  expect(Math.abs(beats - Math.round(beats))).toBeLessThan(1e-6);
  // The sector's sources stop once its fade has ended; never a gain jump to zero.
  for (const s of loops().filter((x) => x.started === origin)) expect(s.stops.length).toBeGreaterThan(0);
  expect(engine.state().key).toBe('nucleos/glaciar');
});

test('la intensidad cambia de capas en la siguiente barra, sin reiniciar el bucle', async () => {
  const { engine, run: tick, loops, ctx } = setup({ scene: run({ biome: 'ice', intensity: 1 }) });
  await tick(1.1);
  const origin = loops()[0]!.started!;
  const sources = loops().length;
  engine.setScene(run({ biome: 'ice', intensity: 3 }));
  await tick(3);
  expect(loops()).toHaveLength(sources);
  expect(engine.state().layers.map((l) => l.level)).toEqual([1, 0, 1, 1]);
  // The layer fades start on a bar line of the loop.
  const starts = ctx.gains.flatMap((g) => g.gain.moves).filter((m) => m.kind === 'hold' && m.at > origin + 1.2);
  expect(starts.length).toBeGreaterThan(0);
  for (const m of starts) {
    const bars = (m.at - origin) / 2;
    expect(Math.abs(bars - Math.round(bars))).toBeLessThan(1e-6);
  }
});

test('los remates suenan encima y bajan la base 8 dB; con la OST no suena ninguno sintetizado', async () => {
  const { engine, run: tick, ctx } = setup({ scene: run() });
  await tick(1);
  engine.stinger('layer');
  await tick(0.2);
  const stinger = ctx.sources.filter((s) => s.buffer && s.buffer.length === 8_000 * 3);
  expect(stinger).toHaveLength(1);
  expect(engine.state().ducked).toBe(true);
  const ducks = ctx.gains.flatMap((g) => g.gain.moves).filter((m) => m.kind === 'linear' && Math.abs(m.value - 10 ** (-8 / 20)) < 1e-6);
  expect(ducks.length).toBeGreaterThan(0);
  await tick(4);
  expect(engine.state().ducked).toBe(false);
  expect(ctx.started.filter((s) => s.kind === 'osc')).toHaveLength(0);
});

test('la caída del Núcleo: «Núcleo cayendo» suena hasta el estallido, se corta en él y entra «Núcleo derrotado»', async () => {
  const { engine, run: tick, ctx } = setup({ scene: run({ intensity: 2, boss: { deep: false, form: 1, sector: 'ice' } }) });
  await tick(1);
  engine.setScene(run({ intensity: 2, boss: { deep: false, form: 1, sector: 'ice' }, fall: true }));
  engine.stinger('coreFall');
  await tick(2);
  const [falling] = ctx.sources.filter((s) => s.buffer && s.buffer.length === 8_000 * 3);
  expect(falling).toBeDefined();
  // Still ducked: the swell holds the bed down until the burst.
  expect(engine.state().ducked).toBe(true);
  const burst = ctx.currentTime;
  engine.stinger('coreDown');
  await tick(0.1);
  expect(falling!.stops.some((t) => t >= burst && t <= burst + 0.3)).toBe(true);
  expect(ctx.sources.filter((s) => s.buffer && s.buffer.length === 8_000 * 3)).toHaveLength(2);
});

test('al extraer o caer la música se apaga y no vuelve hasta los resultados', async () => {
  const { engine, run: tick, loops } = setup({ scene: run() });
  await tick(1);
  const before = loops().length;
  engine.stinger('extract');
  await tick(2);
  expect(engine.state().key).toBeNull();
  await tick(2);
  expect(loops()).toHaveLength(before);
  engine.setScene({ kind: 'results', outcome: 'extracted' });
  await tick(1);
  expect(engine.state().key).toBe('resultados/extraccion');
});

test('una pieza que no carga se salta y suena la siguiente de la cadena; sin nada de la banda sonora, la generada', async () => {
  const { engine, run: tick, load, fallback } = setup({ scene: run({ intensity: 2, boss: { deep: false, form: 1, sector: 'ice' } }), fail: (u) => u.includes('glaciar') });
  await tick(1);
  expect(engine.state().key).toBe('nucleos/yunque');
  expect(loaded(load, 'nucleos/glaciar-capa0')).toBe(true);
  expect(fallback.start).not.toHaveBeenCalled();

  const none = setup({ ids: [], scene: { kind: 'menu' } });
  await none.run(0.2);
  expect(none.fallback.start).toHaveBeenCalled();
  expect(none.engine.state().source).toBe('generated');
});

test('lo probable se carga antes (el Núcleo del sector) y lo decodificado se guarda en caché', async () => {
  const { engine, run: tick, load } = setup({ scene: run({ biome: 'ice' }) });
  await tick(1);
  expect(loaded(load, 'nucleos/glaciar-capa0')).toBe(true);
  expect(loaded(load, 'remates/nucleo-cayendo')).toBe(true);
  engine.setScene(run({ biome: 'ice', intensity: 2, boss: { deep: false, form: 1, sector: 'ice' } }));
  await tick(3);
  engine.setScene(run({ biome: 'ice', intensity: 2 }));
  await tick(3);
  // Back in the sector: from the cache, no second fetch.
  expect(load.mock.calls.filter(([u]) => u === '/sectores/hielo-capa0.ogg')).toHaveLength(1);
});

test('con una caché pequeña lo que no suena se suelta y se vuelve a cargar al necesitarlo', async () => {
  // A 16 s stereo layer at 8 kHz is 1 MB: room for little more than the sector.
  const { engine, run: tick, load } = setup({ scene: run({ biome: 'ice' }), cacheBytes: 4.5 * 2 ** 20 });
  await tick(1);
  engine.setScene({ kind: 'shop' });
  await tick(3);
  engine.setScene(run({ biome: 'ice' }));
  await tick(3);
  expect(load.mock.calls.filter(([u]) => u === '/sectores/hielo-capa0.ogg').length).toBeGreaterThan(1);
});

test('los remates no se sueltan de la caché: con el sector lleno, la caída del Núcleo sigue sonando', async () => {
  // A 16 s layer is 1 MB and a 3 s stinger some 0.2 MB: the sector's 4 layers and the 5 stingers fill it.
  const { engine, run: tick, ctx } = setup({ scene: run({ biome: 'ice' }), cacheBytes: 5 * 2 ** 20 });
  await tick(1);
  engine.setScene(run({ biome: 'ice', intensity: 2, boss: { deep: false, form: 1, sector: 'ice' } }));
  await tick(3);
  engine.setScene(run({ biome: 'ice', intensity: 2, boss: { deep: false, form: 1, sector: 'ice' }, fall: true }));
  engine.stinger('coreFall');
  await tick(0.2);
  expect(ctx.sources.filter((s) => s.buffer && s.buffer.length === 8_000 * 3 && s.started !== null)).toHaveLength(1);
});

test('el Ensayo: toca cualquier pieza con las capas que diga y salta a 5 s del punto de bucle', async () => {
  const { engine, run: tick, loops, ctx } = setup({ scene: { kind: 'menu' } });
  engine.direct({ piece: 'sectores/forja', on: [0, 3] });
  await tick(2);
  expect(engine.state().key).toBe('sectores/forja');
  expect(engine.state().layers.map((l) => l.level)).toEqual([1, 0, 0, 1]);
  const n = loops().length;
  engine.seekBeforeLoop(5);
  await tick(0.1);
  const restarted = ctx.started.filter((s) => s.kind === 'buffer').slice(-4);
  expect(loops().length).toBe(n + 4);
  for (const s of restarted) expect(s.offset).toBeCloseTo(11);
  expect(engine.meter().rms).toBeCloseTo(20 * Math.log10(0.25));
});

test('parar baja el volumen y suelta las piezas', async () => {
  const { engine, run: tick, loops, media } = setup({ scene: { kind: 'menu' } });
  await tick(0.5);
  engine.setScene({ kind: 'shop' });
  await tick(2);
  engine.stop();
  expect(engine.state().playing).toBe(false);
  for (const s of loops()) expect(s.stops.length).toBeGreaterThan(0);
  await new Promise((r) => setTimeout(r, 1100));
  expect(media.every((m) => m.paused)).toBe(true);
});
