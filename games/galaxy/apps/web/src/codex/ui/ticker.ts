import { type RefObject, useEffect, useState } from 'react';

// One animation clock for the whole Códice (1.1, C1; DESIGN_SYSTEM §8 septvicies): the cards' sprites, the attack
// diagrams and the page's hero all read the same requestAnimationFrame loop, and only while they are on screen (an
// IntersectionObserver), so a section with dozens of cards animates the few you see. Without an observer (old engines,
// jsdom) nothing animates: every drawing keeps its still frame.

type Tick = (t: number) => void;

const subs = new Set<Tick>();
let raf = 0;
let start = 0;

function loop(now: number): void {
  // A frame's stamp is when it began, which can be before the clock started (the first drawing subscribed during it).
  const t = Math.max(0, (now - start) / 1000);
  for (const fn of subs) fn(t);
  raf = subs.size ? requestAnimationFrame(loop) : 0;
}

/** Calls `fn` with the clock's seconds on every frame until the returned function is called. */
export function onTick(fn: Tick): () => void {
  subs.add(fn);
  if (!raf && typeof requestAnimationFrame === 'function') {
    if (!start) start = performance.now();
    raf = requestAnimationFrame(loop);
  }
  return () => {
    subs.delete(fn);
  };
}

/** Whether the element is on screen (false where there is no IntersectionObserver: it never animates there). */
export function useInView(ref: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== 'function') return;
    const io = new IntersectionObserver((list) => setSeen(list.some((e) => e.isIntersecting)));
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return seen;
}
