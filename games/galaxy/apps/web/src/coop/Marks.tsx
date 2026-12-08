import { COOP_MARKS, type CoopMark } from '@galaxy/shared';
import type { CSSProperties } from 'react';
import type { Camera } from '../arena/stage/camera';
import { copy } from '../copy/es';

// Quick marks in a group run (multiplayer plan, phase 6c): a tap of Q marks «Aquí» where the pointer is; held, a wheel
// of four opens there (Aquí to the left, Ayuda up, A la baliza right, Cuidado down) and releasing Q towards one sends
// it. Every mark shows on everyone's screen for a few seconds in its player's colour, with their name: a world card
// (arena/hud/pins.ts, plan del lote 1.1), a pin on the spot or, off the screen, a card at its edge with an arrow.

const m = copy.coop.marks;
export const MARK_SHOW_MS = 4500;
/** How far the pointer must move from where Q was pressed to pick a direction of the wheel. */
const DEADZONE = 30;

export interface ShownMark {
  id: number;
  slot: number;
  kind: CoopMark;
  x: number;
  y: number;
  at: number;
}

/** The wheel's choice for a pointer moved (dx, dy) screen pixels from where Q went down. */
export function markFrom(dx: number, dy: number): CoopMark {
  if (Math.hypot(dx, dy) < DEADZONE) return 'here';
  if (Math.abs(dy) > Math.abs(dx)) return dy < 0 ? 'help' : 'danger';
  return dx > 0 ? 'beacon' : 'here';
}

/** A screen point to a world point, through the arena camera (the field is centred in the canvas). */
export function toWorld(cam: Camera, rect: { left: number; top: number; height: number }, p: { x: number; y: number }): { x: number; y: number } {
  return {
    x: cam.x + (p.x - rect.left - cam.bars - (cam.worldW * cam.zoom) / 2) / cam.zoom,
    y: cam.y + (p.y - rect.top - rect.height / 2) / cam.zoom,
  };
}

const POS: Record<CoopMark, string> = { here: 'left', help: 'up', beacon: 'right', danger: 'down' };

export function MarkWheel({ at, choice }: { at: { x: number; y: number }; choice: CoopMark }) {
  return (
    <div className="mark-wheel" role="menu" aria-label={m.wheel} style={{ left: `${Math.round(at.x)}px`, top: `${Math.round(at.y)}px` } as CSSProperties}>
      {COOP_MARKS.map((k) => (
        <span key={k} role="menuitemradio" aria-checked={choice === k} className={`mark-option ${POS[k]} k-${k}${choice === k ? ' on' : ''}`}>
          {m.kinds[k]}
        </span>
      ))}
    </div>
  );
}
