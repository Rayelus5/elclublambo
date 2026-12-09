import { createElement, Fragment } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { Comms } from '../../src/arena/hud/Comms';
import { BossBar } from '../../src/arena/hud/Overlays';
import { ALERT_MS, createComms, CUT_MS, OUT_MS, radioLine } from '../../src/arena/notices';
import { copy } from '../../src/copy/es';
import '../../src/styles/app.css';

// PERKINS's channel in a real browser (lote 1.1, the owner's demo «perkins»): one card at the top centre, under the
// Núcleo's bar when there is one, with what sat there (the Static's warning, the teammate being watched) moved below
// it; inside the screen from a laptop to a large screen. The channel runs on a clock the test moves (a busy browser's
// pace changes nothing). VITE_ARENA_SHOTS=1 saves the shots for review, every kind of card included.

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const n = copy.arena.notices;
const boss = { name: 'La Madre Glaciar', title: copy.arena.core, hp: 7200, maxHp: 9000, phase: 2, combo: true };

/**
 * An arena with the given pieces under the channel (direct children, as in the run); `at` moves the channel's clock,
 * `set` draws other pieces under it (one leaving, as the Núcleo's bar when it falls).
 */
function arena(children: ReturnType<typeof createElement>[]) {
  const comms = createComms();
  let now = 0;
  document.body.style.margin = '0';
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const draw = (pieces: ReturnType<typeof createElement>[]) =>
    flushSync(() =>
      root!.render(
        createElement(
          'div',
          { className: 'arena', style: { background: 'radial-gradient(circle at 30% 20%, #1b1f55, #070a1c 70%)' } },
          createElement(Fragment, null, ...pieces, createElement(Comms, { key: 'c', comms, hidden: false, alertsOff: false, clock: () => now })),
        ),
      ),
    );
  draw(children);
  return {
    comms,
    set: draw,
    /**
     * The channel's clock forward by `ms`, in small steps (one tick of the channel never moves it more than a second),
     * then a moment of real time for it to draw (and its CSS to settle).
     */
    async at(ms: number, settle = 120) {
      for (let left = ms; left > 0; left -= 250) {
        now += Math.min(250, left);
        await wait(50);
      }
      await wait(settle);
    },
  };
}

const rect = (sel: string) => document.querySelector<HTMLElement>(sel)!.getBoundingClientRect();

/**
 * Time for what sits under the card to slide down (its 0.2 s transition): the files of a shard run side by side on one
 * main thread, and one drawing a WebGL arena slows everyone's frames, so a second was not always enough (PR5's CI).
 */
const SETTLE = { timeout: 10_000 };

