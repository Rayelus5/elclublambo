import { copy } from '../copy/es';
import { parseRich } from '../perkins/rich';
import { RichText, richPlain } from '../perkins/RichText';

// The Guide's rich text (beta 1.2, G1): PERKINS's marks ([[word|tone]] keywords, {res:kind[:n]} resource chips) plus
// {v:…}, a value read live from the game, drawn in a dashed data frame so the player sees which numbers are the game's
// own. A leading «!» marks a line that is new in this version.

const LIVE = /\{v:([^}]*)\}/;

/** Whether a line is new in this version (a leading «!»). */
export const isNewLine = (s: string) => s.startsWith('!');
const body = (s: string) => (isNewLine(s) ? s.slice(1) : s);

/** A live value in its frame. */
export function LiveValue({ v, tone = '' }: { v: string; tone?: '' | 'big' | 'solar' | 'bad' | 'bigsolar' }) {
  const cls = tone === 'bigsolar' ? ' gd-vbig gd-vsolar' : tone ? ` gd-v${tone}` : '';
  return (
    <span className={`gd-v${cls}`} title={copy.guide.liveTitle}>
      {v}
    </span>
  );
}

/** A line of the Guide drawn: its keywords, chips and live values. */
export function GuideText({ text }: { text: string }) {
  const parts = body(text).split(new RegExp(LIVE.source, 'g'));
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <LiveValue key={i} v={p} /> : p ? <RichText key={i} parts={parseRich(p)} /> : null))}
    </>
  );
}

/** A line as plain words (the search reads it, and the tests). */
export function plainText(text: string): string {
  return richPlain(parseRich(body(text).replace(new RegExp(LIVE.source, 'g'), '$1')));
}
