import { z } from 'zod';
import { labNodeSchema } from '../config/registry';
import { RARITIES, SKIN_LINES } from '../cosmetics/catalog';

// The Guide's live numbers (beta 1.2, G1; DESIGN_SYSTEM §8 octovicies): GET /galaxy/api/guide answers what the Guide
// tells about the rules of the game, read from the live configuration the server plays with, so a value retuned from
// the admin panel changes the Guide without a deploy. What the content already says (sectors, the truce, the account
// level's enemy life, the coin decay…) the web reads from GET /content; this is the rest. Never a player's own data.
// G2 adds what chapters 8 to 14 tell: relic levels and slots, the station and both Laboratorio trees, the probes' unlocks,
// levels and skins, the season and its route, the events on, and the rules of groups, the market, clans and chat.

const num = z.number().min(0);
const share = z.number().min(0).max(1);
const level = z.number().int().min(1).max(200);
const sectorId = z.string().regex(/^[a-z0-9-]{1,32}$/);
const count = z.number().int().min(0);
const cost = z.object({ components: num, coins: num }).strict();
const milestone = z.enum(['runs', 'bossKills', 'maxDepth', 'extractions', 'kills']);
const iso = z.iso.datetime();

/** A Laboratorio node as the Guide tells it: its branch, name, effect and what each level adds and costs. */
export const guideLabNodeSchema = z
  .object({
    branch: labNodeSchema.shape.branch,
    name: z.string().min(1),
    effect: labNodeSchema.shape.effect,
    per: num,
    max: z.number().int().min(1),
    /** Each further level adds `falloff` of the one before. */
    falloff: share,
    /** Level 1's cost; each further one is `growth` times the last. */
    cost: z.object({ dust: num, components: num }).strict(),
    growth: num,
  })
  .strict();

/** What opens a sector: a stat in another sector, or (the season sector) runs in any. Null: open from the start. */
export const guideSectorConditionSchema = z.union([
  z.object({ sector: sectorId, stat: z.enum(['bossKills', 'maxDepth', 'extractions']), value: z.number().int().min(1) }).strict(),
  z.object({ sector: z.null(), stat: z.literal('runs'), value: z.number().int().min(1) }).strict(),
]);

