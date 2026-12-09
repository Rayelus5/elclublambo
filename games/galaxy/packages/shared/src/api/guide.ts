import { z } from 'zod';

// The Guide's live numbers (beta 1.2, G1; DESIGN_SYSTEM §8 octovicies): GET /galaxy/api/guide answers what the Guide
// tells about the rules of the game, read from the live configuration the server plays with, so a value retuned from
// the admin panel changes the Guide without a deploy. What the content already says (sectors, the truce, the account
// level's enemy life, the coin decay…) the web reads from GET /content; this is the rest. Never a player's own data.

const num = z.number().min(0);
const share = z.number().min(0).max(1);
const level = z.number().int().min(1).max(200);
const sectorId = z.string().regex(/^[a-z0-9-]{1,32}$/);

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
        minLevel: level,
        reviveSeconds: num,
        downSeconds: num,
        reviveHp: share,
        /** By players in the run (index 0: solo). */
        loot: z.array(num),
        points: z.array(num),
        enemyHp: z.array(num),
      })
      .strict(),
    market: z.object({ commission: share, minLevel: level, minAccountDays: num }).strict(),
    /** The account levels the social places ask for. */
    social: z.object({ chatMinLevel: level, clanMinLevel: level, maxFriends: num }).strict(),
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
