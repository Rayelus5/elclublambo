// The trailer's frost, painted the way the game paints: on a coarse grid of art pixels (CELL screen pixels each),
// a few flat ice tones with hard edges and the dark outline of the game's sprites, scaled up without smoothing.
// Everything is a pure function of the frame, so any frame renders the same on its own.
//   - frost: crystals that creep in from the edges (a field of when each cell freezes, with dendrites that run ahead
//     of the fill and facets of ice behind it);
//   - shards: the frozen frame breaking from a point and flying at the camera;
//   - snow, stars and a growing snowflake for the backdrops.

/** Screen pixels per art pixel. 1920×1080 is 320×180 cells, 1080×1920 is 180×320. */
export const CELL = 6;

/** A colour packed for a Uint32Array view of ImageData (little-endian: ABGR). */
export const px = (hex: string, a = 255): number => {
  const v = parseInt(hex.slice(1), 16);
  return ((a << 24) | ((v & 255) << 16) | (((v >> 8) & 255) << 8) | ((v >> 16) & 255)) >>> 0;
};

/** The Escarcha skins' own ice ramp, and the game's outline. */
export const ICE = {
  tip: px('#f5feff'),
  light: px('#bfe6ff'),
  mid: px('#8ec7ef'),
  deep: [px('#5a93cf'), px('#4a80c0'), px('#6aa0d8')],
  outline: px('#0b0c24'),
  shade: px('#2a4f8f'),
  night: px('#16204e'),
  nightHi: px('#24346e'),
};

export function mulberry(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth value noise in [-1, 1] on a grid of `step` cells. */
function noise(cols: number, rows: number, step: number, rnd: () => number): Float32Array {
  const gx = Math.ceil(cols / step) + 2;
  const gy = Math.ceil(rows / step) + 2;
  const g = Float32Array.from({ length: gx * gy }, () => rnd() * 2 - 1);
  const out = new Float32Array(cols * rows);
  const s = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < rows; y++) {
    const fy = y / step;
    const iy = Math.floor(fy);
    const ty = s(fy - iy);
    for (let x = 0; x < cols; x++) {
      const fx = x / step;
      const ix = Math.floor(fx);
      const tx = s(fx - ix);
      const a = g[iy * gx + ix] + (g[iy * gx + ix + 1] - g[iy * gx + ix]) * tx;
      const b = g[(iy + 1) * gx + ix] + (g[(iy + 1) * gx + ix + 1] - g[(iy + 1) * gx + ix]) * tx;
      out[y * cols + x] = a + (b - a) * ty;
    }
  }
  return out;
}

export interface Field {
  cols: number;
  rows: number;
  /** When each cell freezes (0 at the edges, about 1 in the middle). */
  T: Float32Array;
  /** 1: a crystal's stem, 2: its branches, 0: the ice between them. */
  kind: Uint8Array;
  /** Which facet tone the ice behind the front takes. */
  facet: Uint8Array;
}

const fields = new Map<string, Field>();

