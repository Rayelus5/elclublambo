import { createHash } from 'node:crypto';
import { type ConfigValue, type GuideFacts, ROOM_MAX, sectorPay, sectorStatus } from '@galaxy/shared';
import type { Content } from '@galaxy/sim';
import type { ConfigReader } from '../config/reader';

// The Guide's live numbers (beta 1.2, G1; GDD §12.2): what the in-game Guide tells about the rules, read from the live
// configuration the server itself plays and pays with, so a value retuned from the admin panel changes the Guide without
// a deploy. Pure: the route reads the keys and this shapes them. The content's own numbers (sectors, the truce, the
// account level's enemy life, the coin decay) the web reads from GET /content.

/** The live keys the Guide reads. */
export interface GuideConfigs {
  account: ConfigValue<'account'>;
  runs: ConfigValue<'runs'>;
  coop: ConfigValue<'coop'>;
  market: ConfigValue<'market'>;
  chat: ConfigValue<'chat'>;
  clans: ConfigValue<'clans'>;
  social: ConfigValue<'social'>;
  redshift: ConfigValue<'redshift'>;
  gacha: ConfigValue<'gacha'>;
  galaxies: ConfigValue<'galaxies'>;
  sectors: ConfigValue<'sectors'>;
  content: Content;
}

/** Reads every key the Guide needs (each one cached by the config service). */
export async function readGuideConfigs(config: ConfigReader): Promise<GuideConfigs> {
  const [account, runs, coop, market, chat, clans, social, redshift, gacha, galaxies, sectors, content] = await Promise.all([
    config.get('account'),
    config.get('runs'),
    config.get('coop'),
    config.get('market'),
    config.get('chat'),
    config.get('clans'),
    config.get('social'),
    config.get('redshift'),
    config.get('gacha'),
    config.get('galaxies'),
    config.get('sectors'),
    config.get('content'),
  ]);
  return { account, runs, coop, market, chat, clans, social, redshift, gacha, galaxies, sectors, content };
}

/** The Guide's numbers from the live keys. */
export function guideFacts(c: GuideConfigs): GuideFacts {
  return {
    account: {
      xp: { ...c.account.xp },
      minRunSeconds: c.account.minRunSeconds,
      levels: [...c.account.levels],
      // The levels list is the experience for level 2 and up: the last one is the top level.
      maxLevel: c.account.levels.length + 1,
    },
    runs: {
      deathShare: c.runs.deathShare,
      depth: { table: [...c.runs.depth.table], step: c.runs.depth.step },
      daily: { hours: [...c.runs.daily.hours], multipliers: [...c.runs.daily.multipliers] },
      caps: { coins: c.runs.caps.runCoins, dust: c.runs.caps.runDust, material: c.runs.caps.runMaterial, components: c.runs.caps.runComponents },
      material: { ...c.runs.material },
      signalChancePerBoss: c.runs.signalChancePerBoss,
    },
    coop: {
      maxPlayers: ROOM_MAX,
      minLevel: c.coop.minLevel,
      reviveSeconds: c.coop.reviveSeconds,
      downSeconds: c.coop.downSeconds,
      reviveHp: c.coop.reviveHp,
      loot: [...c.coop.loot],
      points: [...c.coop.points],
      enemyHp: [...c.coop.enemyHp],
    },
    market: { commission: c.market.commission, minLevel: c.market.minLevel, minAccountDays: c.market.minAccountDays },
    social: { chatMinLevel: c.chat.minLevel, clanMinLevel: c.clans.minLevel, maxFriends: c.social.maxFriends },
    redshift: { minLevel: c.redshift.minLevel, maxRank: c.redshift.maxRank, labLevels: [...c.redshift.labLevels], bonus: { ...c.redshift.bonus } },
    scanner: {
      tiers: [...c.gacha.tiers.base],
      mythic: c.gacha.mythic,
      pity: { base: c.gacha.standard.base, softStart: c.gacha.standard.softStart, softStep: c.gacha.standard.softStep, hard: c.gacha.standard.hard },
      featuredHard: c.gacha.featured.hard,
      costs: { coins: c.gacha.costs.coins, signals: c.gacha.costs.signals },
      fusion: { count: c.galaxies.fusion.count, dust: [...c.galaxies.fusion.dust] },
    },
    sectors: c.content.sectors.map((s) => {
      const season = !!s.season;
      // What opens it for an account that has played nothing (the hangar names it the same way).
      const status = sectorStatus({ id: s.id, season }, {}, c.sectors, { runs: 0 });
      return { id: s.id, pay: sectorPay(c.sectors, s.id), season, live: !season || c.sectors.season === s.id, condition: status.condition };
    }),
  };
}

/** The ETag of the facts: their own hash, so any key that changes them (or a deploy that reshapes them) changes it. */
export function guideEtag(facts: GuideFacts): string {
  return `"guide-${createHash('sha256').update(JSON.stringify(facts)).digest('hex').slice(0, 16)}"`;
}
