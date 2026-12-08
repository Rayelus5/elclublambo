import { createElement, Fragment } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { Comms } from '../../src/arena/hud/Comms';
import { createComms, radioLine } from '../../src/arena/notices';
import { copy } from '../../src/copy/es';
import { PerkinsCelebration } from '../../src/perkins/Celebration';
import { PerkinsCard } from '../../src/perkins/PerkinsCard';
import { CycleDiagram, MaterialVsComponents } from '../../src/perkins/StationDiagrams';
import '../../src/styles/app.css';

// PERKINS in a real browser (tutorial v2): his cards (an info step, an action step docked, a wide one), the radio of
// the first run and the tutorial's end. Each fits the screen, his face is drawn from its strip, the card keeps the size
// of its whole text while it types, and the chips sit on the line. VITE_TOUR_SHOTS=1 saves them.

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
});

const t = copy.tour;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function mount(node: Parameters<typeof createElement>[0], props: Record<string, unknown>) {
  document.body.style.cssText = 'margin:0;background:radial-gradient(circle at 30% 20%,#1b1f55,#070a1c 70%);min-height:100vh;';
  const host = document.createElement('div');
  host.style.cssText = 'position:relative;min-height:100vh;';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => root!.render(createElement(node, props)));
  return host;
}

for (const [w, h] of [
  [1280, 720],
  [1920, 1080],
] as const) {
  test(`las tarjetas de PERKINS se escriben sin crecer y caben a ${w}×${h}`, async () => {
    await page.viewport(w, h);
    const host = mount(Fragment, {
      children: [
        createElement('div', { key: 'a', style: { position: 'absolute', left: 40, top: 40 } }, createElement(PerkinsCard, { text: t.station.gift(30), chapter: t.chapters.station, next: { label: t.next, onClick: () => {} }, secondary: { label: t.skip, onClick: () => {} } })),
        createElement('div', { key: 'b', style: { position: 'absolute', left: 520, top: 40 } }, createElement(PerkinsCard, { text: t.scanner.pull, chapter: t.chapters.scanner, hint: t.scanner.pullHint, size: 'compact', secondary: { label: t.skip, onClick: () => {} } })),
        createElement('div', { key: 'c', style: { position: 'absolute', left: 40, top: 330 } }, createElement(PerkinsCard, { text: t.hub.wallet, chapter: t.chapters.hub, size: 'wide', next: { label: t.next, onClick: () => {} } })),
      ],
    });
    const cards = [...host.querySelectorAll<HTMLElement>('.pk-card')];
    expect(cards).toHaveLength(3);
    // Measured once its entrance (a small scale) is over and its fonts are in, by its layout height (a scale does not
    // change it): on a slow machine 500 ms caught the entrance halfway.
    await document.fonts.ready;
    await Promise.all(cards.flatMap((c) => c.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished)));
    const before = cards.map((c) => c.offsetHeight);
    if (import.meta.env['VITE_TOUR_SHOTS']) await page.screenshot({ path: `__shots__/perkins-typing-${w}.png` });
    // On a whole shard the last letters came up to 4.1 s after the entrance (measured), past a fixed 3.5 s.
    await expect.poll(() => cards.filter((c) => c.querySelector('.pk-caret')).length, { timeout: 10_000, interval: 50 }).toBe(0);
    // Typed out: the same size as while typing (the hidden copy of the text holds it).
    cards.forEach((c, i) => expect(Math.abs(c.offsetHeight - before[i]!)).toBeLessThan(1));
    for (const c of cards) {
      expect(c.querySelector('.pk-caret')).toBeNull();
      expect(c.querySelector('.pk-typed')!.textContent).toBe(c.querySelector('.sr-only')!.textContent);
      const r = c.getBoundingClientRect();
      expect(r.right).toBeLessThanOrEqual(w);
      expect(r.bottom).toBeLessThanOrEqual(h);
      // His face: the strip as a background, eight frames wide.
      const face = getComputedStyle(c.querySelector('.pk-face')!);
      expect(face.backgroundImage).toContain('url(');
      expect(face.backgroundSize).toBe('800% 100%');
    }
    // A chip sits on its line, as tall as about one and a half letters.
    const chip = host.querySelector<HTMLElement>('.pk-typed .pk-res.k-components')!;
    expect(chip.getBoundingClientRect().height).toBeLessThan(32);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    if (import.meta.env['VITE_TOUR_SHOTS']) await page.screenshot({ path: `__shots__/perkins-cards-${w}.png` });
  });

  test(`la tarjeta del tour acoplada va abajo a la derecha a ${w}×${h}`, async () => {
    await page.viewport(w, h);
    mount(Fragment, {
      children: createElement(
        'div',
        { className: 'tour docked' },
        createElement(PerkinsCard, { className: 'tour-card action', style: { right: 24, bottom: 24 }, size: 'compact', text: t.scanner.reveal, chapter: t.chapters.scanner, secondary: { label: t.skip, onClick: () => {} } }),
      ),
    });
    // Measured once its entrance (a slide up) is over: on a slow machine 600 ms caught it halfway.
    const card = document.querySelector<HTMLElement>('.tour-card')!;
    await Promise.all(card.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished));
    const r = card.getBoundingClientRect();
    expect(Math.round(w - r.right)).toBe(24);
    expect(Math.round(h - r.bottom)).toBe(24);
    expect(r.top).toBeGreaterThan(0);
  });

  test(`el ciclo de la estación y material frente a componentes caben en su tarjeta ancha a ${w}×${h}`, async () => {
    await page.viewport(w, h);
    const host = mount(Fragment, {
      children: [
        createElement('div', { key: 'c', style: { position: 'absolute', left: 24, top: 24 } }, createElement(PerkinsCard, { text: t.station.cycle.text, chapter: t.chapters.station, size: 'wide', extra: createElement(CycleDiagram), next: { label: t.next, onClick: () => {} } })),
        createElement('div', { key: 'v', style: { position: 'absolute', left: 24, top: Math.round(h / 2) } }, createElement(PerkinsCard, { text: t.station.vs.text, chapter: t.chapters.station, size: 'wide', extra: createElement(MaterialVsComponents), next: { label: t.next, onClick: () => {} } })),
      ],
    });
    await document.fonts.ready;
    // Every piece of the cycle lit (the last one at about 3 s) and the cards in: waited for, not timed, since a busy
    // machine runs them late.
    await Promise.all(host.getAnimations({ subtree: true }).filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished));
    if (import.meta.env['VITE_TOUR_SHOTS']) await page.screenshot({ path: `__shots__/perkins-station-${w}.png` });
    for (const c of host.querySelectorAll<HTMLElement>('.pk-card')) {
      const r = c.getBoundingClientRect();
      expect(r.right).toBeLessThanOrEqual(w);
      expect(r.bottom).toBeLessThanOrEqual(h);
    }
    // The cycle in one row inside its card, its pieces in the colour of what they are.
    const cycle = host.querySelector<HTMLElement>('.pk-cycle')!;
    expect(cycle.scrollWidth).toBeLessThanOrEqual(cycle.clientWidth + 1);
    const nodes = [...cycle.querySelectorAll<HTMLElement>('.pk-node')];
    expect(nodes).toHaveLength(4);
    expect(new Set(nodes.map((n) => n.getBoundingClientRect().top)).size).toBe(1);
    // Material and components each in its own colour.
    const colour = (n: HTMLElement) => getComputedStyle(n.querySelector('.ico')!).color;
    expect(colour(nodes[1]!)).not.toBe(colour(nodes[3]!));
    expect(Number(getComputedStyle(cycle.querySelector('.pk-uses li:last-child')!).opacity)).toBe(1);
    expect(host.querySelectorAll('.pk-vs-side')).toHaveLength(2);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
  });

  test(`la radio de la incursión y la celebración final a ${w}×${h}`, async () => {
    await page.viewport(w, h);
    const comms = createComms();
    comms.push([radioLine(copy.tour.coach.lowHp, 'coach:lowHp')]);
    const host = mount(Fragment, {
      children: [createElement('div', { key: 'r', className: 'arena', style: { position: 'absolute', inset: 0 } }, createElement(Comms, { comms, hidden: false, alertsOff: false }))],
    });
    await wait(2500);
    const radio = host.querySelector<HTMLElement>('.rn-card.t-radio')!;
    expect(radio.querySelector('.rn-who')!.textContent).toContain('PERKINS');
    expect(radio.getBoundingClientRect().bottom).toBeLessThanOrEqual(h);
    if (import.meta.env['VITE_TOUR_SHOTS']) await page.screenshot({ path: `__shots__/perkins-radio-${w}.png` });
    root!.unmount();
    root = createRoot(host);
    flushSync(() => root!.render(createElement(PerkinsCelebration, { title: t.finished, text: t.finishedText, ok: t.finishedOk, onClose: () => {} })));
    await wait(900);
    const party = document.querySelector<HTMLElement>('.pk-celebrate')!;
    const r = party.getBoundingClientRect();
    expect(r.bottom).toBeLessThanOrEqual(h);
    expect(r.right).toBeLessThanOrEqual(w);
    if (import.meta.env['VITE_TOUR_SHOTS']) await page.screenshot({ path: `__shots__/perkins-end-${w}.png` });
  });
}
