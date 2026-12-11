import type { CSSProperties } from 'react';
import { Dialog } from '../ui/Dialog';
import { PerkinsPortrait } from './Portrait';

// The end of the tutorial (tutorial v2): PERKINS pleased, a title in Terminal, one line and one button, in the middle
// of falling confetti (none with reduced motion). The tour plays its chord when it opens.

/** Where each piece of confetti falls from, how late and how fast: scattered, but the same every time. */
const CONFETTI = Array.from({ length: 36 }, (_, i) => ({ x: (i * 37) % 100, delay: -(((i * 53) % 24) / 10), dur: 1.8 + ((i * 29) % 12) / 10, turn: (i * 71) % 360 }));

export function PerkinsCelebration({ title, text, ok, onClose }: { title: string; text: string; ok: string; onClose: () => void }) {
  return (
    <Dialog title={title} className="pk-celebrate" onClose={onClose}>
      <span className="pk-confetti" aria-hidden="true">
        {CONFETTI.map((c, i) => (
          <i key={i} style={{ '--x': `${c.x}%`, '--delay': `${c.delay}s`, '--dur': `${c.dur}s`, '--turn': `${c.turn}deg` } as CSSProperties} />
        ))}
      </span>
      <span className="pk-por big" aria-hidden="true">
        <PerkinsPortrait mood="happy" />
      </span>
      <p>{text}</p>
      <div className="modal-actions">
        <button type="button" className="lip pill pill-solar" onClick={onClose} data-autofocus>
          {ok}
        </button>
      </div>
    </Dialog>
  );
}
