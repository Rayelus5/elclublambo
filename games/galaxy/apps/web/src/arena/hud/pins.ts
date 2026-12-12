import type { CoopMark } from '@galaxy/shared';
import type { EventKind, Sim } from '@galaxy/sim';
import type { ColorVisionMode } from '../../a11y/color-vision';
import { copy } from '../../copy/es';
import type { IconName } from '../../ui/Icon';
import { eventName } from '../event-names';
import type { StageView } from '../stage/camera';
import { createInsetsGlide, type Insets, pinLayout, type PinTarget } from '../stage/edge';
import { teamTint } from '../stage/palette';

// The world cards (plan del lote 1.1, PR2; DESIGN_SYSTEM §8 quinquies): the beacon, the satellite, the in-run events and
// the group's quick marks. Before, they were React state placed ten times a second while PixiJS drew sixty, so they
// jerked as the camera moved and never knew of its shake. Now the cards stay in the DOM (crisp text, screen readers,
// rich glyphs) but split their work:
// - **what they say** (`pinCards`) is React, redrawn with the HUD ten times a second;
// - **where they sit** (`createWorldPins`) is written every frame, right after the stage draws, from the stage's own
//   view of the world (`stage.view()`: zoom, shake and the zoom's glide), straight to the CSSOM (`translate`, `--pin-a`,
//   `--pin-s`, `data-edge`), never reading the layout: the cards' sizes come from a ResizeObserver. At 2560 and up the
//   cards are drawn a quarter bigger (beta 1.2: the layer's `--pin-k`, app.css, read when React draws them): each is
//   placed by the size it shows.
// Every target has a key both halves share. A new kind of target is one more entry in `pinPoints` and in `pinCards`,
// its words in es.ts and its tone in app.css: the Núcleo's fall point (beta 1.2) is one, so a Núcleo that falls off
// screen is found like everything else.

/** A quick mark of the group (multiplayer plan, phase 6c), where it was placed. */
export interface PinMark {
  id: number;
  slot: number;
  kind: CoopMark;
  x: number;
  y: number;
}

/** A target in the world, at the point the stage draws it this frame (world units). */
export interface PinPoint {
  key: string;
  x: number;
  y: number;
}

