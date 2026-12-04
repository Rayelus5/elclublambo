import { useCallback, useEffect, useState } from 'react';
import { playPerkins } from './perkins-sfx';
import { richUnitAt, richUnits, type RichPart } from './rich';

// PERKINS types (tutorial v2): a letter every 17 ms, a breath after a comma or a full stop, a chip popping in whole.
// His voice ticks softly every few letters and pops with each chip. `finish` shows it all at once (a press on the
// card); `instant` (reduced motion) never types. A new text starts over.

const LETTER = 17;
const PAUSE = 70;
const CHIP = 90;

export function useTypewriter(parts: readonly RichPart[], { instant = false, voice = true }: { instant?: boolean; voice?: boolean } = {}) {
  const total = richUnits(parts);
  const [state, setState] = useState({ parts, shown: 0 });
  let shown = state.shown;
  if (state.parts !== parts) {
    shown = 0;
    setState({ parts, shown: 0 });
  }
  const done = instant || shown >= total;

  useEffect(() => {
    if (done) return;
    const prev = shown > 0 ? richUnitAt(parts, shown - 1) : null;
    const wait = !prev ? LETTER : prev.chip ? CHIP : /[.,:;?!]/.test(prev.ch) ? PAUSE : LETTER;
    const id = setTimeout(() => {
      const unit = richUnitAt(parts, shown);
      if (voice && unit) {
        if (unit.chip) playPerkins('pop');
        else if (unit.ch !== ' ' && shown % 3 === 0) playPerkins('tick');
      }
      setState((s) => (s.parts === parts ? { parts, shown: s.shown + 1 } : s));
    }, wait);
    return () => clearTimeout(id);
  }, [parts, shown, done, voice]);

  const finish = useCallback(() => setState({ parts, shown: total }), [parts, total]);
  return { shown: done ? total : shown, done, finish };
}
