import { DEFAULT_CONTENT } from '@galaxy/sim';
import { expect, test } from 'vitest';
import { PALETTES } from '../src/a11y/color-vision';
import { levelHp, num, pct } from '../src/guide/live';
import { paintLevel } from '../src/guide/paint/diagrams';

// The account-level chart of the Guide (beta 1.2, G1): it is scaled to the fauna's cap, and its marker settles on the
// player's own level with the same value, rounded the same, as the line under it. No label while it travels.

/** A canvas that only records the texts drawn on it. */
function recorder() {
  const texts: string[] = [];
  const store: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(store, {
    get: (target, key) => (key === 'fillText' ? (t: string) => texts.push(t) : key in target ? target[key] : () => undefined),
    set: (target, key, v) => {
      target[key] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts };
}

const hp = (L: number) => levelHp(DEFAULT_CONTENT, L);
const from = DEFAULT_CONTENT.accountScaling.from;
const env = (t: number, reduced = false) => ({ t, reduced, pal: PALETTES.none });

test('solo, el marcador se posa en tu nivel con el mismo valor que el texto y no enseña cifras mientras viaja', () => {
  const travelling = recorder();
  paintLevel(travelling.ctx, 700, 176, 2, env(0.5), hp, from, 30, 18, null);
  expect(travelling.texts).not.toContain('Nivel 18');
  expect(travelling.texts.some((t) => t.startsWith('+') && t !== `+${pct(hp(30))}` && t !== `+${pct(hp(30) / 2)}`)).toBe(false);
  const settled = recorder();
  paintLevel(settled.ctx, 700, 176, 2, env(5), hp, from, 30, 18, null);
  expect(settled.texts).toContain('Nivel 18');
  expect(settled.texts).toContain(`+${pct(hp(18))}`);
  // Reduced motion: settled from the start.
  const still = recorder();
  paintLevel(still.ctx, 700, 176, 2, env(0, true), hp, from, 30, 18, null);
  expect(still.texts).toContain(`+${pct(hp(18))}`);
});

test('la escala llega al tope de la fauna, con líneas en la mitad y en el tope', () => {
  const { ctx, texts } = recorder();
  paintLevel(ctx, 700, 176, 2, env(5), hp, from, 30, 18, null);
  expect(texts).toContain(`+${pct(hp(30))}`);
  expect(texts).toContain(`+${pct(hp(30) / 2)}`);
  expect(texts).not.toContain(`+${pct(hp(30) * 1.5)}`);
});

test('en grupo, la media se rotula al llegar, redondeada como el texto', () => {
  const group = [18, 6, 28, 12];
  const avg = group.reduce((a, b) => a + b, 0) / group.length;
  const moving = recorder();
  paintLevel(moving.ctx, 700, 176, 2, env(1.8), hp, from, 30, 18, group);
  expect(moving.texts.some((t) => t.startsWith('Media'))).toBe(false);
  const settled = recorder();
  paintLevel(settled.ctx, 700, 176, 2, env(5), hp, from, 30, 18, group);
  expect(settled.texts).toContain(`Media ${num(avg)}`);
  expect(settled.texts).toContain(`+${pct(hp(avg))}`);
});
