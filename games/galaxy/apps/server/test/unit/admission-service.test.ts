import { randomBytes } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import { createAdmission } from '../../src/admission/service';
import type { ConfigReader } from '../../src/config/reader';

// Waiting room minors (2026-12-15): a failing 1 s clock leaves a log line instead of failing in silence.

afterEach(() => {
  vi.useRealTimers();
});

test('si el reloj de la sala falla, deja un log de error', async () => {
  vi.useFakeTimers();
  const errors: { o: object; m: string }[] = [];
  const config = { get: async () => Promise.reject(new TypeError('db down')) } as unknown as ConfigReader;
  const admission = createAdmission({
    config,
    key: randomBytes(32),
    now: () => Date.now(),
    online: () => [],
    isVip: async () => false,
    log: { error: (o, m) => errors.push({ o, m }) },
  });
  admission.start();
  await vi.advanceTimersByTimeAsync(1000);
  admission.stop();
  expect(errors).toEqual([{ o: { err: 'TypeError' }, m: 'admission_tick_failed' }]);
});
