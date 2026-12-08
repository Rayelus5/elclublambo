import { createElement, Fragment } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { Comms } from '../../src/arena/hud/Comms';
import { BossBar } from '../../src/arena/hud/Overlays';
import { createComms, radioLine } from '../../src/arena/notices';
import { copy } from '../../src/copy/es';
import '../../src/styles/app.css';

// PERKINS's channel in a real browser (lote 1.1, the owner's demo «perkins»): one card at the top centre, under the
// Núcleo's bar when there is one, with what sat there (the Static's warning, the teammate being watched) moved below
// it; inside the screen from a laptop to a large screen. VITE_ARENA_SHOTS=1 saves the shots for review, every kind of
// card included.

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const n = copy.arena.notices;
const boss = { name: 'La Madre Glaciar', title: copy.arena.core, hp: 7200, maxHp: 9000, phase: 1 };

/** An arena with the given pieces under the channel (direct children, as in the run). */
function arena(children: ReturnType<typeof createElement>[], comms: ReturnType<typeof createComms>) {
  document.body.style.margin = '0';
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() =>
    root!.render(
      createElement(
        'div',
        { className: 'arena', style: { background: 'radial-gradient(circle at 30% 20%, #1b1f55, #070a1c 70%)' } },
        createElement(Fragment, null, ...children, createElement(Comms, { key: 'c', comms, hidden: false, alertsOff: false })),
      ),
    ),
  );
  return host;
}

const rect = (sel: string) => document.querySelector<HTMLElement>(sel)!.getBoundingClientRect();

for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`con el Núcleo a ${w}×${h}: la tarjeta bajo su barra y el aviso de la Estática debajo de la tarjeta`, async () => {
    await page.viewport(w, h);
    const comms = createComms();
    comms.push([
      { kind: 'loot', text: n.loot.wreck.title, tail: n.loot.wreck.tail, loot: { coins: 120, dust: 18 } },
      { kind: 'loot', text: n.loot.capsule.title, tail: n.loot.capsule.tail, loot: { coins: 40, components: 3 } },
      { kind: 'loot', text: n.loot.signal.title, tail: n.loot.signal.tail, loot: { signal: 1 } },
    ]);
    arena(
      [
        createElement(BossBar, { key: 'b', boss }),
        createElement('div', { key: 'h', className: 'arena-hud' }, createElement('div', { className: 'hud-static level-1' }, copy.arena.still.warn(3))),
      ],
      comms,
    );
    await wait(1200);
    const card = rect('.rn-card');
    expect(card.top).toBeGreaterThanOrEqual(rect('.hud-boss').bottom);
    expect(rect('.hud-static').top).toBeGreaterThanOrEqual(card.bottom);
    expect(card.left).toBeGreaterThanOrEqual(0);
    expect(card.right).toBeLessThanOrEqual(w);
    expect(card.width).toBeLessThanOrEqual(560);
    expect(Math.abs(card.left + card.width / 2 - w / 2)).toBeLessThan(2);
    // Each keyword in its place in the line, none drawn over another (the «sky» tone is also the station's backdrop).
    const kws = [...document.querySelectorAll<HTMLElement>('.rn-typed .pk-kw')].map((k) => k.getBoundingClientRect());
    expect(kws).toHaveLength(3);
    for (let i = 1; i < kws.length; i++) expect(kws[i]!.left >= kws[i - 1]!.right - 1 || kws[i]!.top > kws[i - 1]!.top).toBe(true);
    // The four chips inside the card (they wrap to a second line when they do not fit).
    const chips = [...document.querySelectorAll<HTMLElement>('.rn-chip')];
    expect(chips).toHaveLength(4);
    for (const c of chips) {
      const r = c.getBoundingClientRect();
      expect(r.right).toBeLessThanOrEqual(card.right);
      expect(r.bottom).toBeLessThanOrEqual(card.bottom);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/rn-boss-${w}.png` });
  });

  test(`en grupo a ${w}×${h}: bajo el aviso de caído y por encima de quien miras`, async () => {
    await page.viewport(w, h);
    const comms = createComms();
    comms.push([radioLine(copy.arena.radio.levelup, 'levelup')]);
    arena(
      [
        createElement('div', { key: 'l', className: 'coop-life out', role: 'status' }, copy.coop.arena.out),
        createElement('div', { key: 's', className: 'coop-spectate' }, createElement('span', null, copy.coop.arena.watching('vega'))),
      ],
      comms,
    );
    await wait(3600);
    const card = rect('.rn-card');
    expect(card.top).toBeGreaterThanOrEqual(rect('.coop-life').bottom);
    expect(rect('.coop-spectate').top).toBeGreaterThanOrEqual(card.bottom);
    expect(card.right).toBeLessThanOrEqual(w);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/rn-coop-${w}.png` });
  });
}

// Every kind of card, for the owner's review next to the demo: the alert (after its glitch), the notice, the loot and
// the radio picked up again after an alert, with what waits.
test('cada tipo de tarjeta a 1920×1080', async () => {
  await page.viewport(1920, 1080);
  const comms = createComms();
  arena([], comms);
  const shot = async (name: string) => {
    if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/rn-${name}-1920.png` });
  };
  comms.push([{ kind: 'danger', text: n.boss('La Madre Glaciar') }]);
  await wait(1000);
  expect(document.querySelector('.rn-card.t-danger')).not.toBeNull();
  await shot('danger');
  await wait(3000);
  comms.push([{ kind: 'info', text: n.beacon }]);
  await wait(900);
  expect(document.querySelector('.rn-card.t-info')).not.toBeNull();
  await shot('info');
  await wait(3000);
  comms.push([radioLine(copy.arena.radio.events.wreck, 'event:wreck')]);
  await wait(900);
  comms.push([{ kind: 'danger', text: n.staticWarn }, { kind: 'info', text: n.satellite }]);
  await wait(3300 + 600);
  // The alert's done; the notice is on, the cut radio waits.
  await wait(3400);
  const card = document.querySelector<HTMLElement>('.rn-card.t-radio');
  expect(card?.querySelector('.rn-again')?.textContent).toBe(copy.arena.comms.again);
  await wait(2500);
  await shot('radio');
});
