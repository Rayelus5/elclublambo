import { describe, expect, test, vi } from 'vitest';
import { createPlayerFx, disc, glowLevel, heat, MATE, MINE, type Raster, reticle, ring, STAR_GOLD, streak, track } from '../src/arena/stage/player-fx';
import { colorFamily, tonesOf } from '../src/arena/stage/weapon-style';

// Beta 1.2, V1: the kit of the player's effects (player-fx.ts). One budget for every player effect with your own probe
// first, a teammate's at half the particles and 70 % of the light, reduced motion at half, and never more than two big
// blasts at once. Its drawing writes texels (one per world unit) into a raster.

interface Put {
  x: number;
  y: number;
  c: number;
  a: number;
}

function recorder(): Raster & { light: Put[]; matter: Put[] } {
  const light: Put[] = [];
  const matter: Put[] = [];
  return {
    light,
    matter,
    add: { put: (x, y, c, a) => light.push({ x, y, c, a }) },
    over: { put: (x, y, c, a) => matter.push({ x, y, c, a }) },
  };
}

const sum = (list: Put[]) => list.reduce((s, p) => s + p.a, 0);

describe('el presupuesto de partículas', () => {
  test('nunca pasa del presupuesto, y las de tu sonda llegan antes que las de tus compañeros', () => {
    const fx = createPlayerFx({ budget: 100, seed: 7 });
    for (let k = 0; k < 20; k++) fx.sparks(0, 0, { n: 40 }, MATE);
    // A teammate's stop at their share; yours fill the rest.
    expect(fx.count).toBeLessThanOrEqual(60);
    expect(fx.count).toBeGreaterThanOrEqual(55);
    for (let k = 0; k < 20; k++) fx.sparks(0, 0, { n: 40 }, MINE);
    expect(fx.count).toBe(100);
    for (let k = 0; k < 5; k++) fx.blast(0, 0, 'l', tonesOf(null, 'none'), MINE);
    expect(fx.count).toBe(100);
  });

  test('un compañero, a la mitad de partículas y al 70 % de luz', () => {
    const mine = createPlayerFx({ budget: 1000, seed: 3 });
    const mate = createPlayerFx({ budget: 1000, seed: 3 });
    mine.sparks(0, 0, { n: 100 }, MINE);
    mate.sparks(0, 0, { n: 100 }, MATE);
    expect(mine.count).toBe(100);
    expect(mate.count).toBe(50);
    const a = createPlayerFx({ budget: 1000, seed: 3 });
    const b = createPlayerFx({ budget: 1000, seed: 3 });
    a.flash(0, 0, { r: 8, life: 1 }, MINE);
    b.flash(0, 0, { r: 8, life: 1 }, MATE);
    const ra = recorder();
    const rb = recorder();
    a.update(0.1);
    b.update(0.1);
    a.draw(ra);
    b.draw(rb);
    expect(sum(rb.light) / sum(ra.light)).toBeCloseTo(0.7, 5);
  });

  test('con movimiento reducido, la mitad de partículas y de ritmo', () => {
    const calm = createPlayerFx({ budget: 1000, seed: 5 });
    calm.setReduced(true);
    calm.sparks(0, 0, { n: 100 }, MINE);
    expect(calm.count).toBe(50);
    let calls = 0;
    calm.emit(1, 1, 40, () => calls++, MINE);
    expect(calls).toBe(20);
    const full = createPlayerFx({ budget: 1000, seed: 5 });
    let fullCalls = 0;
    full.emit(1, 1, 40, () => fullCalls++, MINE);
    expect(fullCalls).toBe(40);
  });

  test('un compañero emite a la mitad de ritmo', () => {
    const fx = createPlayerFx({ budget: 1000, seed: 5 });
    let calls = 0;
    fx.emit(9, 1, 40, () => calls++, MATE);
    expect(calls).toBe(20);
  });
});

