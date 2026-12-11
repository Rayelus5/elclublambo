import { type PulledGalaxy, TIERS, galaxyOfSeed } from '@galaxy/shared';
import type { BiomeId } from '@galaxy/sim';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { GalaxyCard } from '../../cards/GalaxyCard';
import type { BiomeImages } from '../../hangar/lobby-scene/art';
import { useReducedMotion } from '../../ui/motion';
import type { CodexArt } from '../model';
import { fitCanvas, glow, px, rng } from './draw';
import { artOf, paintScene } from './Hero';
import { SCENE_H, SCENE_W, STILL_T, paintEventScene } from './scenes';
import { onTick, useInView } from './ticker';

// The art of Galaxias y reliquias and Sucesos (1.1, C3; approved demo D0). A galaxy record shows real cards of the game
// (GalaxyCard: the engine's image of a fixed sample seed, its tier's frame, its finish), one or a fan of two or three
// for a set; locked, the backs of as many cards, without a colour. An event shows its scene (scenes.ts) in the card's
// 64×44 art pixels; locked, the scene as a flat silhouette with an outline, like the sprites'.

type GalaxyArt = Extract<CodexArt, { kind: 'galaxy' }>;
type SceneArt = Extract<CodexArt, { kind: 'scene' }>;

const samples = new Map<string, PulledGalaxy>();
/** The sample galaxy of a seed as a card shows it (the same for every seed, every time). */
export function sampleGalaxy(seed: string, finish: PulledGalaxy['finish'] = 'normal'): PulledGalaxy {
  const key = `${seed}:${finish}`;
  let g = samples.get(key);
  if (!g) {
    const x = galaxyOfSeed(BigInt(seed));
    g = { id: `codex-${seed}`, seed, tier: TIERS[x.tier] ?? 'common', finish, traits: x.traits, name: x.name, designation: x.designation, featured: false };
    samples.set(key, g);
  }
  return g;
}

/** A galaxy record's cards in its art box (`h` CSS pixels high). */
export function GalaxyCards({ art, locked, h }: { art: GalaxyArt; locked: boolean; h: number }) {
  const n = art.seeds.length;
  const w = Math.max(20, Math.round(((h - (h > 60 ? 10 : 4)) * 5) / 7));
  const look = (i: number) => ({ '--i': i - (n - 1) / 2, '--n': n, '--cw': `${w}px` }) as CSSProperties;
  if (locked)
    return (
      <span className="cx-gal-fan" aria-hidden="true">
        {art.seeds.map((s, i) => (
          <i key={`${s}-${i}`} className="cx-gal-back" style={look(i)} />
        ))}
      </span>
    );
  return (
    <span className="cx-gal-fan" aria-hidden="true">
      {art.seeds.map((s, i) => (
        <span key={`${s}-${i}`} className="cx-gal-slot" style={look(i)}>
          <GalaxyCard galaxy={sampleGalaxy(s, art.finish)} size={w} columns={w >= 40 ? 96 : 48} />
        </span>
      ))}
    </span>
  );
}

/** A flat silhouette of what `paint` draws on a 64×44 canvas, with a one-pixel outline (a locked record's art). */
function silhouette(paint: (x: CanvasRenderingContext2D) => void): HTMLCanvasElement | null {
  const src = document.createElement('canvas');
  src.width = SCENE_W;
  src.height = SCENE_H;
  const sx = src.getContext('2d');
  if (!sx) return null;
  paint(sx);
  const tint = (c: string) => {
    const cv = document.createElement('canvas');
    cv.width = SCENE_W;
    cv.height = SCENE_H;
    const x = cv.getContext('2d')!;
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = c;
    x.fillRect(0, 0, SCENE_W, SCENE_H);
    return cv;
  };
  const out = document.createElement('canvas');
  out.width = SCENE_W;
  out.height = SCENE_H;
  const o = out.getContext('2d')!;
  const edge = tint('#3b4182');
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const)
    o.drawImage(edge, dx, dy);
  o.drawImage(tint('#1a1c3a'), 0, 0);
  return out;
}

/**
 * A locked event's silhouette, painted once per scene and actor and kept (beta 1.2, M2: every card and every visit
 * painted it again, three canvases each). Null without a canvas (it is not kept, so a later one can still paint it).
 */
const silhouettes = new Map<string, HTMLCanvasElement>();
export function lockedScene(scene: string, actor: string | undefined): HTMLCanvasElement | null {
  const key = `${scene}|${actor ?? ''}`;
  const kept = silhouettes.get(key);
  if (kept) return kept;
  const sil = silhouette((sx) => paintEventScene(sx, scene, actor, STILL_T));
  if (sil) silhouettes.set(key, sil);
  return sil;
}

