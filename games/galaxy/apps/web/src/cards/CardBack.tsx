import { TRAITS } from '@galaxy/engine';
import type { PulledGalaxy, Tier } from '@galaxy/shared';
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { copy } from '../copy/es';
import { loadRender } from '../galaxy/images';
import { backLook, drawReliefWindow, hexOf, IRIS } from './back-art';
import { BLANK_RELIEF } from './braille-dots';

// The back of a galaxy card (GDD §8.1, DESIGN_SYSTEM §7): the tier's frame with an engraved rule, the galaxy's own
// braille transcription at 48 columns embossed in a recessed window, and a plate with the Galaxy Survivor seal, the name
// and the nine traits. The braille is the engine's text for that seed (the same galaxy as the front, dot for dot),
// painted as dots on a grid computed from the window (cards/braille-dots.ts): no font, so it never leaves its square.
// The text itself stays in the page, visually hidden, for screen readers and braille displays.
const traitValue = (key: string, value: string): string =>
  (copy.traitValues as Record<string, Record<string, string> | undefined>)[key]?.[value] ?? value;

const FALLBACK_TC = '#c9d0ea';

/** A colour token of the element's own style as `#rrggbb` (the colour-vision setting can change them). */
function tokenHex(el: Element, name: string, fallback: string): string {
  return hexOf(getComputedStyle(el).getPropertyValue(name)) ?? fallback;
}

/**
 * Paints the relief into `ref`'s canvas at its size in device pixels (sharp on any screen and zoom) and again whenever
 * that size changes; without the text yet, the blank sheet. `data-drawn` says which one it shows.
 */
function useRelief(ref: RefObject<HTMLCanvasElement | null>, text: string | null, tier: Tier, inverted: boolean): void {
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let painted = 0;
    const paint = (side: number) => {
      if (side <= 0 || side === painted) return;
      let ctx: CanvasRenderingContext2D | null = null;
      try {
        canvas.width = canvas.height = side;
        ctx = canvas.getContext('2d');
      } catch {
        ctx = null;
      }
      if (!ctx) return;
      painted = side;
      const tc = tokenHex(canvas, '--tc', FALLBACK_TC);
      const iris = IRIS.map((c, i) => tokenHex(canvas, `--color-iris-${i + 1}`, c));
      drawReliefWindow(ctx, 0, 0, side, text ?? BLANK_RELIEF, backLook(tier, tc, inverted, iris));
      canvas.dataset['drawn'] = text ? 'braille' : 'blank';
    };
    const fallback = () => paint(Math.round(canvas.clientWidth * (window.devicePixelRatio || 1)));
    if (typeof ResizeObserver !== 'function') {
      fallback();
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const device = entries[0]?.devicePixelContentBoxSize?.[0];
      if (device) paint(Math.round(Math.min(device.inlineSize, device.blockSize)));
      else fallback();
    });
    try {
      observer.observe(canvas, { box: 'device-pixel-content-box' });
    } catch {
      observer.observe(canvas);
    }
    return () => observer.disconnect();
  }, [ref, text, tier, inverted]);
}

/** The Galaxy Survivor mark (apps/web/public/favicon.svg): a full six-dot braille cell, three Solar dots and three Ice. */
const SEAL_DOTS: [number, number, 'solar' | 'ice'][] = [
  [5, 4, 'solar'],
  [5, 8, 'solar'],
  [11, 8, 'solar'],
  [11, 4, 'ice'],
  [5, 12, 'ice'],
  [11, 12, 'ice'],
];

function Seal() {
  return (
    <span className="cb-seal" aria-hidden="true">
      <svg viewBox="0 0 16 16">
        {SEAL_DOTS.map(([x, y]) => (
          <circle key={`s${x}${y}`} className="cb-seal-shade" cx={x + 0.35} cy={y + 0.45} r={1.55} />
        ))}
        {SEAL_DOTS.map(([x, y, tone]) => (
          <circle key={`d${x}${y}`} className={`cb-seal-${tone}`} cx={x} cy={y} r={1.45} />
        ))}
        {SEAL_DOTS.map(([x, y]) => (
          <circle key={`l${x}${y}`} className="cb-seal-light" cx={x - 0.45} cy={y - 0.5} r={0.55} />
        ))}
      </svg>
    </span>
  );
}

export function CardBack({ galaxy, size = 300 }: { galaxy: PulledGalaxy; size?: number }) {
  const [braille, setBraille] = useState<{ seed: string; text: string; inverted: boolean } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadRender(BigInt(galaxy.seed), 48, controller.signal).then(
      (render) => setBraille({ seed: galaxy.seed, text: render.text, inverted: render.palette.inverted }),
      () => {},
    );
    return () => controller.abort();
  }, [galaxy.seed]);

  const ready = braille?.seed === galaxy.seed ? braille : null;
  const inverted = ready?.inverted ?? false;
  useRelief(canvas, ready?.text ?? null, galaxy.tier, inverted);
  const traits = TRAITS.drawOrder.filter((k) => galaxy.traits[k] !== undefined);
  return (
    <article
      className="gcard gcard-back"
      data-tier={galaxy.tier}
      data-paper={inverted ? 'light' : 'dark'}
      aria-label={copy.card.back(galaxy.name)}
      style={{ '--w': `${size}px` } as CSSProperties}
    >
      <div className="gcard-face">
        <i className="cb-rule" aria-hidden="true" />
        <figure className="gcard-relief">
          <canvas ref={canvas} aria-hidden="true" />
          <figcaption className="sr-only">{copy.card.braille(galaxy.name)}</figcaption>
          <pre className="relief">{ready?.text ?? ''}</pre>
        </figure>
        <div className="cb-plate">
          <div className="cb-head">
            <Seal />
            <p className="gcard-back-name">
              <b title={galaxy.name}>{galaxy.name}</b>
              <span className="cb-sub">
                <span className="cb-desig">{galaxy.designation}</span>
                <span className="cb-tier">
                  <i aria-hidden="true" />
                  {copy.tiers[galaxy.tier]}
                </span>
              </span>
            </p>
          </div>
          <dl className="gcard-traits">
            {traits.map((k) => (
              <div key={k}>
                <dt>{copy.traitNames[k]}</dt>
                <dd title={traitValue(k, galaxy.traits[k]!)}>{traitValue(k, galaxy.traits[k]!)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </article>
  );
}