/** The frost field for a grid (computed once per size). */
export function frostField(cols: number, rows: number): Field {
  const key = `${cols}x${rows}`;
  const hit = fields.get(key);
  if (hit) return hit;
  const n = cols * rows;
  const rnd = mulberry(cols * 7919 + rows * 104729);
  const n1 = noise(cols, rows, 18, rnd);
  const n2 = noise(cols, rows, 7, rnd);
  const T = new Float32Array(n);
  const kind = new Uint8Array(n);
  const hx = cols / 2;
  const hy = rows / 2;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const dx = Math.min(x, cols - 1 - x) / hx;
      const dy = Math.min(y, rows - 1 - y) / hy;
      // Corners freeze first, then the edges, then the middle.
      const a = Math.min(dx, dy);
      const b = Math.max(dx, dy);
      const e = 0.8 * a + 0.3 * b ** 1.4 * (1 - a) + 0.2 * a * a;
      T[y * cols + x] = Math.max(0.004, e + 0.07 * n1[y * cols + x] + 0.018 * n2[y * cols + x]);
    }
  }
  // The crystals: stems from the edges, branching at 60° like ice, that freeze ahead of the fill.
  const K = 0.0044;
  const line = (x0: number, y0: number, ang: number, len: number, t0: number, depth: number) => {
    const cx = Math.cos(ang);
    const sy = Math.sin(ang);
    let next = 3 + rnd() * 5;
    for (let s = 0; s <= len; s += 0.5) {
      const x = Math.round(x0 + cx * s);
      const y = Math.round(y0 + sy * s);
      if (x < 0 || y < 0 || x >= cols || y >= rows) return;
      const t = t0 + s * K * (1 + depth * 0.35);
      const i = y * cols + x;
      if (t < T[i]) T[i] = t;
      kind[i] = kind[i] === 1 ? 1 : depth === 0 ? 1 : 2;
      if (depth === 0) {
        // Stems are two cells thick.
        const xx = Math.round(x0 + cx * s - sy);
        const yy = Math.round(y0 + sy * s + cx);
        if (xx >= 0 && yy >= 0 && xx < cols && yy < rows) {
          const j = yy * cols + xx;
          if (t + K < T[j]) T[j] = t + K;
          if (!kind[j]) kind[j] = 2;
        }
      }
      if (depth < 2 && s >= next) {
        for (const side of [-1, 1]) {
          if (rnd() < 0.8) line(x0 + cx * s, y0 + sy * s, ang + side * (Math.PI / 3), len * (0.22 + rnd() * 0.22) * (1 - (s / len) * 0.6), t, depth + 1);
        }
        next += depth === 0 ? 3 + rnd() * 4 : 2 + rnd() * 3;
      }
    }
  };
  const per = 2 * (cols + rows);
  const stems = Math.round(per / 11);
  for (let k = 0; k < stems; k++) {
    const u = ((k + rnd() * 0.8) / stems) * per;
    let x: number;
    let y: number;
    let normal: number;
    if (u < cols) [x, y, normal] = [u, 0, Math.PI / 2];
    else if (u < cols + rows) [x, y, normal] = [cols - 1, u - cols, Math.PI];
    else if (u < 2 * cols + rows) [x, y, normal] = [2 * cols + rows - u, rows - 1, -Math.PI / 2];
    else [x, y, normal] = [0, per - u, 0];
    const ang = normal + (rnd() * 2 - 1) * 0.6;
    const len = Math.min(hx, hy) * (0.25 + rnd() * 0.45);
    line(x, y, ang, len, T[Math.min(rows - 1, Math.round(y)) * cols + Math.min(cols - 1, Math.round(x))], 0);
  }
  // Facets: the ice behind the front breaks into flat plates of three tones.
  const seeds = Array.from({ length: Math.round(n / 700) }, () => [rnd() * cols, rnd() * rows, Math.floor(rnd() * 3)] as const);
  const facet = new Uint8Array(n);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let best = 1e9;
      let tone = 0;
      for (const [sx, sy, t] of seeds) {
        const d = (sx - x) * (sx - x) + (sy - y) * (sy - y);
        if (d < best) [best, tone] = [d, t];
      }
      facet[y * cols + x] = tone;
    }
  }
  const f = { cols, rows, T, kind, facet };
  fields.set(key, f);
  return f;
}

/** The frost at amount `p` (0: none, past 1: the whole frame), over whatever is in `buf`. */
export function paintFrost(buf: Uint32Array, f: Field, p: number): void {
  if (p <= 0) return;
  const { T, kind, facet, cols } = f;
  const n = T.length;
  for (let i = 0; i < n; i++) {
    const t = T[i];
    if (t <= p) {
      const age = p - t;
      // Crystals are bright while they grow, then settle into the ice (stems stay as faint lines in it).
      if (kind[i]) buf[i] = age < 0.012 ? ICE.tip : age < 0.14 ? (kind[i] === 1 ? ICE.light : ICE.mid) : kind[i] === 1 ? ICE.mid : ICE.deep[facet[i]];
      else buf[i] = age < 0.01 ? ICE.light : age < 0.035 ? ICE.mid : ICE.deep[facet[i]];
    } else {
      const x = i % cols;
      if ((x > 0 && T[i - 1] <= p) || (x < cols - 1 && T[i + 1] <= p) || (i >= cols && T[i - cols] <= p) || (i + cols < n && T[i + cols] <= p)) buf[i] = ICE.outline;
    }
  }
}