/** What a target's card shows: its glyph, its name and a line under it; over it, a bar or a pin while it is on screen. */
export interface PinCard {
  key: string;
  /** Its colour and glyph (`k-<tone>` in app.css). */
  tone: 'beacon' | 'satellite' | 'fall' | EventKind | 'mark';
  glyph: { sprite: string } | { icon: IconName };
  name: string;
  /** What to do, how far it is and how long it has left. */
  line: string;
  /** The whole card for screen readers. */
  label: string;
  /**
   * On screen: a card over it with a bar (the beacon's hold, a wreck being looted; its bottom `lift` world units above
   * the target), or a pin on the spot (a mark). Without one, nothing: the stage draws the target.
   */
  here?: { kind: 'bar'; title: string; progress: number; text: string; lift: number } | { kind: 'pin'; who: string; mark: CoopMark };
  /** A teammate's colour (marks), `#rrggbb`. */
  tint?: string;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const P = copy.arena.pins;
const E = copy.arena.events;
const M = copy.coop.marks;

/** The beacon's card sits this far over it (world units); a wreck's, over its ship. */
const BEACON_LIFT = 20;
const WRECK_LIFT = 16;

function nearestSatellite(sim: Sim, focus: { x: number; y: number }): Sim['world']['satellites'][number] | null {
  let best: Sim['world']['satellites'][number] | null = null;
  let bestD = Infinity;
  for (const s of sim.world.satellites) {
    const d = (s.x - focus.x) ** 2 + (s.y - focus.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

/** An event's key: one per event of the run (its layer and its place in the layer's plan). */
const eventKey = (ev: { layer: number; seq: number }) => `ev:${ev.layer}:${ev.seq}`;

/** A bounty hunter's enemy while it lives (else the event is about to end). */
function bountyEnemy(sim: Sim, ev: Sim['world']['active'][number]): number {
  const e = ev.enemy;
  return e >= 0 && sim.enemies.alive[e] && sim.enemies.gen[e] === ev.enemyGen ? e : -1;
}

/**
 * Every target at the point the stage draws it this frame: interpolated with the frame's `alpha` between the last two
 * ticks exactly as the stage does (and rounded the same way), so a card on screen sits on its drawing to the pixel.
 * The satellite is the one nearest to where the camera looks (`focus`).
 */
export function pinPoints(sim: Sim, alpha: number, focus: { x: number; y: number }, marks: readonly PinMark[]): PinPoint[] {
  const out: PinPoint[] = [];
  const b = sim.beacon;
  // stage/beacon.ts draws it at its floored point.
  if (b) out.push({ key: 'beacon', x: Math.floor(b.x), y: Math.floor(b.y) });
  // stage/core-fall.ts draws the falling Núcleo at its rounded point (and trembles round it).
  const f = sim.fall;
  if (f) out.push({ key: 'fall', x: Math.round(f.x), y: Math.round(f.y) });
  const sat = nearestSatellite(sim, focus);
  if (sat) out.push({ key: 'satellite', x: Math.round(lerp(sat.px, sat.x, alpha)), y: Math.round(lerp(sat.py, sat.y, alpha)) });
  const en = sim.enemies;
  for (const ev of sim.world.active) {
    if (ev.kind === 'bounty') {
      const e = bountyEnemy(sim, ev);
      if (e < 0) continue;
      out.push({ key: eventKey(ev), x: Math.round(lerp(en.px[e]!, en.x[e]!, alpha)), y: Math.round(lerp(en.py[e]!, en.y[e]!, alpha)) });
    } else out.push({ key: eventKey(ev), x: Math.round(ev.x), y: Math.round(ev.y) });
  }
  for (const m of marks) out.push({ key: `mark:${m.id}`, x: Math.round(m.x), y: Math.round(m.y) });
  return out;
}

/** What the cards say now (read with the HUD, ten times a second). */
export interface PinCardsInput {
  sim: Sim;
  /** Where the camera looks: distances are measured from here, and the satellite is the one nearest to it. */
  focus: { x: number; y: number };
  /** Co-op: the quick marks shown now, each player's name by slot, my own slot and the colour-blind palette. */
  marks?: readonly PinMark[];
  players?: readonly { username: string }[];
  me?: number;
  colorVision?: ColorVisionMode;
}

const MARK_ICON: Record<CoopMark, IconName | null> = { here: 'compass', help: 'megaphone', beacon: null, danger: 'alert' };
const HAZARD_ICON: Partial<Record<EventKind, IconName>> = { meteors: 'comet', storm: 'alert', ambush: 'target', well: 'radar' };
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** The cards of every target, in the order of `pinPoints`. */
export function pinCards({ sim, focus, marks = [], players = [], me = 0, colorVision = 'none' }: PinCardsInput): PinCard[] {
  const out: PinCard[] = [];
  const dist = (x: number, y: number) => copy.arena.beaconDistance(Math.round(Math.hypot(x - focus.x, y - focus.y)));
  const card = (c: Omit<PinCard, 'label'>): PinCard => ({ ...c, label: `${c.name}: ${c.line}` });
  const b = sim.beacon;
  if (b) {
    const progress = Math.min(1, b.hold / Math.max(1, b.holdNeeded));
    const pct = Math.round(progress * 100);
    const holding = b.hold > 0 && b.hold < b.holdNeeded;
    const left = Math.ceil(b.t / 60);
    out.push(
      card({
        key: 'beacon',
        tone: 'beacon',
        glyph: { sprite: 'beacon' },
        name: P.beacon,
        line: holding ? `${copy.arena.extracting} · ${pct} %` : [P.act.beacon, dist(b.x, b.y), E.left(left)].join(' · '),
        here: { kind: 'bar', title: holding ? P.stayInside : copy.arena.reachBeacon, progress, text: holding ? `${pct} %` : copy.arena.beaconLeft(left), lift: BEACON_LIFT },
      }),
    );
  }
  const f = sim.fall;
  if (f) {
    // Where it bursts with its loot, and how long until it does.
    const left = Math.max(0, Math.ceil((f.start + f.total - sim.tick) / 60));
    out.push(card({ key: 'fall', tone: 'fall', glyph: { icon: 'star' }, name: copy.arena.fall.title, line: [P.act.fall, dist(f.x, f.y), E.left(left)].join(' · ') }));
  }
  const sat = nearestSatellite(sim, focus);
  if (sat) {
    const left = Math.ceil((sat.until - sim.tick) / 60);
    out.push(card({ key: 'satellite', tone: 'satellite', glyph: { sprite: 'satellite' }, name: E.satellite.name, line: [P.act.satellite, dist(sat.x, sat.y), left > 0 ? E.left(left) : null].filter(Boolean).join(' · ') }));
  }
  const T = sim.content.events;
  for (const ev of sim.world.active) {
    let x = ev.x;
    let y = ev.y;
    if (ev.kind === 'bounty') {
      const e = bountyEnemy(sim, ev);
      if (e < 0) continue;
      x = sim.enemies.x[e]!;
      y = sim.enemies.y[e]!;
    }
    const name = eventName(ev.kind, sim.sector.id, sim.content);
    const progress = ev.kind === 'wreck' ? Math.min(1, ev.progress / Math.max(1, T.wreck.hold * 60)) : 0;
    const looting = ev.kind === 'wreck' && progress > 0 ? E.looting(Math.round(progress * 100)) : null;
    const wreck = `event-wreck-${sim.sector.id}`;
    const glyph: PinCard['glyph'] =
      ev.kind === 'wreck' ? { sprite: WRECKS.has(wreck) ? wreck : 'event-wreck-outer-nebula' } : ev.kind === 'capsule' || ev.kind === 'bounty' ? { sprite: `event-${ev.kind}` } : { icon: HAZARD_ICON[ev.kind] ?? 'alert' };
    out.push(
      card({
        key: eventKey(ev),
        tone: ev.kind,
        glyph,
        name,
        line: looting ?? [P.act[ev.kind], dist(x, y), ev.kind !== 'wreck' ? E.left(Math.ceil(ev.t / 60)) : null].filter(Boolean).join(' · '),
        ...(looting ? { here: { kind: 'bar' as const, title: name, progress, text: looting, lift: WRECK_LIFT } } : {}),
      }),
    );
  }
  for (const m of marks) {
    const who = m.slot === me ? copy.coop.arena.you : (players[m.slot]?.username ?? '');
    const kind = M.kinds[m.kind];
    const icon = MARK_ICON[m.kind];
    out.push({
      key: `mark:${m.id}`,
      tone: 'mark',
      glyph: icon ? { icon } : { sprite: 'beacon' },
      name: kind,
      line: [who, dist(m.x, m.y)].filter(Boolean).join(' · '),
      label: M.label(who, kind),
      here: { kind: 'pin', who, mark: m.kind },
      tint: hex(teamTint(m.slot, colorVision)),
    });
  }
  return out;
}

/** The sectors with a wreck of their own (stage.ts draws the outer nebula's elsewhere). */
const WRECKS = new Set(['event-wreck-outer-nebula', 'event-wreck-frost-rings', 'event-wreck-hollow-reef', 'event-wreck-broken-forge', 'event-wreck-signal-rift']);

/** The per-frame half of the world cards: it places the elements React drew. */
export interface WorldPins {
  /** The layer React draws the cards in (null when it goes). */
  attach(host: HTMLElement | null): void;
  /** After React drew the cards again: their elements, anew. */
  refresh(): void;
  /** The quick marks shown now (co-op). */
  setMarks(marks: readonly PinMark[]): void;
  /** The bands of the screen the HUD covers: the cards at the edge keep out of them. */
  setInsets(insets: Insets): void;
  /** Every frame, right after the stage drew it, with the same `alpha`. */
  frame(sim: Sim, alpha: number, view: Readonly<StageView> | null): void;
  destroy(): void;
}

interface Entry {
  root: HTMLElement;
  card: HTMLElement | null;
  arrow: HTMLElement | null;
  here: HTMLElement | null;
}

/** Sizes until the ResizeObserver has measured (and in tests, where there is none). */
const CARD = { w: 180, h: 46 };
const HERE = { w: 160, h: 58 };
/** Half the arrow's box (28 px, before its scale). */
const ARROW_HALF = 14;
/** How close to the screen's side a card over its target may go. */
const KEEP = 8;

/** The writer behind the world cards (see the header). */
export function createWorldPins(): WorldPins {
  let host: HTMLElement | null = null;
  let entries = new Map<string, Entry>();
  let marks: readonly PinMark[] = [];
  // The HUD's bands: a panel coming or going (PERKINS's card above all) moves the cards there smoothly.
  const insets = createInsetsGlide();
  const wasEdge = new Map<string, boolean>();
  const sizes = new WeakMap<Element, { w: number; h: number }>();
  /** How much bigger the layer draws its cards than their boxes (--pin-k): the ResizeObserver sees the boxes. */
  let k = 1;
  const observed = new Set<Element>();
  const written = new WeakMap<HTMLElement, Map<string, string>>();
  const ro =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver((list) => {
          for (const e of list) {
            const box = e.borderBoxSize?.[0];
            sizes.set(e.target, box ? { w: box.inlineSize, h: box.blockSize } : { w: (e.target as HTMLElement).offsetWidth, h: (e.target as HTMLElement).offsetHeight });
          }
        })
      : null;

  /** Writes a style property only when it changes (no needless style work). */
  function put(el: HTMLElement | null, prop: string, value: string): void {
    if (!el) return;
    let w = written.get(el);
    if (!w) {
      w = new Map();
      written.set(el, w);
    }
    if (w.get(prop) === value) return;
    w.set(prop, value);
    el.style.setProperty(prop, value);
  }

  function show(e: Entry, edge: '1' | '0' | 'off'): void {
    if (e.root.dataset.edge !== edge) e.root.dataset.edge = edge;
  }

  function observe(el: HTMLElement | null, keep: Set<Element>): void {
    if (!el) return;
    keep.add(el);
    if (!observed.has(el)) {
      observed.add(el);
      ro?.observe(el);
    }
  }

  return {
    attach(el) {
      host = el;
      if (!el) {
        entries = new Map();
        ro?.disconnect();
        observed.clear();
        return;
      }
      this.refresh();
    },
    refresh() {
      if (!host) return;
      k = Number.parseFloat(getComputedStyle(host).getPropertyValue('--pin-k')) || 1;
      const next = new Map<string, Entry>();
      const keep = new Set<Element>();
      for (const root of host.querySelectorAll<HTMLElement>('[data-pin]')) {
        const e: Entry = { root, card: root.querySelector('.edge-card'), arrow: root.querySelector('.edge-arrow'), here: root.querySelector('.pin-here, .pin-mark') };
        observe(e.card, keep);
        observe(e.here, keep);
        next.set(root.dataset.pin!, e);
      }
      for (const el of observed) {
        if (keep.has(el)) continue;
        ro?.unobserve(el);
        observed.delete(el);
      }
      entries = next;
      for (const key of wasEdge.keys()) if (!next.has(key)) wasEdge.delete(key);
    },
    setMarks(m) {
      marks = m;
    },
    setInsets(i) {
      insets.set(i);
    },
    frame(sim, alpha, view) {
      if (!host || entries.size === 0) return;
      // No view yet, or my probe's death leaning the camera in (a card would sit off its target): none shown.
      if (!view || view.lens) {
        for (const e of entries.values()) show(e, 'off');
        return;
      }
      const focus = { x: view.camX, y: view.camY };
      const targets: PinTarget[] = [];
      for (const pt of pinPoints(sim, alpha, focus, marks)) {
        const e = entries.get(pt.key);
        if (!e) continue;
        const size = (e.card && sizes.get(e.card)) || CARD;
        targets.push({ key: pt.key, sx: view.posX + pt.x * view.zoom, sy: view.posY + pt.y * view.zoom, dist: Math.hypot(pt.x - focus.x, pt.y - focus.y), w: size.w * k, h: size.h * k });
      }
      const places = pinLayout({ width: view.w, height: view.h, bars: view.bars }, targets, wasEdge, insets.at(performance.now()), k);
      const placed = new Set<string>();
      for (const p of places) {
        placed.add(p.key);
        wasEdge.set(p.key, p.edge);
        const e = entries.get(p.key)!;
        if (p.edge) {
          const size = (e.card && sizes.get(e.card)) || CARD;
          put(e.card, 'translate', `${Math.round(p.x - size.w / 2)}px ${Math.round(p.y - size.h / 2)}px`);
          put(e.arrow, 'translate', `${(p.ax - ARROW_HALF).toFixed(1)}px ${(p.ay - ARROW_HALF).toFixed(1)}px`);
          put(e.arrow, '--pin-a', `${p.angle.toFixed(4)}rad`);
          put(e.arrow, '--pin-s', p.scale.toFixed(3));
          show(e, '1');
        } else {
          if (e.here) {
            // Drawn `k` times its box from its bottom centre (app.css): that point, held so the card shown fits.
            const size = sizes.get(e.here) || HERE;
            const lift = Number(e.here.dataset.lift ?? 0) * view.zoom;
            const w = size.w * k;
            const h = size.h * k;
            const cx = Math.min(Math.max(p.x, view.bars + KEEP + w / 2), view.w - view.bars - KEEP - w / 2);
            const bottom = Math.min(Math.max(p.y - lift, KEEP + h), view.h - KEEP);
            put(e.here, 'translate', `${Math.round(cx - size.w / 2)}px ${Math.round(bottom - size.h)}px`);
          }
          show(e, '0');
        }
      }
      for (const [key, e] of entries) {
        if (placed.has(key)) continue;
        show(e, 'off');
        wasEdge.delete(key);
      }
    },
    destroy() {
      ro?.disconnect();
      observed.clear();
      entries = new Map();
      host = null;
    },
  };
}
