// The braille relief of a card's back (GDD §8.1, DESIGN_SYSTEM §3 and §7): the engine's 48-column text read as dots and
// painted on a grid computed from the box, never with a font. Braille glyphs are not monospaced in the system fonts
// (in Segoe UI Symbol the blank U+2800 is 0.651 em wide and the other 255 cells 0.753 em), so text lines overflowed
// their window and sheared; dots on a computed grid always fill the box exactly and never leave it.

/** A rectangle in the canvas's own pixels. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The bit of each dot inside a braille cell, as `DOT_BIT[column][row]` (Unicode's numbering: dots 1, 2, 3 and 7 down
 * the left column, 4, 5, 6 and 8 down the right one; dot n is bit n − 1 of the offset from U+2800).
 */
export const DOT_BIT: readonly (readonly number[])[] = [
  [0x01, 0x02, 0x04, 0x40],
  [0x08, 0x10, 0x20, 0x80],
];

const BRAILLE_BASE = 0x2800;

/** The 8-dot mask of one braille character (bit n − 1 = dot n); anything that is not braille is an empty cell. */
export function brailleMask(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  return code >= BRAILLE_BASE && code <= BRAILLE_BASE + 0xff ? code - BRAILLE_BASE : 0;
}

/** A braille text as cells: `masks` is row-major, `cols` the longest line (shorter ones end in empty cells). */
export interface BrailleCells {
  cols: number;
  rows: number;
  masks: Uint8Array;
}

/** Every character of `text` (lines split on «\n», or already split) as its dot mask. */
export function brailleCells(text: string | readonly string[]): BrailleCells {
  const lines = (typeof text === 'string' ? text.split('\n') : text).map((l) => [...l]);
  const rows = lines.length;
  const cols = lines.reduce((n, l) => Math.max(n, l.length), 0);
  const masks = new Uint8Array(cols * rows);
  lines.forEach((line, row) => line.forEach((ch, col) => (masks[row * cols + col] = brailleMask(ch))));
  return { cols, rows, masks };
}

/** The sheet a back shows while its galaxy loads: the 48 × 24 grid with no dot raised. */
export const BLANK_RELIEF: readonly string[] = Array.from({ length: 24 }, () => '⠀'.repeat(48));

// The grid, in dot pitches: a cell is 2 × 4 dots one pitch apart, the next cell starts KX pitches after the end of this
// one and the next line KY pitches below. KY = 2 KX keeps 48 × 24 cells square (both 115.2 pitches), so a round galaxy
// stays round. KR is a raised dot's radius and REACH how far its paint goes from its centre (the shadow down-right).
const KX = 0.4;
const KY = 0.8;
const KR = 0.4;
const REACH = 0.64;
const SHADOW = { dx: 0.1, dy: 0.15, r: 1.12 };

/** Where every dot of a `cols` × `rows` braille grid goes inside a box. */
export interface ReliefGrid {
  cols: number;
  rows: number;
  /** Distance between the two dots of a cell, and between its four rows. */
  pitch: number;
  /** From a cell to the next one on its line. */
  cellAdvance: number;
  /** From a line to the next one. */
  lineAdvance: number;
  /** A raised dot's radius. */
  radius: number;
  /** How far a dot's paint (its shadow included) goes from its centre: the grid keeps it inside the box. */
  reach: number;
  /** The centre of the first dot (column 0, line 0, top left). */
  x0: number;
  y0: number;
}

/**
 * The grid of a `cols` × `rows` braille text in `box`: as large as the box allows, centred, every dot and its shadow
 * inside. With room (a cell 10 px or wider, where rounding it down costs under a tenth), cells start on whole pixels, so every cell is painted alike.
 */
export function reliefGrid(box: Box, cols: number, rows: number): ReliefGrid {
  const across = (cols - 1) * (2 + KX) + 1 + 2 * REACH;
  const down = (rows - 1) * (4 + KY) + 3 + 2 * REACH;
  let pitch = Math.min(box.w / across, box.h / down);
  let cellAdvance = (2 + KX) * pitch;
  if (cellAdvance >= 10) {
    cellAdvance = Math.floor(cellAdvance);
    pitch = cellAdvance / (2 + KX);
  }
  const lineAdvance = (4 + KY) * pitch;
  const reach = REACH * pitch;
  const place = (start: number, room: number, used: number) => {
    const slack = room - used;
    // On a whole pixel when that keeps it inside, else exactly centred.
    const snapped = Math.round(start + slack / 2);
    return snapped >= start && snapped <= start + slack ? snapped : start + slack / 2;
  };
  const left = place(box.x, box.w, across * pitch);
  const top = place(box.y, box.h, down * pitch);
  return { cols, rows, pitch, cellAdvance, lineAdvance, radius: KR * pitch, reach, x0: left + reach, y0: top + reach };
}

