import { type GuideFacts, guideFactsSchema } from '@galaxy/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { get, post, sessionCookie, testApp, uniqueName } from '../helpers';

// The Guide's live numbers (beta 1.2, G1): only for a signed-in player, from the live configuration (a value overridden
// here is the one the Guide gets), with an ETag so an unchanged answer costs nothing.
let ctx: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => {
  ctx = await testApp({ configOverrides: { runs: { deathShare: 0.4 }, market: { commission: 0.11 } } });
});
afterAll(() => ctx.close());

test('la Guía recibe los números vivos con su ETag, y sin sesión no recibe nada', async () => {
  expect((await get(ctx.app, '/galaxy/api/guide')).statusCode).toBe(401);
  const res = await post(ctx.app, '/galaxy/api/auth/register', { username: uniqueName('gd'), password: 'una-clave-larga' });
  const cookie = sessionCookie(res);
  const first = await get(ctx.app, '/galaxy/api/guide', { cookie });
  expect(first.statusCode).toBe(200);
  const body = first.json() as GuideFacts;
  expect(guideFactsSchema.parse(body)).toEqual(body);
  expect(body.runs.deathShare).toBe(0.4);
  expect(body.market.commission).toBe(0.11);
  expect(body.sectors.length).toBeGreaterThan(0);
  const etag = first.headers['etag'] as string;
  expect(etag).toMatch(/^"guide-[0-9a-f]{16}"$/);
  expect(first.headers['cache-control']).toContain('private');
  const again = await get(ctx.app, '/galaxy/api/guide', { cookie, headers: { 'if-none-match': etag } });
  expect(again.statusCode).toBe(304);
});
