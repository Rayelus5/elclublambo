import { describe, expect, test } from 'vitest';
import { type Content, contentSchema, createSim, DEFAULT_CONTENT, DEFAULT_COOP_RULES, dealDamage, hurtProbe, iceRadius, IDLE, type Sim, spawnEnemy, step } from '../src/index';
import { HIT, move, options, quietSim, run, tinyContent } from './fixtures';

// The Escarcha anomaly (lote 1.1, SIM 1.22.0): frosty fauna leaves ice that slows the probes until it melts. Only the
// marked enemies lay it, it melts, it never slows twice, the dash ignores it, and without the anomaly nothing changes.

const frost = DEFAULT_CONTENT.anomalies.find((a) => a.id === 'frost-trail')!.frost!;

/** The anomaly on, with `over` on its ice, and a `runner` that chases at 30 units a second. */
function frosty(over: Partial<typeof frost> = {}, more?: (c: Content) => void): Sim {
  const sim = quietSim(
    (c) => {
      const a = c.anomalies.find((x) => x.id === 'frost-trail')!;
      a.frost = { ...a.frost!, ...over };
      c.enemies.push({ id: 'runner', name: 'Corredor', family: 'swarm', sprite: 'mite', hp: 10, speed: 30, damage: 0, radius: 6, xp: 1, behavior: { kind: 'chase' } });
      more?.(c);
    },
    { anomaly: 'frost-trail' },
  );
  sim.probes[0]!.hp = 1e9;
  return sim;
}
const runner = (sim: Sim) => sim.content.enemies.find((e) => e.id === 'runner')!;
const src = { probe: 0, weapon: null, relic: null, element: null };

