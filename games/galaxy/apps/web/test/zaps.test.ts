import { describe, expect, test } from 'vitest';
import { stagePalette } from '../src/arena/stage/palette';
import {
  createZaps,
  crackle,
  crowdDim,
  drawZap,
  drawZapRing,
  MAX_SPARKS,
  MAX_ZAPS,
  SPARK_FRAMES,
  SPARK_LIFE,
  sparkFrame,
  TINT_LIFE,
  ZAP_LIFE,
  zapColor,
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
  test('cada salto es un rayo que dura unos 140 ms y una chispa en el enemigo alcanzado', () => {
    const z = createZaps();
    z.add(0, 0, 60, 0, LILAC, 10);
    expect(z.bolts).toHaveLength(1);
    expect(z.sparks).toHaveLength(1);
    expect(z.sparks[0]).toMatchObject({ x: 60, y: 0, color: LILAC });
    z.update(10 + ZAP_LIFE - 0.01);
    expect(z.bolts).toHaveLength(1);
    z.update(10 + ZAP_LIFE + 0.01);
    expect(z.bolts).toHaveLength(0);
    expect(ZAP_LIFE).toBeGreaterThanOrEqual(0.12);
    expect(ZAP_LIFE).toBeLessThanOrEqual(0.16);
    z.update(10 + SPARK_LIFE + 0.01);
    expect(z.sparks).toHaveLength(0);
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
    expect(drawZap(g, z.bolts[0]!, 0.02, false)).toBe(true);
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

  test('el enemigo alcanzado se tiñe del color del salto unos ticks', () => {
    const z = createZaps();
    z.add(0, 0, 50, 0, 0x6fe3ff, 2);
    expect(z.tintAt(52, 1, 8, 2.02)).toBe(0x6fe3ff);
    expect(z.tintAt(120, 0, 8, 2.02)).toBeNull();
    expect(z.tintAt(52, 1, 8, 2 + TINT_LIFE + 0.01)).toBeNull();
    expect(TINT_LIFE).toBeGreaterThanOrEqual(4 / 60);
    expect(TINT_LIFE).toBeLessThanOrEqual(12 / 60);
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

  test('el Arco voltaico chisporrotea detrás: un rastro quebrado corto que cambia a saltos, recto con movimiento reducido', () => {
    const a = pen();
    crackle(a.g, 100, 50, 0, 14, LILAC, 5, 0, false);
    const b = pen();
    crackle(b.g, 100, 50, 0, 14, LILAC, 5, 1, false);
    const pts = (ops: Op[]) => ops.filter((o) => o.op === 'lineTo').map((o) => o.args.join(','));
    expect(pts(a.ops)).not.toEqual(pts(b.ops));
    // Behind the shot (it flies along angle 0): every point at or left of it, within its length.
    for (const o of a.ops.filter((x) => x.op === 'lineTo' || x.op === 'moveTo')) {
      expect(o.args[0]!).toBeLessThanOrEqual(100.001);
      expect(o.args[0]!).toBeGreaterThanOrEqual(100 - 14.001);
    }
    const calm = pen();
    crackle(calm.g, 100, 50, 0, 14, LILAC, 5, 3, true);
    for (const o of calm.ops.filter((x) => x.op === 'lineTo' || x.op === 'moveTo')) expect(o.args[1]).toBe(50);
  });
});
