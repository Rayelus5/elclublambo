// Pinning a marker to the edge of the play field (Nov plan A2). The beacon, the co-op marks and the teammates'
// arrows all point at something off screen the same way: a point inside the free field stays where it is; one outside
// slides along the line from the field's centre until it meets the free field's edge (`pad` in from the side bars
// and from the HUD's panels: `insets`).
//
// The world cards (plan del lote 1.1, PR2; DESIGN_SYSTEM §8 quinquies) are laid out here too, every frame: `pinLayout`
// puts each card on its target while it is on screen and, off it, an arrow with its tip on the edge aimed straight at
// the target, with the card pushed back behind it along that line. ±8 px of hysteresis keep a target on the line from
// flickering, and cards on the same side are spread along it so none covers another.

/** The screen: its size and the side bars of an ultrawide (the field is the part between them). */
export type Field = { width: number; height: number; bars: number };
/**
 * A box hanging from the top edge at the top centre (beta 1.2: PERKINS's card and what hangs under it), in screen
 * pixels: its sides and its foot. Only what falls under it makes room; the rest of the top edge keeps its band.
 */
export type Notch = { x0: number; x1: number; bottom: number };
/** Bands of the screen covered by the HUD, in pixels from each edge, and the box at the top centre while there is one. */
export type Insets = { top: number; right: number; bottom: number; left: number; notch?: Notch | null };
export type EdgePoint = { x: number; y: number; angle: number; inside: boolean };

export const NO_INSETS: Insets = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });

/** Whether (x, y) is under the top centre's box, `pad` around it (its foot lower than the top band). */
function underNotch(insets: Insets, x: number, y: number, pad: number): boolean {
  const n = insets.notch;
  return !!n && n.bottom > insets.top && x > n.x0 - pad && x < n.x1 + pad && y < n.bottom + pad;
}

/** The HUD's bands as the cards and arrows at the edge see them: the first ones at once, then each change glides there. */
export interface InsetsGlide {
  /** Where the HUD's panels are now (measured with the HUD, ten times a second). */
  set(insets: Insets): void;
  /** The bands to lay out with at `now` (ms, any clock that only goes forward; every frame). */
  at(now: number): Insets;
}

/**
 * PR3 del lote 1.1: PERKINS's card comes and goes at the top centre and joins the top band while it shows, so the
 * cards and arrows on that edge make room for it; they glide there (`ms`: the time constant) instead of jumping.
 */
export function createInsetsGlide(ms = 140): InsetsGlide {
  let want: Insets = NO_INSETS;
  let cur: Insets | null = null;
  let last: number | null = null;
  const sides = ['top', 'right', 'bottom', 'left'] as const;
  return {
    set(insets) {
      want = insets;
      cur ??= insets;
    },
    at(now) {
      const dt = last === null ? 0 : Math.max(0, now - last);
      last = now;
      if (!cur) return want;
      const k = 1 - Math.exp(-dt / ms);
      const next: Insets = { ...cur };
      for (const s of sides) {
        const v = cur[s] + (want[s] - cur[s]) * k;
        next[s] = Math.abs(want[s] - v) < 0.5 ? want[s] : v;
      }
      // The box at the top centre: its sides are where they are, its foot glides down from the top band when it comes
      // and back up into it when it goes.
      const wn = want.notch ?? null;
      const cn = cur.notch ?? null;
      if (wn || cn) {
        const to = wn ?? { ...cn!, bottom: next.top };
        const from = cn ? cn.bottom : cur.top;
        const v = from + (to.bottom - from) * k;
        const bottom = Math.abs(to.bottom - v) < 0.5 ? to.bottom : v;
        next.notch = !wn && bottom === to.bottom ? null : { x0: to.x0, x1: to.x1, bottom };
      }
      cur = next;
      return cur;
    },
  };
}

/** The free field's box: inside the bars and the HUD's bands, `pad` in. */
export function freeBox(field: Field, pad: number, insets: Insets = NO_INSETS): { x0: number; x1: number; y0: number; y1: number } {
  return {
    x0: Math.max(field.bars, insets.left) + pad,
    x1: field.width - Math.max(field.bars, insets.right) - pad,
    y0: insets.top + pad,
    y1: field.height - insets.bottom - pad,
  };
}