describe('Escarcha', () => {
  test('viene en el contenido con su hielo; las anomalías publicadas antes no traen hielo', () => {
    expect(DEFAULT_CONTENT.anomalies.find((a) => a.id === 'frost-trail')).toMatchObject({ name: 'Escarcha', frost: { slow: expect.any(Number) } });
    const { frost: _, ...old } = DEFAULT_CONTENT.anomalies.find((a) => a.id === 'swarm')!;
    expect(contentSchema.parse({ anomalies: [old] }).anomalies[0]!.frost).toBeNull();
  });

  test('sin la anomalía no hay hielo ni se tira su azar', () => {
    const sim = quietSim((c) => c.enemies.push({ id: 'runner', name: 'Corredor', family: 'swarm', sprite: 'mite', hp: 10, speed: 30, damage: 0, radius: 6, xp: 1, behavior: { kind: 'chase' } }));
    const before = [...sim.rng.frost.state()];
    for (let k = 0; k < 6; k++) spawnEnemy(sim, runner(sim), 100 + k * 10, 0);
    run(sim, 60);
    expect(sim.frost).toBeNull();
    expect([...sim.rng.frost.state()]).toEqual(before);
    for (let e = 0; e < sim.enemies.top; e++) expect(sim.enemies.frost[e]).toBe(0);
  });

  test('solo los enemigos con escarcha dejan hielo, y solo cuando se mueven', () => {
    const sim = frosty({ chance: 1 });
    const walker = spawnEnemy(sim, runner(sim), 200, 0);
    const plain = spawnEnemy(sim, runner(sim), -200, 0);
    const still = spawnEnemy(sim, sim.content.enemies.find((e) => e.id === 'dummy')!, 0, 200);
    expect([sim.enemies.frost[walker], sim.enemies.frost[plain], sim.enemies.frost[still]]).toEqual([1, 1, 1]);
    sim.enemies.frost[plain] = 0;
    run(sim, 90);
    const ice = sim.frost!.patches;
    expect(ice.length).toBeGreaterThan(2);
    // All of it on the walker's way (x > 0, y ≈ 0): none from the plain one nor from the one standing still.
    for (const patch of ice) {
      expect(patch.x).toBeGreaterThan(100);
      expect(Math.abs(patch.y)).toBeLessThan(1);
    }
  });

  test('un Núcleo no deja hielo', () => {
    const sim = frosty({ chance: 1 }, (c) => {
      c.sectors[0]!.layerSeconds = 1;
    });
    for (let i = 0; i < 70 && !sim.boss; i++) step(sim, [IDLE]);
    sim.enemies.frost[sim.boss!.index] = 1;
    run(sim, 120);
    expect(sim.frost!.patches).toEqual([]);
  });

  test('el hielo se derrite: encoge y a los seconds desaparece', () => {
    const sim = frosty();
    const patch = { x: 0, y: 0, radius: 10, born: 0 };
    const life = frost.seconds * 60;
    expect(iceRadius(patch, 0, frost)).toBe(10);
    const half = iceRadius(patch, life / 2, frost);
    expect(half).toBeLessThan(10);
    expect(half).toBeGreaterThan(iceRadius(patch, life - 1, frost));
    expect(iceRadius(patch, life, frost)).toBe(0);
    sim.frost!.patches.push({ x: sim.probes[0]!.x, y: 0, radius: 10, born: sim.tick });
    run(sim, life + 1);
    run(sim, 1, move(127, 0));
    expect(sim.probes[0]!.x).toBeCloseTo(sim.probes[0]!.stats.speed / 60, 9);
  });

  test('sobre el hielo la sonda anda más despacio, una vez aunque haya varias placas, y el dash no lo nota', () => {
    const plain = frosty();
    const icy = frosty();
    for (let k = 0; k < 3; k++) icy.frost!.patches.push({ x: 0, y: 0, radius: 30, born: 0 });
    run(plain, 1, move(127, 0));
    run(icy, 1, move(127, 0));
    const speed = plain.probes[0]!.stats.speed / 60;
    expect(plain.probes[0]!.x).toBeCloseTo(speed, 9);
    expect(icy.probes[0]!.x).toBeCloseTo(speed * frost.slow, 9);
    // A dash on ice covers the same as anywhere.
    const dashPlain = frosty();
    const dashIcy = frosty();
    dashIcy.frost!.patches.push({ x: 0, y: 0, radius: 60, born: 0 });
    step(dashPlain, [{ ...IDLE, dash: 0 }]);
    step(dashIcy, [{ ...IDLE, dash: 0 }]);
    expect(dashIcy.probes[0]!.x).toBeCloseTo(dashPlain.probes[0]!.x, 9);
    expect(dashIcy.probes[0]!.x).toBeGreaterThan(5);
  });

  test('pisar el hielo y salir de él son eventos', () => {
    const sim = frosty();
    sim.frost!.patches.push({ x: 0, y: 0, radius: 20, born: 0 });
    step(sim, [IDLE]);
    expect(sim.events.filter((e) => e.t === 'frost')).toEqual([{ t: 'frost', probe: 0, on: true }]);
    let off = false;
    for (let k = 0; k < 120 && !off; k++) {
      step(sim, [move(127, 0)]);
      off = sim.events.some((e) => e.t === 'frost' && !e.on);
    }
    expect(off).toBe(true);
  });

  test('guarda como mucho max placas: una nueva ocupa el sitio de la más vieja', () => {
    const sim = frosty({ chance: 1, max: 4, every: 0.05 });
    spawnEnemy(sim, runner(sim), 300, 0);
    run(sim, 30);
    const ice = sim.frost!.patches;
    expect(ice).toHaveLength(4);
    const newest = Math.max(...ice.map((p) => p.born));
    expect(newest).toBeGreaterThan(sim.tick - 4);
    expect(Math.min(...ice.map((p) => p.born))).toBe(newest - 3 * 3);
  });

  test('mientras cae un Núcleo no se forma hielo nuevo', () => {
    const sim = frosty({ chance: 1 }, (c) => {
      c.sectors[0]!.layerSeconds = 1;
    });
    for (let i = 0; i < 70 && !sim.boss; i++) step(sim, [IDLE]);
    spawnEnemy(sim, runner(sim), 900, 0);
    dealDamage(sim, sim.boss!.index, 1e9, src);
    expect(sim.phase).toBe('fall');
    const before = sim.frost!.patches.length;
    run(sim, 60);
    expect(sim.frost!.patches.length).toBe(before);
  });
});

