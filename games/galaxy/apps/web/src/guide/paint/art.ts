import { ring, type Ctx, fit, px } from '../../codex/ui/draw';
import perkins from '../../perkins/portrait.png';
import { roomSheetUrl } from '../../station/art';
import type { GuideSector } from '../live';
import { dglow, F, image, mix, type PaintEnv, sheet } from './core';

// Each chapter's little picture (beta 1.2, G1; approved demo «Guía»): 64×44 art pixels painted with the game's own
// sprites, the station's rooms and PERKINS, drawn whole at the art scale (×2 below 1600 px, ×3 from it).

export const ART_W = 64;
export const ART_H = 44;

const TALK = [2, 3, 4, 3];

/** A station room's scene (64×44, four frames). */
function room(x: Ctx, id: 'scanner' | 'lab' | 'trophies' | 'comms', env: PaintEnv): void {
  sheet(x, image(roomSheetUrl(id, 'working', 1)), 4, env.reduced ? 0 : Math.floor(env.t * 4), 0, 0, ART_W, ART_H);
}

/** A galaxy of dots: a bright core and spiral arms. */
function galaxy(x: Ctx, cx: number, cy: number, tone: string, seed: number, r: number): void {
  for (let i = 0; i < 60; i++) {
    const k = i / 60;
    const a = k * Math.PI * 4 + seed;
    const d = k * r;
    px(x, k < 0.25 ? '#f3f5ff' : i % 2 ? tone : mix(tone, '#0b0c24', 0.4), cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.62);
  }
  px(x, '#ffffff', cx - 1, cy - 1, 2, 2);
}

type Painter = (x: Ctx, env: PaintEnv) => void;

