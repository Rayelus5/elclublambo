import { parseRich } from '../perkins/rich';
import { RichText, richPlain } from '../perkins/RichText';

// The Guide's rich text (beta 1.2, G1; Guía limpia, G1): PERKINS's marks ([[word|tone]] keywords, {res:kind[:n]}
// resource chips) plus {v:…}, a value read live from the game. Values are plain bold numbers: one quiet line at the
// chapter's foot says they come from the game.

const LIVE = /\{v:([^}]*)\}/;

/** A live value: a bold number, in the text's colour or in a tone. */
export function LiveValue({ v, tone = '' }: { v: string; tone?: '' | 'big' | 'solar' | 'bad' | 'bigsolar' }) {
  const cls = tone === 'bigsolar' ? ' gd-vbig gd-vsolar' : tone ? ` gd-v${tone}` : '';
  return <b className={`gd-v${cls}`}>{v}</b>;
}

/** A line of the Guide drawn: its keywords, chips and live values. */
export function GuideText({ text }: { text: string }) {
  const parts = text.split(new RegExp(LIVE.source, 'g'));
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <LiveValue key={i} v={p} /> : p ? <RichText key={i} parts={parseRich(p)} /> : null))}
    </>
  );
}

/** A line as plain words (the search reads it, and the tests). */
export function plainText(text: string): string {
  return richPlain(parseRich(text.replace(new RegExp(LIVE.source, 'g'), '$1')));
}
