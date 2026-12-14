import { sfxOut } from '../audio/mixer';
import { tone } from '../audio/synth';

// The waiting room's call (scaling spec, step 3): «Te avisamos con un sonido cuando te toque». Synthesised like every
// effect (the CSP stays as it is), on the effects bus (its volume and «Silenciar todo» apply), louder and longer than a
// notice so a player in another tab hears it: a rising arpeggio that lands on a held high note.

/** Plays the turn's call once. */
export function playTurn(): void {
  const s = sfxOut();
  if (!s) return;
  const t = s.ctx.currentTime + 0.01;
  [523, 659, 784, 1047].forEach((hz, i) => tone(s.ctx, s.out, t + i * 0.11, hz, hz, 0.24, 0.2, 'triangle'));
  tone(s.ctx, s.out, t + 0.44, 1568, 1568, 0.7, 0.12, 'triangle');
  tone(s.ctx, s.out, t + 0.44, 2093, 2093, 0.5, 0.04, 'sine');
}
