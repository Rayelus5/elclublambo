import type { LootStep } from '@galaxy/sim';
import { type Ctx, easeInOut, fit, px, ring, rng } from '../../codex/ui/draw';
import { copy } from '../../copy/es';
import { num, pct } from '../live';
import { bgGrid, chest, column, dashV, dglow, F, label, type PaintEnv, space } from './core';

// The Guide's diagrams (beta 1.2, G1; approved demo «Guía»): small animated scenes and charts on the shared clock, each
// drawn from the live numbers it is given (the coin decay's steps, the truce's minutes, the account level's curve…), so
// a value retuned from the panel redraws them. `s` is the size of one art pixel.

const t = copy.guide.diagrams;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const frac = (v: number) => v - Math.floor(v);
const pctLabel = (k: number) => `${Math.round(k * 1000) / 10} %`.replace('.', ',');
const timesLabel = (k: number) => `×${String(Math.round(k * 100) / 100).replace('.', ',')}`;

/** The coin rate over a long run: enemies drop coins at their minute's rate; the Núcleo's chest always pays in full. */
export function paintCoins(x: Ctx, w: number, h: number, s: number, env: PaintEnv, steps: readonly LootStep[], layerMin: number): void {
  bgGrid(x, w, h, s);
  const keepAt = (m: number) => steps.reduce((k, st) => (m >= st.minute ? st.keep : k), 1);
  const span = Math.max(60, Math.ceil(((steps.at(-1)?.minute ?? 45) + 15) / 15) * 15);
  const per = 12;
  const tv = env.reduced ? per * 0.62 : env.t;
  const M = ((tv % per) / per) * span;
  const laneH = Math.round(h * 0.46);
  const laneY = Math.round(laneH * 0.55);
  const x0 = 26 * s;
  const x1 = w - 18 * s;
  const yB = h - 15 * s;
  const yT = laneH + 14 * s;
  const X = (m: number) => Math.round(x0 + ((x1 - x0) * m) / span);
  const Y = (r: number) => Math.round(yB - (yB - yT) * r);
  const fs = Math.max(11, Math.round(h / 14));
  x.fillStyle = 'rgba(0,0,0,.28)';
  x.fillRect(0, 0, w, laneH);
  px(x, 'rgba(185,191,230,.12)', 0, laneH, w, s);
  // The stream: enemies come from the right, die at the probe and drop a coin at their minute's rate.
  const pX = Math.round(w * 0.15);
  const sc = s + 1;
  const every = 0.3;
  const travel = 1.2;
  const kNow = Math.floor((tv - travel) / every);
  for (let k = kNow + 1; k <= kNow + Math.ceil(travel / every) + 1; k++) {
    const age = tv - k * every;
    if (age < 0 || age > travel) continue;
    const ex = w + 8 * s - (w + 8 * s - pX - 16 * s) * (age / travel);
    fit(x, k % 5 === 2 ? 'cell' : 'mite', F(env, 'mite', tv + k * 0.1), ex, laneY + Math.round(Math.sin(k * 2.3) * 7 * s), 12, 12, sc);
  }
  for (let k = kNow - 5; k <= kNow; k++) {
    const tk = k * every + travel;
    const age = tv - tk;
    if (age < 0 || age > 0.8) continue;
    const mk = ((((tk % per) + per) % per) / per) * span;
    const ky = laneY + Math.round(Math.sin(k * 2.3) * 7 * s);
    const kx = pX + 16 * s;
    if (age < 0.18) fit(x, 'fx-spark', Math.min(3, Math.floor(age * 22)), kx, ky, 15, 15, s);
    if (frac(k * 0.6180339 + 0.11) < keepAt(mk)) {
      const e = Math.min(1, age / 0.8);
      const up = Math.sin(e * Math.PI) * 14 * s;
      fit(x, 'coin', F(env, 'coin', tv + k * 0.2), kx + (pX - kx) * e * e, ky - up + (laneY - ky) * e, 7, 7, sc, { alpha: e > 0.9 ? (1 - e) * 10 : 1 });
    }
  }
  fit(x, 'probe-lumen', F(env, 'probe-lumen', tv), pX, laneY, 24, 24, sc);
  const r = keepAt(M);
  fit(x, 'coin', F(env, 'coin', tv), w - 64 * s, 13 * s, 7, 7, s + 1);
  label(x, pctLabel(r), w - 54 * s, 13 * s + fs * 0.38, fs * 1.15, '#ffc94a', 'left', true);
  // The chart: the rate by minute, stepped; the Núcleo's chest at two layer ends stands at 100 %.
  const marks: [number, number][] = [[0, 1], ...steps.map((st) => [st.minute, st.keep] as [number, number])];
  marks.forEach(([from, k], i) => {
    const to = marks[i + 1]?.[0] ?? span;
    const a = X(from);
    const b = X(to);
    const top = Y(k);
    for (let gx = a; gx < b; gx += s)
      for (let gy = top + s; gy < yB; gy += s) {
        const passed = gx < X(M);
        const ci = Math.round(gx / s);
        const cj = Math.round(gy / s);
        if (passed ? (ci + cj) % 2 === 0 : ci % 2 === 0 && cj % 2 === 0) px(x, passed ? 'rgba(255,201,74,.55)' : 'rgba(255,201,74,.22)', gx, gy, s, s);
      }
    px(x, '#ffc94a', a, top, b - a, s);
    if (i) px(x, '#ffc94a', a, Y(marks[i - 1]![1]), s, top - Y(marks[i - 1]![1]));
    label(x, pctLabel(k), a + 6 * s, Math.min(top - 4 * s, yB - 4 * s), fs, '#ffc94a', 'left', true);
  });
  const layers = Math.max(1, layerMin);
  for (const m of [Math.round(span * 0.42 / layers) * layers, Math.round(span * 0.84 / layers) * layers]) {
    if (m <= 0 || m >= span) continue;
    const gx = X(m);
    for (let gy = Y(1); gy < yB; gy += 2 * s) px(x, '#f3f5ff', gx, gy, s, s);
    chest(x, gx - 4.5 * s, Y(1) - 9 * s, s, 0);
  }
  for (const st of steps) dashV(x, X(st.minute), yT - 4 * s, yB, 'rgba(185,191,230,.35)', s);
  px(x, 'rgba(185,191,230,.35)', x0, yB, x1 - x0, s);
  for (let m = 0; m <= span; m += 15) label(x, m === span ? t.minutes(m) : String(m), X(m), yB + fs + 2 * s, fs * 0.9, '#8890c4', m === 0 ? 'left' : m === span ? 'right' : 'center');
  const cX = X(M);
  for (let gy = yT - 6 * s; gy < yB; gy += s) px(x, gy % (3 * s) < s ? '#bfe3ff' : 'rgba(191,227,255,.4)', cX, gy, s, s);
  px(x, '#f3f5ff', cX - s, Y(r) - s, 3 * s, 3 * s);
}

