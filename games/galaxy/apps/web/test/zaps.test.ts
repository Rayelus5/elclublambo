import { describe, expect, test } from 'vitest';
import { stagePalette } from '../src/arena/stage/palette';
import {
  createZaps,
  crowdDim,
  drawElectrified,
  drawTether,
  drawZap,
  drawZapRing,
  ELECTRIFY_LIFE,
  MAX_SPARKS,
  MAX_ZAPS,
  mixColor,
  SPARK_FRAMES,
  SPARK_LIFE,
  sparkFrame,
  TINT_LIFE,
  ZAP_GROW,
  ZAP_LIFE,
  zapColor,
  zapTint,
  type Zap,
} from '../src/arena/stage/zaps';

// Jumps between enemies that are seen (2026-11-28, the owner: «que se note que realmente funciona»): each jump is a
// jagged bolt in its element's colour from where it jumped to the enemy it struck, a spark on that enemy and a brief
// tint. Pure state like fx.ts, so its life, caps, merging and reduced motion are tested without a GPU.

type Op = { op: string; args: number[]; style?: { alpha?: number; color?: number; width?: number } };
function pen() {
  const ops: Op[] = [];
  const g = {
    moveTo: (...args: number[]) => (ops.push({ op: 'moveTo', args }), g),
    lineTo: (...args: number[]) => (ops.push({ op: 'lineTo', args }), g),
    arc: (...args: number[]) => (ops.push({ op: 'arc', args }), g),
    circle: (...args: number[]) => (ops.push({ op: 'circle', args }), g),
    stroke: (style: Op['style']) => (ops.push({ op: 'stroke', args: [], style }), g),
    fill: (style: Op['style']) => (ops.push({ op: 'fill', args: [], style }), g),
  };
  return { g: g as never, ops };
}
const LILAC = 0xb39dff;
const strokes = (ops: Op[]) => ops.filter((o) => o.op === 'stroke');

