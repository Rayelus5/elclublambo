import { type CSSProperties, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { spriteDataUrl, spriteDef, spriteSilhouetteUrl } from '../../arena/sprites';
import { biomeLayerUrl } from '../../hangar/lobby-scene/art';
import { Icon } from '../../ui/Icon';
import { useReducedMotion } from '../../ui/motion';
import type { CodexArt } from '../model';
import { GalaxyCards, SceneCanvas } from './art-galaxias';
import { DOT, brailleCells, noiseCells } from './braille';
import { fitScale, frameAt } from './draw';
import { probeScale } from './probe-scale';
import { onTick, useInView } from './ticker';

// A record's art on its card, its row and its related tile (1.1, C1; approved demo D0): its sprite animated at a whole
// scale (only while on screen), its sector's sky and spires, or its braille transcription. Locked, the same shape as a
// dark silhouette with an outline (spriteSilhouetteUrl), or braille cells that spell nothing: never its colours, its
// name or its numbers.

/** The art box in art pixels (64×44); a card shows it at `scale` CSS pixels per art pixel. */
export const ART_W = 64;
export const ART_H = 44;

const WIDE = '(min-width: 1600px)';
function subscribeWide(on: () => void): () => void {
  const m = typeof matchMedia === 'function' ? matchMedia(WIDE) : null;
  m?.addEventListener?.('change', on);
  return () => m?.removeEventListener?.('change', on);
}
/** The cards' art scale: 3 from 1600 px wide, 2 below (the demo's sizes). */
export function useArtScale(): number {
  return useSyncExternalStore(subscribeWide, () => (typeof matchMedia === 'function' && matchMedia(WIDE).matches ? 3 : 2), () => 2);
}

/** A sprite that plays its frames while on screen, at `scale`. */
function LiveSprite({ id, scale, className }: { id: string; scale: number; className?: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const reduced = useReducedMotion();
  const seen = useInView(ref);
  const moving = (spriteDef(id)?.frames.length ?? 1) > 1;
  useEffect(() => {
    const img = ref.current;
    if (!img || reduced || !seen || !moving) return;
    let last = 0;
    return onTick((t) => {
      const f = frameAt(id, t);
      if (f === last) return;
      last = f;
      img.src = spriteDataUrl(id, scale, f);
    });
  }, [id, scale, reduced, seen, moving]);
  return <img ref={ref} className={className} alt="" draggable={false} src={spriteDataUrl(id, scale, 0)} />;
}

function Braille({ art, locked }: { art: Extract<CodexArt, { kind: 'braille' }>; locked: boolean }) {
  const cells = locked ? noiseCells(art.seed, 21) : brailleCells(art.glyph).slice(0, 28);
  const dots: { x: number; y: number; on: boolean }[] = [];
  cells.forEach((cell, i) => {
    const cx = 5 + (i % 7) * 8;
    const cy = 6 + Math.floor(i / 7) * 12;
    for (const k of ['1', '2', '3', '4', '5', '6']) {
      const [dx, dy] = DOT[k]!;
      dots.push({ x: cx + dx * 3, y: cy + dy * 3, on: cell.includes(k) });
    }
  });
  return (
    <svg className={`cx-braille cx-tone-${art.tone}`} viewBox={`0 0 ${ART_W} ${ART_H}`} shapeRendering="crispEdges" aria-hidden="true">
      {dots.map((d) => (
        <rect key={`${d.x}-${d.y}`} x={d.x} y={d.y} width={2} height={2} className={d.on ? 'on' : 'off'} />
      ))}
    </svg>
  );
}

function SectorBack({ biome }: { biome: Extract<CodexArt, { kind: 'sector' }>['biome'] }) {
  const [urls, setUrls] = useState<{ sky?: string; front?: string }>({});
  useEffect(() => {
    let alive = true;
    void Promise.all([biomeLayerUrl(biome, 'sky'), biomeLayerUrl(biome, 'front')]).then(([sky, front]) => {
      if (alive) setUrls({ ...(sky ? { sky } : {}), ...(front ? { front } : {}) });
    });
    return () => {
      alive = false;
    };
  }, [biome]);
  return (
    <>
      {urls.sky ? <img className="cx-art-sky" alt="" draggable={false} src={urls.sky} /> : null}
      {urls.front ? <img className="cx-art-front" alt="" draggable={false} src={urls.front} /> : null}
    </>
  );
}

/** A record's art in a box of 64×44 art pixels at `scale`; `locked` draws its silhouette. */
export function Art({ art, locked, scale, tone, className = '' }: { art: CodexArt; locked: boolean; scale: number; tone: string; className?: string }) {
  const box = { '--cx-art-w': `${ART_W * scale}px`, '--cx-art-h': `${ART_H * scale}px`, '--tone': tone } as CSSProperties;
  let inner = null;
  if (art.kind === 'braille') inner = <Braille art={art} locked={locked} />;
  else if (art.kind === 'galaxy') inner = <GalaxyCards art={art} locked={locked} h={ART_H * scale} />;
  else if (art.kind === 'scene') inner = <SceneCanvas art={art} locked={locked} scale={scale} />;
  else {
    const big = art.kind === 'sector' ? false : (spriteDef(art.sprite)?.h ?? 0) > 30;
    const sprite = art.sprite;
    // A weapon's 12 px icon stays at ×2 of the box (C2): bigger, its pixels would read as blocks. Every probe and skin
    // shares one scale (1.2, P1), or the smallest drawings would come out twice as big as the rest.
    const k =
      art.kind === 'sector' ? fitScale(sprite, 30, 26) : art.kind === 'weapon' ? fitScale(sprite, 28, 24) : art.kind === 'probe' ? probeScale(56, 36) : fitScale(sprite, 56, big ? 42 : 36);
    const s = k * scale;
    inner = locked ? (
      <img className="cx-art-sprite" alt="" draggable={false} src={spriteSilhouetteUrl(sprite, s)} />
    ) : (
      <>
        {art.kind === 'sector' ? <SectorBack biome={art.biome} /> : null}
        <LiveSprite id={sprite} scale={s} className={`cx-art-sprite${art.kind === 'sector' ? ' cx-art-core' : ''}`} />
      </>
    );
  }
  return (
    <span className={`cx-art ${className}${locked ? ' cx-locked' : ''}`} style={box}>
      {inner}
      {locked ? <Icon name="lock" className="ico cx-lock" /> : null}
    </span>
  );
}