export const guideFactsSchema = z
  .object({
    /** The account's level: the experience a run gives and the thresholds of each level (GDD §12.4). */
    account: z
      .object({
        xp: z.object({ perMinute: num, perLayer: num, perCore: num, extraction: num, capPerMinute: num }).strict(),
        /** A run gives experience (and season points) from this long. */
        minRunSeconds: num,
        /** Experience in total for level 2, 3… (index 0 is level 2). */
        levels: z.array(num),
        maxLevel: level,
        /** How many daily and weekly missions are drawn, and the season's own list. */
        missions: z.object({ daily: count, weekly: count, season: count }).strict(),
        achievements: count,
      })
      .strict(),
    /** What a run pays (GDD §10): kept on a fall, depth, the day's yield, the caps. */
    runs: z
      .object({
        deathShare: share,
        depth: z.object({ table: z.array(num).min(1), step: num }).strict(),
        daily: z.object({ hours: z.array(num), multipliers: z.array(share).min(1) }).strict(),
        caps: z.object({ coins: num, dust: num, material: num, components: num }).strict(),
        material: z.object({ perLayer: num, perBoss: num, perHundredKills: num }).strict(),
        signalChancePerBoss: share,
      })
      .strict(),
    /** Playing in a group (multiplayer plan): its size, reviving, and what each player and the enemies get by size. */
    coop: z
      .object({
        maxPlayers: z.number().int().min(1),
        minPlayers: z.number().int().min(1),
        minLevel: level,
        /** The cards wait this long, then one is taken at random (the world never stops). */
        pickSeconds: num,
        reviveSeconds: num,
        downSeconds: num,
        reviveHp: share,
        reviveInvuln: num,
        /** Leaving this many group runs within `windowMinutes` makes one wait `waitMinutes` (limit 0: never). */
        abandon: z.object({ limit: count, windowMinutes: num, waitMinutes: num }).strict(),
        /** By players in the run (index 0: solo). */
        loot: z.array(num),
        points: z.array(num),
        enemyHp: z.array(num),
      })
      .strict(),
    /** The market, its offers, swaps and the trade board (GDD §14.6, §14.7). */
    market: z
      .object({
        commission: share,
        minLevel: level,
        minAccountDays: num,
        days: num,
        perDay: z.object({ listings: count, purchases: count, trades: count }).strict(),
        offerHours: num,
        trades: z.object({ days: num, open: count, galaxies: count }).strict(),
        board: z.object({ days: num, open: count, answers: count }).strict(),
      })
      .strict(),
    /** The social places: the levels they ask for, chat, clans and friends. */
    social: z
      .object({
        chatMinLevel: level,
        chatMaxLength: count,
        chatPerMinute: count,
        clanMinLevel: level,
        clanMaxMembers: count,
        clanCost: num,
        maxFriends: num,
      })
      .strict(),
    /** Relic levels (dust to reach level 2, 3…; a share back when fused) and slots (the first ones, then by milestone). */
    relics: z
      .object({
        levels: z.array(num),
        refund: share,
        slots: z.object({ start: z.number().int().min(1), next: z.array(z.object({ stat: milestone, value: z.number().int().min(1), dust: num }).strict()) }).strict(),
      })
      .strict(),
    /** The station's machines: the refinery's levels, the antenna's, and the Laboratorio's repair. */
    station: z
      .object({
        refinery: z.array(z.object({ rate: num, queue: num, cost }).strict()).min(1),
        antenna: z.object({ capHours: num, levels: z.array(z.object({ rate: num, cost }).strict()).min(1) }).strict(),
        labRepair: cost,
      })
      .strict(),
    /** The Laboratorio's permanent tree and the open season's own (empty between seasons). */
    lab: z.object({ nodes: z.array(guideLabNodeSchema), season: z.array(guideLabNodeSchema) }).strict(),
    /** What earns each probe, its levels in the Taller, and the skins by collection. */
    probes: z
      .object({
        /** The test gives one starter; the other starters come with this. */
        starter: z.object({ stat: milestone, value: z.number().int().min(1) }).strict(),
        unlocks: z.array(z.object({ probe: sectorId, stat: milestone, value: z.number().int().min(1) }).strict()),
        /** costs[i] reaches level i + 2. */
        levels: z.array(cost).min(1),
        perLevel: z.record(z.string(), num),
        skins: z.array(z.object({ line: z.enum(SKIN_LINES), count: z.number().int().min(1), rarity: z.enum(RARITIES), hint: z.string(), animated: z.boolean() }).strict()),
        /** Runs with a probe that give its Chatarra skin. */
        scrapRuns: z.number().int().min(1),
      })
      .strict(),
    /** The season the game is in (or the last one, between two), its points and tiers, and its route's currency. */
    season: z
      .object({
        name: z.string().min(1),
        startsAt: iso,
        endsAt: iso,
        open: z.boolean(),
        points: z.object({ layer: num, core: num, extraction: num }).strict(),
        capPerMinute: num,
        tiers: z.array(num).length(5),
        top: count,
        currency: z.object({ name: z.string().min(1), perPoint: num, dustRate: num }).strict(),
        steps: count,
        shop: count,
      })
      .strict(),
    /** The events on now, the dust an unspent event signal becomes, and the most the multipliers reach together. */
    events: z
      .object({
        live: z.array(z.object({ name: z.string().min(1), endsAt: iso, goals: count, clanGoals: count }).strict()),
        leftoverDust: num,
        maxBoost: num,
      })
      .strict(),
    /** «Corrimiento al rojo», the optional prestige (GDD §12.5). */
    redshift: z.object({ minLevel: level, maxRank: z.number().int().min(0), labLevels: z.array(num), bonus: z.object({ xp: num, luck: num }).strict() }).strict(),
    /** The Escáner's rules: the base odds by rarity, the rising luck and the guarantee, fusing. */
    scanner: z
      .object({
        /** Common → legendary. */
        tiers: z.array(share).min(5),
        mythic: share,
        /** The rising luck of the standard Escáner's legendary: base + max(0, n − softStart + 1)·softStep; sure at `hard`. */
        pity: z.object({ base: share, softStart: z.number().int().min(1), softStep: share, hard: z.number().int().min(1) }).strict(),
        /** An event Escáner's featured galaxy is sure by this pull. */
        featuredHard: z.number().int().min(1),
        costs: z.object({ coins: num, signals: num }).strict(),
        fusion: z.object({ count: z.number().int().min(2), dust: z.array(num) }).strict(),
      })
      .strict(),
    /** Every sector of the content with what it pays and what opens it. */
    sectors: z.array(z.object({ id: sectorId, pay: num, season: z.boolean(), live: z.boolean(), condition: guideSectorConditionSchema.nullable() }).strict()),
  })
  .strict();

export type GuideFacts = z.infer<typeof guideFactsSchema>;
export type GuideSectorCondition = z.infer<typeof guideSectorConditionSchema>;
export type GuideLabNode = z.infer<typeof guideLabNodeSchema>;