/** Enemy life over a run: it grows, freezes in the truce, then doubles every few minutes. */
export function paintTruce(x: Ctx, w: number, h: number, s: number, env: PaintEnv, life: (m: number) => number, from: number, until: number, every: number): void {
  bgGrid(x, w, h, s);
  const span = Math.max(45, Math.ceil((until + 15) / 15) * 15);
  const per = 10;
  const tv = env.reduced ? per * 0.72 : env.t % per;
  const M = (tv / per) * span;
  const fs = Math.max(12, Math.round(h / 13));
  const x0 = 30 * s;
  const x1 = w - 14 * s;
  const yB = h - 16 * s;
  const yT = 16 * s;
  const vmax = 5;
  const X = (m: number) => Math.round(x0 + ((x1 - x0) * m) / span);
  const Y = (v: number) => Math.max(yT, Math.round(yB - ((yB - yT) * (v - 1)) / (vmax - 1)));
  const on = until > from;
  if (on) {
    for (let gx = X(from); gx < X(until); gx += s) for (let gy = yT; gy < yB; gy += s) if ((Math.round(gx / s) + Math.round(gy / s)) % 4 === 0) px(x, 'rgba(69,227,166,.18)', gx, gy, s, s);
    label(x, t.truce, (X(from) + X(until)) / 2, yT + fs, fs, '#45e3a6', 'center', true);
    for (const m of [from, until]) dashV(x, X(m), yT, yB, 'rgba(69,227,166,.45)', s);
  }
  for (const v of [1, 2, 4]) {
    px(x, 'rgba(185,191,230,.1)', x0, Y(v), x1 - x0, s);
    label(x, `×${v}`, x0 - 5 * s, Y(v) + fs * 0.35, fs * 0.85, '#8890c4', 'right');
  }
  px(x, 'rgba(185,191,230,.35)', x0, yB, x1 - x0, s);
  const ticks = on ? [0, from, until, span] : [0, span];
  for (const m of ticks) label(x, m === span ? t.minutes(m) : String(m), X(m), yB + fs + 2 * s, fs * 0.9, '#8890c4', m === 0 ? 'left' : m === span ? 'right' : 'center');
  const bad = env.pal.nova[0];
  let prev: number | null = null;
  for (let gx = x0; gx <= x1; gx += s) {
    const m = ((gx - x0) / (x1 - x0)) * span;
    const v = life(m);
    if (yB - ((yB - yT) * (v - 1)) / (vmax - 1) < yT - 2 * s) {
      prev = null;
      continue;
    }
    const y = Y(v);
    const c = !on || m < from ? '#b9bfe6' : m < until ? '#45e3a6' : bad;
    const lo = prev == null ? y : Math.min(prev, y);
    const hi = prev == null ? y : Math.max(prev, y);
    x.globalAlpha = m <= M ? 1 : 0.35;
    px(x, c, gx, lo, s, hi - lo + 2 * s);
    prev = y;
  }
  x.globalAlpha = 1;
  if (on) label(x, t.doubles(every), x1, yB - 6 * s, fs * 0.9, bad, 'right');
  const v = life(M);
  const yy = Y(v);
  fit(x, 'mite', F(env, 'mite', tv), X(M), yy - 8 * s, 12, 12, s + 1);
  const bw = 22 * s;
  const fill = Math.min(1, ((v - 1) / (vmax - 1)) * 0.85 + 0.15);
  px(x, '#0b0c24', X(M) - bw / 2 - s, yy - 18 * s, bw + 2 * s, 4 * s);
  px(x, bad, X(M) - bw / 2, yy - 17 * s, Math.round(bw * fill), 2 * s);
  label(x, timesLabel(v), X(M), yy - 21 * s, fs * 0.9, '#f3f5ff', 'center', true);
}

