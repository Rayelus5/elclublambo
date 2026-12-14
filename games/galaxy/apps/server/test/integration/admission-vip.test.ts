import { randomBytes } from 'node:crypto';
import type { ControlledTransaction, Kysely } from 'kysely';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { isVip } from '../../src/admission/vip';
import { createDb } from '../../src/db';
import type { DB } from '../../src/db/schema';
import { testEnv } from '../helpers';

// The waiting room's VIP lane (the owner, 2026-12-14): at least one paid real-money shop purchase; refunds do not
// count. Everything runs on one transaction that is rolled back when the file ends.

let db: Kysely<DB>;
let trx: ControlledTransaction<DB>;

beforeAll(async () => {
  db = createDb(testEnv().DATABASE_URL, { max: 1 });
  trx = await db.startTransaction().execute();
});
afterAll(async () => {
  await trx.rollback().execute();
  await db.destroy();
});

async function account(...statuses: string[]): Promise<string> {
  const { id } = await trx
    .insertInto('galaxy.accounts')
    .values({ username: `vip_${randomBytes(5).toString('hex')}`, password_hash: 'x' })
    .returning('id')
    .executeTakeFirstOrThrow();
  for (const status of statuses) {
    const paid = status === 'paid';
    await trx
      .insertInto('galaxy.shop_purchases')
      .values({
        account_id: id,
        product: 'polvo-s',
        snapshot: '{}',
        amount_cents: 199,
        stripe_price_id: 'price_test',
        status,
        consent_at: new Date(),
        terms_version: 'v1',
        madrid_day: '2026-12-14',
        expires_at: new Date(Date.now() + 3_600_000),
        ...(paid ? { paid_at: new Date(), granted: '{}' } : {}),
      })
      .execute();
  }
  return id;
}

test('una compra pagada hace VIP', async () => {
  expect(await isVip(trx, await account('paid'))).toBe(true);
  expect(await isVip(trx, await account('refunded', 'paid'))).toBe(true);
});

test('devuelta del todo o en parte, pendiente o ninguna compra no hacen VIP', async () => {
  expect(await isVip(trx, await account('refunded'))).toBe(false);
  expect(await isVip(trx, await account('partially_refunded'))).toBe(false);
  expect(await isVip(trx, await account('pending'))).toBe(false);
  expect(await isVip(trx, await account())).toBe(false);
});