/** `dx`, `dy`: where the target is, in screen pixels from the field's centre. */
export function edgePoint(field: Field, dx: number, dy: number, pad: number, insets: Insets = NO_INSETS): EdgePoint {
  return edgeHit(field, dx, dy, pad, insets).point;
}

/** `edgePoint`, and whether it stopped under the top centre's box. */
function edgeHit(field: Field, dx: number, dy: number, pad: number, insets: Insets): { point: EdgePoint; notch: boolean } {
  const cx = field.bars + (field.width - field.bars * 2) / 2;
  const cy = field.height / 2;
  const b = freeBox(field, pad, insets);
  const sx = cx + dx;
  const sy = cy + dy;
  if (sx > b.x0 && sx < b.x1 && sy > b.y0 && sy < b.y1 && !underNotch(insets, sx, sy, pad)) return { point: { x: sx, y: sy, angle: 0, inside: true }, notch: false };
  const angle = Math.atan2(dy, dx);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  // Along the ray from the centre, the first side of the box it crosses (the box need not be centred).
  const kx = c > 1e-9 ? (b.x1 - cx) / c : c < -1e-9 ? (b.x0 - cx) / c : Infinity;
  const ky = s > 1e-9 ? (b.y1 - cy) / s : s < -1e-9 ? (b.y0 - cy) / s : Infinity;
  let k = Math.max(0, Math.min(kx, ky));
  // Going up, the foot of the box at the top centre comes first when the ray passes under it.
  const n = insets.notch;
  let hit = false;
  if (n && s < -1e-9 && n.bottom > insets.top) {
    const foot = n.bottom + pad;
    const kn = (foot - cy) / s;
    const x = cx + c * kn;
    if (kn >= 0 && kn < k && x > n.x0 - pad && x < n.x1 + pad) {
      k = kn;
      hit = true;
    }
  }
  return { point: { x: cx + c * k, y: cy + s * k, angle, inside: false }, notch: hit };
}

/**
 * The world cards' measures (px; distances in world units). The arrow (`Icon arrow`, 28 px) has its tip `tip` ahead of
 * its centre and its tail about 9 px behind, and bobs up to 4 px back: the card starts `tail + gap` behind the tip.
 */
export const PIN_LAYOUT = Object.freeze({
  /** The arrow's tip, this far in from the free field's edge. */
  pad: 14,
  tip: 8,
  tail: 18,
  gap: 4,
  /** A card never comes closer than this to the free field's edge. */
  margin: 8,
  /** A target this far inside the free field is on screen, give or take `hysteresis` to change its mind. */
  onScreen: 16,
  hysteresis: 8,
  /** The arrow grows by `grow` from `far` world units away to `near`. */
  near: 200,
  far: 620,
  grow: 0.2,
  /** The least room between two cards. */
  space: 6,
});

/** A world target for `pinLayout`. */
export interface PinTarget {
  key: string;
  /** Where the stage draws it (screen px, with the shake and the zoom). */
  sx: number;
  sy: number;
  /** How far it is from where the camera looks (world units). */
  dist: number;
  /** Its edge card's size (px). */
  w: number;
  h: number;
}

/** Where a target's card and arrow go this frame. */
export interface PinPlace {
  key: string;
  /** Off the free field: the card and the arrow at the edge. On screen: (x, y) is the target. */
  edge: boolean;
  /** The card's centre. */
  x: number;
  y: number;
  /** The arrow's centre, its turn towards the target (rad) and its size (1 far, 1 + grow close). */
  ax: number;
  ay: number;
  angle: number;
  scale: number;
}

type Side = 'left' | 'right' | 'top' | 'bottom';

type PinLayout = Record<keyof typeof PIN_LAYOUT, number>;

