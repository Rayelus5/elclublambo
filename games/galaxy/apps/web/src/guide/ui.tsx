import { createContext, type ReactNode, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router';
import { PALETTES } from '../a11y/color-vision';
import { useArtScale } from '../codex/ui/Art';
import type { Ctx } from '../codex/ui/draw';
import { onTick, useInView } from '../codex/ui/ticker';
import { copy, fmt } from '../copy/es';
import { PerkinsPortrait } from '../perkins/Portrait';
import { usePrefs } from '../settings/prefs';
import { Icon, type IconName } from '../ui/Icon';
import { useReducedMotion } from '../ui/motion';
import { resourceIcon } from '../ui/resources';
import type { CodexLink } from './model';
import { ART_H, ART_W } from './paint/art';
import type { PaintEnv } from './paint/core';
import { GuideText, isNewLine } from './text';

// The Guide's building blocks (beta 1.2, G1; approved demo «Guía»): its canvases on the shared clock (still with
// reduced motion, idle off screen), its blocks, the essentials, PERKINS's tip and the Códice links. Classes are gd-*.

const t = copy.guide;

/** What a painter draws into: the canvas's own size in CSS pixels and the art-pixel size `s`. */
export type Paint = (x: Ctx, w: number, h: number, s: number, env: PaintEnv) => void;

/** A canvas repainted on the shared clock while on screen. `unit`: CSS pixels per art pixel step (its height ÷ unit). */
export function GuideCanvas({ paint, className, unit = 110, min = 1, label }: { paint: Paint; className: string; unit?: number; min?: number; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const seen = useInView(ref);
  const mode = usePrefs((p) => p.colorVision);
  const draw = useRef(paint);
  // A still canvas (reduced motion, off screen) repaints when what it draws changes (a switch, a chosen sector).
  const redraw = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    draw.current = paint;
    redraw.current?.();
  });
  useEffect(() => {
    const cv = ref.current;
    let x: CanvasRenderingContext2D | null = null;
    try {
      x = cv?.getContext?.('2d') ?? null;
    } catch {
      x = null;
    }
    if (!cv || !x) return;
    const ctx = x;
    const pal = PALETTES[mode];
    // Each canvas keeps its own clock, from its first frame on screen: an intro plays when it shows.
    let last = 0;
    let origin: number | null = null;
    const frame = (t0: number) => {
      last = t0;
      if (origin === null && t0 > 0) origin = t0;
      const t = origin === null ? 0 : t0 - origin;
      const w = Math.round(cv.clientWidth);
      const h = Math.round(cv.clientHeight);
      if (!w || !h) return;
      if (cv.width !== w) cv.width = w;
      if (cv.height !== h) cv.height = h;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, w, h);
      draw.current(ctx, w, h, Math.max(min, Math.round(h / unit)), { t: reduced ? 0 : t, reduced, pal });
    };
    frame(0);
    redraw.current = () => frame(last);
    const stop = reduced || !seen ? undefined : onTick(frame);
    return () => {
      redraw.current = null;
      stop?.();
    };
  }, [reduced, seen, mode, unit, min]);
  return <canvas ref={ref} className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

/**
 * A 64×44 picture painted at whole pixels on its tone's glow: at the art scale, one step smaller when `small`, or at
 * `scale` when given.
 */