/**
 * Frozen bars over a menu: rows [from, top) and [bottom, to) are solid ice (from the frame's edges in 16:9, from the
 * edges of the vertical's menu square there); `p` is the rim already painted.
 */
export interface Bars {
  /** The row after the top bar (`from`: none). */
  top: number;
  /** The first row of the bottom bar (`to`: none). */
  bottom: number;
  /** Where the top bar starts (default 0). */
  from?: number;
  /** The row after the bottom bar (default: the frame's foot). */
  to?: number;
  /** The top bar's icicles (× their length; 0: a flat edge, where something sits right under it). */
  hang?: number;
}

/** How far each column's icicles hang past a bar's edge, in cells (0–3), the same every frame. */
const icicles = new Map<number, Uint8Array>();
function icicleRow(cols: number, seed: number): Uint8Array {
  const key = cols * 16 + seed;
  const hit = icicles.get(key);
  if (hit) return hit;
  const rnd = mulberry(4100 + seed);
  const n = noise(cols, 1, 9, rnd);
  const out = new Uint8Array(cols);
  for (let x = 0; x < cols; x++) {
    const spike = rnd() < 0.14 ? 1 : 0;
    out[x] = Math.max(0, Math.min(3, Math.round(1 + 1.3 * n[x] + spike)));
  }
  icicles.set(key, out);
  return out;
}

/**
 * Solid bars of ice at the top and bottom of the frame, a clean edge that covers a menu's header (the words sit on
 * them): the frost's facets inside, a lit lip, icicles of 0–3 cells past the edge and the outline round them.
 */
export function paintBars(buf: Uint32Array, f: Field, p: number, bars: Bars): void {
  const { T, kind, facet, cols, rows } = f;
  const from = bars.from ?? 0;
  const to = bars.to ?? rows;
  const scale = bars.hang ?? 1;
  const hang = icicleRow(cols, 1);
  const rise = icicleRow(cols, 2);
  const hasTop = bars.top > from;
  const hasBot = bars.bottom < to;
  const edgeTop = new Int16Array(cols);
  const edgeBot = new Int16Array(cols);
  for (let x = 0; x < cols; x++) {
    edgeTop[x] = hasTop ? bars.top + Math.round(hang[x] * scale) : from;
    edgeBot[x] = hasBot ? bars.bottom - rise[x] : to;
  }
  const iced = (x: number, y: number) => (y >= from && y < edgeTop[x]) || (y >= edgeBot[x] && y < to);
  // Outside [from, to) (the vertical's square) the picture is left alone.
  for (let y = Math.max(0, from); y < Math.min(rows, to); y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (iced(x, y)) {
        // The cell at the bar's edge (or an icicle's tip) catches the light.
        const lip = y === edgeTop[x] - 1 || y === edgeBot[x];
        const icicle = (hasTop && y >= bars.top && y < edgeTop[x]) || (hasBot && y < bars.bottom && y >= edgeBot[x]);
        buf[i] = lip ? (icicle ? ICE.tip : ICE.light) : icicle ? ICE.mid : kind[i] === 1 ? ICE.mid : ICE.deep[facet[i]];
      } else if (T[i] > p && ((x > 0 && iced(x - 1, y)) || (x < cols - 1 && iced(x + 1, y)) || (y > 0 && iced(x, y - 1)) || (y < rows - 1 && iced(x, y + 1)))) {
        buf[i] = ICE.outline;
      }
    }
  }
}

// ——— Shards ———

