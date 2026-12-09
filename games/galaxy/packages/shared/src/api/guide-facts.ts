import type { Content } from '@galaxy/sim';
import { type ConfigValue, parseConfig } from '../config/registry';
import { SCRAP_SKIN_RUNS, SKIN_LINES, skinParts } from '../cosmetics/catalog';
import { MAX_BOOST } from '../economy/boosts';
import { activeEvents } from '../progress/missions';
import { RELIC_FIRST_SLOTS } from '../relics/progress';
import { sectorPay, sectorStatus } from '../sectors/unlocks';
import { ROOM_MAX, ROOM_MIN } from './rooms';
import type { GuideFacts, GuideLabNode } from './guide';

// The Guide's live numbers, shaped (beta 1.2, G1–G2; GDD §12.2): pure, from the live keys. The server reads the keys and
// answers GET /guide with this; the web's tests build their facts with it from the defaults, so both say the same.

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
  relics: ConfigValue<'relics'>;
  station: ConfigValue<'station'>;
  lab: ConfigValue<'lab'>;
  probes: ConfigValue<'probes'>;
  cosmetics: ConfigValue<'cosmetics'>;
  season: ConfigValue<'season'>;
  seasonRoute: ConfigValue<'seasonRoute'>;
  missions: ConfigValue<'missions'>;
  achievements: ConfigValue<'achievements'>;
  events: ConfigValue<'events'>;
  content: Content;
}

/** Every key the Guide reads at its default, with `content` (tests; a key never published reads the same). */
export function defaultGuideConfigs(content: Content): GuideConfigs {
  return {
    account: parseConfig('account', {}),
    runs: parseConfig('runs', {}),
    coop: parseConfig('coop', {}),
    market: parseConfig('market', {}),
    chat: parseConfig('chat', {}),
    clans: parseConfig('clans', {}),
    social: parseConfig('social', {}),
    redshift: parseConfig('redshift', {}),
    gacha: parseConfig('gacha', {}),
    galaxies: parseConfig('galaxies', {}),
    sectors: parseConfig('sectors', {}),
    relics: parseConfig('relics', {}),
    station: parseConfig('station', {}),
    lab: parseConfig('lab', {}),
    probes: parseConfig('probes', {}),
    cosmetics: parseConfig('cosmetics', {}),
    season: parseConfig('season', {}),
    seasonRoute: parseConfig('seasonRoute', {}),
    missions: parseConfig('missions', {}),
    achievements: parseConfig('achievements', {}),
    events: parseConfig('events', {}),
    content,
  };
}

type LabNode = ConfigValue<'lab'>['nodes'][number];
const labNode = (n: LabNode): GuideLabNode => ({ branch: n.branch, name: n.name, effect: { ...n.effect }, per: n.per, max: n.max, falloff: n.falloff, cost: { ...n.cost }, growth: n.growth });

/** The skins on offer by collection, in the collections' order: how many, their rarity, the hint and if they move. */
function skinLines(c: GuideConfigs): GuideFacts['probes']['skins'] {
  const on = c.cosmetics.skins.filter((s) => s.enabled);
  return SKIN_LINES.flatMap((line) => {
    const of = on.filter((s) => skinParts(s.id)?.line === line);
    const first = of[0];
    return first ? [{ line, count: of.length, rarity: first.rarity, hint: first.hint, animated: first.animated }] : [];
  });
}

/** The Guide's numbers from the live keys, at `now` (the season open or not, the events on). */
export function guideFacts(c: GuideConfigs, now: Date = new Date()): GuideFacts {
  const t = now.getTime();
  return {
    account: {
      xp: { ...c.account.xp },
      minRunSeconds: c.account.minRunSeconds,
      levels: [...c.account.levels],
      // The levels list is the experience for level 2 and up: the last one is the top level.
      maxLevel: c.account.levels.length + 1,
      missions: { daily: c.missions.daily.count, weekly: c.missions.weekly.count, season: c.missions.season.length },
      achievements: c.achievements.list.length,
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
      minPlayers: ROOM_MIN,
      minLevel: c.coop.minLevel,
      pickSeconds: c.coop.pickSeconds,
      reviveSeconds: c.coop.reviveSeconds,
      downSeconds: c.coop.downSeconds,
      reviveHp: c.coop.reviveHp,
      reviveInvuln: c.coop.reviveInvuln,
      abandon: { limit: c.coop.abandonLimit, windowMinutes: c.coop.abandonWindowMinutes, waitMinutes: c.coop.abandonWaitMinutes },
      loot: [...c.coop.loot],
      points: [...c.coop.points],
      enemyHp: [...c.coop.enemyHp],
    },
    market: {
      commission: c.market.commission,
      minLevel: c.market.minLevel,
      minAccountDays: c.market.minAccountDays,
      days: c.market.days,
      perDay: { ...c.market.perDay },
      offerHours: c.market.offers.hours,
      trades: { days: c.market.tradeDays, open: c.market.openTrades, galaxies: c.market.tradeGalaxies },
      board: { days: c.market.board.days, open: c.market.board.open, answers: c.market.board.answers },
    },
    social: {
      chatMinLevel: c.chat.minLevel,
      chatMaxLength: c.chat.maxLength,
      chatPerMinute: c.chat.perMinute,
      clanMinLevel: c.clans.minLevel,
      clanMaxMembers: c.clans.maxMembers,
      clanCost: c.clans.createCost.coins,
      maxFriends: c.social.maxFriends,
    },
    relics: {
      levels: [...c.relics.levels],
      refund: c.relics.refund,
      slots: { start: RELIC_FIRST_SLOTS, next: c.relics.slots.map((s) => ({ stat: s.condition.stat, value: s.condition.value, dust: s.dust })) },
    },
    station: {
      refinery: c.station.refinery.map((l) => ({ rate: l.rate, queue: l.queue, cost: { ...l.cost } })),
      antenna: { capHours: c.station.antenna.capHours, levels: c.station.antenna.levels.map((l) => ({ rate: l.rate, cost: { ...l.cost } })) },
      labRepair: { ...c.station.lab.levels[0]!.cost },
    },
    lab: { nodes: c.lab.nodes.map(labNode), season: c.lab.season.map(labNode) },
    probes: {
      starter: { ...c.probes.starterUnlock },
      unlocks: Object.entries(c.probes.unlocks).map(([probe, u]) => ({ probe, stat: u.stat, value: u.value })),
      levels: c.probes.levels.costs.map((l) => ({ ...l })),
      perLevel: Object.fromEntries(Object.entries(c.probes.levels.perLevel).filter((e): e is [string, number] => typeof e[1] === 'number')),
      skins: skinLines(c),
      scrapRuns: SCRAP_SKIN_RUNS,
    },
    season: {
      name: c.season.name,
      startsAt: c.season.startsAt,
      endsAt: c.season.endsAt,
      open: t >= Date.parse(c.season.startsAt) && t < Date.parse(c.season.endsAt),
      points: { ...c.season.points },
      capPerMinute: c.season.capPerMinute,
      tiers: [...c.season.tiers],
      top: c.season.top,
      currency: { ...c.seasonRoute.currency },
      steps: c.seasonRoute.steps.length,
      shop: c.seasonRoute.shop.length,
    },
    events: {
      live: activeEvents(c.events.list, now).map((e) => ({ name: e.name, endsAt: e.endsAt, goals: e.goals.length, clanGoals: e.goals.filter((g) => g.scope === 'clan').length })),
      leftoverDust: c.gacha.leftoverDust,
      maxBoost: MAX_BOOST,
    },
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

