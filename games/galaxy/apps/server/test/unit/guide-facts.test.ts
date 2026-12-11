import { defaultGuideConfigs, guideFactsSchema, MAX_BOOST, parseConfig, RELIC_FIRST_SLOTS, ROOM_MAX, SCRAP_SKIN_RUNS } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { expect, test } from 'vitest';
import { type GuideConfigs, guideEtag, guideFacts } from '../../src/guide/facts';

// The Guide's live numbers (beta 1.2, G1): GET /guide builds them from the live configuration the server plays with.
// Each value is read from its key, so one retuned in the panel changes the Guide: a value changed here changes the facts.

const configs = (over: Partial<GuideConfigs> = {}): GuideConfigs => ({ ...defaultGuideConfigs(DEFAULT_CONTENT), ...over });

test('los datos de la Guía salen de la configuración viva y cumplen su esquema', () => {
  const c = configs();
  const f = guideFacts(c);
  expect(guideFactsSchema.parse(f)).toEqual(f);
  expect(f.account.levels).toEqual(c.account.levels);
  expect(f.account.maxLevel).toBe(c.account.levels.length + 1);
  expect(f.account.minRunSeconds).toBe(c.account.minRunSeconds);
  expect(f.runs.deathShare).toBe(c.runs.deathShare);
  expect(f.runs.depth).toEqual(c.runs.depth);
  expect(f.runs.daily).toEqual(c.runs.daily);
  expect(f.runs.caps).toEqual({ coins: c.runs.caps.runCoins, dust: c.runs.caps.runDust, material: c.runs.caps.runMaterial, components: c.runs.caps.runComponents });
  expect(f.coop).toMatchObject({ maxPlayers: ROOM_MAX, reviveSeconds: c.coop.reviveSeconds, loot: c.coop.loot, enemyHp: c.coop.enemyHp });
  expect(f.market).toMatchObject({ commission: c.market.commission, minLevel: c.market.minLevel, minAccountDays: c.market.minAccountDays, days: c.market.days, trades: { days: c.market.tradeDays, open: c.market.openTrades, galaxies: c.market.tradeGalaxies } });
  expect(f.social).toMatchObject({ chatMinLevel: c.chat.minLevel, clanMinLevel: c.clans.minLevel, maxFriends: c.social.maxFriends, clanMaxMembers: c.clans.maxMembers, clanCost: c.clans.createCost.coins });
  expect(f.scanner.fusion).toEqual(c.galaxies.fusion);
  expect(f.scanner.tiers).toEqual(c.gacha.tiers.base);
  expect(f.scanner.pity).toEqual({ base: c.gacha.standard.base, softStart: c.gacha.standard.softStart, softStep: c.gacha.standard.softStep, hard: c.gacha.standard.hard });
  expect(f.sectors.map((s) => s.id)).toEqual(DEFAULT_CONTENT.sectors.map((s) => s.id));
});

// G2: chapters 8 to 14 read the relics, the station, both Laboratorio trees, the probes, the season and the events.
test('los capítulos 8 a 14 leen reliquias, estación, laboratorio, sondas, temporada y eventos de lo vivo', () => {
  const c = configs();
  const f = guideFacts(c, new Date('2026-11-20T12:00:00.000Z'));
  expect(f.relics).toEqual({ levels: c.relics.levels, refund: c.relics.refund, slots: { start: RELIC_FIRST_SLOTS, next: c.relics.slots.map((s) => ({ ...s.condition, dust: s.dust })) } });
  expect(f.station.refinery.map((l) => l.rate)).toEqual(c.station.refinery.map((l) => l.rate));
  expect(f.station.antenna.capHours).toBe(c.station.antenna.capHours);
  expect(f.station.labRepair).toEqual(c.station.lab.levels[0]!.cost);
  expect(f.lab.nodes).toHaveLength(c.lab.nodes.length);
  expect(f.lab.nodes[0]).toMatchObject({ name: c.lab.nodes[0]!.name, per: c.lab.nodes[0]!.per, cost: c.lab.nodes[0]!.cost });
  expect(f.lab.season).toEqual([]);
  expect(f.probes.starter).toEqual(c.probes.starterUnlock);
  expect(f.probes.unlocks).toContainEqual({ probe: 'echo', ...c.probes.unlocks['echo']! });
  expect(f.probes.levels).toEqual(c.probes.levels.costs);
  expect(f.probes.scrapRuns).toBe(SCRAP_SKIN_RUNS);
  expect(f.probes.skins.map((s) => s.line)).toContain('chatarra');
  expect(f.probes.skins.find((s) => s.line === 'chatarra')!.count).toBe(8);
  expect(f.season).toMatchObject({ name: c.season.name, open: true, points: c.season.points, tiers: c.season.tiers, currency: c.seasonRoute.currency, steps: c.seasonRoute.steps.length });
  expect(guideFacts(c, new Date('2027-06-01T00:00:00.000Z')).season.open).toBe(false);
  expect(f.account.missions).toEqual({ daily: c.missions.daily.count, weekly: c.missions.weekly.count, season: c.missions.season.length });
  expect(f.account.achievements).toBe(c.achievements.list.length);
  expect(f.events).toEqual({ live: [], leftoverDust: c.gacha.leftoverDust, maxBoost: MAX_BOOST });
  expect(f.coop).toMatchObject({ pickSeconds: c.coop.pickSeconds, reviveInvuln: c.coop.reviveInvuln, abandon: { limit: c.coop.abandonLimit, windowMinutes: c.coop.abandonWindowMinutes, waitMinutes: c.coop.abandonWaitMinutes } });
});