describe('la explosión compartida', () => {
  test('como mucho dos grandes a la vez: las demás bajan a medianas', () => {
    const fx = createPlayerFx({ budget: 2000, seed: 1 });
    const t = tonesOf(null, 'none');
    expect(fx.blast(0, 0, 'l', t, MINE)).toBe('l');
    expect(fx.blast(10, 0, 'l', t, MINE)).toBe('l');
    expect(fx.blast(20, 0, 'l', t, MINE)).toBe('m');
    expect(fx.blast(30, 0, 'm', t, MINE)).toBe('m');
    fx.update(0.5);
    expect(fx.blast(40, 0, 'l', t, MINE)).toBe('l');
  });

  test('solo la grande sacude, y solo la tuya', () => {
    const shake = vi.fn();
    const fx = createPlayerFx({ budget: 2000, seed: 1, shake });
    const t = tonesOf(null, 'none');
    fx.blast(0, 0, 'm', t, MINE);
    fx.blast(0, 0, 's', t, MINE);
    fx.blast(0, 0, 'l', t, MATE);
    expect(shake).not.toHaveBeenCalled();
    fx.blast(0, 0, 'l', t, MINE);
    expect(shake).toHaveBeenCalledWith(3);
  });

  test('un centro blanco, el anillo del elemento y ninguna luz roja, con cualquier elemento', () => {
    for (const el of [null, 'burn', 'shock', 'corrosion', 'leech', 'prism'] as const) {
      for (const mode of ['none', 'protan', 'deutan', 'tritan'] as const) {
        const fx = createPlayerFx({ budget: 2000, seed: 2 });
        const t = tonesOf(el, mode);
        fx.blast(0, 0, 'm', t, MINE);
        const r = recorder();
        fx.update(1 / 60);
        fx.draw(r);
        expect(r.light.some((p) => p.c === t.core && Math.hypot(p.x, p.y) <= 2), `${el} ${mode}`).toBe(true);
        expect(r.light.some((p) => p.c === t.c), `${el} ${mode}`).toBe(true);
        for (const p of [...r.light, ...r.matter]) expect(colorFamily(p.c), `${el} ${mode} #${p.c.toString(16)}`).not.toBe('red');
      }
    }
  });

  test('los tres tamaños crecen', () => {
    const reach = (size: 's' | 'm' | 'l') => {
      const fx = createPlayerFx({ budget: 2000, seed: 4 });
      fx.blast(0, 0, size, tonesOf(null, 'none'), MINE);
      fx.update(0.2);
      const r = recorder();
      fx.draw(r);
      return Math.max(...r.light.map((p) => Math.hypot(p.x, p.y)));
    };
    expect(reach('s')).toBeLessThan(reach('m'));
    expect(reach('m')).toBeLessThan(reach('l'));
  });
});

describe('los trazos en texels', () => {
  test('un anillo pone sus texels a su radio', () => {
    const r = recorder();
    ring(r.add, 0, 0, 10, 0xffffff, 1, 1);
    expect(r.light.length).toBeGreaterThan(50);
    for (const p of r.light) expect(Math.abs(Math.hypot(p.x, p.y) - 10)).toBeLessThanOrEqual(0.6);
  });

  test('un disco a media luz se trama: la mitad de texels', () => {
    const full = recorder();
    const half = recorder();
    disc(full.over, 0, 0, 12, 0x02030c, 1);
    disc(half.over, 0, 0, 12, 0x02030c, 0.5);
    expect(half.matter.length / full.matter.length).toBeCloseTo(0.5, 1);
  });

  test('el brillo cae en escalones tramados desde el centro', () => {
    expect(glowLevel(8, 8, 8)).toBe(1);
    expect(glowLevel(0, 0, 8)).toBe(0);
    expect(glowLevel(4, 8, 8)).toBeGreaterThan(0);
    expect(glowLevel(4, 8, 8)).toBeLessThan(1);
  });

  test('el calor reparte la luz en bandas de su rampa, la más caliente en el centro', () => {
    const r = recorder();
    heat(r.add, [0, 0, 10, 1], [
      [0.7, 0xffffff],
      [0.3, 0x6fe3ff],
    ]);
    const at = (x: number, y: number) => r.light.find((p) => p.x === x && p.y === y)?.c;
    expect(at(0, 0)).toBe(0xffffff);
    expect(at(6, 0)).toBe(0x6fe3ff);
    expect(at(12, 0)).toBeUndefined();
  });

  test('una pincelada ilumina lo mismo que sellos muy juntos por su camino, también por fuera de los codos', () => {
    const ramp = [
      [0.7, 0xffffff],
      [0.3, 0x6fe3ff],
    ] as const;
    // An L: right along y = 0, then down along x = 40; a node every 2 texels.
    const way: [number, number][] = [];
    for (let x = 0; x <= 40; x += 2) way.push([x, 0]);
    for (let y = 2; y <= 40; y += 2) way.push([40, y]);
    const stroke = recorder();
    heat(stroke.add, [], ramp, {}, [{ nodes: way.flatMap(([x, y]) => [x, y, 8, 1, 0]) }]);
    const stamps: number[] = [];
    for (let i = 0; i + 1 < way.length; i++) {
      const [ax, ay] = way[i]!;
      const [bx, by] = way[i + 1]!;
      for (let f = 0; f < 1; f += 0.125) stamps.push(ax + (bx - ax) * f, ay + (by - ay) * f, 8, 1);
    }
    stamps.push(40, 40, 8, 1);
    const dense = recorder();
    heat(dense.add, stamps, ramp);
    const key = (p: Put) => `${p.x},${p.y},${p.c}`;
    const a = new Set(stroke.light.map(key));
    const b = new Set(dense.light.map(key));
    const differ = [...a].filter((k) => !b.has(k)).length + [...b].filter((k) => !a.has(k)).length;
    expect(b.size).toBeGreaterThan(500);
    expect(differ / b.size).toBeLessThan(0.02);
    // Outside the bend and behind its start, lit like the stamps.
    const lit = (x: number, y: number) => stroke.light.some((p) => p.x === x && p.y === y);
    expect(lit(43, -3)).toBe(true);
    expect(lit(-4, 0)).toBe(true);
  });

  test('la retícula del jugador no se cierra: su tamaño no cambia con el tiempo que le queda', () => {
    const extent = (k: number) => {
      const r = recorder();
      reticle(r.add, 0, 0, 20, 0, { k, open: 1, reduced: true });
      return Math.max(...r.light.map((p) => Math.hypot(p.x, p.y)));
    };
    expect(extent(0.1)).toBeCloseTo(extent(0.95), 0);
  });

  test('la retícula del jugador gira, y con movimiento reducido se queda quieta', () => {
    const shot = (t: number, reduced: boolean) => {
      const r = recorder();
      reticle(r.add, 0, 0, 20, t, { k: 0.5, open: 1, reduced });
      return r.light.map((p) => `${p.x},${p.y}`).sort().join(' ');
    };
    expect(shot(0, false)).not.toBe(shot(0.4, false));
    expect(shot(0, true)).toBe(shot(0.4, true));
  });

  test('un rastro guarda su camino y lo olvida tras su vida', () => {
    const tr = track(0.5, 1);
    tr.push(0, 0, 0);
    tr.push(5, 0, 0.2);
    tr.push(10, 0, 0.4);
    expect(tr.points(0.4).map((p) => p.u)).toEqual([0, 0, 0.4, 0.8]);
    tr.push(15, 0, 0.8);
    expect(tr.points(0.8).every((p) => p.u <= 1)).toBe(true);
    expect(tr.points(0.8).length).toBeLessThan(5);
  });
});

