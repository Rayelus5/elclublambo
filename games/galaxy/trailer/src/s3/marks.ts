// What the footage captures wrote about their clips (src/s3/marks-*.json, filled by capture/*.capture.tsx): each
// clip's real length, its key moments and, for menu clips, where the vertical's 1080×1080 square sits. Every lookup
// falls back to a sensible default, so the edit works before (and without) any marks.

import arena from './marks-arena.json';
import ui from './marks-ui.json';
import { FOOTAGE, type FootageId } from './plan';

interface Mark {
  frames?: number;
  /** A frame, or a stretch [from, to] (or a list of them: the first counts), by name. */
  moments?: Record<string, unknown>;
  square?: unknown;
}

const MARKS: Record<string, Mark | undefined> = { ...(arena as Record<string, Mark>), ...(ui as Record<string, Mark>) };

/** The marks of a clip; the vertical looks for its own `<id>-v` entry first (arena clips are recorded twice). */
function markOf(id: FootageId, vertical: boolean): Mark | undefined {
  return (vertical ? MARKS[`${id}-v`] : undefined) ?? MARKS[id];
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A moment's frame: the number itself, or where its (first) stretch starts. */
const start = (v: unknown): number | null => (num(v) ? v : Array.isArray(v) && v.length ? start(v[0]) : null);

/** How many frames the clip really has (the marks), else what the plan asked for. */
export function clipFrames(id: FootageId, vertical = false): number {
  const f = markOf(id, vertical)?.frames;
  return num(f) && f > 0 ? Math.floor(f) : FOOTAGE[id].frames;
}

/**
 * The frame of a key moment in a clip: the first of `names` the marks have (exact name first, then any moment whose
 * name contains it, ignoring case), else `fallback`.
 */
export function moment(id: FootageId, names: readonly string[], fallback: number, vertical = false): number {
  const m = markOf(id, vertical)?.moments ?? markOf(id, false)?.moments;
  if (m) {
    for (const n of names) {
      const f = start(m[n]);
      if (f !== null) return f;
    }
    const keys = Object.keys(m);
    for (const n of names) {
      const k = keys.find((key) => key.toLowerCase().includes(n.toLowerCase()) && start(m[key]) !== null);
      if (k) return start(m[k])!;
    }
  }
  return fallback;
}

/**
 * Where the vertical's 1080×1080 square sits in a 1920×1080 menu clip at clip frame `frame` (its top-left corner, at
 * 1×). The marks say a list of {from, x, y} (the square moves at `from`); a single {x, y}, {left, top}, {cx, cy} (its
 * centre) or [x, y] also works. By default it is centred.
 */
export function square(id: FootageId, frame = 0): { x: number; y: number } {
  const s = markOf(id, false)?.square;
  let x = 420;
  let y = 0;
  const read = (o: unknown) => {
    if (Array.isArray(o) && num(o[0]) && num(o[1])) [x, y] = [o[0], o[1]];
    else if (o && typeof o === 'object') {
      const r = o as Record<string, unknown>;
      if (num(r.cx) && num(r.cy)) [x, y] = [r.cx - 540, r.cy - 540];
      else if (num(r.x)) [x, y] = [r.x, num(r.y) ? r.y : 0];
      else if (num(r.left)) [x, y] = [r.left, num(r.top) ? r.top : 0];
    }
  };
  if (Array.isArray(s) && s.length && typeof s[0] === 'object') {
    // The entry in force at this frame: the last one that has started.
    const list = (s as Record<string, unknown>[]).filter((e) => e && typeof e === 'object').sort((a, b) => (num(a.from) ? a.from : 0) - (num(b.from) ? b.from : 0));
    let pick = list[0];
    for (const e of list) if ((num(e.from) ? e.from : 0) <= frame) pick = e;
    read(pick);
  } else read(s);
  return { x: Math.round(Math.min(840, Math.max(0, x))), y: Math.round(Math.min(0, Math.max(0, y))) };
}
