import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { useInRun, useWaitingRoomShown } from '../src/admission/inRun';
import { useUi } from '../src/state/ui';

// A run in progress is never thrown away for the waiting room (scaling spec, step 3: «nunca echar a alguien que ya está
// jugando»): while an arena is mounted the 503 queue waits, and the waiting room opens when the run screen closes.

beforeEach(() => useUi.setState({ queued: false, runs: 0 }));

test('con una incursión en marcha la sala de espera espera a que acabe', () => {
  const shown = renderHook(() => useWaitingRoomShown());
  const arena = renderHook(() => useInRun());
  act(() => useUi.getState().setQueued(true));
  expect(shown.result.current).toBe(false);
  arena.unmount();
  shown.rerender();
  expect(shown.result.current).toBe(true);
});

test('sin incursión se abre en cuanto el juego está lleno', () => {
  const shown = renderHook(() => useWaitingRoomShown());
  expect(shown.result.current).toBe(false);
  act(() => useUi.getState().setQueued(true));
  expect(shown.result.current).toBe(true);
});
