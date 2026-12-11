import type { OstManifest, OstTrack } from '@galaxy/shared';
import { describe, expect, test } from 'vitest';
import type { MusicScene } from '../src/audio/music/engine';
import { createFader, powerShape } from '../src/audio/music/ost/fader';
import { ostLibrary } from '../src/audio/music/ost/library';
import { createLru } from '../src/audio/music/ost/lru';
import { likelyNext, ostLevels, ostPick } from '../src/audio/music/ost/pick';
import { createSettler } from '../src/audio/music/ost/settle';
import { loopPosition, nextGridAt, transitionAt } from '../src/audio/music/ost/timing';

// The OST's pure rules (lote 1.1, PR13; the composer's guide): which files the game has and whether the minimum is
// there for Ajustes to offer it; which piece and which layers play in each scene, and what stands in for a missing one
// (another of the OST first, the generated music only at the end); where the next bar falls; a change of context
// settles for 400 ms before it plays; the decoded loops live in a cache of about 160 MB.

const P = '../../assets/audio/musica/ost';
const loop = (over: Partial<OstTrack> = {}): OstTrack => ({ bpm: 96, compas: '4/4', compases: 16, ganancia: 0, ...over });

/** A library with these files, each in both formats and in the manifest. */
function lib(ids: string[], extra: Partial<Record<string, OstTrack>> = {}) {
  const found: Record<string, string> = {};
  const pistas: Record<string, OstTrack> = {};
  for (const id of ids) {
    found[`${P}/${id}.ogg`] = `/galaxy/assets/${id.replace('/', '_')}.ogg`;
    found[`${P}/${id}.m4a`] = `/galaxy/assets/${id.replace('/', '_')}.m4a`;
    pistas[id] = extra[id] ?? (id.startsWith('remates/') ? { compas: '4/4', ganancia: 0 } : loop());
  }
  return ostLibrary(found, { pistas } as OstManifest, 'ogg');
}

const SECTOR = (s: string) => [0, 1, 2, 3].map((l) => `sectores/${s}-capa${l}`);
const CORE = (c: string) => [`nucleos/${c}-capa0`, `nucleos/${c}-capa3`];
const MINIMUM = ['menu/menu-2', ...SECTOR('hielo'), ...CORE('glaciar'), 'resultados/extraccion', 'resultados/caida'];
const run = (over: Partial<Extract<MusicScene, { kind: 'run' }>> = {}): MusicScene => ({ kind: 'run', biome: 'ice', boss: null, intensity: 1, choosing: false, paused: false, ...over });

describe('la biblioteca', () => {
  test('un archivo cuenta si tiene su entrada en pistas.json; el que no, se ve en la lista pero no suena', () => {
    const found = {
      [`${P}/tienda/tienda.ogg`]: '/t.ogg',
      [`${P}/tienda/tienda.m4a`]: '/t.m4a',
      [`${P}/sala/sala.ogg`]: '/s.ogg',
      [`${P}/estacion/estacion.ogg`]: '/e.ogg',
      [`${P}/estacion/otra.ogg`]: '/x.ogg',
    };
    const l = ostLibrary(found, { pistas: { 'tienda/tienda': loop(), 'sala/sala': loop() } }, 'm4a');
    expect(l.has('tienda/tienda')).toBe(true);
    expect(l.file('tienda/tienda')?.url).toBe('/t.m4a');
    // Only the .ogg: it plays from it, and the list says the other is missing.
    expect(l.file('sala/sala')?.url).toBe('/s.ogg');
    expect(l.status('sala/sala')).toEqual({ ogg: true, m4a: false, entry: true });
    expect(l.has('estacion/estacion')).toBe(false);
    expect(l.status('estacion/estacion')).toEqual({ ogg: true, m4a: false, entry: false });
    expect(l.status('menu/menu-1')).toEqual({ ogg: false, m4a: false, entry: false });
    // A name that is not in the guide is listed apart.
    expect(l.unknown).toEqual(['estacion/otra']);
    expect(l.count).toBe(2);
  });

  test('sin ninguna pista no está lista y dice lo que falta para el mínimo', () => {
    const l = ostLibrary({}, { pistas: {} }, 'ogg');
    expect(l.ready).toBe(false);
    expect(l.count).toBe(0);
    expect(l.missingMinimum).toEqual(['menu', 'sector', 'nucleo', 'resultados/extraccion', 'resultados/caida']);
  });

  test('lista con lo mínimo: una pieza de menú, un sector con sus 4 capas, un Núcleo y los resultados', () => {
    expect(lib(MINIMUM).ready).toBe(true);
    expect(lib(MINIMUM).missingMinimum).toEqual([]);
    for (const drop of ['menu/menu-2', 'sectores/hielo-capa3', 'nucleos/glaciar-capa3', 'resultados/caida']) {
      expect(lib(MINIMUM.filter((id) => id !== drop)).ready, drop).toBe(false);
    }
  });
});