/** The centre of dot (`dx`, `dy`) — column 0–1, row 0–3 — of the cell at `col`, `row`. */
export function dotCentre(g: ReliefGrid, col: number, row: number, dx: number, dy: number): [number, number] {
  return [g.x0 + col * g.cellAdvance + dx * g.pitch, g.y0 + row * g.lineAdvance + dy * g.pitch];
}

/** Calls `fn` for every dot position of the grid with whether it is raised. */
function eachDot(cells: BrailleCells, g: ReliefGrid, fn: (x: number, y: number, raised: boolean) => void): void {
  for (let row = 0; row < cells.rows; row++) {
    for (let col = 0; col < cells.cols; col++) {
      const mask = cells.masks[row * cells.cols + col]!;
      for (let dx = 0; dx < 2; dx++) {
        for (let dy = 0; dy < 4; dy++) {
          const [x, y] = dotCentre(g, col, row, dx, dy);
          fn(x, y, (mask & DOT_BIT[dx]![dy]!) !== 0);
        }
      }
    }
  }
}

type Rgb = [number, number, number];

function rgbOf(hex: string): Rgb {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h.slice(0, 6);
  const n = Number.parseInt(full, 16);
  return Number.isNaN(n) ? [255, 255, 255] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const css = (c: Rgb, alpha = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** How a relief is lit and coloured. */
export interface ReliefStyle {
  /**
   * The raised dots' colour as `#rrggbb`: one, or several swept around the grid's centre (the mythic's four tones, like
   * its turning frame).
   */
  colors: readonly string[];
  /** Light paper (the antimatter palette's): the dots are dark ink and the shadows soft. */
  inverted?: boolean;
  /** Strength of the faint debossed marks at the empty positions, 0–1 (1 by default). */
  blanks?: number;
  /** A soft glow of the dots' own colour under them, 0–1 (0.6 on dark paper, none on light paper by default). */
  glow?: number;
}

const SWEEP_STEPS = 36;

/** The colour at `t` (0–1) of a cyclic sweep through `stops`. */
function sweep(stops: readonly Rgb[], t: number): Rgb {
  const f = (((t % 1) + 1) % 1) * stops.length;
  const i = Math.floor(f);
  return mixRgb(stops[i % stops.length]!, stops[(i + 1) % stops.length]!, f - i);
}

/**
 * Whether the canvas really blurs (`ctx.filter`): a browser without it would only stamp a sharp copy, and one that
 * refuses it (it can throw) simply gets no glow; the relief never depends on it.
 */
function canBlur(ctx: CanvasRenderingContext2D): boolean {
  if (typeof CanvasRenderingContext2D === 'undefined' || !('filter' in CanvasRenderingContext2D.prototype)) return false;
  try {
    const before = ctx.filter;
    ctx.filter = 'blur(1px)';
    const ok = ctx.filter === 'blur(1px)';
    ctx.filter = before;
    return ok;
  } catch {
    return false;
  }
}

/**
 * The options of a scratch canvas drawn into `ctx`: in memory when `ctx` is (the 3D inspector's faces), so its copy never
 * reads back from the GPU; the browser's choice when `ctx` is on screen (a card), so it stays on the GPU.
 */
function scratchOf(ctx: CanvasRenderingContext2D): CanvasRenderingContext2DSettings | undefined {
  return ctx.getContextAttributes?.().willReadFrequently ? { willReadFrequently: true } : undefined;
}

function circle(path: Path2D, x: number, y: number, r: number): void {
  path.moveTo(x + r, y);
  path.arc(x, y, r, 0, Math.PI * 2);
}

/**
 * Paints `lines` (a braille text) as embossed dots on a grid that fills `box`: each raised dot lit from the top left,
 * with its shadow down-right and the style's colour; the empty positions as faint debossed marks, so the grid reads as
 * embossed paper. Nothing is painted outside `box` (the paper behind is the caller's). Returns the grid it used.
 */
export function drawBrailleRelief(ctx: CanvasRenderingContext2D, lines: string | readonly string[], box: Box, style: ReliefStyle): ReliefGrid {
  const cells = brailleCells(lines);
  const g = reliefGrid(box, Math.max(cells.cols, 1), Math.max(cells.rows, 1));
  const inverted = style.inverted ?? false;
  // The debossed grid fades out on a fine pitch (under 3 px), where it would only be a mesh over the paper.
  const blanks = (style.blanks ?? 1) * Math.min(1, Math.max(0, (g.pitch - 1.5) / 1.5));
  const glow = style.glow ?? (inverted ? 0 : 0.6);
  const stops = (style.colors.length > 0 ? style.colors : ['#ffffff']).map(rgbOf);
  const r = g.radius;
  const cx = (dotCentre(g, 0, 0, 0, 0)[0] + dotCentre(g, g.cols - 1, 0, 1, 0)[0]) / 2;
  const cy = (dotCentre(g, 0, 0, 0, 0)[1] + dotCentre(g, 0, g.rows - 1, 0, 3)[1]) / 2;
  const bucketOf = (x: number, y: number) =>
    stops.length === 1 ? 0 : Math.floor(((Math.atan2(y - cy, x - cx) / (Math.PI * 2) + 1.25) % 1) * SWEEP_STEPS) % SWEEP_STEPS;
  const colourOf = (bucket: number) => (stops.length === 1 ? stops[0]! : sweep(stops, bucket / SWEEP_STEPS));

  // Every mark is batched into a few paths, one fill each: a sheet has 9216 positions.
  const blankDark = new Path2D();
  const blankLight = new Path2D();
  const shadow = new Path2D();
  const buckets = new Map<number, { rim: Path2D; body: Path2D; light: Path2D; spec: Path2D }>();
  const br = r * 0.55;
  eachDot(cells, g, (x, y, raised) => {
    if (!raised) {
      circle(blankLight, x + 0.05 * g.pitch, y + 0.07 * g.pitch, br);
      circle(blankDark, x, y, br);
      return;
    }
    circle(shadow, x + SHADOW.dx * g.pitch, y + SHADOW.dy * g.pitch, r * SHADOW.r);
    const b = bucketOf(x, y);
    let set = buckets.get(b);
    if (!set) buckets.set(b, (set = { rim: new Path2D(), body: new Path2D(), light: new Path2D(), spec: new Path2D() }));
    circle(set.rim, x, y, r);
    circle(set.body, x - 0.07 * r, y - 0.09 * r, r * 0.8);
    circle(set.light, x - 0.26 * r, y - 0.3 * r, r * 0.46);
    circle(set.spec, x - 0.36 * r, y - 0.4 * r, r * 0.2);
  });

  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();

  // The paper's grid: pressed in, so lit on its lower right edge.
  if (blanks > 0) {
    ctx.fillStyle = inverted ? `rgba(255,255,255,${0.75 * blanks})` : `rgba(255,255,255,${0.05 * blanks})`;
    ctx.fill(blankLight);
    ctx.fillStyle = inverted ? `rgba(80,62,44,${0.16 * blanks})` : `rgba(0,0,0,${0.42 * blanks})`;
    ctx.fill(blankDark);
  }

  // The glow: the dots in their colour, blurred, added to the paper (dark paper only lights up).
  if (glow > 0 && buckets.size > 0 && typeof document !== 'undefined' && canBlur(ctx)) {
    const layer = document.createElement('canvas');
    layer.width = Math.ceil(box.w);
    layer.height = Math.ceil(box.h);
    const lctx = layer.getContext('2d', scratchOf(ctx));
    if (lctx) {
      lctx.translate(-box.x, -box.y);
      for (const [b, set] of buckets) {
        lctx.fillStyle = css(colourOf(b));
        lctx.fill(set.rim);
      }
      ctx.save();
      ctx.globalAlpha = glow;
      ctx.globalCompositeOperation = inverted ? 'multiply' : 'lighter';
      ctx.filter = `blur(${Math.max(1, g.pitch * 1.3).toFixed(2)}px)`;
      ctx.drawImage(layer, box.x, box.y);
      ctx.restore();
    }
  }

  // Below a radius of 1.6 px the shading cannot show: a shadow and a dark rim would only dim the dot, so it gets none.
  const tiny = r < 1.6;
  if (!tiny) {
    ctx.fillStyle = inverted ? 'rgba(48,32,64,.4)' : 'rgba(0,0,0,.62)';
    ctx.fill(shadow);
  }
  const rimShade = tiny ? 0 : inverted ? 0.35 : 0.45;
  for (const [b, set] of buckets) {
    const c = colourOf(b);
    ctx.fillStyle = css(mixRgb(c, BLACK, rimShade));
    ctx.fill(set.rim);
    ctx.fillStyle = css(inverted ? c : mixRgb(c, WHITE, 0.12));
    ctx.fill(set.body);
    ctx.fillStyle = css(mixRgb(c, WHITE, inverted ? 0.35 : 0.55));
    ctx.fill(set.light);
    ctx.fillStyle = css(mixRgb(c, WHITE, inverted ? 0.7 : 0.9), 0.9);
    ctx.fill(set.spec);
  }
  ctx.restore();
  return g;
}

/**
 * The tangent-space normal of a dome of radius `r` at (`dx`, `dy`) from its centre (canvas axes: y grows downwards), as
 * the bytes of a normal map in the OpenGL convention three.js reads (green is up). `depth` > 0 raises the dome, < 0
 * presses it in; outside the dome the paper is flat (128, 128, 255). The height is `depth · r · (1 − ρ²)²`.
 */
export function domeNormal(dx: number, dy: number, r: number, depth: number): [number, number, number] {
  const rho2 = (dx * dx + dy * dy) / (r * r);
  if (rho2 >= 1) return [128, 128, 255];
  const k = 4 * depth * (1 - rho2);
  const nx = (k * dx) / r;
  const ny = (-k * dy) / r;
  const len = Math.hypot(nx, ny, 1);
  const byte = (v: number) => Math.round((v / len) * 127.5 + 127.5);
  return [byte(nx), byte(ny), byte(1)];
}

const RAISED_DEPTH = 0.6;
const BLANK_DEPTH = -0.18;

/** A dome's normals as a sprite, its centre at (`fx`, `fy`) inside the first pixel (the subpixel phase), on a canvas made with `options`. */
function domeSprite(r: number, depth: number, fx: number, fy: number, options: CanvasRenderingContext2DSettings | undefined): HTMLCanvasElement {
  const size = Math.ceil(2 * r) + 3;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', options)!;
  const img = ctx.createImageData(size, size);
  const centre = Math.floor(size / 2);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const dx = px + 0.5 - (centre + fx);
      const dy = py + 0.5 - (centre + fy);
      if (dx * dx + dy * dy >= r * r) continue;
      const [nr, ng, nb] = domeNormal(dx, dy, r, depth);
      const i = 4 * (py * size + px);
      img.data[i] = nr;
      img.data[i + 1] = ng;
      img.data[i + 2] = nb;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * The same grid as `drawBrailleRelief` as a tangent-space normal map (for a lit 3D relief): `box` flat (128, 128, 255),
 * each raised dot a dome and, with `blanks`, each empty position a shallow dimple. Returns the grid it used.
 */
export function drawBrailleNormal(ctx: CanvasRenderingContext2D, lines: string | readonly string[], box: Box, { blanks = true }: { blanks?: boolean } = {}): ReliefGrid {
  const cells = brailleCells(lines);
  const g = reliefGrid(box, Math.max(cells.cols, 1), Math.max(cells.rows, 1));
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  ctx.fillStyle = 'rgb(128,128,255)';
  ctx.fillRect(box.x, box.y, box.w, box.h);
  // One sprite per subpixel phase (an eighth of a pixel), so every dot is the exact dome at its own position.
  const sprites = new Map<string, HTMLCanvasElement>();
  const scratch = scratchOf(ctx);
  eachDot(cells, g, (x, y, raised) => {
    if (!raised && !blanks) return;
    const r = raised ? g.radius : g.radius * 0.55;
    const depth = raised ? RAISED_DEPTH : BLANK_DEPTH;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = Math.round((x - ix) * 8) / 8;
    const fy = Math.round((y - iy) * 8) / 8;
    const key = `${raised ? 1 : 0}:${fx}:${fy}`;
    let sprite = sprites.get(key);
    if (!sprite) sprites.set(key, (sprite = domeSprite(r, depth, fx, fy, scratch)));
    const centre = Math.floor(sprite.width / 2);
    ctx.drawImage(sprite, ix - centre, iy - centre);
  });
  ctx.restore();
  return g;
}
