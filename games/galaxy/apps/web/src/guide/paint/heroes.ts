import type { BiomeId } from '@galaxy/sim';
import { paintScene } from '../../codex/ui/Hero';
import { type Ctx, fit, px, ring, rng } from '../../codex/ui/draw';
import type { BiomeImages } from '../../hangar/lobby-scene/art';
import type { GuideSector } from '../live';
import { ART_H, ART_W } from './art';
import { column, dglow, F, mix, type PaintEnv, space } from './core';

// The chapters' heroes (beta 1.2, G1; approved demo «Guía»): the loot drifting into a probe in the beacon, the sectors
// one after another as the lobby paints them (their sky, their landmark, their spires) with their fauna and their
// Núcleo, and for the rest the chapter's own picture, large, over deep space.

/** Coins, dust and components drifting into the probe in the beacon. */
export function paintLootHero(x: Ctx, w: number, h: number, s: number, env: PaintEnv): void {
  const T = env.reduced ? 1.3 : env.t;
  space(x, w, h, T, s, '#0d0a22', '#ff6b7a', T * 5);
  const bx = Math.round(w * 0.76);
  const by = Math.round(h * 0.7);
  column(x, bx, by, 0, 22, '#45e3a6', s, 0.5 + (env.reduced ? 0 : 0.08 * Math.sin(T * 2.6)));
  const rr = 46 * s;
  ring(x, bx, by, rr, '#45e3a6', 1, 0.34, s);
  const spin = env.reduced ? 0 : T * 0.8;
  for (let i = 0; i < 4; i++) {
    const a = spin + (i * Math.PI) / 2;
    for (let k = -2; k <= 2; k++) px(x, '#bfe3ff', bx + Math.cos(a + k * 0.04) * (rr + 6 * s) - s / 2, by + Math.sin(a + k * 0.04) * (rr + 6 * s) * 0.34 - s / 2, s, s);
  }
  const kinds = ['coin', 'coin', 'dust', 'coin', 'component', 'coin', 'dust', 'coin', 'coin', 'signal-ticket', 'coin', 'dust', 'coin', 'component'];
  const py = by - 16 * s + (env.reduced ? 0 : Math.round(Math.sin(T * 1.8) * 2) * s);
  kinds.forEach((id, i) => {
    const k = (T * 0.32 + i / kinds.length) % 1;
    const e = k * k;
    const r = rng(i * 17 + 3);
    const sx = w * (0.44 + r() * 0.2);
    const sy = h * (0.12 + r() * 0.76);
    const cx2 = (sx + bx) / 2;
    const cy2 = Math.min(sy, py) - 40 * s * r();
    const X = (1 - e) * (1 - e) * sx + 2 * (1 - e) * e * cx2 + e * e * bx;
    const Y = (1 - e) * (1 - e) * sy + 2 * (1 - e) * e * cy2 + e * e * py;
    fit(x, id, F(env, id, env.t + i * 0.1), X, Y, 9, 9, s + 1, { alpha: Math.min(1, k * 5, (1 - k) * 6) });
  });
  fit(x, 'probe-lumen', F(env, 'probe-lumen'), bx, py, 99, 99, s + 2);
  if (!env.reduced) {
    const k = (T * 1.25) % 1;
    if (k < 0.3) fit(x, 'fx-flare', Math.min(3, Math.floor(k * 13)), bx + 8 * s, py - 8 * s, 30, 30, s + 1, { alpha: 0.9 });
  }
}

/** The sectors one after another: each with its lobby scene, its fauna drifting and its Núcleo; dots say which. */
export function paintSectorsHero(x: Ctx, w: number, h: number, s: number, env: PaintEnv, sectors: readonly GuideSector[], fauna: (s: GuideSector) => string[], art: ReadonlyMap<BiomeId, BiomeImages>): void {
  const n = Math.max(1, sectors.length);
  const per = 4.5;
  const idx = env.reduced ? Math.min(n - 1, 3) : Math.floor(env.t / per) % n;
  const k = env.reduced ? 0.5 : (env.t % per) / per;
  const T = env.reduced ? 1 : env.t;
  const S = sectors[idx];
  if (!S) return;
  const img = art.get(S.def.biome);
  if (img) paintScene(x, w, h, T, img, S.def.biome, Math.round(w * 0.79));
  else space(x, w, h, T, s, '#070a1c', S.tone, T * 10);
  const kinds = fauna(S);
  for (let i = 0; i < 9 && kinds.length; i++) {
    const id = kinds[i % kinds.length]!;
    const r = rng(i * 11 + idx);
    const span = w * 0.6;
    const X = w * 0.36 + ((((r() * span - T * (14 + r() * 18) * s) % span) + span) % span);
    const Y = h * (0.2 + r() * 0.62) + (env.reduced ? 0 : Math.sin(T * 2 + i) * 3 * s);
    fit(x, id, F(env, id, env.t + i * 0.1), X, Y, 99, 99, s + 1, { flip: true });
  }
  const bx = Math.round(w * 0.79);
  const by = Math.round(h * 0.5 + (env.reduced ? 0 : Math.round(Math.sin(T * 1.4) * 3) * s));
  dglow(x, bx, by, 70 * s, mix(S.tone, '#070a1c', 0.3), s, 0.45);
  fit(x, S.boss.sprite, F(env, S.boss.sprite), bx, by, w * 0.3, h * 0.8, Math.min(s + 2, 6));
  for (let i = 0; i < n; i++) px(x, i === idx ? S.tone : 'rgba(185,191,230,.3)', w - (n - i) * 14 * s - 8 * s, h - 10 * s, i === idx ? 10 * s : 6 * s, 2 * s);
  if (!env.reduced && k < 0.07) {
    x.fillStyle = `rgba(7,10,28,${(1 - k / 0.07).toFixed(2)})`;
    x.fillRect(0, 0, w, h);
  }
}

const scratches = new Map<string, HTMLCanvasElement>();

/** Deep space with the chapter's picture large on the right. */
export function paintGenericHero(x: Ctx, w: number, h: number, s: number, env: PaintEnv, tone: string, art: (x: Ctx, env: PaintEnv) => void, key: string, at = 0.74): void {
  space(x, w, h, env.t, s, '#070a1c', tone, env.reduced ? 0 : env.t * 4);
  dglow(x, w * at, h * 0.5, 90 * s, mix(tone, '#070a1c', 0.4), s, 0.4);
  let cv = scratches.get(key);
  if (!cv) {
    cv = document.createElement('canvas');
    cv.width = ART_W;
    cv.height = ART_H;
    scratches.set(key, cv);
  }
  const sx = cv.getContext('2d');
  if (!sx) return;
  sx.clearRect(0, 0, ART_W, ART_H);
  sx.imageSmoothingEnabled = false;
  art(sx, env);
  const k = Math.max(2, Math.floor((h * 0.86) / ART_H));
  x.drawImage(cv, Math.round(w * at - (ART_W * k) / 2), Math.round(h * 0.5 - (ART_H * k) / 2), ART_W * k, ART_H * k);
}