type P = [number, number];
interface Shard {
  tri: [P, P, P];
  c: P;
  v: P;
  spin: number;
  grow: number;
  /** Edge normals pointing out, and the edges' lines (for the lit edge and the outline). */
  edges: { nx: number; ny: number; d: number }[];
}

export interface Pane {
  shards: Shard[];
  /** The frozen frame as it was when it broke. */
  image: Uint32Array;
  /** Which shard each cell belongs to, and how far it is from the impact (for the cracks). */
  owner: Int16Array;
  dist: Float32Array;
  maxDist: number;
}

const panes = new Map<string, Pane>();

const edgeOf = (a: P, b: P, c: P) => {
  // The line through a and b, its normal pointing away from c.
  let nx = b[1] - a[1];
  let ny = a[0] - b[0];
  const len = Math.hypot(nx, ny) || 1;
  nx /= len;
  ny /= len;
  let d = nx * a[0] + ny * a[1];
  if (nx * c[0] + ny * c[1] - d > 0) [nx, ny, d] = [-nx, -ny, -d];
  return { nx, ny, d };
};

/** The frozen frame broken into shards around (cx, cy): radial cracks and rings, smaller near the impact. */
export function pane(f: Field, cx: number, cy: number, seed: number): Pane {
  const key = `${f.cols}x${f.rows}:${cx},${cy}:${seed}`;
  const hit = panes.get(key);
  if (hit) return hit;
  const { cols, rows } = f;
  const rnd = mulberry(seed * 9973 + cols);
  const sectors = 13;
  const maxR = Math.hypot(cols, rows) * 0.75;
  const rings = [0, 0.05, 0.12, 0.22, 0.36, 0.55, 0.8, 1.15].map((r) => r * maxR);
  const base = Array.from({ length: sectors }, (_, k) => ((k + 0.5 * rnd()) / sectors) * Math.PI * 2);
  const pt = (k: number, j: number): P => {
    if (j === 0) return [cx, cy];
    const a = base[k % sectors] + (k >= sectors ? Math.PI * 2 : 0) + (rnd() - 0.5) * 0.18;
    const r = rings[j] * (1 + (rnd() - 0.5) * 0.22);
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const grid: P[][] = Array.from({ length: sectors + 1 }, () => []);
  for (let j = 0; j < rings.length; j++) {
    for (let k = 0; k < sectors; k++) grid[k][j] = pt(k, j);
    grid[sectors][j] = grid[0][j];
  }
  const tris: [P, P, P][] = [];
  for (let k = 0; k < sectors; k++) {
    for (let j = 0; j < rings.length - 1; j++) {
      const a = grid[k][j];
      const b = grid[k + 1][j];
      const c = grid[k + 1][j + 1];
      const d = grid[k][j + 1];
      if (j === 0) tris.push([a, c, d]);
      else if (rnd() < 0.5) tris.push([a, b, c], [a, c, d]);
      else tris.push([a, b, d], [b, c, d]);
    }
  }
  const shards: Shard[] = tris.map((tri) => {
    const c: P = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3];
    const dx = c[0] - cx;
    const dy = c[1] - cy;
    const dist = Math.hypot(dx, dy) || 1;
    const near = Math.max(0, 1 - dist / (maxR * 0.5));
    const speed = 1.6 + rnd() * 2.6 + near * 2.5;
    return {
      tri,
      c,
      v: [(dx / dist) * speed + (rnd() - 0.5) * 0.8, (dy / dist) * speed - 1.2 - rnd() * 1.2],
      spin: (rnd() - 0.5) * 0.14,
      grow: 0.012 + rnd() * 0.02 + near * 0.05,
      edges: [edgeOf(tri[0], tri[1], tri[2]), edgeOf(tri[1], tri[2], tri[0]), edgeOf(tri[2], tri[0], tri[1])],
    };
  });
  // Nearer the camera last: the fast growers are drawn on top.
  shards.sort((a, b) => a.grow - b.grow);
  const n = cols * rows;
  const image = new Uint32Array(n);
  paintFrost(image, f, 1.08);
  const owner = new Int16Array(n).fill(-1);
  const dist = new Float32Array(n);
  let maxDist = 0;
  for (let i = 0; i < n; i++) {
    const x = (i % cols) + 0.5;
    const y = Math.floor(i / cols) + 0.5;
    dist[i] = Math.hypot(x - cx, y - cy);
    maxDist = Math.max(maxDist, dist[i]);
  }
  shards.forEach((s, k) => {
    const [x0, x1] = [Math.max(0, Math.floor(Math.min(...s.tri.map((p) => p[0])))), Math.min(cols - 1, Math.ceil(Math.max(...s.tri.map((p) => p[0]))))];
    const [y0, y1] = [Math.max(0, Math.floor(Math.min(...s.tri.map((p) => p[1])))), Math.min(rows - 1, Math.ceil(Math.max(...s.tri.map((p) => p[1]))))];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const qx = x + 0.5;
        const qy = y + 0.5;
        if (s.edges.every((e) => e.nx * qx + e.ny * qy - e.d <= 0)) owner[y * cols + x] = k;
      }
    }
  });
  const p = { shards, image, owner, dist, maxDist };
  panes.set(key, p);
  return p;
}