describe('los saltos entre enemigos', () => {
  test('cada salto es un rayo que se queda unos 0,4 s, para que se vea, y deja al enemigo electrificado medio segundo', () => {
    // The owner (2026-11-28): «el rebote de arco voltaico ocurre demasiado deprisa y casi no se aprecia».
    const z = createZaps();
    z.add(0, 0, 60, 0, LILAC, 10);
    expect(z.bolts).toHaveLength(1);
    expect(z.sparks).toHaveLength(1);
    expect(z.sparks[0]).toMatchObject({ x: 60, y: 0, color: LILAC });
    expect(ZAP_LIFE).toBeGreaterThanOrEqual(0.35);
    expect(ZAP_LIFE).toBeLessThanOrEqual(0.45);
    z.update(10 + ZAP_LIFE - 0.01);
    expect(z.bolts).toHaveLength(1);
    z.update(10 + ZAP_LIFE + 0.01);
    expect(z.bolts).toHaveLength(0);
    // The spark lives on as the enemy's electrified state.
    expect(ELECTRIFY_LIFE).toBeGreaterThanOrEqual(0.45);
    expect(ELECTRIFY_LIFE).toBeGreaterThan(SPARK_LIFE);
    z.update(10 + ZAP_GROW + ELECTRIFY_LIFE - 0.01);
    expect(z.sparks).toHaveLength(1);
    z.update(10 + ZAP_GROW + ELECTRIFY_LIFE + 0.01);
    expect(z.sparks).toHaveLength(0);
  });

  test('un salto instantáneo (un elemento, una reacción) crece de su origen al enemigo, y la chispa salta cuando llega', () => {
    const z = createZaps();
    z.add(0, 0, 80, 0, LILAC, 5);
    expect(ZAP_GROW).toBeGreaterThanOrEqual(0.05);
    expect(ZAP_GROW).toBeLessThanOrEqual(0.12);
    expect(z.sparks[0]!.at).toBeCloseTo(5 + ZAP_GROW, 9);
    const reach = (age: number) => {
      const p = pen();
      drawZap(p.g, z.bolts[0]!, age, true);
      return Math.max(...p.ops.filter((o) => o.op === 'lineTo').map((o) => o.args[0]!));
    };
    expect(reach(ZAP_GROW * 0.25)).toBeLessThan(40);
    expect(reach(ZAP_GROW * 0.75)).toBeGreaterThan(reach(ZAP_GROW * 0.25));
    expect(reach(ZAP_GROW + 0.01)).toBe(80);
    // The arc's own bounce already flew there (its tether): drawn whole at once, the spark right away.
    const arc = createZaps();
    arc.add(0, 0, 80, 0, LILAC, 5, false);
    expect(arc.sparks[0]!.at).toBe(5);
    const p = pen();
    drawZap(p.g, arc.bolts[0]!, 0.001, true);
    expect(Math.max(...p.ops.filter((o) => o.op === 'lineTo').map((o) => o.args[0]!))).toBe(80);
  });

  test('como mucho 40 rayos y 40 chispas a la vez: los nuevos sustituyen a los más viejos', () => {
    const z = createZaps();
    for (let k = 0; k < 70; k++) z.add(k * 30, 0, k * 30, 50, LILAC, k * 0.001);
    expect(MAX_ZAPS).toBe(40);
    expect(z.bolts).toHaveLength(MAX_ZAPS);
    expect(z.sparks.length).toBeLessThanOrEqual(MAX_SPARKS);
    // The newest is kept, the oldest is gone.
    expect(z.bolts.some((b) => b.x0 === 69 * 30)).toBe(true);
    expect(z.bolts.some((b) => b.x0 === 0)).toBe(false);
  });

  test('el mismo salto otra vez (el Rayo de iones salta cada 0,15 s) se une al que ya está, no se duplica', () => {
    const z = createZaps();
    z.add(0, 0, 60, 0, LILAC, 1);
    z.add(1, 1, 61, -1, LILAC, 1.05);
    expect(z.bolts).toHaveLength(1);
    // It lives on from the new jump.
    z.update(1 + ZAP_LIFE + 0.02);
    expect(z.bolts).toHaveLength(1);
    // Between other enemies, a bolt of its own.
    z.add(0, 0, 0, 60, LILAC, 1.1);
    expect(z.bolts).toHaveLength(2);
    // The spark on the same enemy does not stack either.
    expect(z.sparks).toHaveLength(2);
  });

  test('una nube de saltos se dibuja más tenue que un salto solo, para que no tape el campo', () => {
    expect(crowdDim(1)).toBe(1);
    expect(crowdDim(10)).toBe(1);
    expect(crowdDim(MAX_ZAPS)).toBeLessThan(0.7);
    expect(crowdDim(MAX_ZAPS)).toBeGreaterThan(0.45);
    const bolt: Zap = { x0: 0, y0: 0, x1: 80, y1: 0, color: LILAC, at: 0, seed: 3 };
    const full = pen();
    drawZap(full.g, bolt, 0.01, true);
    const dim = pen();
    drawZap(dim.g, bolt, 0.01, true, 0.5);
    expect(strokes(dim.ops)[1]!.style!.alpha!).toBeCloseTo(strokes(full.ops)[1]!.style!.alpha! / 2, 9);
  });

  test('el rayo es quebrado, con su halo, su color y un núcleo blanco, y una rama pequeña', () => {
    const z = createZaps();
    z.add(0, 0, 80, 0, LILAC, 0);
    const { g, ops } = pen();
    // Grown (past ZAP_GROW): whole, with its fork.
    expect(drawZap(g, z.bolts[0]!, ZAP_GROW + 0.02, false)).toBe(true);
    const s = strokes(ops);
    expect(s.length).toBeGreaterThanOrEqual(4);
    const widths = s.map((o) => o.style!.width!);
    expect(Math.max(...widths)).toBeGreaterThan(2);
    expect(s.some((o) => o.style!.color === LILAC)).toBe(true);
    expect(s.some((o) => o.style!.color === 0xf3f5ff)).toBe(true);
    // Its bends leave the straight line, and it ends on the enemy it struck.
    const pts = ops.filter((o) => o.op === 'lineTo');
    expect(pts.some((o) => Math.abs(o.args[1]!) > 1)).toBe(true);
    expect(pts.some((o) => o.args[0] === 80 && o.args[1] === 0)).toBe(true);
    // Over at its end.
    expect(drawZap(pen().g, z.bolts[0]!, ZAP_LIFE + 0.01, false)).toBe(false);
  });

  test('con movimiento reducido el rayo es recto, sin rama, y se apaga sin parpadear', () => {
    const bolt: Zap = { x0: 0, y0: 0, x1: 80, y1: 0, color: LILAC, at: 0, seed: 3 };
    const { g, ops } = pen();
    drawZap(g, bolt, 0.03, true);
    for (const o of ops.filter((x) => x.op === 'lineTo' || x.op === 'moveTo')) expect(o.args[1]).toBe(0);
    let last = Infinity;
    for (let age = 0; age < ZAP_LIFE; age += 0.01) {
      const p = pen();
      drawZap(p.g, bolt, age, true);
      const a = strokes(p.ops)[0]!.style!.alpha!;
      expect(a).toBeLessThanOrEqual(last + 1e-9);
      last = a;
    }
  });

  test('es pequeño y local: nada de rellenos que pasen de 0,35 (fotosensibilidad)', () => {
    const z = createZaps();
    z.add(0, 0, 80, 0, LILAC, 0);
    for (let age = 0; age < SPARK_LIFE; age += 0.01) {
      for (const reduced of [false, true]) {
        const p = pen();
        drawZap(p.g, z.bolts[0]!, age, reduced);
        drawZapRing(p.g, z.sparks[0]!, age, reduced);
        for (const o of p.ops.filter((x) => x.op === 'fill')) expect(o.style!.alpha!).toBeLessThanOrEqual(0.35);
      }
    }
  });

  test('la chispa pasa por sus 4 fotogramas una vez y su aro eléctrico crece y se apaga', () => {
    expect(SPARK_FRAMES).toBe(4);
    const frames = [0, 0.3, 0.55, 0.8].map((k) => sparkFrame(k * SPARK_LIFE));
    expect(frames).toEqual([0, 1, 2, 3]);
    expect(sparkFrame(SPARK_LIFE + 0.01)).toBe(-1);
    const z = createZaps();
    z.add(0, 0, 50, 0, LILAC, 0);
    const early = pen();
    drawZapRing(early.g, z.sparks[0]!, 0.01, false);
    const late = pen();
    drawZapRing(late.g, z.sparks[0]!, 0.09, false);
    const radius = (ops: Op[]) => Math.max(...ops.filter((o) => o.op === 'arc').map((o) => o.args[2]!));
    expect(radius(late.ops)).toBeGreaterThan(radius(early.ops));
  });

  test('el enemigo alcanzado se tiñe del color del salto y luego parpadea electrificado hasta apagarse', () => {
    const z = createZaps();
    z.add(0, 0, 50, 0, 0x6fe3ff, 2, false);
    expect(z.zappedAt(52, 1, 8, 2.02)?.color).toBe(0x6fe3ff);
    expect(z.zappedAt(120, 0, 8, 2.02)).toBeNull();
    expect(z.zappedAt(52, 1, 8, 2 + ELECTRIFY_LIFE + 0.01)).toBeNull();
    expect(TINT_LIFE).toBeGreaterThanOrEqual(4 / 60);
    expect(TINT_LIFE).toBeLessThanOrEqual(12 / 60);
    // Full colour first, then it flickers (moving) or fades steadily (reduced motion), and it is gone at the end.
    expect(zapTint(0.01, false)).toBe(1);
    const flicker = [0.2, 0.25, 0.3, 0.35].map((a) => zapTint(a, false));
    expect(new Set(flicker.map((v) => v.toFixed(3))).size).toBeGreaterThan(1);
    let last = 1;
    for (let a = TINT_LIFE; a < ELECTRIFY_LIFE; a += 0.02) {
      const v = zapTint(a, true);
      expect(v).toBeLessThanOrEqual(last + 1e-9);
      last = v;
    }
    expect(zapTint(ELECTRIFY_LIFE + 0.01, false)).toBe(0);
    expect(zapTint(-0.01, false)).toBe(0);
    expect(mixColor(0xffffff, 0x000000, 0)).toBe(0xffffff);
    expect(mixColor(0xffffff, 0x000000, 1)).toBe(0x000000);
  });

  test('electrificado: microrrayos le cruzan el cuerpo y cambian a saltos; ninguno con movimiento reducido', () => {
    const z = createZaps();
    z.add(0, 0, 50, 0, LILAC, 0, false);
    const s = z.sparks[0]!;
    s.r = 7;
    const at = (age: number, reduced = false) => {
      const p = pen();
      drawElectrified(p.g, s, age, reduced);
      return p.ops;
    };
    const mid = at(0.3);
    expect(strokes(mid).length).toBeGreaterThan(0);
    // Across its body: within its radius (and a pixel) of its centre.
    for (const o of mid.filter((x) => x.op === 'lineTo' || x.op === 'moveTo')) expect(Math.hypot(o.args[0]! - 50, o.args[1]!)).toBeLessThanOrEqual(8.01);
    const pts = (ops: Op[]) => ops.filter((o) => o.op === 'lineTo').map((o) => o.args.join(','));
    expect(pts(at(0.3))).not.toEqual(pts(at(0.36)));
    expect(at(ELECTRIFY_LIFE + 0.01)).toHaveLength(0);
    expect(at(0.3, true)).toHaveLength(0);
    for (const o of mid.filter((x) => x.op === 'fill')) expect(o.style!.alpha!).toBeLessThanOrEqual(0.35);
  });

  test('el color del salto: lila la descarga y el arco, cian el rebote y las reacciones en cadena, y de la paleta de visión del color', () => {
    const pal = stagePalette('none');
    expect(zapColor(pal.element, { element: null })).toBe(pal.element['shock']);
    expect(zapColor(pal.element, { element: null, fe: 'shock' })).toBe(pal.element['shock']);
    expect(zapColor(pal.element, { element: null, fe: 'chain' })).toBe(pal.element['chain']);
    expect(zapColor(pal.element, { element: 'burn' })).toBe(pal.element['burn']);
    const tritan = stagePalette('tritan');
    expect(zapColor(tritan.element, { element: null, fe: 'chain' })).toBe(tritan.element['chain']);
    expect(tritan.element['chain']).not.toBe(pal.element['chain']);
  });

  test('el Arco voltaico vuela atado por un rayo al enemigo del que salió, que cambia a saltos, recto con movimiento reducido', () => {
    const a = pen();
    drawTether(a.g, 10, 50, 100, 50, LILAC, 5, 0, false);
    const b = pen();
    drawTether(b.g, 10, 50, 100, 50, LILAC, 5, 1, false);
    const pts = (ops: Op[]) => ops.filter((o) => o.op === 'lineTo').map((o) => o.args.join(','));
    expect(pts(a.ops)).not.toEqual(pts(b.ops));
    // From where it jumped to where it is: its glow, its colour and a white core.
    expect(a.ops.find((o) => o.op === 'moveTo')!.args).toEqual([10, 50]);
    expect(a.ops.some((o) => o.op === 'lineTo' && o.args[0] === 100 && o.args[1] === 50)).toBe(true);
    expect(strokes(a.ops).some((o) => o.style!.color === 0xf3f5ff)).toBe(true);
    // A long flight keeps only its last stretch.
    const far = pen();
    drawTether(far.g, -500, 50, 100, 50, LILAC, 5, 0, true);
    expect(Math.min(...far.ops.filter((o) => o.op === 'moveTo').map((o) => o.args[0]!))).toBeGreaterThan(-100);
    const calm = pen();
    drawTether(calm.g, 10, 50, 100, 50, LILAC, 5, 3, true);
    for (const o of calm.ops.filter((x) => x.op === 'lineTo' || x.op === 'moveTo')) expect(o.args[1]).toBe(50);
  });
});
