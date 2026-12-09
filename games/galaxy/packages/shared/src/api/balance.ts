import { z } from 'zod';

// «Equilibrio» for admins (beta 1.2, E1): how real runs go, by sector and by the account level the player had when the
// run started, so the owner can check a difficulty change with real play. A baseline from today's balance builds up
// before anything moves. Test runs (debug mode) never count.

/** Solo runs, group runs (one row per player), or both. */
export const BALANCE_MODES = ['all', 'solo', 'coop'] as const;
export type BalanceMode = (typeof BALANCE_MODES)[number];

/** The account level buckets, in order; «none» holds the runs started before the level was kept (null). */
export const BALANCE_BUCKETS = ['1-4', '5-9', '10-14', '15-19', '20-29', '30', 'none'] as const;
export type BalanceBucket = (typeof BALANCE_BUCKETS)[number];
export type BalanceLevelBucket = Exclude<BalanceBucket, 'none'>;

/**
 * Each level bucket's highest level, lowest first (inclusive); the last one has none and takes every level above (the
 * top level is 30 today, and a longer `account.levels` would still land somewhere). The server's SQL uses the same.
 */
export const BALANCE_LEVEL_TOPS: readonly { bucket: BalanceLevelBucket; max: number | null }[] = [
  { bucket: '1-4', max: 4 },
  { bucket: '5-9', max: 9 },
  { bucket: '10-14', max: 14 },
  { bucket: '15-19', max: 19 },
  { bucket: '20-29', max: 29 },
  { bucket: '30', max: null },
];

/** The bucket of an account level; null, missing or not a number is «none». */
export function balanceBucketOf(level: number | null | undefined): BalanceBucket {
  if (level === null || level === undefined || !Number.isFinite(level)) return 'none';
  return BALANCE_LEVEL_TOPS.find((b) => b.max === null || level <= b.max)!.bucket;
}

const DAY_MS = 86_400_000;
/** The longest range the page reads, in days (both ends included). */
export const BALANCE_MAX_DAYS = 366;
/** The range when none is given: this many days, today included. */
export const BALANCE_DEFAULT_DAYS = 7;

const isDay = (s: string) => {
  const d = new Date(`${s}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isDay, 'invalid_day');

export const adminBalanceQuerySchema = z.object({ from: day.optional(), to: day.optional(), mode: z.enum(BALANCE_MODES).default('all') }).strict();
export type AdminBalanceQuery = z.infer<typeof adminBalanceQuerySchema>;

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const msOf = (s: string) => new Date(`${s}T00:00:00.000Z`).getTime();

/**
 * The UTC days a query reads, both included: `to` defaults to today and `from` to the default length before `to`. Null
 * when `from` comes after `to` or the range is longer than BALANCE_MAX_DAYS.
 */
export function balanceRange(q: { from?: string; to?: string }, now: Date): { from: string; to: string } | null {
  const to = q.to ?? dayOf(now.getTime());
  const from = q.from ?? dayOf(msOf(to) - (BALANCE_DEFAULT_DAYS - 1) * DAY_MS);
  const days = (msOf(to) - msOf(from)) / DAY_MS + 1;
  return days >= 1 && days <= BALANCE_MAX_DAYS ? { from, to } : null;
}

const share = z.number().min(0).max(1);
export const balanceGroupSchema = z
  .object({
    /** Finished runs (one row per player in a group run). */
    runs: z.number().int().min(0),
    /** Different players among them. */
    players: z.number().int().min(0),
    /** Median seconds played, and median layer reached. */
    seconds: z.number().min(0),
    depth: z.number().min(0),
    /** Share of runs that extracted. */
    extracted: share,
    /** Núcleos destroyed per run, and the share of runs with at least one. */
    cores: z.number().min(0),
    withCore: share,
    /** The most common ways the probe was destroyed (at most 3, most runs first); empty until SIM 1.24.0 reports them. */
    causes: z.array(z.object({ cause: z.string(), source: z.string().nullable(), runs: z.number().int().min(1) }).strict()).max(3),
  })
  .strict();
export type BalanceGroup = z.infer<typeof balanceGroupSchema>;

export const adminBalanceSchema = z
  .object({
    from: day,
    to: day,
    mode: z.enum(BALANCE_MODES),
    /**
     * The live content's sectors in their order (then any other sector with runs in the range), each with its total
     * (null without runs) and the buckets that have runs, in bucket order.
     */
    sectors: z.array(
      z
        .object({
          id: z.string(),
          /** Its live name; its id when the live content no longer has it. */
          name: z.string(),
          total: balanceGroupSchema.nullable(),
          buckets: z.array(balanceGroupSchema.extend({ bucket: z.enum(BALANCE_BUCKETS) })),
        })
        .strict(),
    ),
  })
  .strict();
export type AdminBalance = z.infer<typeof adminBalanceSchema>;
export type BalanceSector = AdminBalance['sectors'][number];