/**
 * Enemy life by account level, scaled to the fauna's cap (the curve at the top level fills the chart). Solo your probe
 * travels the curve once and settles on your level; in a group each probe drops on its level and the marker travels to
 * the average. The labels show only once settled, rounded as the text under the chart says them.
 */
export function paintLevel(x: Ctx, w: number, h: number, s: number, env: PaintEnv, hp: (level: number) => number, from: number, top: number, mine: number, group: readonly number[] | null): void {
  bgGrid(x, w, h, s);
  const fs = Math.max(12, Math.round(h / 13));
  const pmax = Math.max(0.01, hp(top));
  const x0 = 40 * s;
  const x1 = w - 16 * s;
  const yB = h - 16 * s;
  const yT = 28 * s;
  const X = (L: number) => Math.round(x0 + ((x1 - x0) * (L - 1)) / Math.max(1, top - 1));
  const Y = (p: number) => Math.round(yB - ((yB - yT) * p) / pmax);
  for (const p of [pmax / 2, pmax]) {
    px(x, 'rgba(185,191,230,.1)', x0, Y(p), x1 - x0, s);
    label(x, `+${pct(p)}`, x0 - 5 * s, Y(p) + fs * 0.35, fs * 0.85, '#8890c4', 'right');
  }
  px(x, 'rgba(185,191,230,.35)', x0, yB, x1 - x0, s);
  const ticks = [...new Set([1, from, ...[10, 15, 20, 25].filter((L) => L > from + 2 && L < top - 2), top])];
  for (const L of ticks) label(x, L === top ? t.level(top) : String(L), X(L), yB + fs + 2 * s, fs * 0.9, '#8890c4', L === 1 ? 'left' : L === top ? 'right' : 'center');
  for (let gx = x0; gx <= x1; gx += s) {
    const L = 1 + ((gx - x0) / (x1 - x0)) * (top - 1);
    const y = Y(hp(L));
    for (let gy = y + 2 * s; gy < yB; gy += s) if ((Math.round(gx / s) + Math.round(gy / s)) % 3 === 0) px(x, 'rgba(111,183,255,.22)', gx, gy, s, s);
    px(x, '#6fb7ff', gx, y, s, 2 * s);
  }
  px(x, '#f3f5ff', X(from) - s, Y(0) - s, 3 * s, 3 * s);
  // Once, from when the chart shows (reduced motion: settled from the start).
  const tv = env.reduced ? Number.POSITIVE_INFINITY : env.t;
  const at = (L: number) => [X(L), Y(hp(L))] as const;
  if (!group) {
    const k = easeOut(Math.min(1, tv / 1.2));
    const L = lerp(1, mine, k);
    const [X0, y] = at(L);
    px(x, '#ffc94a', X0 - 2 * s, y - 2 * s, 5 * s, 5 * s);
    fit(x, 'probe-lumen', F(env, 'probe-lumen'), X0, y - 10 * s, 24, 24, s);
    if (k < 1) return;
    const ly = Math.max(fs + s, y - 21 * s - fs);
    label(x, t.level(mine), X0, ly, fs * 0.85, '#bfe3ff', 'center');
    label(x, `+${pct(hp(mine))}`, X0, ly + fs + s, fs * 1.1, '#ffc94a', 'center', true);
    return;
  }
  const ids = ['probe-lumen', 'probe-bastion', 'probe-spark', 'probe-anchor'];
  const avg = group.reduce((a, b) => a + b, 0) / Math.max(1, group.length);
  group.forEach((L, i) => {
    const on = Math.min(1, Math.max(0, (tv - i * 0.3) / 0.3));
    if (on <= 0) return;
    const [X0, y] = at(L);
    const c = env.pal.team[i % 4]!;
    px(x, c, X0 - 2 * s, y - 2 * s, 5 * s, 5 * s);
    fit(x, ids[i % 4]!, F(env, ids[i % 4]!, env.t + i * 0.2), X0, y - 10 * s - Math.round((1 - on) * 8 * s), 24, 24, s, { alpha: on });
    label(x, String(L), X0 + 9 * s, y - 2 * s, fs * 0.9, c, 'left', true);
  });
  if (tv > 1.4) {
    const k = easeInOut(Math.min(1, (tv - 1.4) / 1));
    const L = lerp(group[0] ?? avg, avg, k);
    const [X0, y] = at(L);
    for (let gy = yT - 2 * s; gy < y - 3 * s; gy += 3 * s) px(x, '#ffc94a', X0, gy, s, 2 * s);
    px(x, '#ffc94a', X0 - 2 * s, y - 2 * s, 5 * s, 5 * s);
    if (k < 1) return;
    label(x, t.average(num(avg)), X0 - 4 * s, yT - 6 * s, fs * 0.85, '#ffc94a', 'right');
    label(x, `+${pct(hp(avg))}`, X0 + 4 * s, yT - 6 * s, fs * 1.1, '#ffc94a', 'left', true);
  }
}

