import type { MeResponse } from '@galaxy/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import bungeeUrl from '../../public/fonts/bungee-latin.woff2?url';
import fredokaUrl from '../../public/fonts/fredoka-latin.woff2?url';
import { GACHA_KEY } from '../../src/api/economy';
import { FRIENDS_KEY } from '../../src/api/friends';
import { TopBar } from '../../src/hub/TopBar';
import { BackLink } from '../../src/ui/BackLink';
import '../../src/styles/app.css';

// The top bar's player pill (Nov plan C2 follow-up): the square avatar's face fills the pill's whole height at its left
// end, whose corners are square like the avatar's, and its frame sticks out round the pill (owner, 2026-11-12); the
// right end stays round; no staff badge. With VITE_TOPBAR_SHOTS=1 it saves screenshots.

const wallet = { coins: 1840, dust: 64, signal: 6, components: 22, material: 0 };
let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  document.body.classList.remove('ready', 'settled');
  vi.unstubAllGlobals();
});

for (const [label, frame] of [
  ['con marco', 'prism'],
  ['sin marco', null],
] as const) {
  test(`la pastilla del jugador ${label}: el avatar llena su alto a la izquierda, esquinas rectas a ese lado`, async () => {
    await page.viewport(1600, 900);
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    // The hub's entrance has played (its .enter pieces sit in place).
    document.body.classList.add('ready', 'settled');
    const me: MeResponse = { id: 'a1', username: 'vega', roles: ['superadmin'], mfa: true, level: 17, avatar: 'crew-cat', frame };
    const host = document.createElement('div');
    host.style.cssText = 'padding:24px';
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => root!.render(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(MemoryRouter, null, createElement(TopBar, { me, wallet, freePull: false })))));
    await new Promise((r) => setTimeout(r, 600));
    const pill = host.querySelector<HTMLElement>('.hud .me')!.closest<HTMLElement>('.hud')!;
    const box = pill.getBoundingClientRect();
    const border = parseFloat(getComputedStyle(pill).borderTopWidth);
    const face = pill.querySelector<HTMLElement>('.avatar-box')!.getBoundingClientRect();
    // The face spans the pill inside its border, from its left edge.
    expect(Math.abs(face.top - (box.top + border))).toBeLessThan(1.5);
    expect(Math.abs(face.bottom - (box.bottom - border))).toBeLessThan(1.5);
    expect(Math.abs(face.left - (box.left + border))).toBeLessThan(1.5);
    // Its frame sticks out above and below the pill.
    if (frame) {
      const ring = pill.querySelector<HTMLElement>('.avatar-frame')!.getBoundingClientRect();
      expect(ring.top).toBeLessThan(box.top - 4);
      expect(ring.bottom).toBeGreaterThan(box.bottom + 4);
    }
    // Square on the avatar's side, round on the other.
    const style = getComputedStyle(pill);
    expect(parseFloat(style.borderTopLeftRadius)).toBeLessThanOrEqual(12);
    expect(parseFloat(style.borderTopRightRadius)).toBeGreaterThanOrEqual(box.height / 2);
    expect(pill.querySelector('.badge-admin')).toBeNull();
    if (import.meta.env['VITE_TOPBAR_SHOTS']) await page.screenshot({ path: `__shots__/topbar-${frame ?? 'none'}.png`, element: host });
  }, 30_000);
}

