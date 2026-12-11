import { useEffect, useRef } from 'react';
import { useReducedMotion } from '../../ui/motion';
import { type Ctx, beam, dashLine, easeInOut, fit, fitCanvas, frameAt, glow, px, ring, rng } from './draw';
import { onTick, useInView } from './ticker';

// An attack, animated (1.1, C1; approved demo D0): a small looping scene of the Núcleo or the creature doing it to the
// probe, played with the attack's live numbers (its count, its spread, its sweep, its warning time) so a retuned attack
// looks retuned. A kind the Códice does not know yet (a newer content) loops the actor and the probe alone. With reduced
// motion each kind shows one still moment that explains it.

type Raw = Record<string, unknown>;
const n = (raw: Raw, key: string, fallback: number) => (typeof raw[key] === 'number' ? (raw[key] as number) : fallback);
const s_ = (raw: Raw, key: string) => (typeof raw[key] === 'string' ? (raw[key] as string) : undefined);

/** The still moment (a fraction of its loop) each kind shows with reduced motion. */
const STILL: Record<string, number> = { laser: 0.62, lancer: 0.55, wall: 0.55, radial: 0.55, summon: 0.6, summoner: 0.6, aimed: 0.5, shooter: 0.5, spiral: 0.6, charge: 0.45, mines: 0.4, blink: 0.5, closing: 0.35, barrage: 0.45, gravity: 0.55, shadows: 0.4, cross: 0.6, rain: 0.45, orbit: 0.3, support: 0.4, armored: 0.3, chase: 0.6 };
const WARN = 'rgba(255,77,109,.85)';
const PROBE = 'probe-lumen';

