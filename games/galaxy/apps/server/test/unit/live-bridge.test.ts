import type { LiveEvent } from '@galaxy/shared';
import { expect, test } from 'vitest';
import { LIVE_PAYLOAD_MAX, livePayloads, readLivePayload } from '../../src/realtime/live-bridge';

// Blue/green deploys' minors (M3, 2026-12-15): the live notices the draining color forwards travel as Postgres
// notifications, which take at most 8,000 bytes each: the accounts split over several, and one that came from this same
// server is not delivered twice.

const ME = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const EVENT: LiveEvent = { type: 'friends', reason: 'request', username: 'piloto' };

test('un aviso para muchas cuentas se parte en notificaciones que caben', () => {
  const to = Array.from({ length: 1000 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
  const out = livePayloads(ME, to, EVENT);
  expect(out.length).toBeGreaterThan(1);
  for (const p of out) expect(Buffer.byteLength(p)).toBeLessThanOrEqual(LIVE_PAYLOAD_MAX);
  const back = out.map((p) => readLivePayload(p, OTHER)!);
  expect(back.flatMap((b) => b.to)).toEqual(to);
  for (const b of back) expect(b.event).toEqual(EVENT);
});

test('un aviso que no cabe ni para una cuenta no se manda', () => {
  const big: LiveEvent = { type: 'friends', reason: 'request', username: 'x'.repeat(LIVE_PAYLOAD_MAX) };
  expect(livePayloads(ME, ['a'], big)).toEqual([]);
  expect(livePayloads(ME, [], EVENT)).toEqual([]);
});

test('lo que mandó este mismo servidor, o lo que no se entiende, no se entrega', () => {
  const [p] = livePayloads(ME, ['a'], EVENT);
  expect(readLivePayload(p!, ME)).toBeNull();
  expect(readLivePayload(p!, OTHER)).toEqual({ to: ['a'], event: EVENT });
  expect(readLivePayload('no es json', OTHER)).toBeNull();
  expect(readLivePayload(JSON.stringify({ from: OTHER, to: 'a', event: EVENT }), ME)).toBeNull();
  expect(readLivePayload(JSON.stringify({ from: OTHER, to: ['a'] }), ME)).toBeNull();
});
