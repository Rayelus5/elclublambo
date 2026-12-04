import { type StationView, TEST_FLAG, TUTORIAL_CHAPTERS, type TutorialChapter, tutorialUpdateSchema, type TutorialView } from '@galaxy/shared';
import type { FastifyInstance } from 'fastify';
import { type Kysely, sql, type Updateable } from 'kysely';
import { z } from 'zod';
import { requireSession } from '../auth/guards';
import type { DB, TutorialTable } from '../db/schema';
import { inTransaction } from '../db/tx';
import { credit } from '../economy/wallet';
import { HttpError } from '../errors';
import { hitRateLimit } from '../ratelimit';
import type { RunsDeps } from '../runs/hangar';
import { rushRefinery } from '../station/service';

// The guided tutorial on the server (GDD §12.2; polish phase 3; tutorial plan, deliveries D–G). The first read creates
// the row: active for an account that never finished a run, done for one that did (the migrations marked the existing
// players, and offered the finished or skipped ones the new station chapter). Advancing only moves forward, so two tabs
// never fight, and starts the new chapter at its first step; the exact step is kept only for the chapter the player is
// in. Reaching the station's chapter pays, once, the components to repair the antenna (a new player cannot have them
// yet) and tops up the material for the refinery's guided load, which PERKINS then speeds up once per account. A
// finished or skipped player may replay the station chapter: their done_at or skipped_at stay, so co-op stays open.

const COLUMNS = ['chapter', 'skipped_at', 'done_at', 'gift_at', 'material_gift_at', 'step', 'rush_at', 'tips', 'replay', 'station_offer_at'] as const;
type Row = {
  chapter: string;
  skipped_at: Date | null;
  done_at: Date | null;
  gift_at: Date | null;
  material_gift_at: Date | null;
  step: string | null;
  rush_at: Date | null;
  tips: string[];
  replay: 'station' | null;
  station_offer_at: Date | null;
};
type Db = Kysely<DB>;

const order = (c: string) => TUTORIAL_CHAPTERS.indexOf(c as TutorialChapter);
/** Out of the tour for good: finished or skipped (a replay runs on top and never clears them). */
const finished = (r: Row) => r.done_at !== null || r.skipped_at !== null;
/** The tour runs: a new player's, or a veteran's replay of the station chapter. */
const running = (r: Row) => r.replay !== null || !finished(r);
/** The chapter the player is in now: the replayed station's, or the one reached. */
const current = (r: Row): TutorialChapter => (r.replay ? 'station' : (r.chapter as TutorialChapter));

function viewOf(r: Row, gift: number): TutorialView {
  const status = r.replay ? 'active' : r.done_at ? 'done' : r.skipped_at ? 'skipped' : 'active';
  return {
    status,
    chapter: current(r),
    gift: r.gift_at ? gift : 0,
    step: r.step,
    rush: r.rush_at === null,
    tips: r.tips,
    stationOffer: finished(r) && r.station_offer_at === null && r.replay === null,
    replay: r.replay,
  };
}

const read = (db: Db, accountId: string) => db.selectFrom('galaxy.tutorial').select(COLUMNS).where('account_id', '=', accountId);

async function rowOf(db: Db, accountId: string): Promise<Row> {
  const found = await read(db, accountId).executeTakeFirst();
  if (found) return found;
  // An admin's test run (debug mode) is not play.
  const played = await db
    .selectFrom('galaxy.runs')
    .select('id')
    .where('account_id', '=', accountId)
    .where('finished_at', 'is not', null)
    .where(sql<boolean>`not (${TEST_FLAG} = any(flags))`)
    .limit(1)
    .executeTakeFirst();
  // One who already played never saw the new station chapter: offered it, like the veterans the migration marked.
  await db
    .insertInto('galaxy.tutorial')
    .values({ account_id: accountId, chapter: played ? 'done' : 'hub', done_at: played ? new Date() : null, ...(played ? { station_offer_at: null } : {}) })
    .onConflict((oc) => oc.doNothing())
    .execute();
  return read(db, accountId).executeTakeFirstOrThrow();
}

/**
 * Tops the material up to the live `tutorial.materialGift` on reaching the station's chapter (or replaying it), so the
 * refinery's guided load has something to load: only what is missing, once in the account's life (whoever already has
 * enough is given nothing and keeps it for later). Inside the caller's transaction, with the tutorial row locked.
 */
async function giveMaterial(trx: Db, accountId: string, r: Row, target: number, now: Date): Promise<void> {
  if (r.material_gift_at || target <= 0) return;
  const have = await trx.selectFrom('galaxy.balances').select('amount').where('account_id', '=', accountId).where('currency', '=', 'material').forUpdate().executeTakeFirst();
  const missing = target - Number(have?.amount ?? 0);
  if (missing <= 0) return;
  const won = await trx.updateTable('galaxy.tutorial').set({ material_gift_at: now }).where('account_id', '=', accountId).where('material_gift_at', 'is', null).returning('material_gift_at').executeTakeFirst();
  if (won) await credit(trx, accountId, 'material', missing, 'tutorial', { gift: 'material' });
}