/** Extracting: the probe holds in the beacon and rises with everything it carries. */
export function paintExtract(x: Ctx, w: number, h: number, s: number, env: PaintEnv): void {
  space(x, w, h, 0, s, '#081420', '#45e3a6');
  const per = 3.6;
  const tv = env.reduced ? 2.2 : env.t % per;
  const cx = Math.round(w / 2);
  const cy = Math.round(h * 0.76);
  const rr = Math.round(Math.min(w * 0.3, 34 * s));
  column(x, cx, cy, 0, 12, '#45e3a6', s, tv > 2 ? 0.75 : 0.45);
  const k = Math.min(1, tv / 2);
  ring(x, cx, cy, rr, 'rgba(69,227,166,.35)', 1, 0.34, s);
  for (let i = 0; i < 48 * k; i++) {
    const a = -Math.PI / 2 + (i / 48) * Math.PI * 2;
    px(x, '#45e3a6', cx + Math.cos(a) * rr - s / 2, cy + Math.sin(a) * rr * 0.34 - s / 2, s * 2, s);
  }
  const rise = tv > 2 ? easeInOut(Math.min(1, (tv - 2) / 1.3)) * h * 0.55 : 0;
  const py = cy - 12 * s - rise + (env.reduced ? 0 : Math.round(Math.sin(env.t * 3) * s));
  for (let i = 0; i < 5; i++) {
    const a = (env.reduced ? 0 : env.t * 2.4) + (i / 5) * Math.PI * 2;
    if (tv <= 3.2) fit(x, i % 2 ? 'dust' : 'coin', F(env, 'coin', env.t + i * 0.2), cx + Math.cos(a) * 15 * s, py + Math.sin(a) * 6 * s, 7, 7, s + 1);
  }
  if (tv <= 3.3) fit(x, 'probe-lumen', F(env, 'probe-lumen'), cx, py, 24, 24, s + 1);
}