/** The chapters' pictures, by chapter id. */
export const CHAPTER_ART: Record<string, Painter> = {
  start(x, env) {
    const { t } = env;
    px(x, '#1d2152', 0, 37, 64, 7);
    px(x, '#2a2f6e', 0, 37, 64, 1);
    const f = env.reduced ? 6 : t % 4.4 < 2.4 ? TALK[Math.floor(t * 9) % 4]! : t % 4.4 < 2.6 ? 1 : 6;
    sheet(x, image(perkins), 8, f, 2, 6, 30, 30);
    const bob = env.reduced ? 0 : Math.round(Math.sin(t * 2.2) * 1.5);
    fit(x, 'probe-lumen', F(env, 'probe-lumen'), 50, 24 + bob, 24, 24, 1);
    for (let i = 0; i < 3; i++) if (env.reduced || Math.floor(t * 3) % 4 > i) px(x, '#45e3a6', 36 + i * 3, 12, 2, 2);
  },
  run(x, env) {
    const T = env.reduced ? 0.4 : env.t;
    const cx = 32;
    const cy = 23;
    for (const [a, b] of [
      [9, 8],
      [55, 35],
      [52, 7],
      [10, 37],
      [27, 39],
    ] as const)
      fit(x, 'xp-1', 0, a, b, 6, 6, 1);
    for (let i = 0; i < 7; i++) {
      const ph = (T * 0.45 + i / 7) % 1;
      const a = (i / 7) * Math.PI * 2 + 0.4;
      const r = 30 - ph * 21;
      const X = cx + Math.cos(a) * r * 1.2;
      const Y = cy + Math.sin(a) * r * 0.72;
      if (ph > 0.9) fit(x, 'fx-spark', Math.min(3, Math.floor((ph - 0.9) * 40)), X, Y, 15, 15, 1);
      else fit(x, 'mite', F(env, 'mite', env.t + i * 0.1), X, Y, 8, 8, 1);
    }
    for (let i = 0; i < 4; i++) {
      const ph = (T * 1.7 + i / 4) % 1;
      const a = (i / 4) * Math.PI * 2 + T * 0.8;
      fit(x, 'bolt', 0, cx + Math.cos(a) * (7 + ph * 24), cy + Math.sin(a) * (6 + ph * 15), 6, 6, 1);
    }
    fit(x, 'probe-lumen', F(env, 'probe-lumen'), cx, cy, 24, 24, 1);
  },
  upgrades(x, env) {
    const sel = env.reduced ? 1 : Math.floor(env.t / 1.3) % 3;
    const icons = ['icon-pulse', 'icon-lance', 'icon-orbit'];
    for (let i = 0; i < 3; i++) {
      const L = 5 + i * 19;
      const on = i === sel;
      const T = on ? 7 : 10;
      if (on) dglow(x, L + 8, T + 13, 18, '#ffc94a', 1, 0.35);
      px(x, on ? '#ffc94a' : '#0b0c24', L - 1, T - 1, 18, 28);
      px(x, on ? '#2c3178' : '#20234f', L, T, 16, 26);
      fit(x, icons[i]!, 0, L + 8, T + 10, 12, 12, 1);
      px(x, on ? '#ffc94a' : '#4b5390', L + 3, T + 18, 10, 1);
      px(x, '#3b4182', L + 3, T + 21, 7, 1);
    }
    if (!env.reduced) {
      const k = (env.t % 1.3) / 1.3;
      if (k < 0.5)
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          px(x, '#ffc94a', 13 + sel * 19 + Math.cos(a) * (6 + k * 16), 19 + Math.sin(a) * (6 + k * 12));
        }
    }
  },
  layers(x, env) {
    const T = env.reduced ? 0.6 : env.t;
    dglow(x, 14, 34, 11, '#45e3a6', 1, 0.45 + 0.1 * Math.sin(T * 3), 0.4);
    ring(x, 14, 36, 11, '#45e3a6', 1, 0.36);
    fit(x, 'probe-lumen', F(env, 'probe-lumen'), 14, 29, 24, 24, 1);
    fit(x, 'hive', F(env, 'hive'), 45, 20 + (env.reduced ? 0 : Math.round(Math.sin(T * 1.6))), 40, 40, 1);
  },
  sectors(x, env) {
    const tones = ['#ff6b7a', '#6fb7ff', '#3fe0d0', '#ff9a3c', '#e05cff'];
    const fauna = ['mite', 'splinter', 'polyp', 'ember', 'glitch'];
    for (let i = 0; i < 5; i++) {
      const L = 2 + i * 12;
      const hgt = 7 + i * 6;
      const T = 44 - hgt;
      px(x, mix(tones[i]!, '#0b0c24', 0.6), L, T, 11, hgt);
      px(x, tones[i]!, L, T, 11, 1);
      fit(x, fauna[i]!, F(env, fauna[i]!, env.t + i * 0.13), L + 5.5, T - 5 + (env.reduced ? 0 : Math.round(Math.sin(env.t * 3 + i))), 8, 8, 1);
    }
  },
  loot(x, env) {
    const T = env.reduced ? 0.3 : env.t;
    const pile = [
      [22, 38],
      [29, 38],
      [36, 38],
      [43, 38],
      [25, 33],
      [32, 33],
      [39, 33],
      [29, 28],
      [36, 28],
      [32, 23],
    ] as const;
    pile.forEach(([a, b], i) => fit(x, 'coin', F(env, 'coin', env.t + i * 0.13), a, b, 7, 7, 1));
    fit(x, 'dust', F(env, 'dust'), 12, 37, 5, 5, 1);
    fit(x, 'dust', F(env, 'dust', env.t + 0.3), 52, 35, 5, 5, 1);
    fit(x, 'component', 0, 55, 39, 7, 7, 1);
    for (let i = 0; i < 4; i++) {
      const k = (T * 0.8 + i / 4) % 1;
      fit(x, 'coin', F(env, 'coin', env.t + i * 0.2), 22 + i * 7 + Math.sin(i * 3) * 4, -4 + k * 26, 7, 7, 1, { alpha: Math.min(1, (1 - k) * 4) });
    }
  },
  scanner(x, env) {
    room(x, 'scanner', env);
  },
  relics(x, env) {
    const tones = ['#ff6b7a', '#6fb7ff', '#ffc94a'];
    for (let i = 0; i < 3; i++) {
      const L = 6 + i * 18;
      const T = 6 + (i === 1 ? -2 : 2) + (env.reduced ? 0 : Math.round(Math.sin(env.t * 1.4 + i * 1.7)));
      px(x, '#0b0c24', L - 1, T - 1, 18, 30);
      px(x, '#20234f', L, T, 16, 28);
      galaxy(x, L + 8, T + 11, tones[i]!, 20 + i, 6);
      px(x, tones[i]!, L + 3, T + 22, 6, 1);
    }
    px(x, '#b39dff', 4, 40, 56, 1);
  },
  station(x, env) {
    room(x, 'lab', env);
  },
  probes(x, env) {
    (['probe-lumen', 'probe-comet', 'probe-prism'] as const).forEach((id, i) => {
      const X = 12 + i * 20;
      dglow(x, X, 36, 9, '#6fb7ff', 1, 0.4, 0.4);
      fit(x, id, F(env, id, env.t + i * 0.2), X, 22 + (env.reduced ? 0 : Math.round(Math.sin(env.t * 2 + i * 2) * 1.5)), 24, 24, 1);
    });
  },
  group(x, env) {
    const pos = [
      [32, 11],
      [14, 23],
      [50, 23],
      [32, 34],
    ] as const;
    const ids = ['probe-lumen', 'probe-bastion', 'probe-spark', 'probe-anchor'];
    pos.forEach(([a, b], i) => {
      ring(x, a, b + 6, 7, env.pal.team[i]!, 1, 0.4);
      fit(x, ids[i]!, F(env, ids[i]!, env.t + i * 0.15), a, b + (env.reduced ? 0 : Math.round(Math.sin(env.t * 2.2 + i))), 20, 20, 1);
    });
  },
  season(x, env) {
    room(x, 'trophies', env);
  },
  social(x, env) {
    room(x, 'comms', env);
  },
  account(x, env) {
    px(x, '#0b0c24', 7, 5, 50, 35);
    px(x, '#20234f', 8, 6, 48, 33);
    px(x, '#0b0c24', 12, 10, 18, 18);
    px(x, '#141640', 13, 11, 16, 16);
    fit(x, 'probe-lumen', F(env, 'probe-lumen'), 21, 19, 14, 14, 1);
    px(x, '#f3f5ff', 33, 12, 17, 2);
    px(x, '#8890c4', 33, 16, 12, 1);
    px(x, '#b39dff', 33, 19, 15, 1);
    px(x, '#ffc94a', 33, 22, 12, 6);
    const k = env.reduced ? 0.62 : 0.3 + ((env.t * 0.18) % 1) * 0.7;
    px(x, '#0b0c24', 12, 32, 40, 3);
    px(x, '#45e3a6', 12, 32, Math.round(40 * k), 3);
  },
};