describe('qué suena en cada escena', () => {
  const full = lib([...MINIMUM, 'menu/menu-1', 'tienda/tienda', 'estacion/estacion', 'escaner/escaner', 'sala/sala', ...SECTOR('forja'), ...CORE('yunque'), ...CORE('eco')]);

  test('el menú se escucha en lista; la tienda y el mercado, la estación, el escáner y la sala con su bucle', () => {
    expect(ostPick({ kind: 'menu' }, full.has)).toEqual({ key: 'menu', kind: 'stream', layers: [{ id: 'menu/menu-1', layer: 0 }, { id: 'menu/menu-2', layer: 0 }], levels: [1, 1] });
    expect(ostPick({ kind: 'shop' }, full.has)).toMatchObject({ key: 'tienda/tienda', kind: 'loop', levels: [1] });
    expect(ostPick({ kind: 'station' }, full.has)?.key).toBe('estacion/estacion');
    expect(ostPick({ kind: 'scanner' }, full.has)?.key).toBe('escaner/escaner');
    expect(ostPick({ kind: 'lobby', biome: 'forge' }, full.has)?.key).toBe('sala/sala');
  });

  test('sin la pieza de un contexto suena el menú', () => {
    const l = lib(MINIMUM);
    for (const kind of ['shop', 'station', 'scanner', 'lobby'] as const) expect(ostPick({ kind }, l.has)?.key).toBe('menu');
  });

  test('los resultados: el suyo, si falta el otro, y si no el menú', () => {
    expect(ostPick({ kind: 'results', outcome: 'extracted' }, full.has)?.key).toBe('resultados/extraccion');
    expect(ostPick({ kind: 'results', outcome: 'died' }, full.has)?.key).toBe('resultados/caida');
    expect(ostPick({ kind: 'results', outcome: 'abandoned' }, full.has)?.key).toBe('resultados/caida');
    const onlyOne = lib(['menu/menu-1', 'resultados/caida']);
    expect(ostPick({ kind: 'results', outcome: 'extracted' }, onlyOne.has)?.key).toBe('resultados/caida');
    expect(ostPick({ kind: 'results', outcome: 'extracted' }, lib(['menu/menu-1']).has)?.key).toBe('menu');
  });

  test('la incursión suena con su sector; la intensidad elige sus capas', () => {
    expect(ostPick(run({ biome: 'forge', intensity: 1 }), full.has)).toMatchObject({ key: 'sectores/forja', kind: 'loop', levels: [1, 1, 0, 0] });
    expect(ostPick(run({ biome: 'forge', intensity: 2 }), full.has)?.levels).toEqual([1, 0, 1, 0]);
    expect(ostPick(run({ biome: 'forge', intensity: 3 }), full.has)?.levels).toEqual([1, 0, 1, 1]);
    expect(ostPick(run({ biome: 'forge', intensity: 0 }), full.has)?.levels).toEqual([1, 0, 0, 0]);
    expect(ostLevels([0, 1, 2, 3], 2)).toEqual([1, 0, 1, 0]);
  });

  test('un sector sin pistas suena con otro de la banda sonora', () => {
    expect(ostPick(run({ biome: 'reef' }), full.has)?.key).toBe('sectores/hielo');
  });

  test('el Núcleo trae su tema: la capa 3 entra en sus fases finales; el profundo, el Eco', () => {
    expect(ostPick(run({ biome: 'forge', intensity: 2, boss: { deep: false, form: 1, sector: 'forge' } }), full.has)).toMatchObject({ key: 'nucleos/yunque', levels: [1, 0] });
    expect(ostPick(run({ biome: 'forge', intensity: 3, boss: { deep: false, form: 2, sector: 'forge' } }), full.has)).toMatchObject({ key: 'nucleos/yunque', levels: [1, 1] });
    expect(ostPick(run({ biome: 'forge', intensity: 2, boss: { deep: true, form: 1, sector: 'forge' } }), full.has)?.key).toBe('nucleos/eco');
    // Without `sector`, the run's own.
    expect(ostPick(run({ biome: 'ice', intensity: 2, boss: { deep: false, form: 1 } }), full.has)?.key).toBe('nucleos/glaciar');
  });

  test('sin el tema de un Núcleo, otro tema; sin ninguno, la versión más intensa del sector', () => {
    expect(ostPick(run({ biome: 'reef', intensity: 2, boss: { deep: false, form: 1, sector: 'reef' } }), full.has)?.key).toBe('nucleos/glaciar');
    const noCores = lib([...MINIMUM.filter((id) => !id.startsWith('nucleos/'))]);
    expect(ostPick(run({ biome: 'ice', intensity: 2, boss: { deep: false, form: 1, sector: 'ice' } }), noCores.has)).toMatchObject({ key: 'sectores/hielo', levels: [1, 0, 1, 1] });
  });

  test('un archivo que falla se salta y sigue la cadena; sin nada de la banda sonora, null (la música generada)', () => {
    const broken = new Set(['nucleos/glaciar-capa0']);
    const has = (id: string) => full.has(id) && !broken.has(id);
    expect(ostPick(run({ biome: 'ice', intensity: 2, boss: { deep: false, form: 1, sector: 'ice' } }), has)?.key).toBe('nucleos/yunque');
    expect(ostPick({ kind: 'menu' }, lib([]).has)).toBeNull();
    expect(ostPick(run(), lib([]).has)).toBeNull();
  });

  test('lo que viene después se carga antes: el Núcleo y los remates en un sector, el sector en la sala', () => {
    const l = lib([...MINIMUM, 'remates/capa', 'remates/nucleo-cayendo']);
    expect(likelyNext(run({ biome: 'ice' }), l.has)).toEqual(['nucleos/glaciar-capa0', 'nucleos/glaciar-capa3', 'remates/capa', 'remates/nucleo-cayendo']);
    expect(likelyNext({ kind: 'lobby', biome: 'ice' }, l.has)).toEqual(SECTOR('hielo'));
    expect(likelyNext({ kind: 'menu' }, l.has)).toEqual([]);
  });
});

