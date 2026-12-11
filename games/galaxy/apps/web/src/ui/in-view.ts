import { type RefObject, useEffect, useState, useSyncExternalStore } from 'react';

// Whether something is seen: on screen (an IntersectionObserver) and the page visible. The Códice's drawings play only
// on screen (codex/ui/ticker), and the screens' CSS loops (a room's strip, a glow, a probe hovering on its pad) pause
// when nobody sees them (beta 1.2, M2), so a hidden tab or a page scrolled past stops repainting them.

/** Whether the element is on screen, `fallback` where there is no IntersectionObserver (and until it first answers). */
export function useInView(ref: RefObject<Element | null>, fallback = false): boolean {
  const [seen, setSeen] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== 'function') return;
    const io = new IntersectionObserver((list) => setSeen(list.some((e) => e.isIntersecting)));
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return seen;
}

const onVisibility = (fn: () => void) => {
  document.addEventListener('visibilitychange', fn);
  return () => document.removeEventListener('visibilitychange', fn);
};

/** Whether the page is hidden (another tab, the window minimised). */
export function usePageHidden(): boolean {
  return useSyncExternalStore(
    onVisibility,
    () => document.hidden,
    () => false,
  );
}

/**
 * Whether the element's CSS loops should play: it is on screen and the page is visible. Where there is no
 * IntersectionObserver they always play while the page shows (an old engine never freezes them for good).
 */
export function useLoopsOn(ref: RefObject<Element | null>): boolean {
  const seen = useInView(ref, true);
  const hidden = usePageHidden();
  return seen && !hidden;
}