/** Paints one moment `t` of an attack on `x` (w×h CSS pixels); `actor` is the sprite doing it, `big` scales it up. */
export function paintDiagram(x: Ctx, w: number, h: number, t: number, kind: string, raw: Raw, actor: string, big: boolean, reduced: boolean): void {
  const s = Math.max(1, Math.round(h / 110));
  x.imageSmoothingEnabled = false;
  x.fillStyle = '#0a0d27';
  x.fillRect(0, 0, w, h);
  x.fillStyle = 'rgba(185,191,230,.09)';
  for (let gx = 8 * s; gx < w; gx += 14 * s) for (let gy = 8 * s; gy < h; gy += 14 * s) x.fillRect(gx, gy, s, s);
  const B = { x: Math.round(w * 0.27), y: Math.round(h * 0.5) };
  const P0 = { x: Math.round(w * 0.78), y: Math.round(h * 0.62) };
  const dist = Math.hypot(P0.x - B.x, P0.y - B.y);
  const k = dist / 230;
  const a0 = Math.atan2(P0.y - B.y, P0.x - B.x);
  const loop = (t0: number) => (reduced ? 0 : t0);
  const bs = s + 1;
  const bullet = (X: number, Y: number) => fit(x, 'foe-bullet', reduced ? 0 : Math.floor(t * 8) % 2, X, Y, 99, 99, bs);
  const T = (period: number) => (reduced ? period * (STILL[kind] ?? 0.5) : t % period);
  let probe = { ...P0 };
  let bossPos = { ...B };
  let bossAlpha = 1;
  switch (kind) {
    case 'laser':
    case 'lancer': {
      const W = n(raw, 'windup', 0.8);
      const Dd = kind === 'lancer' ? 0.35 : n(raw, 'duration', 1.4);
      const sweep = ((kind === 'lancer' ? 0 : n(raw, 'sweep', 60)) * Math.PI) / 180;
      const L = Math.min(n(raw, 'length', n(raw, 'range', 300)) * k, w * 0.95);
      const wd = Math.max(2 * s, Math.round(n(raw, 'width', 8) * k * 0.8));
      const per = W + Dd + 0.9;
      const tau = T(per);
      const dodge = Math.min(1, tau / W) * (tau < W + Dd ? 1 : Math.max(0, 1 - (tau - W - Dd) / 0.9));
      const pa = a0 - dodge * (sweep ? 0.62 : 0.4);
      probe = { x: B.x + Math.cos(pa) * dist, y: B.y + Math.sin(pa) * dist };
      if (tau < W) {
        if (sweep) {
          x.save();
          x.globalAlpha = 0.13;
          x.fillStyle = '#ff4d6d';
          x.beginPath();
          x.moveTo(B.x, B.y);
          x.arc(B.x, B.y, L, a0, a0 + sweep);
          x.closePath();
          x.fill();
          x.restore();
          const ar = L * 0.5;
          for (let i = 0; i <= 18; i++) {
            const aa = a0 + (sweep * i) / 18;
            px(x, 'rgba(255,107,122,.9)', B.x + Math.cos(aa) * ar, B.y + Math.sin(aa) * ar, s, s);
          }
        }
        dashLine(x, B.x, B.y, B.x + Math.cos(a0) * L, B.y + Math.sin(a0) * L, WARN, s + 1);
      } else if (tau < W + Dd) {
        const k2 = (tau - W) / Dd;
        if (kind === 'lancer') {
          const X = B.x + Math.cos(a0) * L * k2;
          const Y = B.y + Math.sin(a0) * L * k2;
          for (let i = 0; i < 6; i++) px(x, 'rgba(255,201,74,.6)', X - Math.cos(a0) * i * 3 * s, Y - Math.sin(a0) * i * 3 * s, s, s);
          bullet(X, Y);
        } else beam(x, B.x, B.y, a0 + sweep * k2, L, wd, s);
      }
      break;
    }
    case 'wall':
    case 'radial': {
      const count = n(raw, 'count', 16);
      const gap = kind === 'wall' ? (n(raw, 'gap', 50) * Math.PI) / 180 : 0;
      const sp = n(raw, 'speed', 110) * k;
      const tau = T(2.6);
      const ag = a0 - 0.55;
      if (gap) {
        x.save();
        x.globalAlpha = 0.16;
        x.fillStyle = '#45e3a6';
        x.beginPath();
        x.moveTo(B.x, B.y);
        x.arc(B.x, B.y, w, ag - gap / 2, ag + gap / 2);
        x.closePath();
        x.fill();
        x.restore();
      }
      const dodge = gap ? easeInOut(Math.min(1, tau / 0.7)) : 0;
      const pa = a0 + (ag - a0) * dodge;
      probe = { x: B.x + Math.cos(pa) * dist * 0.92, y: B.y + Math.sin(pa) * dist * 0.92 };
      if (tau < 0.35) ring(x, B.x, B.y, 14 * s + tau * 30 * s, WARN, 3, 1, s);
      else {
        const r = 18 * s + (tau - 0.35) * sp;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + ag;
          const d = Math.abs((((a - ag + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) - Math.PI);
          if (gap && d < gap / 2) continue;
          bullet(B.x + Math.cos(a) * r, B.y + Math.sin(a) * r);
        }
      }
      break;
    }
    case 'summon':
    case 'summoner': {
      const count = n(raw, 'count', 5);
      const tau = T(2.8);
      const minion = s_(raw, 'enemy') ?? s_(raw, 'minion') ?? 'mite';
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + 0.3;
        const born = 0.25 + i * 0.07;
        if (tau < born) continue;
        const mv = Math.max(0, tau - 1.1) * 26 * k;
        const r0 = 30 * s;
        const X0 = B.x + Math.cos(a) * r0;
        const Y0 = B.y + Math.sin(a) * r0;
        const aa = Math.atan2(probe.y - Y0, probe.x - X0);
        const pop = Math.min(1, (tau - born) / 0.2);
        if (pop < 1) fit(x, 'fx-spark', Math.min(3, Math.floor(pop * 4)), X0 + Math.cos(aa) * mv, Y0 + Math.sin(aa) * mv, 30, 30, s);
        fit(x, minion, frameAt(minion, loop(t + i * 0.1)), X0 + Math.cos(aa) * mv, Y0 + Math.sin(aa) * mv, 16, 16, s + 1, { alpha: pop });
      }
      break;
    }
    case 'aimed':
    case 'shooter': {
      const count = n(raw, 'count', 5);
      const spread = (n(raw, 'spread', 40) * Math.PI) / 180;
      const sp = n(raw, 'speed', n(raw, 'bulletSpeed', 150)) * k;
      const tau = T(2.2);
      const side = Math.min(1, Math.max(0, (tau - 0.55) / 0.5));
      probe = { x: P0.x - Math.sin(a0) * 26 * s * side, y: P0.y + Math.cos(a0) * 26 * s * side };
      for (let i = 0; i < count; i++) {
        const a = a0 - spread / 2 + (spread * i) / Math.max(1, count - 1);
        if (tau < 0.45) dashLine(x, B.x, B.y, B.x + Math.cos(a) * dist * 0.5, B.y + Math.sin(a) * dist * 0.5, 'rgba(255,77,109,.45)', s + 1, 4);
        else {
          const r = 20 * s + (tau - 0.45) * sp;
          bullet(B.x + Math.cos(a) * r, B.y + Math.sin(a) * r);
        }
      }
      break;
    }
    case 'spiral': {
      const Dd = n(raw, 'duration', 2.5);
      const ev = Math.max(0.02, n(raw, 'every', 0.1));
      const step = (n(raw, 'step', 20) * Math.PI) / 180;
      const sp = n(raw, 'speed', 120) * k;
      const tau = T(Dd + 1.4);
      for (let i = 0; i * ev < Math.min(tau, Dd); i++) {
        const r = 16 * s + (tau - i * ev) * sp;
        if (r > w) continue;
        const a = a0 + i * step;
        bullet(B.x + Math.cos(a) * r, B.y + Math.sin(a) * r);
      }
      const pa = a0 + (reduced ? 0.4 : Math.sin(t * 0.9) * 0.5);
      probe = { x: B.x + Math.cos(pa) * dist, y: B.y + Math.sin(pa) * dist };
      break;
    }
    case 'charge': {
      const W = n(raw, 'windup', 0.8);
      const dt = n(raw, 'dashTime', 0.5);
      const sp = n(raw, 'dashSpeed', n(raw, 'speed', 300)) * k * 0.55;
      const tau = T(W + dt + 1.3);
      const L = Math.min(sp * dt, dist + 30 * s);
      const side = Math.min(1, Math.max(0, (tau - W * 0.55) / 0.35));
      probe = { x: P0.x - Math.sin(a0) * 30 * s * side, y: P0.y + Math.cos(a0) * 30 * s * side };
      if (tau < W) dashLine(x, B.x, B.y, B.x + Math.cos(a0) * (L + 10 * s), B.y + Math.sin(a0) * (L + 10 * s), WARN, s + 1);
      else if (tau < W + dt) {
        const k2 = (tau - W) / dt;
        bossPos = { x: B.x + Math.cos(a0) * L * k2, y: B.y + Math.sin(a0) * L * k2 };
        for (let i = 1; i < 7; i++) {
          const kk = Math.max(0, k2 - i * 0.06);
          px(x, 'rgba(191,227,255,.5)', B.x + Math.cos(a0) * L * kk, B.y + Math.sin(a0) * L * kk, 2 * s, 2 * s);
        }
      } else {
        const k3 = easeInOut(Math.min(1, (tau - W - dt) / 1.1));
        bossPos = { x: B.x + Math.cos(a0) * L * (1 - k3), y: B.y + Math.sin(a0) * L * (1 - k3) };
      }
      break;
    }
    case 'mines': {
      const count = n(raw, 'count', 4);
      const W = n(raw, 'delay', n(raw, 'windup', 1.2));
      const tau = T(W + 1.2);
      const R = n(raw, 'radius', 34) * k;
      const r = rng(4);
      for (let i = 0; i < count; i++) {
        const a = r() * Math.PI * 2;
        const d = 10 * s + r() * 30 * s;
        const X = P0.x + Math.cos(a) * d - 10 * s;
        const Y = P0.y + Math.sin(a) * d;
        if (tau < W) {
          ring(x, X, Y, R, WARN, 2, 1, s);
          x.save();
          x.globalAlpha = 0.25;
          x.fillStyle = '#ff4d6d';
          x.beginPath();
          x.arc(X, Y, R * (tau / W), 0, Math.PI * 2);
          x.fill();
          x.restore();
        } else if (tau < W + 0.3) glow(x, X, Y, R * 1.3, '#ffc94a', 0.9 * (1 - (tau - W) / 0.3));
      }
      probe = { x: P0.x + 30 * s * Math.min(1, tau / W), y: P0.y - 12 * s * Math.min(1, tau / W) };
      break;
    }
    case 'blink': {
      const tau = T(2.8);
      const M = { x: P0.x - 34 * s, y: P0.y - 18 * s };
      if (tau < 0.4) bossAlpha = 1 - tau / 0.4;
      else if (tau < 1.1) bossAlpha = 0;
      else if (tau < 2.3) {
        bossAlpha = 1;
        bossPos = M;
      } else bossAlpha = (tau - 2.3) / 0.5;
      if (tau > 0.2 && tau < 1.1) ring(x, M.x, M.y, 14 * s, WARN, 2, 1, s);
      if (tau > 1.1 && tau < 2.3) {
        const r = 14 * s + (tau - 1.1) * 90 * k;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          bullet(M.x + Math.cos(a) * r, M.y + Math.sin(a) * r);
        }
      }
      probe = { x: P0.x + 26 * s * Math.min(1, Math.max(0, (tau - 0.3) / 0.5)), y: P0.y };
      break;
    }
    case 'closing': {
      const W = n(raw, 'delay', n(raw, 'windup', 1.2));
      const tau = T(W + 1.3);
      const R0 = 64 * s;
      const ga = -0.9;
      const half = Math.max(0.12, (n(raw, 'gap', 40) * Math.PI) / 360);
      const r = tau < W ? R0 : Math.max(0, R0 * (1 - (tau - W) / 0.7));
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        if (Math.abs((((a - ga + Math.PI * 3) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) - Math.PI) < half) continue;
        px(x, tau < W ? WARN : '#ff6b7a', P0.x + Math.cos(a) * r, P0.y + Math.sin(a) * r, s * 2, s * 2);
      }
      if (tau < W) for (let i = -2; i <= 2; i++) px(x, '#f3f5ff', P0.x + Math.cos(ga + i * 0.08) * (R0 + 4 * s), P0.y + Math.sin(ga + i * 0.08) * (R0 + 4 * s), s, s);
      const out = Math.min(1, tau / (W * 0.9));
      probe = { x: P0.x + Math.cos(ga) * (R0 + 14 * s) * out, y: P0.y + Math.sin(ga) * (R0 + 14 * s) * out };
      break;
    }
    case 'barrage': {
      const count = n(raw, 'count', 6);
      const beat = n(raw, 'step', 0.14);
      const W = n(raw, 'delay', 0.8);
      const tau = T(W + count * beat + 1);
      for (let i = 0; i < count; i++) {
        const kk = (i + 1) / (count + 0.5);
        const X = B.x + (P0.x - B.x) * kk;
        const Y = B.y + (P0.y - B.y) * kk;
        const at = W + i * beat;
        if (tau < at) ring(x, X, Y, 9 * s, WARN, 2, 1, s);
        else if (tau < at + 0.28) glow(x, X, Y, 16 * s, '#ffc94a', 0.9 * (1 - (tau - at) / 0.28));
      }
      const side = Math.min(1, Math.max(0, (tau - 0.3) / 0.4));
      probe = { x: P0.x - Math.sin(a0) * 30 * s * side, y: P0.y + Math.cos(a0) * 30 * s * side };
      break;
    }
    case 'orbit': {
      const tau = T(3);
      const R = 46 * s;
      const a = tau * 2.2;
      const C = { x: P0.x - 20 * s, y: P0.y - 6 * s };
      ring(x, C.x, C.y, R, 'rgba(255,201,74,.35)', 2, 1, s);
      const pull = tau < 2.3 ? 1 : 1 - (tau - 2.3) / 0.7;
      bossPos = { x: C.x + Math.cos(a) * R * pull, y: C.y + Math.sin(a) * R * pull };
      probe = C;
      break;
    }
    case 'support': {
      const tau = T(2.4);
      const allies: [number, number][] = [
        [0.5, 0.3],
        [0.58, 0.72],
        [0.42, 0.62],
      ];
      allies.forEach(([ax, ay], i) => fit(x, 'mite', frameAt('mite', loop(t + i * 0.1)), w * ax, h * ay, 12, 12, s));
      const r = (tau % 1.2) / 1.2;
      ring(x, B.x, B.y, 12 * s + r * 60 * s, `rgba(69,227,166,${(1 - r).toFixed(2)})`, 2, 1, s);
      if (r > 0.5) for (const [ax, ay] of allies) px(x, `rgba(69,227,166,${(1 - r).toFixed(2)})`, w * ax + 6 * s, h * ay - 6 * s - r * 6 * s, 2 * s, 2 * s);
      break;
    }
    case 'armored': {
      const tau = T(3);
      const a = a0 + Math.sin(tau * 2) * 0.3;
      for (let i = -5; i <= 5; i++) {
        const aa = a + i * 0.12;
        px(x, '#bfe3ff', B.x + Math.cos(aa) * 26 * s, B.y + Math.sin(aa) * 26 * s, 2 * s, 2 * s);
      }
      const fly = (tau % 1) * 1.1;
      if (fly < 0.9) px(x, '#ffc94a', P0.x + (B.x - P0.x) * Math.min(1, fly), P0.y + (B.y - P0.y) * Math.min(1, fly), 3 * s, 2 * s);
      break;
    }
    // Lote 1.1 (SIM 1.23.0): the four attacks of the Núcleos' last phases.
    case 'gravity': {
      // Its well gathers, pulls the probe in a little while it walks out, and lets go a ring it slips through.
      const W = n(raw, 'windup', 0.6);
      const Dd = n(raw, 'duration', 1.6);
      const R = Math.min(n(raw, 'radius', 220) * k, w * 0.62);
      const count = Math.max(1, n(raw, 'count', 18));
      const sp = n(raw, 'speed', 115) * k;
      const tau = T(W + Dd + 1.2);
      if (tau < W + Dd) {
        const pulling = tau >= W;
        glow(x, B.x, B.y, R, '#6f7bff', pulling ? 0.16 : 0.08);
        ring(x, B.x, B.y, R, 'rgba(111,123,255,.85)', 2, 1, s);
        for (let j = 0; j < 3; j++) {
          const f = 1 - ((tau * (pulling ? 1.3 : 0.4) + j / 3) % 1);
          ring(x, B.x, B.y, R * f, `rgba(111,123,255,${(0.2 + 0.55 * (1 - f)).toFixed(2)})`, 3, 1, s);
        }
      } else {
        const r = 16 * s + (tau - W - Dd) * sp;
        for (let i = 0; i < count; i++) {
          const a = a0 + (i / count) * Math.PI * 2;
          bullet(B.x + Math.cos(a) * r, B.y + Math.sin(a) * r);
        }
      }
      const drawn = tau < W ? 0 : Math.min(1, (tau - W) / Dd);
      const slip = Math.min(1, Math.max(0, (tau - W - Dd * 0.6) / (Dd * 0.4)));
      const pa = a0 + (Math.PI / count) * slip;
      const d = dist * (1 - 0.16 * Math.sin(drawn * Math.PI * 0.5));
      probe = { x: B.x + Math.cos(pa) * d, y: B.y + Math.sin(pa) * d };
      break;
    }
    case 'shadows': {
      // Replicas fade in round the probe, all take aim at it with the Núcleo, and it slips out between two of them.
      const count = Math.max(1, n(raw, 'count', 3));
      const W = n(raw, 'windup', 0.8);
      const off = Math.min(n(raw, 'offset', 140) * k, h * 0.4);
      const shots = Math.max(1, n(raw, 'shots', 3));
      const spread = (n(raw, 'spread', 28) * Math.PI) / 180;
      const sp = n(raw, 'speed', 160) * k;
      const tau = T(W + 1.5);
      const C = P0;
      const from = Math.atan2(B.y - C.y, B.x - C.x);
      const spots = [B, ...Array.from({ length: count }, (_, j) => ({ x: C.x + Math.cos(from + ((j + 1) * Math.PI * 2) / (count + 1)) * off, y: C.y + Math.sin(from + ((j + 1) * Math.PI * 2) / (count + 1)) * off }))];
      spots.forEach((p, j) => {
        const aim = Math.atan2(C.y - p.y, C.x - p.x);
        const far = Math.hypot(C.x - p.x, C.y - p.y);
        const fan = j === 0 ? (spread * off) / Math.max(off, far) : spread;
        if (j > 0) fit(x, actor, frameAt(actor, loop(t + j * 0.2)), p.x, p.y, h * 0.3, h * 0.3, undefined, { alpha: tau < W ? 0.25 + 0.35 * (tau / W) : 0.6 });
        for (let i = 0; i < shots; i++) {
          const a = aim + (shots > 1 ? (i / (shots - 1) - 0.5) * fan : 0);
          if (tau < W) dashLine(x, p.x, p.y, p.x + Math.cos(a) * Math.min(far, off) * 0.7, p.y + Math.sin(a) * Math.min(far, off) * 0.7, 'rgba(179,157,255,.6)', s, 4);
          else {
            const r = 14 * s + (tau - W) * sp;
            if (r < far + 20 * s) bullet(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
          }
        }
      });
      const out = from + Math.PI / (count + 1);
      const go = easeInOut(Math.min(1, Math.max(0, (tau - W * 0.4) / (W * 0.8))));
      probe = { x: C.x + Math.cos(out) * off * 0.75 * go, y: C.y + Math.sin(out) * off * 0.75 * go };
      break;
    }
    case 'cross': {
      // Its arms, the probe between two, then the beams turning; the probe turns with them.
      const count = Math.max(1, n(raw, 'count', 4));
      const W = n(raw, 'windup', 1);
      const Dd = n(raw, 'duration', 2);
      const turn = (n(raw, 'turn', 60) * Math.PI) / 180;
      const L = Math.min(n(raw, 'length', 300) * k, w * 0.95);
      const wd = Math.max(2 * s, Math.round(n(raw, 'width', 12) * k * 0.8));
      const tau = T(W + Dd + 0.9);
      const first = a0 + Math.PI / count;
      const k2 = tau < W ? 0 : Math.min(1, (tau - W) / Dd);
      for (let i = 0; i < count; i++) {
        const a = first + (i * Math.PI * 2) / count;
        if (tau < W) {
          x.save();
          x.globalAlpha = 0.1;
          x.fillStyle = '#ff4d6d';
          x.beginPath();
          x.moveTo(B.x, B.y);
          x.arc(B.x, B.y, L, a, a + turn);
          x.closePath();
          x.fill();
          x.restore();
          dashLine(x, B.x, B.y, B.x + Math.cos(a) * L, B.y + Math.sin(a) * L, WARN, s + 1);
        } else if (tau < W + Dd) beam(x, B.x, B.y, a + turn * k2, L, wd, s);
      }
      const pa = a0 + turn * k2;
      probe = { x: B.x + Math.cos(pa) * dist * 0.8, y: B.y + Math.sin(pa) * dist * 0.8 };
      break;
    }
    case 'rain': {
      // Marks where the probe is going one after another; it changes course and they fall behind it.
      const count = Math.max(1, n(raw, 'count', 5));
      const beat = n(raw, 'step', 0.3);
      const D = n(raw, 'delay', 0.8);
      const R = Math.max(4 * s, n(raw, 'radius', 30) * k);
      const tau = T(count * beat + D + 0.8);
      const path = (u: number) => ({ x: P0.x - 30 * s * u, y: P0.y - 16 * s * Math.sin(u * 2.6) });
      const vel = (u: number) => ({ x: -30 * s, y: -16 * s * 2.6 * Math.cos(u * 2.6) });
      for (let i = 0; i < count; i++) {
        const at = i * beat;
        if (tau < at) continue;
        const p = path(at);
        const v = vel(at);
        const X = p.x + v.x * D;
        const Y = p.y + v.y * D;
        if (tau < at + D) {
          ring(x, X, Y, R, WARN, 2, 1, s);
          for (const [cx, cy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const)
            for (let q = 0; q < 3; q++) px(x, '#f3f5ff', X + cx * (R * 0.4 + q * 2 * s), Y + cy * (R * 0.4 + q * 2 * s), s, s);
        } else if (tau < at + D + 0.28) glow(x, X, Y, R * 1.3, '#ffc94a', 0.9 * (1 - (tau - at - D) / 0.28));
      }
      probe = path(Math.min(tau, count * beat + D));
      break;
    }
    default: {
      // chase, and any kind the Códice does not know yet: the actor goes for the probe.
      const k2 = easeInOut(Math.min(1, T(3) / 2.2));
      bossPos = { x: B.x + (P0.x - B.x) * k2 * 0.55, y: B.y + (P0.y - B.y) * k2 * 0.55 };
      probe = { x: P0.x + 30 * s * k2, y: P0.y - 10 * s * k2 };
      dashLine(x, bossPos.x, bossPos.y, probe.x, probe.y, 'rgba(255,201,74,.4)', s + 1, 4);
    }
  }
  glow(x, bossPos.x, bossPos.y, 30 * s * (big ? 0.6 : 1), '#6fb7ff', 0.18 * bossAlpha);
  if (bossAlpha > 0) fit(x, actor, frameAt(actor, loop(t)), bossPos.x, bossPos.y, big ? 99 : h * 0.42, big ? 99 : h * 0.42, big ? s + 1 : undefined, { alpha: bossAlpha });
  fit(x, PROBE, frameAt(PROBE, loop(t)), probe.x, probe.y, 24, 24, s);
}

/** An attack card's animated diagram: drawn on every frame while on screen, one still moment with reduced motion. */
export function Diagram({ kind, raw, actor, big = false, label }: { kind: string; raw: Raw; actor: string; big?: boolean; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const seen = useInView(ref);
  useEffect(() => {
    const cv = ref.current;
    const x = cv?.getContext?.('2d');
    if (!cv || !x) return;
    const draw = (t: number) => {
      if (fitCanvas(cv)) paintDiagram(x, cv.width, cv.height, t, kind, raw, actor, big, reduced);
    };
    draw(0);
    if (reduced || !seen) return;
    return onTick(draw);
  }, [kind, raw, actor, big, reduced, seen]);
  return <canvas ref={ref} className="cx-diag" role="img" aria-label={label} />;
}