describe('el compás', () => {
  test('la siguiente línea de la rejilla, contando desde el inicio de la pieza', () => {
    expect(nextGridAt(10.2, 10, 2)).toBe(12);
    expect(nextGridAt(12, 10, 2)).toBe(12);
    expect(nextGridAt(9, 10, 2)).toBe(10);
  });

  test('el cambio de pieza espera al compás si llega en 1,5 s; si no, al siguiente tiempo', () => {
    // 2 s bars, 0.5 s beats.
    expect(transitionAt(11.0, { origin: 10, bar: 2, beat: 0.5 }, 1.5)).toBe(12);
    expect(transitionAt(10.2, { origin: 10, bar: 2, beat: 0.5 }, 1.5)).toBe(10.5);
    // Slow bars and beats beyond the wait: at most 1.5 s.
    expect(transitionAt(10.1, { origin: 10, bar: 8, beat: 2 }, 1.5)).toBeCloseTo(11.6);
    // No tempo: now.
    expect(transitionAt(10.1, null, 1.5)).toBe(10.1);
  });

  test('la posición dentro del bucle, con o sin entrada', () => {
    expect(loopPosition(5, 0, 10)).toBe(5);
    expect(loopPosition(12, 0, 10)).toBe(2);
    // An intro of 2 s: it loops from 2 to 10.
    expect(loopPosition(12, 2, 10)).toBe(4);
    expect(loopPosition(25, 2, 10)).toBe(9);
  });
});