/** `PIN_LAYOUT` for cards drawn `k` times their size: its room, margins and arrow in pixels grow with them. */
function layoutAt(k: number): PinLayout {
  if (k === 1) return PIN_LAYOUT;
  const L = PIN_LAYOUT;
  return { ...L, pad: L.pad * k, tip: L.tip * k, tail: L.tail * k, gap: L.gap * k, margin: L.margin * k, onScreen: L.onScreen * k, hysteresis: L.hysteresis * k, space: L.space * k };
}

/**
 * Lays out the world cards for one frame. `wasEdge` is each target's state last frame (hysteresis); a target it does
 * not know is judged by the plain `onScreen` rule. `k`: how much bigger the cards and arrows are drawn (beta 1.2: a
 * quarter at 2560 and up); the targets' sizes come in at that size, and the arrow's `scale` stays its own (its CSS
 * multiplies it). Pure: the same input, the same layout.
 */
export function pinLayout(field: Field, targets: readonly PinTarget[], wasEdge: ReadonlyMap<string, boolean>, insets: Insets = NO_INSETS, k = 1): PinPlace[] {
  const L = layoutAt(k);
  const cx = field.bars + (field.width - field.bars * 2) / 2;
  const cy = field.height / 2;
  const room = freeBox(field, L.margin, insets);
  const out: PinPlace[] = [];
  const edges: { p: PinPlace; w: number; h: number; side: Side }[] = [];
  for (const t of targets) {
    const was = wasEdge.get(t.key);
    const m = was === undefined ? L.onScreen : was ? L.onScreen + L.hysteresis : L.onScreen - L.hysteresis;
    const b = freeBox(field, m, insets);
    const onScreen = t.sx > b.x0 && t.sx < b.x1 && t.sy > b.y0 && t.sy < b.y1 && !underNotch(insets, t.sx, t.sy, m);
    if (onScreen) {
      out.push({ key: t.key, edge: false, x: t.sx, y: t.sy, ax: t.sx, ay: t.sy, angle: 0, scale: 1 });
      continue;
    }
    const dx = t.sx - cx;
    const dy = t.sy - cy;
    const angle = Math.atan2(dy, dx);
    const co = Math.cos(angle);
    const si = Math.sin(angle);
    // In the hysteresis band the target may be inside the arrow's line: the tip then sits on the target itself.
    const hit = edgeHit(field, dx, dy, L.pad, insets);
    const at = hit.point;
    const near = Math.min(1, Math.max(0, (L.far - t.dist) / (L.far - L.near)));
    const scale = 1 + L.grow * near;
    // The card's half-extent along the arrow's line, so its border (not its centre) keeps the distance.
    const r = Math.min(Math.abs(co) > 1e-6 ? t.w / 2 / Math.abs(co) : Infinity, Math.abs(si) > 1e-6 ? t.h / 2 / Math.abs(si) : Infinity);
    const back = L.tail * scale + L.gap + r;
    const p: PinPlace = {
      key: t.key,
      edge: true,
      x: clampTo(at.x - co * back, room.x0 + t.w / 2, room.x1 - t.w / 2),
      y: clampTo(at.y - si * back, room.y0 + t.h / 2, room.y1 - t.h / 2),
      ax: at.x - co * L.tip * scale,
      ay: at.y - si * L.tip * scale,
      angle,
      scale,
    };
    out.push(p);
    edges.push({ p, w: t.w, h: t.h, side: hit.notch ? 'top' : sideOf(at.x, at.y, freeBox(field, L.pad, insets)) });
  }
  // A card under the box at the top centre goes below it; the others stay where they are.
  const clearNotch = () => {
    const n = insets.notch;
    if (!n || n.bottom <= insets.top) return;
    for (const e of edges) {
      const under = e.p.x + e.w / 2 > n.x0 - L.margin && e.p.x - e.w / 2 < n.x1 + L.margin && e.p.y - e.h / 2 < n.bottom + L.margin;
      if (under) e.p.y = Math.min(n.bottom + L.margin + e.h / 2, room.y1 - e.h / 2);
    }
  };
  clearNotch();
  if (edges.length > 1) {
    // Along each side, cards that would touch are spread apart (the group centred where they wanted to be).
    for (const side of ['left', 'right', 'top', 'bottom'] as const) {
      const group = edges.filter((e) => e.side === side);
      if (group.length < 2) continue;
      const vertical = side === 'left' || side === 'right';
      spread(
        group.map((e) => ({ at: vertical ? e.p.y : e.p.x, size: vertical ? e.h : e.w, set: (v: number) => (vertical ? (e.p.y = v) : (e.p.x = v)) })),
        vertical ? room.y0 : room.x0,
        vertical ? room.y1 : room.x1,
        L.space,
      );
    }
    // Two cards of neighbouring sides near a corner: pushed apart the short way.
    for (let it = 0; it < 4; it++) {
      let moved = false;
      for (let i = 0; i < edges.length; i++) {
        for (let j = i + 1; j < edges.length; j++) {
          const a = edges[i]!;
          const c = edges[j]!;
          const ox = (a.w + c.w) / 2 + L.space - Math.abs(a.p.x - c.p.x);
          const oy = (a.h + c.h) / 2 + L.space - Math.abs(a.p.y - c.p.y);
          if (ox <= 0 || oy <= 0) continue;
          moved = true;
          if (oy < ox) {
            const d = ((a.p.y < c.p.y ? -1 : 1) * oy) / 2;
            a.p.y = clampTo(a.p.y + d, room.y0 + a.h / 2, room.y1 - a.h / 2);
            c.p.y = clampTo(c.p.y - d, room.y0 + c.h / 2, room.y1 - c.h / 2);
          } else {
            const d = ((a.p.x < c.p.x ? -1 : 1) * ox) / 2;
            a.p.x = clampTo(a.p.x + d, room.x0 + a.w / 2, room.x1 - a.w / 2);
            c.p.x = clampTo(c.p.x - d, room.x0 + c.w / 2, room.x1 - c.w / 2);
          }
        }
      }
      if (!moved) break;
    }
    clearNotch();
  }
  return out;
}