// The friends button (owner, 2026-11-12): how many friends are online is a green count; when the bar folds its
// shortcuts down to their icon, it sits on the button's top-right corner, clear of the icon, as Noticias' does; a
// request's dot then drops to the bottom-right corner. With the name shown it follows the name, as before.
const friend = (username: string) => ({ username, level: 3, clan: null, presence: { status: 'online', activity: 'hub' } as const, since: '2026-11-10T10:00:00Z', avatar: null, frame: null });
for (const [w, folded] of [
  [1440, true],
  [1920, false],
] as const) {
  test(`el número de amigos conectados a ${w} de ancho ${folded ? 'va en la esquina, sin tapar el icono' : 'sigue al nombre'}`, async () => {
    await page.viewport(w, 900);
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    document.body.classList.add('ready', 'settled');
    const me: MeResponse = { id: 'a1', username: 'vega', roles: [], mfa: false, level: 17, avatar: 'crew-cat', frame: null };
    const client = new QueryClient();
    client.setQueryData(FRIENDS_KEY, {
      friends: [friend('lyra'), friend('orion'), friend('altair')],
      incoming: [{ username: 'deneb', level: 2, at: '2026-11-12T10:00:00Z' }],
      outgoing: [],
      blocked: [],
      prefs: { invites: 'friends', showStatus: true, notices: 'sound' },
      max: 100,
    });
    const host = document.createElement('div');
    host.style.cssText = 'padding:24px';
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => root!.render(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, null, createElement(TopBar, { me, wallet, freePull: false })))));
    await new Promise((r) => setTimeout(r, 600));
    const button = host.querySelector<HTMLElement>('.friends-button')!;
    const box = button.getBoundingClientRect();
    const icon = button.querySelector<HTMLElement>('.ico, svg')!.getBoundingClientRect();
    const count = button.querySelector<HTMLElement>('.friends-online')!.getBoundingClientRect();
    const dot = button.querySelector<HTMLElement>('.friends-request')!.getBoundingClientRect();
    const overlap = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    expect(button.querySelector('.friends-online')!.textContent).toBe('3');
    if (folded) {
      expect(box.width).toBeLessThan(56);
      expect(overlap(count, icon)).toBe(false);
      // On the top-right corner: its centre beyond the button's middle, right and up, sticking out a little.
      expect(count.left + count.width / 2).toBeGreaterThan(box.left + box.width * 0.75);
      expect(count.top + count.height / 2).toBeLessThan(box.top + box.height * 0.25);
      expect(overlap(count, dot)).toBe(false);
    } else {
      const name = button.querySelector<HTMLElement>('.label')!.getBoundingClientRect();
      expect(count.left).toBeGreaterThanOrEqual(name.right - 1);
      expect(Math.abs(count.top + count.height / 2 - (box.top + box.height / 2))).toBeLessThan(4);
    }
    if (import.meta.env['VITE_TOPBAR_SHOTS']) await page.screenshot({ path: `__shots__/topbar-friends-${w}.png`, element: host });
  }, 30_000);
}

// The daily free pull (the owner, 2026-11-24): a red dot on the deep scan's top-right corner, no «Tirada gratis» label
// beside its name, so the button is as wide with it or without it; its name still says it to a screen reader.
test('la tirada gratis es una bolita roja en la esquina y el botón del escáner no cambia de ancho', async () => {
  await page.viewport(1920, 1080);
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  document.body.classList.add('ready', 'settled');
  const me: MeResponse = { id: 'a1', username: 'vega', roles: [], mfa: false, level: 17, avatar: 'crew-cat', frame: null };
  const widths: number[] = [];
  for (const freePull of [false, true]) {
    root?.unmount();
    document.body.innerHTML = '';
    const host = document.createElement('div');
    host.style.cssText = 'padding:24px';
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => root!.render(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(MemoryRouter, null, createElement(TopBar, { me, wallet, freePull })))));
    await new Promise((r) => setTimeout(r, 600));
    const scanner = host.querySelector<HTMLElement>('[data-tour="scanner"]')!;
    const box = scanner.getBoundingClientRect();
    widths.push(box.width);
    expect(host.querySelector('.badge-new')).toBeNull();
    const dot = scanner.querySelector<HTMLElement>('.alert-dot');
    if (!freePull) {
      expect(dot).toBeNull();
      continue;
    }
    expect(dot).not.toBeNull();
    const d = dot!.getBoundingClientRect();
    // On the top-right corner, sticking out a little, and red.
    expect(d.left + d.width / 2).toBeGreaterThan(box.right - 12);
    expect(d.top + d.height / 2).toBeLessThan(box.top + 12);
    expect(getComputedStyle(dot!).backgroundColor).toBe('rgb(255, 107, 122)');
    expect(scanner.textContent).toContain('Tirada gratis');
    if (import.meta.env['VITE_TOPBAR_SHOTS']) await page.screenshot({ path: '__shots__/topbar-tirada-gratis.png', element: scanner.closest<HTMLElement>('nav')! });
  }
  expect(widths[1]).toBe(widths[0]);
}, 30_000);

/**
 * The game's fonts (Fredoka, Bungee) before measuring, as the player sees them: the page's @font-face points at
 * /galaxy/fonts, which this test server does not serve, so each runner would measure its own fallback (wider on Linux).
 */
async function gameFonts() {
  for (const [family, url, weight] of [
    ['Fredoka', fredokaUrl, '300 700'],
    ['Bungee', bungeeUrl, '400'],
  ] as const) {
    if ([...document.fonts].some((f) => f.family === family && f.status === 'loaded')) continue;
    const face = new FontFace(family, `url(${url})`, { weight });
    document.fonts.add(face);
    await face.load();
  }
  await document.fonts.ready;
}

