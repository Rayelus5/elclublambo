import { afterEach, expect, test, vi } from 'vitest';
import { keeper } from '../src/inspector/keeper';

// The 3D inspector keeps its renderer between opens (beta 1.2, M2): opening it again reuses the same WebGL context, its
// compiled shaders and its studio light, instead of building them all again. Nobody using it for a while, it goes (and
// its context with it). Two inspectors at once: the second gets one of its own, gone as soon as it closes.

afterEach(() => {
  vi.useRealTimers();
});

function counted() {
  let n = 0;
  const made: { id: number; gone: boolean }[] = [];
  const k = keeper(
    () => {
      const v = { id: ++n, gone: false };
      made.push(v);
      return v;
    },
    (v) => {
      v.gone = true;
    },
    30_000,
  );
  return { k, made };
}

test('volver a abrir reutiliza lo mismo, y sin usarlo un rato se libera', () => {
  vi.useFakeTimers();
  const { k, made } = counted();
  const a = k.lease();
  expect(a.kept).toBe(true);
  a.release();
  vi.advanceTimersByTime(29_000);
  const b = k.lease();
  expect(b.value).toBe(a.value);
  expect(made).toHaveLength(1);
  b.release();
  // Opening again started the wait over: it is still there 29 s after the second close.
  vi.advanceTimersByTime(29_000);
  expect(made[0]!.gone).toBe(false);
  vi.advanceTimersByTime(1_500);
  expect(made[0]!.gone).toBe(true);
  expect(k.holding).toBe(false);
  // After that, a new one.
  const c = k.lease();
  expect(c.value).not.toBe(a.value);
  expect(made).toHaveLength(2);
});

test('dos a la vez: el segundo tiene uno propio que se libera al cerrarlo', () => {
  vi.useFakeTimers();
  const { k, made } = counted();
  const a = k.lease();
  const b = k.lease();
  expect(b.kept).toBe(false);
  expect(b.value).not.toBe(a.value);
  b.release();
  expect(made[1]!.gone).toBe(true);
  expect(made[0]!.gone).toBe(false);
  // Releasing twice does nothing more.
  b.release();
  a.release();
  a.release();
  vi.advanceTimersByTime(31_000);
  expect(made[0]!.gone).toBe(true);
});

test('soltarlo todo lo libera ya, y no mientras se usa', () => {
  vi.useFakeTimers();
  const { k, made } = counted();
  const a = k.lease();
  k.drop();
  expect(made[0]!.gone).toBe(false);
  a.release();
  k.drop();
  expect(made[0]!.gone).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

test('si no se puede crear, no se guarda nada', () => {
  const k = keeper(
    () => {
      throw new Error('no webgl');
    },
    () => undefined,
    1_000,
  );
  expect(() => k.lease()).toThrow('no webgl');
  expect(k.holding).toBe(false);
});
