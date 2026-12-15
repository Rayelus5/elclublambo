import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { HEARTBEAT_MS, startHeartbeat } from '../src/admission/heartbeat';

// The waiting room's heartbeat (scaling spec, step 3): a pass only renews with a request that carries it, and an idle
// tab sends none, so every 5 min the game sends one HEAD with its cookies.

let stop: (() => void) | null = null;
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  stop?.();
  stop = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('el latido manda un HEAD con cookies cada 5 min', () => {
  const fetch = vi.fn(async () => new Response(null, { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  stop = startHeartbeat();
  expect(HEARTBEAT_MS).toBe(300_000);
  vi.advanceTimersByTime(10 * 60_000);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenCalledWith('/galaxy/api/health', { method: 'HEAD', credentials: 'same-origin' });
});

test('y otro al volver a la pestaña', () => {
  const send = vi.fn();
  stop = startHeartbeat(send);
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  expect(send).toHaveBeenCalledTimes(1);
});

test('al pararlo no manda nada más', () => {
  const send = vi.fn();
  startHeartbeat(send)();
  vi.advanceTimersByTime(10 * 60_000);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(send).not.toHaveBeenCalled();
});

test('el espía de la pestaña se deshace al acabar cada prueba', () => {
  expect(vi.isMockFunction(Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState')?.get)).toBe(false);
  expect(vi.isMockFunction(Object.getOwnPropertyDescriptor(document, 'visibilityState')?.get)).toBe(false);
});
