import { expect, test } from 'vitest';
import { liveMessageSchema } from '../src/api/friends';

// What a tab may say on the live socket (plan «amigos en vivo» and «pulir los detalles», 2026-12-12): its «are you
// there?» says whether the tab is hidden, so a fourth tab closes a hidden one before the one in use.

test('la pregunta «sigues ahí» puede decir que la pestaña está oculta', () => {
  expect(liveMessageSchema.safeParse({ type: 'ping' }).success).toBe(true);
  expect(liveMessageSchema.safeParse({ type: 'ping', hidden: true }).success).toBe(true);
  expect(liveMessageSchema.safeParse({ type: 'ping', hidden: false }).success).toBe(false);
  expect(liveMessageSchema.safeParse({ type: 'ping', extra: 1 }).success).toBe(false);
});