/** Falling: the probe breaks and only `share` of what it carried stays. */
export function paintFall(x: Ctx, w: number, h: number, s: number, env: PaintEnv, share: number): void {
  space(x, w, h, 0, s, '#150a1c', '#ff6b7a', 40);
  const per = 4.2;
  const tv = env.reduced ? 3.4 : env.t % per;
  const cx = Math.round(w / 2);
  const cy = Math.round(h * 0.42);
  const bad = env.pal.static;
  if (tv < 1) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4;
      const d = (1 - tv) * 44 * s + 6 * s;
      px(x, bad, cx + Math.cos(a) * d - s, cy + Math.sin(a) * d - s, 3 * s, 3 * s);
    }
    fit(x, 'probe-lumen', F(env, 'probe-lumen'), cx, cy, 24, 24, s + 1);
    return;
  }
  const d = tv - 1;
  const row = Math.round(h * 0.8);
  const gap = 10 * s;
  const n = 8;
  const keep = Math.round(n * share);
  if (d < 0.5) fit(x, 'fx-boom', Math.min(5, Math.floor(d * 12)), cx, cy, 99, 99, s + 1);
  for (let i = 0; i < n; i++) {
    const kept = i < keep;
    const a = (i / n) * Math.PI * 2 + 0.2;
    const e1 = Math.sin(Math.min(1, d / 0.5) * Math.PI * 0.5);
    let X = cx + Math.cos(a) * 30 * s * e1;
    let Y = cy + Math.sin(a) * 16 * s * e1;
    let alpha = 1;
    if (kept) {
      const k = easeInOut(Math.min(1, Math.max(0, (d - 0.6) / 0.8)));
      X = lerp(X, cx + (i - (keep - 1) / 2) * gap, k);
      Y = lerp(Y, row, k);
    } else if (d > 0.5) {
      Y += (d - 0.5) ** 2 * 60 * s;
      alpha = Math.max(0, 1 - (d - 0.5) * 1.3);
    }
    if (alpha > 0) fit(x, 'coin', F(env, 'coin', env.t + i * 0.13), X, Y, 7, 7, s + 1, { alpha });
  }
  if (d > 1.4) label(x, t.youKeep(pctLabel(share)), cx, row - 9 * s, Math.max(12, Math.round(h / 10)), '#ffc94a', 'center', true);
}

