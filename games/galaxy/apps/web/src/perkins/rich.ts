// PERKINS's rich text (tutorial v2, DESIGN_SYSTEM «PERKINS y el tutorial»): a tiny markup the copy writes and
// RichText draws as React elements (never HTML strings, for the CSP).
//   {res:kind}     a resource chip with its icon and colour: «componentes»
//   {res:kind:n}   the same with an amount: «30 componentes»
//   [[word]]       a keyword (an action or a button) in ice
//   [[word|tone]]  a keyword in a tone: solar for places and rooms, nova, terminal, uv, sky
// Amounts the admin can change are never written in the copy: the text functions take them from the server.

export const RICH_RESOURCES = ['coins', 'dust', 'signal', 'material', 'components'] as const;
export type RichResource = (typeof RICH_RESOURCES)[number];

export const KEYWORD_TONES = ['ice', 'solar', 'nova', 'terminal', 'uv', 'sky'] as const;
export type KeywordTone = (typeof KEYWORD_TONES)[number];

export type RichPart = { t: 'text'; v: string } | { t: 'kw'; v: string; tone: KeywordTone } | { t: 'res'; kind: RichResource; n: number | null };

const MARK = /\{res:([a-z]+)(?::(\d+))?\}|\[\[([^\]|]+)(?:\|([a-z]+))?\]\]/g;

export function parseRich(s: string): RichPart[] {
  const out: RichPart[] = [];
  const text = (v: string) => {
    if (!v) return;
    const last = out[out.length - 1];
    if (last?.t === 'text') last.v += v;
    else out.push({ t: 'text', v });
  };
  let at = 0;
  for (const m of s.matchAll(MARK)) {
    text(s.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1] !== undefined) {
      if ((RICH_RESOURCES as readonly string[]).includes(m[1])) out.push({ t: 'res', kind: m[1] as RichResource, n: m[2] === undefined ? null : Number(m[2]) });
      else text(m[0]);
    } else {
      const tone = m[4] ?? 'ice';
      if ((KEYWORD_TONES as readonly string[]).includes(tone)) out.push({ t: 'kw', v: m[3]!, tone: tone as KeywordTone });
      else text(m[0]);
    }
  }
  text(s.slice(at));
  return out;
}

/** How long a text is for the typewriter: a letter is one, a chip is one (it pops in whole). */
export function richUnits(parts: readonly RichPart[]): number {
  return parts.reduce((n, p) => n + (p.t === 'res' ? 1 : p.v.length), 0);
}

/** The first `n` units of a text, as parts (a keyword cut in the middle keeps its tone). */
export function richSlice(parts: readonly RichPart[], n: number): RichPart[] {
  const out: RichPart[] = [];
  let left = n;
  for (const p of parts) {
    if (left <= 0) break;
    if (p.t === 'res') {
      out.push(p);
      left -= 1;
    } else if (p.v.length <= left) {
      out.push(p);
      left -= p.v.length;
    } else {
      out.push({ ...p, v: p.v.slice(0, left) });
      left = 0;
    }
  }
  return out;
}

/** The unit at a position: a chip, or a letter. */
export function richUnitAt(parts: readonly RichPart[], i: number): { chip: true } | { chip: false; ch: string } | null {
  let left = i;
  for (const p of parts) {
    if (p.t === 'res') {
      if (left === 0) return { chip: true };
      left -= 1;
    } else if (left < p.v.length) return { chip: false, ch: p.v[left]! };
    else left -= p.v.length;
  }
  return null;
}