/** The cracks running out from the impact before it breaks (`k` 0–1: how far they have run). */
export function paintCracks(buf: Uint32Array, f: Field, pn: Pane, k: number): void {
  const { cols, rows } = f;
  const reach = k * pn.maxDist;
  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < cols - 1; x++) {
      const i = y * cols + x;
      if (pn.dist[i] > reach) continue;
      const o = pn.owner[i];
      if (o !== pn.owner[i + 1] || o !== pn.owner[i + cols]) {
        buf[i] = ICE.tip;
        buf[i + cols + 1] = ICE.outline;
      }
    }
  }
}

/** The shards `t` frames after the break (they leave the frame in about 40). */
export function paintShards(buf: Uint32Array, f: Field, pn: Pane, t: number): void {
  const { cols, rows } = f;
  for (const s of pn.shards) {
    const sc = 1 + s.grow * t;
    const ang = s.spin * t;
    const pos: P = [s.c[0] + s.v[0] * t, s.c[1] + s.v[1] * t + 0.09 * t * t];
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    // Bounding box of the moved shard.
    let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9];
    for (const [vx, vy] of s.tri) {
      const lx = (vx - s.c[0]) * sc;
      const ly = (vy - s.c[1]) * sc;
      const X = pos[0] + lx * cos - ly * sin;
      const Y = pos[1] + lx * sin + ly * cos;
      [x0, y0, x1, y1] = [Math.min(x0, X), Math.min(y0, Y), Math.max(x1, X), Math.max(y1, Y)];
    }
    const ax = Math.max(0, Math.floor(x0) - 1);
    const bx = Math.min(cols - 1, Math.ceil(x1) + 1);
    const ay = Math.max(0, Math.floor(y0) - 1);
    const by = Math.min(rows - 1, Math.ceil(y1) + 1);
    if (ax > bx || ay > by) continue;
    const rim = 1.15 / sc;
    for (let Y = ay; Y <= by; Y++) {
      for (let X = ax; X <= bx; X++) {
        // Back to where this cell was on the frozen frame.
        const dx = X + 0.5 - pos[0];
        const dy = Y + 0.5 - pos[1];
        const ox = s.c[0] + (dx * cos + dy * sin) / sc;
        const oy = s.c[1] + (-dx * sin + dy * cos) / sc;
        let inside = true;
        let lit = false;
        let edge = false;
        for (const e of s.edges) {
          const d = e.nx * ox + e.ny * oy - e.d;
          if (d > rim) {
            inside = false;
            break;
          }
          if (d > 0) edge = true;
          else if (d > -rim) {
            // The rim of the shard: lit where it faces up, dark below.
            const ny = e.nx * sin + e.ny * cos;
            if (ny < -0.2) lit = true;
          }
        }
        if (!inside) continue;
        const i = Y * cols + X;
        if (edge) buf[i] = ICE.outline;
        else if (lit) buf[i] = ICE.tip;
        else {
          const sx = Math.min(cols - 1, Math.max(0, Math.floor(ox)));
          const sy = Math.min(rows - 1, Math.max(0, Math.floor(oy)));
          buf[i] = pn.image[sy * cols + sx] || ICE.deep[0];
        }
      }
    }
  }
}

