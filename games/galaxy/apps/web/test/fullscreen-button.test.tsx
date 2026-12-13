import type { MeResponse } from '@galaxy/shared';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { copy } from '../src/copy/es';
import { TopBar } from '../src/hub/TopBar';
import { Icon } from '../src/ui/Icon';
import { renderAt } from './render';

// The full-screen button beside Discord (the owner, 2026-12-13): round, only an icon, the square's corners out to go
// full screen and in to leave it; in the browser and in the Windows app.

const me: MeResponse = { id: 'p1', username: 'vega', roles: [], mfa: false, level: 6 };
const bar = () => <TopBar me={me} wallet={{ coins: 10, dust: 2, signal: 1 }} freePull={false} onLogout={() => {}} leaving={false} />;
const drawn = (name: Parameters<typeof Icon>[0]['name']) => render(<Icon name={name} />).container.querySelector('svg')!.innerHTML;

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of ['fullscreenEnabled', 'fullscreenElement', 'exitFullscreen'] as const) delete (document as unknown as Record<string, unknown>)[key];
  delete (document.documentElement as unknown as Record<string, unknown>)['requestFullscreen'];
  delete (window as unknown as { galaxyDesktop?: unknown }).galaxyDesktop;
});

/** The browser's full screen, faked: requestFullscreen and exitFullscreen fire fullscreenchange. */
function browserFullscreen() {
  let element: Element | null = null;
  const change = (el: Element | null) => {
    element = el;
    document.dispatchEvent(new Event('fullscreenchange'));
  };
  Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true });
  Object.defineProperty(document, 'fullscreenElement', { get: () => element, configurable: true });
  const request = vi.fn(async function (this: Element) {
    change(this);
  });
  const exit = vi.fn(async () => change(null));
  Object.defineProperty(document.documentElement, 'requestFullscreen', { value: request, configurable: true });
  Object.defineProperty(document, 'exitFullscreen', { value: exit, configurable: true });
  return { request, exit };
}

test('en el navegador, el botón redondo junto a Discord pone y quita la pantalla completa y cambia de icono', async () => {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  const api = browserFullscreen();
  const enter = drawn('fullscreen');
  const leave = drawn('fullscreenExit');
  expect(enter).not.toBe('');
  expect(leave).not.toBe('');
  expect(enter).not.toBe(leave);
  renderAt('/', { '/': bar() });
  const discord = screen.getByRole('link', { name: copy.hub.discordLabel });
  const button = screen.getByRole('button', { name: 'Pantalla completa' });
  expect(discord.nextElementSibling).toBe(button);
  expect(button).toHaveClass('iconbtn');
  expect(button.textContent).toBe('');
  expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(button.querySelector('svg')!.innerHTML).toBe(enter);
  await userEvent.click(button);
  expect(api.request).toHaveBeenCalledOnce();
  expect(button).toHaveAttribute('aria-pressed', 'true');
  expect(button.querySelector('svg')!.innerHTML).toBe(leave);
  await userEvent.click(button);
  expect(api.exit).toHaveBeenCalledOnce();
  expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(button.querySelector('svg')!.innerHTML).toBe(enter);
});

test('en la app de Windows, el botón usa la pantalla completa de su ventana', async () => {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  const setFullscreen = vi.fn(async (on: boolean) => on);
  (window as unknown as { galaxyDesktop?: unknown }).galaxyDesktop = { version: '1.0.3', fullscreen: vi.fn(async () => true), setFullscreen, guard: vi.fn(), quit: vi.fn() };
  renderAt('/', { '/': bar() });
  const button = screen.getByRole('button', { name: 'Pantalla completa' });
  await act(async () => {
    await Promise.resolve();
  });
  expect(button).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(button);
  expect(setFullscreen).toHaveBeenCalledWith(false);
});

test('donde no hay pantalla completa, no sale', () => {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  renderAt('/', { '/': bar() });
  expect(screen.queryByRole('button', { name: 'Pantalla completa' })).toBeNull();
});
