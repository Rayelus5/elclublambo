import { useEffect, useRef } from 'react';
import { useReducedMotion } from '../ui/motion';
import portrait from './portrait.png';

// PERKINS's face (tutorial v2): the 32×32 pixel-art strip painted in Aseprite (art/perkins/paint-perkins.lua), eight
// frames: 0 idle, 1 blink, 2–4 talking (an equaliser for a mouth), 5 thinking, 6 happy, 7 idle with the antenna's tip
// off. One animation loop drives every portrait on screen; with reduced motion each mood is one still frame.

export type PerkinsMood = 'idle' | 'talk' | 'think' | 'happy';

const FRAMES = 8;
const TALK = [2, 3, 4, 3];

interface Face {
  el: HTMLElement;
  mood: PerkinsMood;
  reduced: boolean;
  t: number;
  blinkAt: number;
}

const faces = new Set<Face>();
let looping = false;
let last = 0;

function frameOf(f: Face): number {
  if (f.reduced || f.mood === 'think' || f.mood === 'happy') return f.mood === 'think' ? 5 : f.mood === 'happy' ? 6 : 0;
  if (f.mood === 'talk') return TALK[Math.floor(f.t * 9) % TALK.length]!;
  if (f.t > f.blinkAt) {
    if (f.t > f.blinkAt + 0.13) f.blinkAt = f.t + 2.5 + Math.random() * 2.5;
    return 1;
  }
  return Math.floor(f.t * 1.2) % 3 === 2 ? 7 : 0;
}

function paint(f: Face): void {
  f.el.style.backgroundPositionX = `${(frameOf(f) / (FRAMES - 1)) * 100}%`;
}

function tick(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (const f of faces) {
    f.t += dt;
    paint(f);
  }
  if (faces.size) requestAnimationFrame(tick);
  else looping = false;
}

export function PerkinsPortrait({ mood = 'idle', className = '' }: { mood?: PerkinsMood; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const face: Face = { el, mood, reduced, t: 0, blinkAt: 1.5 + Math.random() * 2 };
    paint(face);
    if (reduced || typeof requestAnimationFrame !== 'function') return;
    faces.add(face);
    if (!looping) {
      looping = true;
      last = performance.now();
      requestAnimationFrame(tick);
    }
    return () => {
      faces.delete(face);
    };
  }, [mood, reduced]);
  return <span ref={ref} className={`pk-face ${className}`} style={{ backgroundImage: `url(${portrait})` }} aria-hidden="true" />;
}
