// The season on the landing (portada v2, PR 2), once the server has written it: the hero's countdown, which turns into
// «Ya disponible» at zero without a reload, and the skins' carousel. Both pages work without it: the server's
// countdown is right when the page loads, and every skin is there to pick.
// Everything is set through text, attributes, classes and CSSOM, which the server's CSP allows.

import { countdownParts, step, stripFrames } from './season-clock';

/** How long each skin stays before the next (the bar under the controls fills meanwhile). */
const DWELL_MS = 2600;
const CD_KEYS = ['d', 'h', 'm', 's'] as const;

/** The season's countdown and skins' carousel, when the server wrote a season into the home (nothing otherwise). */
export function startSeason({ reduce }: { reduce: MediaQueryList }): void {
  countdown();
  skins(reduce);
}

function countdown() {
  const soon = document.querySelector<HTMLElement>('.ss-soon[data-starts]');
  const at = Date.parse(soon?.dataset.starts ?? '');
  if (!soon || !Number.isFinite(at)) return;
  const live = document.querySelector<HTMLElement>('.ss-hero .ss-live');
  const cells = CD_KEYS.map((k) => [k, soon.querySelector<HTMLElement>(`[data-cd="${k}"]`)] as const);
  let timer = 0;
  const tick = () => {
    const left = at - Date.now();
    if (left <= 0) {
      soon.hidden = true;
      if (live) live.hidden = false;
      clearInterval(timer);
      return;
    }
    const parts = countdownParts(left);
    for (const [k, cell] of cells) if (cell && cell.textContent !== parts[k]) cell.textContent = parts[k];
  };
  tick();
  timer = window.setInterval(tick, 1000);
}

/** A strip's frames, once its image is known: the box gets --n and starts stepping through them. */
function animateStrip(img: HTMLImageElement) {
  const set = () => {
    const box = img.parentElement;
    if (!box) return;
    const n = stripFrames(img.naturalWidth, img.naturalHeight);
    box.style.setProperty('--n', String(n));
    box.classList.toggle('run', n > 1);
  };
  img.addEventListener('load', set);
  if (img.complete) set();
}

function skins(reduce: MediaQueryList) {
  const panel = document.querySelector<HTMLElement>('[data-skins]');
  if (!panel) return;
  const opts = [...panel.querySelectorAll<HTMLButtonElement>('.ss-opt')];
  const big = panel.querySelector<HTMLImageElement>('.ss-big img');
  const name = panel.querySelector<HTMLElement>('.ss-name');
  const tags = panel.querySelector<HTMLElement>('.ss-tags');
  const bar = panel.querySelector<HTMLElement>('.ss-bar i');
  const pause = panel.querySelector<HTMLButtonElement>('[data-pause]');
  if (!opts.length || !big || !name || !tags) return;
  for (const img of panel.querySelectorAll<HTMLImageElement>('.ss-spr img')) animateStrip(img);

  let current = 0;
  // Stopped by the visitor (a pick of theirs, or pause; with reduced motion until they press play), held while the
  // pointer or the keyboard's focus is on the panel or while it is off screen (a click leaves the focus on a button
  // without holding it: only a visible focus does).
  let stopped = reduce.matches;
  let hovered = false;
  let focused = false;
  let seen = false;
  let timer: Animation | null = null;
  const held = () => hovered || focused || !seen;

  const restart = () => {
    timer?.cancel();
    timer = null;
    if (stopped || !bar) return;
    timer = bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: DWELL_MS });
    if (held()) timer.pause();
    timer.finished.then(
      () => show(step(current, opts.length, 1)),
      () => undefined,
    );
  };
  const show = (i: number) => {
    current = i;
    opts.forEach((o, j) => o.setAttribute('aria-pressed', String(j === i)));
    const o = opts[i]!;
    const src = o.querySelector('img')?.src;
    if (src && big.src !== src) big.src = src;
    name.textContent = o.dataset.name ?? '';
    tags.replaceChildren(
      ...(o.dataset.tags ?? '')
        .split('|')
        .filter(Boolean)
        .map((t) => {
          const span = document.createElement('span');
          span.textContent = t;
          return span;
        }),
    );
    restart();
  };
  const hold = () => {
    if (!timer) return;
    if (held()) timer.pause();
    else timer.play();
  };
  const setStopped = (v: boolean) => {
    stopped = v;
    panel.classList.toggle('paused', v);
    pause?.setAttribute('aria-label', v ? 'Reanudar el carrusel' : 'Pausar el carrusel');
    restart();
  };

  // The visitor's pick stays: the carousel stops until they press play (WAI-ARIA carousel pattern).
  const pick = (i: number) => {
    setStopped(true);
    show(i);
  };
  opts.forEach((o, j) => o.addEventListener('click', () => pick(j)));
  panel.querySelector('[data-prev]')?.addEventListener('click', () => pick(step(current, opts.length, -1)));
  panel.querySelector('[data-next]')?.addEventListener('click', () => pick(step(current, opts.length, 1)));
  pause?.addEventListener('click', () => setStopped(!stopped));
  panel.addEventListener('pointerenter', () => {
    hovered = true;
    hold();
  });
  panel.addEventListener('pointerleave', () => {
    hovered = false;
    hold();
  });
  panel.addEventListener('focusin', (ev) => {
    focused = (ev.target as Element).matches(':focus-visible');
    hold();
  });
  panel.addEventListener('focusout', (ev) => {
    focused = panel.contains(ev.relatedTarget as Node | null);
    hold();
  });
  new IntersectionObserver(
    (entries) => {
      seen = entries.some((e) => e.isIntersecting);
      hold();
    },
    { threshold: 0.3 },
  ).observe(panel);
  setStopped(stopped);
}