/** The Estática: stand still and it closes in; from `hurt` seconds it hurts, more and more, until you move. */
export function paintStill(x: Ctx, w: number, h: number, s: number, env: PaintEnv, still: { warn: number; hurt: number; damage: number; growth: number; max: number }): void {
  space(x, w, h, 0, s, '#0a0a1e', '#7259ee');
  const moveAt = still.hurt + 4;
  const per = (moveAt + 2) / 2;
  const tv = env.reduced ? per * 0.72 : env.t % per;
  const g = tv * 2;
  const danger = env.pal.static;
  const cx = Math.round(w / 2);
  const cy = Math.round(h * 0.54);
  const R = Math.min(h * 0.42, 44 * s);
  const moved = g > moveAt;
  const mk = moved ? Math.min(1, (g - moveAt) / 1.2) : 0;
  const px0 = cx + easeOut(mk) * w * 0.32;
  const closing = g > still.warn / 2 && !moved ? Math.min(1, (g - still.warn / 2) / Math.max(0.1, still.hurt - still.warn / 2)) : 0;
  const rnd = rng(Math.floor((env.reduced ? 3 : env.t) * 8) + 1);
  for (let i = 0; i < Math.round(closing * 120); i++) {
    const a = rnd() * Math.PI * 2;
    const d = R * (1 - closing * 0.85 * rnd());
    px(x, i % 3 ? danger : '#7259ee', cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8, s, s);
  }
  if (g >= still.warn && !moved) {
    const k = (g - still.warn) / Math.max(0.1, still.hurt - still.warn);
    const blink = env.reduced || Math.floor(g * (2 + Math.min(1, k) * 6)) % 2 === 0;
    if (blink) ring(x, cx, cy, R * (1 - Math.min(1, k) * 0.35), danger, 2, 0.8, s);
  }
  fit(x, 'probe-lumen', F(env, 'probe-lumen'), px0, cy, 24, 24, s + 1);
  if (moved) for (let i = 1; i < 6; i++) px(x, 'rgba(191,227,255,.5)', px0 - i * 7 * s, cy - s, 4 * s, s);
  let hp = 1;
  if (g > still.hurt) {
    const sec = Math.min(g, moveAt) - still.hurt;
    let lost = 0;
    for (let q = 0; q < sec; q += 0.1) lost += Math.min(still.max, still.damage + still.growth * q) * 0.1;
    hp = Math.max(0.05, 1 - lost);
  }
  const bw = 30 * s;
  px(x, '#0b0c24', px0 - bw / 2 - s, cy + 15 * s, bw + 2 * s, 4 * s);
  px(x, env.pal.nova[0], px0 - bw / 2, cy + 16 * s, Math.round(bw * hp), 2 * s);
  const fs = Math.max(12, Math.round(h / 12));
  label(x, moved ? t.moving : t.still(Math.floor(Math.min(g, moveAt))), 8 * s, fs + 4 * s, fs, moved ? '#45e3a6' : g >= still.warn ? danger : '#b9bfe6', 'left', true);
}