// ——— Backdrops ———

/** Pixel snow falling past: single cells and a few 2×2 flakes, drifting. */
export function paintSnow(buf: Uint32Array, cols: number, rows: number, frame: number, count: number, seed = 5, speed = 1): void {
  const rnd = mulberry(seed);
  for (let k = 0; k < count; k++) {
    const x0 = rnd() * cols;
    const y0 = rnd() * (rows + 8);
    const z = rnd();
    const big = z > 0.82;
    const v = (0.12 + z * 0.32) * speed;
    const sway = rnd() * 6.28;
    const y = Math.floor((((y0 + frame * v) % (rows + 8)) + rows + 8) % (rows + 8)) - 4;
    const x = Math.floor(x0 + Math.sin(frame / 40 + sway) * 2.5);
    const c = z > 0.6 ? ICE.tip : ICE.light;
    const size = big ? 2 : 1;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const X = x + dx;
        const Y = y + dy;
        if (X >= 0 && Y >= 0 && X < cols && Y < rows) buf[Y * cols + X] = c;
      }
    }
  }
}

/** Still stars on the dark: dim single cells and a few bright crosses that twinkle. */
export function paintStars(buf: Uint32Array, cols: number, rows: number, frame: number, count: number, seed = 9): void {
  const rnd = mulberry(seed);
  const dim = px('#3a4680');
  for (let k = 0; k < count; k++) {
    const x = Math.floor(rnd() * cols);
    const y = Math.floor(rnd() * rows);
    const z = rnd();
    const ph = Math.floor(rnd() * 90);
    if (z > 0.9) {
      const on = (frame + ph) % 90 < 60;
      const c = on ? ICE.light : dim;
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx;
        const Y = y + dy;
        if (X >= 0 && Y >= 0 && X < cols && Y < rows && (on || (dx === 0 && dy === 0))) buf[Y * cols + X] = c;
      }
    } else buf[y * cols + x] = z > 0.6 ? px('#5b6aa8') : dim;
  }
}

/** A big six-armed snowflake behind a showcase: its arms grow out (`k` 0–1) in two tones of night blue. */
export function paintFlake(buf: Uint32Array, cols: number, rows: number, cx: number, cy: number, r: number, k: number, tone = ICE.night, edge = ICE.nightHi): void {
  const set = (x: number, y: number, c: number) => {
    const X = Math.round(x);
    const Y = Math.round(y);
    if (X >= 0 && Y >= 0 && X < cols && Y < rows) buf[Y * cols + X] = c;
  };
  const arm = (x0: number, y0: number, ang: number, len: number, w: number) => {
    const cx2 = Math.cos(ang);
    const sy = Math.sin(ang);
    for (let s = 0; s <= len; s += 0.5) {
      for (let o = -w; o <= w; o++) set(x0 + cx2 * s - sy * o, y0 + sy * s + cx2 * o, Math.abs(o) === w ? edge : tone);
    }
  };
  const len = r * k;
  for (let a = 0; a < 6; a++) {
    const ang = (a / 6) * Math.PI * 2 - Math.PI / 2;
    arm(cx, cy, ang, len, 2);
    for (const at of [0.35, 0.6, 0.82]) {
      if (len < r * at) continue;
      const bl = Math.min(len - r * at, r * (0.34 - at * 0.22));
      for (const side of [-1, 1]) arm(cx + Math.cos(ang) * r * at, cy + Math.sin(ang) * r * at, ang + (side * Math.PI) / 3, bl, 1);
    }
  }
}
