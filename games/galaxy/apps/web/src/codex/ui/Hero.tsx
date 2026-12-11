import type { BiomeId } from '@galaxy/sim';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type BiomeImages, SCENE_SPEC, loadBiomeArt } from '../../hangar/lobby-scene/art';
import { useReducedMotion } from '../../ui/motion';
import type { CodexArt } from '../model';
import { DOT, brailleCells } from './braille';
import { type Ctx, fit, fitCanvas, fitScale, frameAt, glow, px } from './draw';
import { paintArsenalHero, useArsenalScene } from './hero-arsenal';
import { onTick, useInView } from './ticker';

// The page's hero (1.1, C1; approved demo D0): the record's sector as the lobby paints it (its sky, its breathing light,
// its landmark and its spires, from hangar/lobby-art) with the Núcleo or the creature floating in the gap of the spires;
// a record of the Archivo, its braille transcription typing itself. The title sits over its left side.

const arts = new Map<BiomeId, Promise<BiomeImages>>();
export const artOf = (b: BiomeId) => {
  let p = arts.get(b);
  if (!p) {
    p = loadBiomeArt(b);
    arts.set(b, p);
  }
  return p;
};

const TONES = { terminal: '#45e3a6', nova: '#ff6b7a', ice: '#bfe3ff' } as const;

/** The sector behind a hero: sky and spires bottom-aligned, the subject's gap at `gapX`. */
export function paintScene(x: Ctx, w: number, h: number, t: number, img: BiomeImages, biome: BiomeId, gapX: number): void {
  x.fillStyle = '#060a1e';
  x.fillRect(0, 0, w, h);
  const s = Math.max(1, Math.ceil(w / 960));
  const sw = 960 * s;
  const sh = 360 * s;
  const ox = Math.round(Math.min(0, Math.max(w - sw, gapX - 445 * s)));
  const oy = Math.round((h - sh) * 0.7);
  const draw = (im: HTMLImageElement | undefined, alpha = 1) => {
    if (!im) return;
    x.save();
    x.globalAlpha = alpha;
    x.drawImage(im, ox, oy, sw, sh);
    x.restore();
  };
  draw(img.sky);
  draw(img.breathe, 0.55 + 0.25 * Math.sin(t * 0.6));
  const spec = SCENE_SPEC[biome];
  if (img.landmark && spec.landmark) {
    const fw = img.landmark.width / spec.landmark.frames;
    const f = Math.floor(t * spec.landmark.fps) % spec.landmark.frames;
    x.drawImage(img.landmark, f * fw, 0, fw, img.landmark.height, Math.round(ox + sw * spec.landmark.at[0] - (fw * s) / 2), Math.round(oy + sh * spec.landmark.at[1]), fw * s, img.landmark.height * s);
  }
  draw(img.front);
  // A few motes drifting with the biome's wind.
  const m = spec.motes;
  for (let i = 0; i < Math.min(40, m.count); i++) {
    const r1 = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const r2 = (Math.sin(i * 78.233) * 12543.123) % 1;
    const X = ((((Math.abs(r1) * w + t * m.wind[0] * 3 * s) % w) + w) % w);
    const Y = ((((Math.abs(r2) * h + t * m.wind[1] * 3 * s) % h) + h) % h);
    px(x, m.colors[i % m.colors.length]!, X, Y, s, s);
  }
}

/** A braille transcription typing itself, glowing on the right. */
function paintBraille(x: Ctx, w: number, h: number, t: number, glyph: string, tone: string, noise: boolean, seed: number): void {
  const d = Math.max(3, Math.round(h / 30));
  const cols = Math.max(4, Math.floor((w * 0.42) / (d * 4)));
  const cells = brailleCells(glyph);
  const upTo = Math.floor((t * 9) % (cells.length + 14));
  glow(x, w * 0.74, h * 0.5, h * 0.8, tone, 0.12);
  const X0 = Math.round(w * 0.52);
  const Y0 = Math.round(h * 0.5 - (Math.ceil(cells.length / cols) * d * 6) / 2 + d);
  let r = seed;
  cells.forEach((cell, i) => {
    const cx = X0 + (i % cols) * d * 4;
    const cy = Y0 + Math.floor(i / cols) * d * 6;
    for (const k of ['1', '2', '3', '4', '5', '6']) {
      const [dx, dy] = DOT[k]!;
      const on = cell.includes(k) && i < upTo;
      if (!on) {
        px(x, 'rgba(185,191,230,.09)', cx + dx * d * 1.5, cy + dy * d * 1.5, d, d);
        continue;
      }
      r = (r * 9301 + 49297) % 233280;
      const glitch = noise && r / 233280 < 0.16;
      px(x, glitch ? '#ff4d6d' : tone, cx + dx * d * 1.5 + (glitch ? d : 0), cy + dy * d * 1.5, d, d);
    }
  });
}

/** The hero of an open record, with `children` (its tags and title) over its left side. */
export function Hero({ art, kind, children }: { art: CodexArt; kind: 'core' | 'beast' | 'sector' | 'text' | 'chapter' | 'weapon' | 'probe'; children: ReactNode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // The Arsenal's weapons play their painted scene from the hangar (C2).
  const scene = useArsenalScene(art);
  const reduced = useReducedMotion();
  const seen = useInView(ref);
  const biome = art.biome;
  // The images of the biome they were loaded for: another biome shows nothing until its own arrive.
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
      const t = reduced ? 0 : t0;
      const w = cv.width;
      const h = cv.height;
      x.imageSmoothingEnabled = false;
      const subjectX = Math.round(w * 0.73);
      if (biome && img) paintScene(x, w, h, t, img, biome, subjectX);
      else {
        x.fillStyle = '#0b0d28';
        x.fillRect(0, 0, w, h);
      }
      if (art.kind === 'braille') {
        if (!biome) paintBraille(x, w, h, reduced ? 999 : t, art.glyph, TONES[art.tone], !!art.noise, art.seed);
        return;
      }
      if (art.kind === 'weapon' || art.kind === 'probe') {
        paintArsenalHero(x, w, h, t, art, scene);
        return;
      }
      // A sector shows its sky alone; a galaxy's cards and an event's scene have their own heroes (art-galaxias.tsx).
      if (art.kind !== 'sprite') return;
      const bob = reduced ? 0 : Math.round(Math.sin(t * 1.6) * 2);
      const sc = Math.min(fitScale(art.sprite, (w * 0.34) / 1, h * 0.62), kind === 'beast' ? 8 : 5);
      glow(x, subjectX, h * 0.5, Math.min(h, 220), '#bfe3ff', 0.22);
      fit(x, art.sprite, frameAt(art.sprite, t), subjectX, Math.round(h * 0.52) + bob * Math.max(1, Math.round(sc / 2)), 9999, 9999, sc);
    };
    paint(0);
    if (reduced || !seen) return;
    return onTick(paint);
  }, [art, biome, img, kind, reduced, seen, scene]);
  return (
    <section className={`cx-hero cx-hero-${kind}`}>
      <canvas ref={ref} className="cx-herocv" aria-hidden="true" />
      <div className="cx-hero-txt">{children}</div>
    </section>
  );
}