/** In-run events: a wreck to loot, then a hazard to dodge. */
export function paintEvents(x: Ctx, w: number, h: number, s: number, env: PaintEnv, names: { loot: string; hazard: string }): void {
  space(x, w, h, env.reduced ? 0 : env.t, s, '#130c12', '#ff9a3c', 10);
  const per = 7;
  const tv = env.reduced ? 2.6 : env.t % per;
  const cx = Math.round(w * 0.5);
  const cy = Math.round(h * 0.55);
  const danger = env.pal.static;
  const fs = Math.max(12, Math.round(h / 12));
  if (tv < 3.5) {
    const k = Math.min(1, tv / 2.6);
    const rr = 30 * s;
    fit(x, 'event-wreck-broken-forge', F(env, 'event-wreck-broken-forge'), cx, cy, 99, 99, s + 1);
    ring(x, cx, cy, rr, 'rgba(255,201,74,.3)', 1, 0.6, s);
    for (let i = 0; i < 60 * k; i++) {
      const a = -Math.PI / 2 + (i / 60) * Math.PI * 2;
      px(x, '#ffc94a', cx + Math.cos(a) * rr - s / 2, cy + Math.sin(a) * rr * 0.6 - s / 2, s * 2, s);
    }
    fit(x, 'probe-lumen', F(env, 'probe-lumen'), cx - 18 * s, cy + 8 * s, 24, 24, s + 1);
    if (tv > 2.6)
      ['coin', 'dust', 'coin', 'component', 'coin', 'dust'].forEach((id, i) => {
        const e = Math.min(1, (tv - 2.6) / 0.8);
        const a = -Math.PI / 2 + (i - 2.5) * 0.45;
        fit(x, id, 0, cx + Math.cos(a) * 26 * s * e, cy + Math.sin(a) * 20 * s * e, 7, 7, s + 1);
      });
    label(x, names.loot, 8 * s, fs + 4 * s, fs, '#ffc94a', 'left', true);
    return;
  }
  const d = tv - 3.5;
  (
    [
      [0.3, 0.5],
      [0.58, 0.36],
      [0.72, 0.68],
    ] as const
  ).forEach(([a, b], i) => {
    const at = 0.6 + i * 0.7;
    const X = w * a;
    const Y = h * b;
    const R = 16 * s;
    if (d < at) {
      const k = d / at;
      if (env.reduced || Math.floor(d * (3 + k * 9)) % 2 === 0) ring(x, X, Y, R * (1.25 - k * 0.25), danger, 2, 0.6, s);
      fit(x, 'event-meteor-broken-forge', F(env, 'event-meteor-broken-forge'), X + (1 - k) * 20 * s, Y - (1 - k) * h * 0.8, 99, 99, s + 1);
    } else if (d < at + 0.35) {
      const r = rng(i + 4);
      for (let j = 0; j < 14; j++) {
        const aa = r() * Math.PI * 2;
        const dd = r() * R * (d - at) * 3;
        px(x, j % 2 ? danger : env.pal.nova[0], X + Math.cos(aa) * dd, Y + Math.sin(aa) * dd * 0.6, 2 * s, 2 * s);
      }
    }
  });
  fit(x, 'probe-lumen', F(env, 'probe-lumen'), w * 0.44 + Math.sin(d * 1.6) * w * 0.12, h * 0.66, 24, 24, s + 1);
  label(x, names.hazard, 8 * s, fs + 4 * s, fs, danger, 'left', true);
}

/** The season's anomaly: with ice, some enemies leave a trail that slows you; else the enemies glow tougher. */
export function paintAnomaly(x: Ctx, w: number, h: number, s: number, env: PaintEnv, frost: boolean): void {
  space(x, w, h, env.reduced ? 0 : env.t, s, '#070c22', frost ? '#6fb7ff' : '#e05cff');
  const tv = env.reduced ? 4.2 : env.t;
  const span = w + 40 * s;
  const pos = (i: number, tau: number) => ({ x: (((tau * (22 + i * 6) * s + i * w * 0.37) % span) + span) % span - 20 * s, y: h * (0.25 + i * 0.25) + Math.sin(tau * 1.3 + i * 2) * 10 * s });
  const trail: { x: number; y: number }[] = [];
  for (let i = 0; i < 3; i++) {
    if (frost)
      for (let b = 0; b < 3.2; b += 0.07) {
        const p = pos(i, tv - b);
        const q = pos(i, tv - b + 0.07);
        if (Math.abs(p.x - q.x) > 20 * s) break;
        if (Math.floor((tv - b) * 14.3) % 5 > 2) continue;
        const a = 1 - b / 3.2;
        trail.push(p);
        px(x, a > 0.6 ? '#f3f5ff' : a > 0.3 ? '#bfe3ff' : '#6fb7ff', p.x - s, p.y + 3 * s, 2 * s, s);
      }
    const p = pos(i, tv);
    if (!frost) dglow(x, p.x, p.y, 12 * s, '#e05cff', s, 0.5);
    fit(x, frost ? 'splinter' : 'glitch', F(env, frost ? 'splinter' : 'glitch', tv + i * 0.2), p.x, p.y, 12, 12, s + 1, { flip: true });
  }
  const pxx = Math.round(w * 0.5);
  const py = h / 2 + Math.sin(tv * 0.8) * h * 0.34;
  const slow = trail.some((p) => Math.abs(p.x - pxx) < 7 * s && Math.abs(p.y + 3 * s - py) < 7 * s);
  if (slow)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + tv;
      px(x, '#bfe3ff', pxx + Math.cos(a) * 11 * s, py + Math.sin(a) * 8 * s, s, s);
    }
  fit(x, 'probe-lumen', F(env, 'probe-lumen', tv), pxx, py, 24, 24, s + 1);
  if (slow) label(x, t.slowed, pxx + 14 * s, py - 8 * s, Math.max(11, 7 * s + 3), '#bfe3ff', 'left');
}