const empty = z.object({}).strict().optional();

export function registerTutorialRoutes(api: FastifyInstance, deps: RunsDeps): void {
  /** The components the antenna's repair costs (live config), the tutorial's one gift. */
  const giftOf = async () => (await deps.config.get('station')).antenna.levels[0]?.cost.components ?? 0;
  const materialOf = async () => (await deps.config.get('tutorial')).materialGift;

  api.get('/galaxy/api/tutorial', async (req): Promise<TutorialView> => {
    const s = requireSession(req);
    return viewOf(await rowOf(deps.db, s.accountId), await giftOf());
  });

  api.put('/galaxy/api/tutorial', async (req): Promise<TutorialView> => {
    const s = requireSession(req);
    const body = tutorialUpdateSchema.parse(req.body);
    await hitRateLimit(deps.db, `a:${s.accountId}`, 'tutorial', 60, 60);
    const [gift, material] = await Promise.all([giftOf(), materialOf()]);
    await rowOf(deps.db, s.accountId);
    return inTransaction(deps.db, async (trx) => {
      const r = await read(trx, s.accountId).forUpdate().executeTakeFirstOrThrow();
      const now = deps.now();
      const set = (values: Updateable<TutorialTable>) =>
        trx.updateTable('galaxy.tutorial').set({ ...values, updated_at: now }).where('account_id', '=', s.accountId).execute();
      switch (body.action) {
        case 'skip':
          // Skipping a replay ends it and leaves the player as they were.
          await set(r.replay ? { replay: null, step: null } : { skipped_at: now, step: null });
          break;
        case 'restart':
          // The whole tour again, the new station chapter included; the gifts and the rush were once in a lifetime.
          await set({ chapter: 'hub', skipped_at: null, done_at: null, step: null, tips: [], replay: null, station_offer_at: now });
          break;
        case 'step':
          if (running(r) && body.chapter === current(r)) await set({ step: body.step });
          break;
        case 'tip':
          if (!r.tips.includes(body.id)) await set({ tips: [...r.tips, body.id] });
          break;
        case 'tipsReset':
          await set({ tips: [] });
          break;
        case 'replay':
          // Only out of the tour; no second components gift, but the material for the refinery's load if it is due.
          if (!finished(r)) break;
          await set({ replay: 'station', step: null, station_offer_at: now });
          await giveMaterial(trx, s.accountId, r, material, now);
          break;
        case 'offer':
          await set({ station_offer_at: now });
          break;
        case 'advance':
          if (r.replay) {
            // A replay only ends.
            if (body.chapter === 'done') await set({ replay: null, step: null });
          } else if (order(body.chapter) > order(r.chapter) && !r.done_at) {
            await set({ chapter: body.chapter, step: null, ...(body.chapter === 'done' ? { done_at: now } : {}) });
            // Reaching the station (or past it) pays the antenna's repair and the refinery's material, once in the account's life.
            if (order(body.chapter) >= order('station')) {
              if (!r.gift_at && gift > 0) {
                const won = await trx.updateTable('galaxy.tutorial').set({ gift_at: now }).where('account_id', '=', s.accountId).where('gift_at', 'is', null).returning('gift_at').executeTakeFirst();
                if (won) await credit(trx, s.accountId, 'components', gift, 'tutorial', { gift: 'antenna' });
              }
              await giveMaterial(trx, s.accountId, r, material, now);
            }
          }
          break;
      }
      return viewOf(await read(trx, s.accountId).executeTakeFirstOrThrow(), gift);
    });
  });

  // PERKINS speeds up the refinery's first load (delivery D): in the station chapter (a new player's or a replay),
  // once per account, with material queued. The tutorial row is locked first, then the station's, so two at once pay
  // one. No ledger entry: the wallets only move when the player collects.
  api.post('/galaxy/api/tutorial/rush', async (req): Promise<StationView> => {
    const s = requireSession(req);
    empty.parse(req.body ?? undefined);
    await hitRateLimit(deps.db, `a:${s.accountId}`, 'tutorial', 60, 60);
    await rowOf(deps.db, s.accountId);
    return inTransaction(deps.db, async (trx) => {
      const r = await read(trx, s.accountId).forUpdate().executeTakeFirstOrThrow();
      const inStation = r.replay === 'station' || (!finished(r) && r.chapter === 'station');
      if (!inStation || r.rush_at) throw new HttpError(409, 'tutorial_rush_unavailable');
      const view = await rushRefinery(deps, trx, s.accountId);
      await trx.updateTable('galaxy.tutorial').set({ rush_at: deps.now() }).where('account_id', '=', s.accountId).execute();
      return view;
    });
  });
}
