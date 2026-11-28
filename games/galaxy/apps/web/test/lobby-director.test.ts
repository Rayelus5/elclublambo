import { expect, test } from 'vitest';
import { createDirector, type FleetPlan } from '../src/hangar/lobby-scene/director';

// The lobby's director (2026-11-28, the owner: «algunas sondas que van volando de fondo están muy pegadas o son siempre
// las mismas en el mismo grupo»): what happens in the backdrop and when, seeded so it can be tested, with variety rules.

const WIDTH = { a: 24, b: 24, c: 22, d: 24, e: 20, f: 24, g: 24, h: 24 };
const POOL = Object.keys(WIDTH);
const make = (seed: number, probes = ['a']) => createDirector({ seed, probes, pool: POOL, width: (id) => WIDTH[id as keyof typeof WIDTH] ?? 24, flash: true });
const take = (seed: number, n: number, probes?: string[]) => {
  const d = make(seed, probes);
  return Array.from({ length: n }, () => d.next());
};

test('con la misma semilla pasa lo mismo, y con otra, otra cosa', () => {
  expect(take(7, 40)).toEqual(take(7, 40));
  expect(take(7, 40)).not.toEqual(take(8, 40));
});

test('nunca pasa lo mismo dos veces seguidas, y hay de todo', () => {
  const plans = take(3, 200);
  for (let i = 1; i < plans.length; i++) expect(plans[i]!.plan.kind, `${i}`).not.toBe(plans[i - 1]!.plan.kind);
  const kinds = new Set(plans.map((p) => p.plan.kind));
  for (const k of ['fleet', 'convoy', 'warp', 'comet', 'flash']) expect(kinds.has(k as never), k).toBe(true);
  // Every gap is a real wait.
  for (const p of plans) expect(p.wait).toBeGreaterThan(0.5);
});

test('una flota lleva sondas distintas, separadas al menos su ancho más 6 px, en posiciones enteras', () => {
  const fleets = take(11, 400).map((p) => p.plan).filter((p): p is FleetPlan => p.kind === 'fleet');
  expect(fleets.length).toBeGreaterThan(20);
  for (const f of fleets) {
    expect(f.ships.length).toBeGreaterThanOrEqual(2);
    expect(new Set(f.ships.map((s) => s.sprite)).size, 'sondas distintas').toBe(f.ships.length);
    for (const s of f.ships) {
      expect(Number.isInteger(s.ox) && Number.isInteger(s.oy), 'posición entera').toBe(true);
      expect([1, 2]).toContain(s.scale);
    }
    for (let i = 0; i < f.ships.length; i++)
      for (let j = i + 1; j < f.ships.length; j++) {
        const [p, q] = [f.ships[i]!, f.ships[j]!];
        const gap = (Math.max(WIDTH[p.sprite as keyof typeof WIDTH], WIDTH[q.sprite as keyof typeof WIDTH]) + 6) * Math.max(p.scale, q.scale);
        expect(Math.max(Math.abs(p.ox - q.ox), Math.abs(p.oy - q.oy)), 'no se pisan').toBeGreaterThanOrEqual(gap);
      }
  }
  // Fleets fly both ways and at three depths.
  expect(new Set(fleets.map((f) => f.dir)).size).toBe(2);
  expect(new Set(fleets.map((f) => f.depth))).toEqual(new Set(['far', 'mid', 'near']));
});

test('las sondas del jugador salen a menudo, mezcladas con las demás', () => {
  const fleets = take(5, 400, ['a', 'b']).map((p) => p.plan).filter((p): p is FleetPlan => p.kind === 'fleet');
  const withMine = fleets.filter((f) => f.ships.some((s) => s.sprite === 'a' || s.sprite === 'b')).length;
  expect(withMine / fleets.length).toBeGreaterThan(0.5);
  // Two fleets in a row are never the same group.
  for (let i = 1; i < fleets.length; i++) {
    const a = fleets[i - 1]!.ships.map((s) => s.sprite).join();
    const b = fleets[i]!.ships.map((s) => s.sprite).join();
    expect(a).not.toBe(b);
  }
});

test('sin relámpagos en el bioma, no los hay', () => {
  const d = createDirector({ seed: 1, probes: ['a'], pool: POOL, width: () => 24, flash: false });
  for (let i = 0; i < 200; i++) expect(d.next().plan.kind).not.toBe('flash');
});
