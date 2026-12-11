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
import type { CodexLink, GuideSection } from './model';
import { ART_H, ART_W } from './paint/art';
import type { PaintEnv } from './paint/core';
import { GuideText } from './text';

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

/** A small mark of real state («Tuya», «Se mueve»). */
export function Tag({ children }: { children: ReactNode }) {
  return <span className="gd-tag">{children}</span>;
}

/** A titled block of a page; `id` makes it a deep-link target. */
export function Block({ title, icon, children, id, className = '' }: { title: string; icon?: IconName; children: ReactNode; id?: string; className?: string }) {
  return (
    <section className={`gd-block ${className}`} id={id} aria-labelledby={id ? `${id}-t` : undefined}>
      <h3>
        {icon ? <Icon name={icon} /> : null}
        <span id={id ? `${id}-t` : undefined}>{title}</span>
      </h3>
      {children}
    </section>
  );
}

/**
 * A folded section of «Detalles»: its heading is the button that opens it (named by the title alone), and what it
 * folds stays on the page, hidden, so its address and the search still find it.
 */
/** «Detalles»: the folded sections, each opened by its title. `open` says which are open, `onToggle` flips one. */
export function Details({ sections, open, onToggle }: { sections: readonly GuideSection[]; open: (s: GuideSection) => boolean; onToggle: (s: GuideSection) => void }) {
  if (!sections.length) return null;
  return (
    <section className="gd-details" aria-labelledby="gd-details-t">
      <h3 className="gd-detailst" id="gd-details-t">
        {t.details}
      </h3>
      {sections.map((s) => (
        <Fold key={s.slug} id={`gd-${s.slug}`} title={s.title} open={open(s)} onToggle={() => onToggle(s)}>
          {s.render()}
        </Fold>
      ))}
    </section>
  );
}

export function Fold({ id, title, open, onToggle, children }: { id: string; title: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className={`gd-block gd-fold${open ? ' is-open' : ''}`} id={id} aria-labelledby={`${id}-t`}>
      <h3>
        <button type="button" id={`${id}-t`} className="gd-foldb" aria-expanded={open} aria-controls={`${id}-p`} onClick={onToggle}>
          <span>{title}</span>
          <Icon name={open ? 'up' : 'down'} className="ico gd-chev" />
        </button>
      </h3>
      <div className="gd-foldp" id={`${id}-p`} hidden={!open}>
        {children}
      </div>
    </section>
  );
}

/** «Lo esencial»: three short lines. */
export function Essentials({ lines }: { lines: readonly string[] }) {
  return (
    <section className="gd-ess" aria-labelledby="gd-ess-t">
      <h3 className="gd-esst" id="gd-ess-t">
        {t.essentials}
      </h3>
      <ul>
        {lines.map((line, i) => (
          <li key={i}>
            <GuideText text={line} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The chapter's foot: the numbers come from the game. */
export function LiveFoot() {
  return <p className="gd-livefoot">{t.liveFoot}</p>;
}

/** PERKINS's tip, with his face. */
export function PerkinsTip({ text }: { text: string }) {
  return (
    <figure className="gd-pk">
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
export function GuideLink({ to, className, title, children }: { to: string; className: string; title?: string; children: ReactNode }) {
  const nav = useContext(ReaderNav);
  if (!nav)
    return (
      <Link className={className} to={to} title={title}>
        {children}
      </Link>
    );
  if (to !== '/guia' && !to.startsWith('/guia/')) return null;
  return (
    <button type="button" className={className} title={title} onClick={() => nav(to)}>
      {children}
    </button>
  );
}

/** «En el Códice»: a quiet row of links to its pages (each named by the page; where it is, in its title). */
export function CodexLinks({ links }: { links: CodexLink[] }) {
  return (
    <nav className="gd-codexrow" aria-label={t.codex}>
      <span aria-hidden="true">{t.codex}</span>
      <ul>
        {links.map((l) => (
          <li key={l.to + l.name}>
            <GuideLink className="gd-codexl" to={l.to} title={l.where}>
              {l.name}
            </GuideLink>
          </li>
        ))}
      </ul>
    </nav>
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