export function GuideArt({ paint, tone, small = false, scale: fixed, className = '' }: { paint: (x: Ctx, env: PaintEnv) => void; tone: string; small?: boolean; scale?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const art = useArtScale();
  const scale = fixed ?? (small ? Math.max(1, art - 1) : art);
  const reduced = useReducedMotion();
  const seen = useInView(ref);
  const mode = usePrefs((p) => p.colorVision);
  const draw = useRef(paint);
  useLayoutEffect(() => {
    draw.current = paint;
  });
  useEffect(() => {
    const cv = ref.current;
    let x: CanvasRenderingContext2D | null = null;
    try {
      x = cv?.getContext?.('2d') ?? null;
    } catch {
      x = null;
    }
    if (!cv || !x || typeof document === 'undefined') return;
    const out = x;
    const scratch = document.createElement('canvas');
    scratch.width = ART_W;
    scratch.height = ART_H;
    const sx = scratch.getContext('2d');
    if (!sx) return;
    const pal = PALETTES[mode];
    let last = -1;
    const frame = (t0: number) => {
      const key = reduced ? 0 : Math.floor(t0 * 12);
      if (key === last) return;
      last = key;
      sx.clearRect(0, 0, ART_W, ART_H);
      sx.imageSmoothingEnabled = false;
      draw.current(sx, { t: reduced ? 0 : t0, reduced, pal });
      out.imageSmoothingEnabled = false;
      out.clearRect(0, 0, cv.width, cv.height);
      out.drawImage(scratch, 0, 0, cv.width, cv.height);
    };
    frame(0);
    if (reduced || !seen) return;
    return onTick(frame);
  }, [reduced, seen, mode, scale]);
  return (
    <span className={`gd-art${small ? ' gd-art-s' : ''} ${className}`} style={{ ['--tone' as string]: tone }}>
      <canvas ref={ref} width={ART_W * scale} height={ART_H * scale} aria-hidden="true" />
    </span>
  );
}

/** A resource chip with its amount, as the wallet draws it. */
export function Res({ kind, n }: { kind: 'coins' | 'dust' | 'signal' | 'material' | 'components'; n: number | null }) {
  const amount = n === null ? null : Math.floor(n);
  return (
    <span className={`res ${kind}`} title={copy.perkins.res[kind](amount)}>
      <Icon name={resourceIcon(kind)} />
      {amount === null ? null : <b>{fmt(amount)}</b>}
    </span>
  );
}

/** A tag: plain, or the version's «Novedad». */
export function Tag({ children, isNew = false }: { children: ReactNode; isNew?: boolean }) {
  return <span className={`gd-tag${isNew ? ' gd-isnew' : ''}`}>{children}</span>;
}

/** A titled block of a page; `id` makes it a deep-link target. */
export function Block({ title, icon, children, id, isNew, version, className = '' }: { title: string; icon: IconName; children: ReactNode; id?: string; isNew?: boolean; version?: string; className?: string }) {
  return (
    <section className={`gd-block ${className}`} id={id} aria-labelledby={id ? `${id}-t` : undefined}>
      <h3>
        <Icon name={icon} />
        <span id={id ? `${id}-t` : undefined}>{title}</span>
        {isNew && version ? <Tag isNew>{t.newIn(version)}</Tag> : null}
      </h3>
      {children}
    </section>
  );
}

/** «Lo esencial»: three numbered lines; one new in this version is marked. */
export function Essentials({ lines, version }: { lines: readonly string[]; version?: string }) {
  return (
    <section className="gd-ess" aria-labelledby="gd-ess-t">
      <h3 className="gd-esst" id="gd-ess-t">
        <Icon name="star" />
        <span>{t.essentials}</span>
      </h3>
      <ol>
        {lines.map((line, i) => (
          <li key={i} className={isNewLine(line) ? 'gd-essnew' : undefined}>
            <em>{i + 1}</em>
            <p>
              <GuideText text={line} />
            </p>
            {isNewLine(line) && version ? <Tag isNew>{t.newIn(version)}</Tag> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The line that says what the dashed chips are. */
export function LiveNote() {
  return (
    <p className="gd-livenote">
      <span className="gd-v" title={t.liveTitle}>
        {t.liveSample}
      </span>
      <span>{t.liveNote}</span>
    </p>
  );
}

/** PERKINS's tip, with his face. */
export function PerkinsTip({ text }: { text: string }) {
  return (
    <figure className="lip gd-pk">
      <PerkinsPortrait mood="happy" className="gd-pkface" />
      <blockquote>
        <GuideText text={text} />
      </blockquote>
      <figcaption>{t.perkins}</figcaption>
    </figure>
  );
}

/**
 * The pause's reader (G2): there a Guide address opens in the reader itself (the run's route never changes), and a link
 * to the rest of the game is left out. Null on the Guide's own page.
 */
export const ReaderNav = createContext<((href: string) => void) | null>(null);

/** A link of the Guide: a route on its page; in the pause's reader, a Guide address opens there and any other is left out. */
export function GuideLink({ to, className, children }: { to: string; className: string; children: ReactNode }) {
  const nav = useContext(ReaderNav);
  if (!nav)
    return (
      <Link className={className} to={to}>
        {children}
      </Link>
    );
  if (to !== '/guia' && !to.startsWith('/guia/')) return null;
  return (
    <button type="button" className={className} onClick={() => nav(to)}>
      {children}
    </button>
  );
}

/** «Ver en el Códice»: rows that open its pages. */
export function CodexLinks({ links }: { links: CodexLink[] }) {
  return (
    <ul className="gd-where">
      {links.map((l) => (
        <li key={l.to + l.name}>
          <GuideLink className="gd-link" to={l.to}>
            <b>{l.name}</b>
            <span>{l.where}</span>
            <Icon name="next" />
          </GuideLink>
        </li>
      ))}
    </ul>
  );
}

/** A two-way switch (pressed buttons). */
export function Seg<T extends string>({ label, value, options, onChange, className = '' }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of toggle buttons, as the Códice's.
    <div className={`gd-seg ${className}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.name}
        </button>
      ))}
    </div>
  );
}
