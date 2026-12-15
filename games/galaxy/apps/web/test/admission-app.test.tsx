import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../src/App';
import { ENTER_DELAY_MS } from '../src/admission/WaitingRoom';
import { copy } from '../src/copy/es';
import { useUi } from '../src/state/ui';
import { FakeSocket } from './fake-socket';
import { jsonResponse, renderAt } from './render';

// Waiting room minors (2026-12-15): the whole game gives way to the waiting room on a 503 queue, and comes back at the
// turn.

vi.mock('../src/admission/sfx', () => ({ playTurn: vi.fn() }));

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.last = null;
  vi.stubGlobal('WebSocket', FakeSocket);
  useUi.setState({ queued: false, runs: 0 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));

test('con el juego lleno la App da paso a la sala de espera, y al entrar vuelve el juego', async () => {
  let full = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'HEAD') return new Response(null, { status: 200 });
      if (url === '/galaxy/api/admission/claim') return full ? jsonResponse(409, { error: 'queue' }) : jsonResponse(200, { admitted: true });
      return full ? jsonResponse(503, { error: 'queue' }) : jsonResponse(401, { error: 'unauthenticated' });
    }),
  );
  renderAt('/', { '/*': <App /> });
  await flush();
  await flush();
  expect(useUi.getState().queued).toBe(true);
  expect(screen.getByRole('heading', { name: copy.waitingRoom.title })).toBeTruthy();
  const ws = FakeSocket.last!;
  expect(ws.url).toMatch(/admission\/ws$/);
  act(() => ws.open());
  full = false;
  act(() => ws.onmessage?.({ data: JSON.stringify({ type: 'admit' }) }));
  await flush();
  await act(async () => void (await vi.advanceTimersByTimeAsync(ENTER_DELAY_MS)));
  expect(useUi.getState().queued).toBe(false);
  expect(screen.queryByRole('heading', { name: copy.waitingRoom.title })).toBeNull();
});