describe('la chispa de cada golpe y la estrella de un crítico (V2)', () => {
  test('cada golpe enciende una chispa breve; un crítico, además, su estrella dorada que sube y se va', () => {
    const fx = createPlayerFx({ budget: 100, seed: 4 });
    fx.hit(10, 10, 0x6fe3ff, false, MINE);
    expect(fx.sheets).toBe(1);
    expect(fx.stars).toBe(0);
    fx.hit(40, 10, 0x6fe3ff, true, MINE);
    expect(fx.sheets).toBe(2);
    expect(fx.stars).toBe(1);
    fx.update(0.05);
    const r = recorder();
    fx.draw(r);
    // The star: gold, over the spark, above where it was hit.
    const gold = r.matter.filter((p) => p.c === STAR_GOLD);
    expect(gold.length).toBeGreaterThan(3);
    expect(Math.max(...gold.map((p) => p.y))).toBeLessThanOrEqual(10);
    expect(r.light.length).toBeGreaterThan(0);
    // Both pass within the second, and nothing is left.
    for (let k = 0; k < 30; k++) fx.update(1 / 30);
    expect(fx.sheets).toBe(0);
    expect(fx.stars).toBe(0);
  });

  test('nunca más de 64 chispas ni 12 estrellas a la vez, ni cuentan en el presupuesto de partículas', () => {
    const fx = createPlayerFx({ budget: 50, seed: 4 });
    for (let k = 0; k < 200; k++) fx.hit(k, 0, 0xffffff, true, MINE);
    expect(fx.sheets).toBe(64);
    expect(fx.stars).toBe(12);
    expect(fx.count).toBe(0);
  });

  test('una estela de luz: su cabeza blanca entera y su cola más tenue', () => {
    const r = recorder();
    streak(r.add, 0, 0, 0, 12, [0xffffff, 0x6fe3ff], 1);
    const head = r.light.filter((p) => p.x === 0);
    const tail = r.light.filter((p) => p.x <= -9);
    expect(head.some((p) => p.c === 0xffffff && p.a === 1)).toBe(true);
    expect(tail.length).toBeGreaterThan(0);
    expect(Math.max(...tail.map((p) => p.a))).toBeLessThan(1);
    expect(colorFamily(head[0]!.c)).toBe('other');
  });

  test('una mota de vida vuela hasta su sonda y allí se abre en un anillo', () => {
    const fx = createPlayerFx({ budget: 100, seed: 4 });
    const to = { x: 80, y: 0 };
    fx.home(0, 0, to, 0x6bff9a, MINE);
    expect(fx.count).toBe(1);
    // It arrives well before its life runs out, and its ring opens there.
    let t = 0;
    while (fx.count > 0 && t < 1.2) {
      fx.update(1 / 60);
      t += 1 / 60;
    }
    expect(fx.count).toBe(0);
    expect(t).toBeLessThan(1.2);
    fx.update(0.05);
    const r = recorder();
    fx.draw(r);
    expect(r.light.length).toBeGreaterThan(4);
    for (const p of r.light) expect(Math.hypot(p.x - to.x, p.y - to.y)).toBeLessThan(13);
  });
});