/** Purge the Núcleo, reach the beacon, hold `hold` seconds, extract. */
export function paintBeacon(x: Ctx, w: number, h: number, s: number, env: PaintEnv, hold: number, boss: string): void {
  space(x, w, h, env.reduced ? 0 : env.t, s);
  const per = 9;
  const tv = env.reduced ? 5.6 : env.t % per;
  const fs = Math.max(12, Math.round(h / 12));
  const nx = Math.round(w * 0.27);
  const ny = Math.round(h * 0.5);
  const bx = Math.round(w * 0.72);
  const by = Math.round(h * 0.72);
  const rr = Math.min(w * 0.13, 40 * s);
  if (tv < 2.6) {
    const hp = Math.max(0, 0.6 - (tv / 2.2) * 0.6);
    fit(x, boss, F(env, boss), nx, ny, 40 * s, h * 0.6);
    const bw = 60 * s;
    px(x, '#0b0c24', nx - bw / 2 - s, ny - 34 * s, bw + 2 * s, 5 * s);
    px(x, env.pal.static, nx - bw / 2, ny - 33 * s, Math.round(bw * hp), 3 * s);
    for (let i = 0; i < 3; i++) {
      const k = (tv * 2.2 + i / 3) % 1;
      fit(x, 'bolt', 0, lerp(bx - 20 * s, nx + 16 * s, k), lerp(by - 12 * s, ny, k), 8, 8, s + 1);
    }
    if (tv > 2.2) fit(x, 'fx-boom', Math.min(5, Math.floor((tv - 2.2) * 14)), nx, ny, 99, 99, s + 2);
    label(x, t.purge, 8 * s, fs + 4 * s, fs, '#ff6b7a', 'left', true);
  }
  const open = tv > 2.6 ? Math.min(1, (tv - 2.6) / 0.6) : 0;
  if (open > 0) {
    column(x, bx, by, 0, 12, '#45e3a6', s, 0.35 + open * 0.3 + (tv > 7.6 ? 0.3 : 0));
    ring(x, bx, by, rr * open, 'rgba(69,227,166,.4)', 1, 0.34, s);
    const held = tv > 4.4 ? Math.min(1, (tv - 4.4) / 3.2) : 0;
    for (let i = 0; i < 60 * held; i++) {
      const a = -Math.PI / 2 + (i / 60) * Math.PI * 2;
      px(x, '#45e3a6', bx + Math.cos(a) * rr - s, by + Math.sin(a) * rr * 0.34 - s / 2, 2 * s, s);
    }
    label(x, tv < 4.4 ? t.reach : tv < 7.6 ? t.hold(Math.max(0, Math.ceil(hold - held * hold))) : t.extracted, 8 * s, fs + 4 * s, fs, '#45e3a6', 'left', true);
  }
  const walk = tv < 3.2 ? 0 : easeInOut(Math.min(1, (tv - 3.2) / 1.2));
  const lift = tv > 7.6 ? ((tv - 7.6) / 1.4) ** 2 * h * 0.6 : 0;
  if (tv <= 8.6) fit(x, 'probe-lumen', F(env, 'probe-lumen'), lerp(bx - 26 * s, bx, walk), lerp(by - 12 * s, by - 10 * s, walk) - lift, 24, 24, s + 1);
}