// Lote 1.1's deferred minors (A2, A4; SIM 1.24.0).
describe('Escarcha: arreglos de la 1.2', () => {
  test('el pulso gravitatorio nunca tira más que 0,8 veces lo que la sonda anda ese tick, aunque acabe de salir del hielo', () => {
    const sim = frosty({ chance: 0 }, (c) => {
      c.sectors[0]!.layerSeconds = 1;
      const gravity = { kind: 'gravity' as const, windup: 0.2, duration: 2, radius: 200, pull: 10_000, count: 16, speed: 100, damage: 10 };
      c.bosses[0]!.phases = [{ below: 1, interval: 1, telegraph: 0.5, speed: 0.01, patterns: [gravity] }];
    });
    sim.rng.combat.chance = () => false;
    for (let i = 0; i < 70 && !sim.boss; i++) step(sim, [IDLE]);
    for (let t = 0; t < 3 * 60 && !sim.events.some((e) => e.t === 'telegraph' && e.kind === 'gravity'); t++) step(sim, [IDLE]);
    for (let t = 0; t < 11; t++) step(sim, [IDLE]);
    const p = sim.probes[0]!;
    p.stats.speed = 60;
    const cx = sim.enemies.x[sim.boss!.index]!;
    const cy = sim.enemies.y[sim.boss!.index]!;
    p.x = p.px = cx + 50;
    p.y = p.py = cy;
    // It starts the tick on the edge of the ice (it walks at 0,8) and walks off it, straight out of the well.
    sim.frost!.patches.push({ x: cx + 40, y: cy, radius: 10.4, born: sim.tick });
    step(sim, [move(127, 0)]);
    const walk = (60 / 60) * frost.slow;
    expect(Math.hypot(p.x - cx, p.y - cy) - 50).toBeGreaterThanOrEqual(walk * 0.2 - 1e-9);
  });

  test('la sonda que cae sale del hielo: su derrape se para', () => {
    const sim = frosty();
    sim.frost!.patches.push({ x: 0, y: 0, radius: 30, born: 0 });
    step(sim, [IDLE]);
    const p = sim.probes[0]!;
    expect(p.fx['onIce']).toBe(1);
    hurtProbe(sim, p, p.hp * 10, HIT);
    expect(p.alive).toBe(false);
    expect(p.fx['onIce']).toBe(0);
    expect(sim.events.filter((e) => e.t === 'frost').at(-1)).toEqual({ t: 'frost', probe: 0, on: false });
    step(sim, [IDLE]);
    expect(sim.events.filter((e) => e.t === 'frost')).toEqual([]);
  });

  test('en grupo, la sonda caída sale del hielo y, de pie otra vez, lo vuelve a pisar', () => {
    const content = tinyContent();
    const sim = createSim(options(content, { coop: DEFAULT_COOP_RULES, anomaly: 'frost-trail', probes: [0, 1].map(() => ({ probe: content.probes[0]!.id, relics: [] })) }));
    sim.frost!.patches.push({ x: 0, y: 0, radius: 60, born: 0 });
    const [a, b] = sim.probes;
    b!.x = a!.x + 10;
    b!.y = a!.y;
    step(sim, [IDLE, IDLE]);
    expect(a!.fx['onIce']).toBe(1);
    hurtProbe(sim, a!, a!.hp * 10, HIT);
    expect(a!.life).toBe('down');
    expect(a!.fx['onIce']).toBe(0);
    expect(sim.events.filter((e) => e.t === 'frost' && e.probe === 0).at(-1)).toEqual({ t: 'frost', probe: 0, on: false });
    // Its teammate brings it back, still on the ice.
    let n = 0;
    while (a!.life !== 'up' && n < 60 * 20) {
      step(sim, [IDLE, IDLE]);
      n++;
    }
    expect(a!.life).toBe('up');
    step(sim, [IDLE, IDLE]);
    expect(a!.fx['onIce']).toBe(1);
  });
});
