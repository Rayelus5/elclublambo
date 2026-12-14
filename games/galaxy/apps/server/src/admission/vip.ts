// The waiting room's VIP lane (scaling spec, step 3; the owner, 2026-12-14): anyone with at least one paid
// real-money shop purchase. Refunds do not count, so only status 'paid' does. Read once per arrival in the queue,
// never per request: the lane then travels in the signed ticket.
import type { Kysely } from 'kysely';
import type { DB } from '../db/schema';

/** Whether the account has a paid shop purchase. */
export async function isVip(db: Kysely<DB>, accountId: string): Promise<boolean> {
  const row = await db
    .selectFrom('galaxy.shop_purchases')
    .select('id')
    .where('account_id', '=', accountId)
    .where('status', '=', 'paid')
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}