for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`con el Núcleo a ${w}×${h}: la tarjeta bajo su barra y el aviso de la Estática debajo de la tarjeta`, async () => {
    await page.viewport(w, h);
    const a = arena([
      createElement(BossBar, { key: 'b', boss }),
      createElement('div', { key: 'h', className: 'arena-hud' }, createElement('div', { className: 'hud-static level-1' }, copy.arena.still.warn(3))),
    ]);
    a.comms.push([
      { kind: 'loot', text: n.loot.wreck.title, tail: n.loot.wreck.tail, loot: { coins: 120, dust: 18 } },
      { kind: 'loot', text: n.loot.capsule.title, tail: n.loot.capsule.tail, loot: { coins: 40, components: 3 } },
      { kind: 'loot', text: n.loot.signal.title, tail: n.loot.signal.tail, loot: { signal: 1 } },
    ]);
    // Its chips counted up, the card in and what sits under it moved down (its CSS transition done).
    await a.at(1200, 900);
    await vi.waitFor(() => expect(rect('.hud-static').top).toBeGreaterThanOrEqual(rect('.rn-card').bottom), SETTLE);
    const card = rect('.rn-card');
    expect(card.top).toBeGreaterThanOrEqual(rect('.hud-boss').bottom);
    // Lote 1.1: the «¡Combo!» chip sits on the bar's top line, inside its block and clear of the title and the name.
    const chip = rect('.atk-combo');
    const bar = rect('.hud-boss');
    expect(chip.right).toBeLessThanOrEqual(bar.right + 1);
    expect(chip.bottom).toBeLessThanOrEqual(rect('.hud-boss-bar').top);
    for (const sel of ['.hud-boss-title', '.hud-boss-name']) {
      const r = document.querySelector<HTMLElement>(sel)!;
      const range = document.createRange();
      range.selectNodeContents(r);
      const text = range.getBoundingClientRect();
      expect(text.right <= chip.left || text.top >= chip.bottom, sel).toBe(true);
    }
    expect(card.left).toBeGreaterThanOrEqual(0);
    expect(card.right).toBeLessThanOrEqual(w);
    // Beta 1.2: at 2560 and up his card and the Núcleo's bar are drawn a quarter bigger, as the rest of the HUD.
    const big = w >= 2560 ? 1.25 : 1;
    expect(card.width).toBeCloseTo(560 * big, 0);
    expect(bar.width).toBeCloseTo(560 * big, 0);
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
    const a = arena([
      createElement('div', { key: 'l', className: 'coop-life out', role: 'status' }, copy.coop.arena.out),
      createElement('div', { key: 's', className: 'coop-spectate' }, createElement('span', null, copy.coop.arena.watching('vega'))),
    ]);
    a.comms.push([radioLine(copy.arena.radio.levelup, 'levelup')]);
    // His line typed out whole.
    await a.at(4000, 900);
    await vi.waitFor(() => expect(rect('.coop-spectate').top).toBeGreaterThanOrEqual(rect('.rn-card').bottom), SETTLE);
    const card = rect('.rn-card');
    expect(card.top).toBeGreaterThanOrEqual(rect('.coop-life').bottom);
    expect(card.right).toBeLessThanOrEqual(w);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/rn-coop-${w}.png` });
  });
}

// Every kind of card, for the owner's review next to the demo: the alert (after its glitch), the notice and the radio
// picked up again after an alert, with what waits.
test('cada tipo de tarjeta a 1920×1080', async () => {
  await page.viewport(1920, 1080);
  const a = arena([]);
  const shot = async (name: string) => {
    if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/rn-${name}-1920.png` });
  };
  a.comms.push([{ kind: 'danger', text: n.boss('La Madre Glaciar') }]);
  await a.at(1000, 900);
  expect(document.querySelector('.rn-card.t-danger')).not.toBeNull();
  await shot('danger');
  await a.at(ALERT_MS + OUT_MS);
  a.comms.push([{ kind: 'info', text: n.beacon }]);
  await a.at(1000, 900);
  expect(document.querySelector('.rn-card.t-info')).not.toBeNull();
  await shot('info');
  await a.at(ALERT_MS + OUT_MS);
  // His line about a wreck, cut by a Núcleo's alert with a notice behind it; then the line picks up again.
  a.comms.push([radioLine(copy.arena.radio.events.wreck, 'event:wreck')]);
  await a.at(900);
  a.comms.push([{ kind: 'danger', text: n.boss('El Yunque') }, { kind: 'info', text: n.satellite }]);
  await a.at(CUT_MS + 40);
  expect(document.querySelector('.rn-card.t-danger')).not.toBeNull();
  await a.at(ALERT_MS + OUT_MS + 40);
  await a.at(ALERT_MS + OUT_MS + 40);
  await a.at(2500, 900);
  const card = document.querySelector<HTMLElement>('.rn-card.t-radio');
  expect(card?.querySelector('.rn-again')?.textContent).toBe(copy.arena.comms.again);
  await shot('radio');
});

// Beta 1.2: when the Núcleo's bar goes (it falls) his card moves up to where it sits without it, and what sits under
// the card follows it up then, not at the next card (it used to stay low, the card's old foot kept).
for (const [w, h] of [
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`a ${w}×${h}, cuando se va la barra del Núcleo, la tarjeta sube y el aviso de la Estática con ella`, async () => {
    await page.viewport(w, h);
    const still = createElement('div', { key: 'h', className: 'arena-hud' }, createElement('div', { className: 'hud-static level-1' }, copy.arena.still.warn(3)));
    const a = arena([createElement(BossBar, { key: 'b', boss }), still]);
    a.comms.push([radioLine(copy.arena.radio.levelup, 'levelup')]);
    await a.at(4000, 900);
    await vi.waitFor(() => expect(rect('.hud-static').top).toBeGreaterThanOrEqual(rect('.rn-card').bottom), SETTLE);
    const low = rect('.rn-card').bottom;
    a.set([still]);
    // The card up (no bar over it), and the pill right under it, close: not left where the card ended before.
    await vi.waitFor(() => {
      const card = rect('.rn-card');
      expect(card.bottom).toBeLessThan(low - 40);
      const pill = rect('.hud-static');
      expect(pill.top).toBeGreaterThanOrEqual(card.bottom);
      expect(pill.top - card.bottom).toBeLessThan(40);
    }, SETTLE);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/rn-boss-gone-${w}.png` });
  });
}