// The bar folds its shortcuts to their icon below a width that leaves room for every name (app.css, «.pill.fold»). The
// full-screen button beside Discord (the owner, 2026-12-13) takes 60 px more, so the home's bar, the home's with the
// event ticket and an admin's lobby bar must still fit whole at the widths just above each fold, at their fullest: the
// longest name, big balances, friends online and a request.
const admin: MeResponse = { id: 'a1', username: 'wwwwwwwwwwwwwwwwwwww', roles: ['superadmin'], mfa: true, level: 99, avatar: 'crew-cat', frame: null };
const rich = { coins: 9_999_999, dust: 999_999, signal: 999, components: 0, material: 0 };
const eventBanner = { id: 'cometas', kind: 'event', name: 'Escáner de cometas', pityGroup: 'event-cometas', currency: 'signal:cometas' };
for (const [where, event] of [
  ['el inicio', false],
  ['el inicio con la señal de evento', true],
  ['la sala de la incursión', false],
] as const) {
  test(`la barra de ${where} cabe entera en cada ancho de 1700 a 1960`, async () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    document.body.classList.add('ready', 'settled');
    document.body.style.margin = '0';
    await gameFonts();
    const lobby = where.includes('sala');
    for (let w = 1700; w <= 1960; w += 20) {
      await page.viewport(w, 900);
      root?.unmount();
      document.body.innerHTML = '';
      const host = document.createElement('div');
      document.body.append(host);
      const client = new QueryClient();
      client.setQueryData(FRIENDS_KEY, {
        friends: ['lyra', 'orion', 'altair', 'deneb', 'vega', 'rigel', 'spica', 'mira', 'nova', 'sol', 'luna', 'atlas'].map(friend),
        incoming: [{ username: 'castor', level: 2, at: '2026-11-12T10:00:00Z' }],
        outgoing: [],
        blocked: [],
        prefs: { invites: 'friends', showStatus: true, notices: 'sound' },
        max: 100,
      });
      if (event) client.setQueryData(GACHA_KEY, { banners: [eventBanner], costs: { coins: 100, coinsFive: 475, coinsTen: 900, signals: 1 }, freePullAvailable: false, wallet: { ...rich, 'signal:cometas': 99 } });
      const bar = createElement(TopBar, { me: admin, wallet: event ? { ...rich, 'signal:cometas': 99 } : rich, freePull: false, scanner: false, onLogout: lobby ? undefined : () => {} });
      root = createRoot(host);
      flushSync(() =>
        root!.render(
          createElement(
            QueryClientProvider,
            { client },
            createElement(
              MemoryRouter,
              null,
              lobby
                ? createElement('div', { className: 'screen-root lobby-root' }, createElement('div', { className: 'lobby' }, createElement('div', { className: 'lobby-top' }, createElement(BackLink, { fallback: '/', className: 'lip pill lobby-back', iconOnly: true }), bar)))
                : createElement('div', { className: 'screen-root hub-root' }, createElement('div', { className: 'hub' }, bar)),
            ),
          ),
        ),
      );
      await new Promise((r) => setTimeout(r, 150));
      if (event) expect(host.querySelector('.res.event-signal'), `${w}: señal de evento`).not.toBeNull();
      const topbar = host.querySelector<HTMLElement>('.topbar')!;
      expect.soft(topbar.scrollWidth, `${w}: la barra no se desborda`).toBeLessThanOrEqual(topbar.clientWidth + 1);
      for (const el of topbar.querySelectorAll<HTMLElement>(':scope > .group > *')) {
        expect.soft(el.getBoundingClientRect().right, `${w}: ${el.className} dentro de la pantalla`).toBeLessThanOrEqual(w + 0.5);
      }
      // The player's pill is what a full bar squeezes first (commit 58237cf9, when Discord came); a folded button's
      // counts sit on its corner on purpose, outside it.
      for (const el of topbar.querySelectorAll<HTMLElement>('.hud, .me')) {
        expect.soft(el.scrollWidth, `${w}: ${el.className} sin apretar`).toBeLessThanOrEqual(el.clientWidth + 1);
      }
      if (import.meta.env['VITE_TOPBAR_SHOTS'] && w % 60 === 0) await page.screenshot({ path: `__shots__/topbar-cabe-${lobby ? 'sala' : event ? 'evento' : 'inicio'}-${w}.png` });
    }
  }, 120_000);
}
