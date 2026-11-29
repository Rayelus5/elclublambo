import { describe, expect, test } from 'vitest';
import {
  BAYER4,
  backgroundField,
  BrailleGrid,
  buildParams,
  drawTraits,
  ENGINE_VERSION,
  galaxyField,
  galaxyMatter,
  loadPalette,
  RENDER,
  renderBraille,
  subRng,
  subSeed32,
  tokenSeed,
  type Traits,
  VISUALS,
} from '../src/index';
import { LODS, loadCases } from './golden';

// Engine 1.1.0 (2026-11-29, the owner chose «a todas»): the «Polvo nebular» and «Fondo de microondas» backgrounds
// stop leaving square blocks. Their noise is gradient noise (no axis-aligned contours) and, where the background
// outweighs the galaxy, their dots are a random stipple instead of the Bayer grid (no evenly filled block). The galaxy
// itself, every other background and the traits, rarity and names do not change; version 1.0.0 is still drawn on
// request (the golden references from the Python engine check it).

/** The galaxy's and the background's density at every dot, as the render builds them. */
function fieldsOf(traits: Traits, seed: bigint, columns: (typeof LODS)[number], engine: '1.0.0' | '1.1.0') {
  const grid = new BrailleGrid(RENDER.width, RENDER.height, columns);
  const { nx, ny } = grid;
  const n = nx * ny;
  const { u: u1, v: v1 } = grid.dotUv();
  const u = new Float64Array(n);
  const v = new Float64Array(n);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      u[j * nx + i] = u1[i]!;
      v[j * nx + i] = v1[j]!;
    }
  }
  const phenomenon = traits.phenomenon ?? 'none';
  const phSpec = VISUALS.phenomenon[phenomenon] ?? {};
  const params = buildParams(traits, seed, grid.snap(0.0, 0.0));
  const matter = galaxyMatter(phenomenon, u, v, params, phSpec, subRng(seed, 'phenomenon'), subSeed32(seed, 'phenomenon'));
  const gal = galaxyField(u, v, params, RENDER.density_gain, grid.uvStep, matter);
  const bg = backgroundField(u, v, traits.background, VISUALS.background[traits.background]!, loadPalette(traits.palette), subSeed32(seed, 'background'), subRng(seed, 'background'), engine);
  return { nx, gal: gal.t, bg: bg.t };
}

/** Seeds (with their traits, no phenomenon) whose background is `kind`. */
function seedsWith(kind: string, count: number): { seed: bigint; traits: Traits }[] {
  const out: { seed: bigint; traits: Traits }[] = [];
  for (let i = 1; out.length < count; i++) {
    const seed = tokenSeed(20261129, i);
    const traits = drawTraits(subRng(seed, 'traits'), { phenomenon: 'none' });
    if (traits.background === kind) out.push({ seed, traits });
  }
  return out;
}

test('el motor está en la 1.1.0', () => {
  expect(ENGINE_VERSION).toBe('1.1.0');
});

describe('las galaxias con otros fondos no cambian ni un punto', () => {
  const others = loadCases().filter((c) => c.traits.background !== 'nebular_dust' && c.traits.background !== 'cmb');
  test.each(others.map((c) => [c.name, c] as const))('%s', (_, c) => {
    expect(others.length).toBeGreaterThan(10);
    for (const columns of LODS) {
      const now = renderBraille(c.traits, BigInt(c.seed), { columns });
      const before = renderBraille(c.traits, BigInt(c.seed), { columns, engine: '1.0.0' });
      expect(now.text).toBe(before.text);
    }
  });
});

describe.each(['nebular_dust', 'cmb'])('el fondo %s', (kind) => {
  const seeds = seedsWith(kind, 4);

  test('la galaxia, sus estrellas y sus destellos quedan igual: solo cambian los puntos donde manda el fondo', () => {
    for (const { seed, traits } of seeds) {
      const now = renderBraille(traits, seed, { columns: 96 });
      const before = renderBraille(traits, seed, { columns: 96, engine: '1.0.0' });
      const f10 = fieldsOf(traits, seed, 96, '1.0.0');
      const f11 = fieldsOf(traits, seed, 96, '1.1.0');
      let galaxyDots = 0;
      for (let k = 0; k < now.on.length; k++) {
        if (f10.gal[k]! >= f10.bg[k]! && f11.gal[k]! >= f11.bg[k]!) {
          galaxyDots++;
          expect(now.on[k], `dot ${k}`).toBe(before.on[k]);
        }
      }
      expect(galaxyDots).toBeGreaterThan(1000);
      // And the background did change.
      expect(now.text).not.toBe(before.text);
    }
  });

  test('donde manda el fondo, los puntos ya no siguen la rejilla Bayer: no rellenan un bloque uniforme', () => {
    /** How much more often a background dot is on where the Bayer threshold is low than where it is high. */
    const bias = (engine: '1.0.0' | '1.1.0') => {
      const tally = { low: [0, 0], high: [0, 0] };
      for (const { seed, traits } of seeds) {
        const r = renderBraille(traits, seed, { columns: 96, engine });
        const f = fieldsOf(traits, seed, 96, engine);
        for (let k = 0; k < r.on.length; k++) {
          const t = f.bg[k]!;
          if (t <= f.gal[k]! || t < 0.2 || t > 0.45) continue;
          const b = BAYER4[Math.floor(k / f.nx) % 4]![(k % f.nx) % 4]!;
          const side = b < 0.5 ? tally.low : tally.high;
          side[0]! += r.on[k]!;
          side[1]! += 1;
        }
      }
      return tally.low[0]! / Math.max(1, tally.low[1]!) - tally.high[0]! / Math.max(1, tally.high[1]!);
    };
    const before = bias('1.0.0');
    const now = bias('1.1.0');
    // 1.0.0 follows the grid (a low Bayer threshold turns the dot on far more often); 1.1.0 barely does.
    expect(before).toBeGreaterThan(0.3);
    expect(now).toBeLessThan(0.2);
    expect(now).toBeLessThan(before / 2);
  });
});