/** An event's scene in its art box at `scale` CSS pixels per art pixel, playing while on screen. */
export function SceneCanvas({ art, locked, scale }: { art: SceneArt; locked: boolean; scale: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const seen = useInView(ref);
  useEffect(() => {
    const cv = ref.current;
    const x = cv?.getContext?.('2d');
    if (!cv || !x) return;
    x.imageSmoothingEnabled = false;
    if (locked) {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, cv.width, cv.height);
      const sil = lockedScene(art.scene, art.actor);
      if (sil) x.drawImage(sil, 0, 0, cv.width, cv.height);
      return;
    }
    const paint = (t: number) => {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, cv.width, cv.height);
      x.setTransform(scale, 0, 0, scale, 0, 0);
      paintEventScene(x, art.scene, art.actor, reduced ? STILL_T : t);
    };
    paint(STILL_T);
    if (reduced || !seen) return;
    return onTick(paint);
  }, [art, locked, scale, reduced, seen]);
  return <canvas ref={ref} className="cx-suc-scene" width={SCENE_W * scale} height={SCENE_H * scale} aria-hidden="true" />;
}

/** The sky behind a galaxy's hero: stars, and a soft light in its tier's colour. */
function paintSky(x: CanvasRenderingContext2D, w: number, h: number, t: number, tone: string): void {
  x.fillStyle = '#060a1e';
  x.fillRect(0, 0, w, h);
  const s = Math.max(1, Math.round(h / 140));
  const r = rng(11);
  for (let i = 0; i < 140; i++) {
    const X = r() * w;
    const Y = r() * h;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * (0.5 + r()) + i));
    px(x, i % 7 ? `rgba(185,191,230,${(0.35 * tw).toFixed(2)})` : `rgba(243,245,255,${(0.8 * tw).toFixed(2)})`, X, Y, s, s);
  }
  glow(x, w * 0.74, h * 0.5, h * 0.9, tone, 0.3);
}

/** A galaxy record's hero: a starry sky in its tier's colour and its card (or a fan of them) on the right, tilting. */
export function GalaxyHero({ art, scale, children }: { art: GalaxyArt; scale: number; children: ReactNode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const seen = useInView(ref);
  const first = sampleGalaxy(art.seeds[0] ?? '1', art.finish);
  const n = art.seeds.length;
  const size = (scale >= 3 ? 150 : 118) - (n > 1 ? 14 : 0);
  useEffect(() => {
    const cv = ref.current;
    const x = cv?.getContext?.('2d');
    if (!cv || !x) return;
    const tone = getComputedStyle(cv).getPropertyValue('--tc').trim() || '#9b86ff';
    const paint = (t: number) => {
      if (!fitCanvas(cv)) return;
      x.imageSmoothingEnabled = false;
      paintSky(x, cv.width, cv.height, reduced ? 0 : t, tone);
    };
    paint(0);
    if (reduced || !seen) return;
    return onTick(paint);
    // The tier changes the sky's light: a record of another rarity paints it again.
  }, [reduced, seen, first.tier]);
  return (
    <section className="cx-hero cx-hero-galaxy" data-tier={first.tier}>
      <canvas ref={ref} className="cx-herocv" aria-hidden="true" />
      <div className="cx-gal-hcards" aria-hidden="true">
        {art.seeds.map((s, i) => (
          <span key={`${s}-${i}`} className="cx-gal-hslot" style={{ '--i': i - (n - 1) / 2, '--n': n } as CSSProperties}>
            <GalaxyCard galaxy={sampleGalaxy(s, art.finish)} size={size} interactive columns={192} first />
          </span>
        ))}
      </div>
      <div className="cx-hero-txt">{children}</div>
    </section>
  );
}

/** An event's hero: its sector's sky (as the lobby paints it) or open space, and its scene big on the right. */
export function SceneHero({ art, children }: { art: SceneArt; children: ReactNode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const seen = useInView(ref);
  const biome: BiomeId | undefined = art.biome;
  const [loaded, setLoaded] = useState<{ biome: string; img: BiomeImages } | null>(null);
  const img = loaded && loaded.biome === biome ? loaded.img : null;
  useEffect(() => {
    if (!biome) return;
    let alive = true;
    void artOf(biome).then((i) => alive && setLoaded({ biome, img: i }));
    return () => {
      alive = false;
    };
  }, [biome]);
  useEffect(() => {
    const cv = ref.current;
    const x = cv?.getContext?.('2d');
    if (!cv || !x) return;
    const paint = (t0: number) => {
      if (!fitCanvas(cv)) return;
      const t = reduced ? STILL_T : t0;
      const w = cv.width;
      const h = cv.height;
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.imageSmoothingEnabled = false;
      const subjectX = Math.round(w * 0.73);
      if (biome && img) paintScene(x, w, h, t, img, biome, subjectX);
      else paintSky(x, w, h, t, '#6fe3ff');
      const S = Math.max(2, Math.floor(Math.min((w * 0.36) / SCENE_W, (h * 0.86) / SCENE_H)));
      glow(x, subjectX, h * 0.5, Math.min(h, 220), '#bfe3ff', 0.18);
      x.setTransform(S, 0, 0, S, Math.round(subjectX - (SCENE_W * S) / 2), Math.round(h / 2 - (SCENE_H * S) / 2));
      paintEventScene(x, art.scene, art.actor, t);
      x.setTransform(1, 0, 0, 1, 0, 0);
    };
    paint(STILL_T);
    if (reduced || !seen) return;
    return onTick(paint);
  }, [art, biome, img, reduced, seen]);
  return (
    <section className="cx-hero cx-hero-event">
      <canvas ref={ref} className="cx-herocv" aria-hidden="true" />
      <div className="cx-hero-txt">{children}</div>
    </section>
  );
}