/** A sector's picture: its ground in its tone, its props, two of its creatures and its Núcleo. */
export function paintSectorArt(x: Ctx, env: PaintEnv, s: GuideSector, fauna: readonly string[], i: number): void {
  const { t } = env;
  for (let c = 0; c < 64; c++) {
    const top = 37 + Math.round(Math.sin(c * 0.32 + i) * 1.3);
    px(x, mix(s.tone, '#0b0c24', 0.6), c, top, 1, 44 - top);
    px(x, mix(s.tone, '#0b0c24', 0.3), c, top, 1, 1);
  }
  const prop = { nebula: 'rock-', ice: '', reef: 'coral-', forge: 'slag-', rift: 'rift-' }[s.def.biome];
  if (prop) {
    fit(x, `${prop}3`, 0, 8, 34, 10, 10, 1);
    fit(x, `${prop}1`, 0, 57, 35, 10, 10, 1);
  }
  fit(x, s.boss.sprite, F(env, s.boss.sprite), 40, 21 + (env.reduced ? 0 : Math.round(Math.sin(t * 1.5 + i))), 40, 38, 1);
  if (fauna[0]) fit(x, fauna[0], F(env, fauna[0]), 12, 26 + (env.reduced ? 0 : Math.round(Math.sin(t * 2.4 + i) * 1.5)), 8, 8, 1);
  if (fauna[1]) fit(x, fauna[1], F(env, fauna[1], t + 0.2), 20, 32, 16, 12, 1);
}