test('un evento en marcha, una tabla retocada o una skin apagada cambian la Guía', () => {
  const now = new Date('2026-11-20T12:00:00.000Z');
  const events = parseConfig('events', {
    list: [
      { id: 'ev-a', name: 'Lluvia de cometas', description: 'Un evento', startsAt: '2026-11-19T00:00:00.000Z', endsAt: '2026-11-22T00:00:00.000Z', goals: [{ id: 'g1', name: 'Mata', stat: 'kills', target: 100, scope: 'clan', reward: { coins: 10 } }] },
      { id: 'ev-b', name: 'Más tarde', description: 'Otro', startsAt: '2026-11-25T00:00:00.000Z', endsAt: '2026-11-26T00:00:00.000Z', goals: [{ id: 'g1', name: 'Juega', stat: 'runs', target: 3, reward: { coins: 10 } }] },
    ],
  });
  const relics = parseConfig('relics', { levels: [1, 2, 3, 4, 5, 6, 7, 8, 9], slots: [{ condition: { stat: 'kills', value: 50 }, dust: 7 }] });
  const cosmetics = parseConfig('cosmetics', {});
  const skins = cosmetics.skins.map((s) => (s.id.endsWith('-coral') ? { ...s, enabled: false } : s));
  const f = guideFacts(configs({ events, relics, cosmetics: { ...cosmetics, skins } }), now);
  expect(f.events.live).toEqual([{ name: 'Lluvia de cometas', endsAt: '2026-11-22T00:00:00.000Z', goals: 1, clanGoals: 1 }]);
  expect(f.relics.levels).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(f.relics.slots.next).toEqual([{ stat: 'kills', value: 50, dust: 7 }]);
  expect(f.probes.skins.map((s) => s.line)).not.toContain('coral');
});

test('cambiar un valor en el panel cambia la Guía', () => {
  const runs = parseConfig('runs', { deathShare: 0.35, depth: { table: [1, 2], step: 0.5 } });
  const account = parseConfig('account', { levels: [50, 150, 400] });
  const market = parseConfig('market', { commission: 0.12 });
  const galaxies = parseConfig('galaxies', { fusion: { count: 4, dust: [1, 2, 3, 4] } });
  const sectors = parseConfig('sectors', { pay: { 'outer-nebula': 2.5 } });
  const f = guideFacts(configs({ runs, account, market, galaxies, sectors }));
  expect(f.runs.deathShare).toBe(0.35);
  expect(f.runs.depth).toEqual({ table: [1, 2], step: 0.5 });
  expect(f.account.maxLevel).toBe(4);
  expect(f.market.commission).toBe(0.12);
  expect(f.scanner.fusion.count).toBe(4);
  expect(f.sectors.find((s) => s.id === 'outer-nebula')!.pay).toBe(2.5);
  // A sector the config does not list pays ×1.
  expect(f.sectors.find((s) => s.id === 'frost-rings')!.pay).toBe(1);
});

test('cada sector dice qué lo abre, y el de temporada solo está vivo si es el de la temporada', () => {
  const f = guideFacts(configs());
  const byId = Object.fromEntries(f.sectors.map((s) => [s.id, s]));
  expect(byId['outer-nebula']!.condition).toBeNull();
  expect(byId['frost-rings']!.condition).toEqual({ sector: 'outer-nebula', stat: 'bossKills', value: 1 });
  expect(byId['signal-rift']).toMatchObject({ season: true, live: true, condition: { sector: null, stat: 'runs', value: 15 } });
  const off = guideFacts(configs({ sectors: parseConfig('sectors', { season: null }) }));
  expect(off.sectors.find((s) => s.id === 'signal-rift')).toMatchObject({ season: true, live: false, condition: null });
});

test('el ETag cambia con los datos y no cambia sin ellos', () => {
  const a = guideFacts(configs());
  const b = guideFacts(configs());
  const c = guideFacts(configs({ market: parseConfig('market', { commission: 0.2 }) }));
  expect(guideEtag(a)).toBe(guideEtag(b));
  expect(guideEtag(a)).not.toBe(guideEtag(c));
  expect(guideEtag(a)).toMatch(/^"guide-[0-9a-f]{16}"$/);
});