function clampTo(v: number, lo: number, hi: number): number {
  return hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
}

/** The side of the box a point on (or near) its edge belongs to. */
function sideOf(x: number, y: number, b: { x0: number; x1: number; y0: number; y1: number }): Side {
  const d: [Side, number][] = [
    ['left', Math.abs(x - b.x0)],
    ['right', Math.abs(x - b.x1)],
    ['top', Math.abs(y - b.y0)],
    ['bottom', Math.abs(y - b.y1)],
  ];
  d.sort((a, c) => a[1] - c[1]);
  return d[0]![0];
}

/**
 * Spreads boxes on a line (centres `at`, lengths `size`) so none overlaps, at least `space` apart, within [lo, hi]:
 * boxes that would touch join a cluster laid out in a row and centred on where its boxes wanted to be.
 */
function spread(items: { at: number; size: number; set: (v: number) => void }[], lo: number, hi: number, space: number): void {
  const sorted = [...items].sort((a, b) => a.at - b.at);
  type Cluster = { items: typeof sorted; start: number; length: number; want: number };
  const clusters: Cluster[] = [];
  for (const it of sorted) {
    let cur: Cluster = { items: [it], start: clampTo(it.at - it.size / 2, lo, hi - it.size), length: it.size, want: it.at - it.size / 2 };
    while (clusters.length) {
      const prev = clusters[clusters.length - 1]!;
      if (prev.start + prev.length + space <= cur.start) break;
      clusters.pop();
      const n = prev.items.length + cur.items.length;
      // Where the merged row wants to start: the mean of what each of its boxes asks for, given its place in the row.
      const want = (prev.want * prev.items.length + (cur.want - prev.length - space) * cur.items.length) / n;
      const length = prev.length + space + cur.length;
      cur = { items: [...prev.items, ...cur.items], length, want, start: clampTo(want, lo, hi - length) };
    }
    clusters.push(cur);
  }
  for (const c of clusters) {
    let at = c.start;
    for (const it of c.items) {
      it.set(at + it.size / 2);
      at += it.size + space;
    }
  }
}