describe('sin rebotes', () => {
  test('un contexto nuevo suena cuando lleva 400 ms pedido; volver antes lo anula', () => {
    const s = createSettler(0.4);
    s.offer('menu', 0);
    expect(s.settled(0)).toBe('menu');
    s.offer('tienda', 1);
    expect(s.settled(1.2)).toBe('menu');
    expect(s.settled(1.4)).toBe('tienda');
    s.offer('menu', 2);
    s.offer('tienda', 2.2);
    expect(s.settled(2.5)).toBe('tienda');
    // The same key again does not restart the wait.
    s.offer('sala', 3);
    s.offer('sala', 3.3);
    expect(s.settled(3.4)).toBe('sala');
  });
});

describe('la caché', () => {
  test('guarda hasta su tamaño y suelta lo que lleva más tiempo sin usarse, nunca lo que suena', () => {
    const evicted: string[] = [];
    const c = createLru<number>(100, (v) => v, (k) => evicted.push(k));
    c.set('a', 40);
    c.set('b', 40);
    c.get('a');
    c.set('c', 40);
    expect(evicted).toEqual(['b']);
    expect(c.bytes).toBe(80);
    c.pin('a');
    c.set('d', 40);
    expect(evicted).toEqual(['b', 'c']);
    expect(c.has('a')).toBe(true);
    // Everything pinned: it holds more than its size rather than drop what plays.
    c.pin('d');
    c.pin('e');
    c.set('e', 40);
    expect(c.bytes).toBe(120);
    expect(c.has('a') && c.has('d') && c.has('e')).toBe(true);
    expect(evicted).toEqual(['b', 'c']);
    // Once one is let go, the budget holds again.
    c.unpin('a');
    expect(evicted).toEqual(['b', 'c', 'a']);
    expect(c.bytes).toBe(80);
  });
});

describe('los fundidos', () => {
  test('de potencia constante: lo que sale y lo que entra suman siempre la misma energía', () => {
    for (const x of [0, 0.25, 0.5, 0.75, 1]) {
      const out = powerShape(1, 0, x);
      const into = powerShape(0, 1, x);
      expect(out * out + into * into).toBeCloseTo(1);
    }
    expect(powerShape(0.5, 1, 0)).toBe(0.5);
    expect(powerShape(0.5, 1, 1)).toBe(1);
  });

  test('un fundido a medias sigue desde donde iba, sin saltos', () => {
    const moves: { kind: string; value: number; at: number }[] = [];
    const param = {
      value: 0,
      setValueAtTime: (value: number, at: number) => moves.push({ kind: 'set', value, at }),
      linearRampToValueAtTime: (value: number, at: number) => moves.push({ kind: 'linear', value, at }),
      cancelScheduledValues: (at: number) => moves.push({ kind: 'cancel', value: 0, at }),
    } as unknown as AudioParam;
    const f = createFader(param, 0);
    f.fadeTo(1, 10, 2);
    expect(moves.at(-1)).toEqual({ kind: 'linear', value: 1, at: 12 });
    expect(f.valueAt(11)).toBeCloseTo(Math.sin(Math.PI / 4));
    moves.length = 0;
    f.fadeTo(0, 11, 1);
    expect(moves[1]).toEqual({ kind: 'set', value: expect.closeTo(Math.sin(Math.PI / 4), 5), at: 11 });
    expect(moves.at(-1)).toEqual({ kind: 'linear', value: 0, at: 12 });
    // Monotonic on the way down.
    const downs = moves.filter((m) => m.kind === 'linear').map((m) => m.value);
    expect([...downs].sort((a, b) => b - a)).toEqual(downs);
  });
});
