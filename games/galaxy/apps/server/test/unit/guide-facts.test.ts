import { guideFactsSchema, parseConfig, ROOM_MAX } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { expect, test } from 'vitest';
import { type GuideConfigs, guideEtag, guideFacts } from '../../src/guide/facts';

// The Guide's live numbers (beta 1.2, G1): GET /guide builds them from the live configuration the server plays with.
// Each value is read from its key, so one retuned in the panel changes the Guide: a value changed here changes the facts.

function configs(over: Partial<GuideConfigs> = {}): GuideConfigs {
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
    content: DEFAULT_CONTENT,
    ...over,
  };
}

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
  expect(f.market).toEqual({ commission: c.market.commission, minLevel: c.market.minLevel, minAccountDays: c.market.minAccountDays });
  expect(f.social).toEqual({ chatMinLevel: c.chat.minLevel, clanMinLevel: c.clans.minLevel, maxFriends: c.social.maxFriends });
  expect(f.scanner.fusion).toEqual(c.galaxies.fusion);
  expect(f.scanner.tiers).toEqual(c.gacha.tiers.base);
  expect(f.scanner.pity).toEqual({ base: c.gacha.standard.base, softStart: c.gacha.standard.softStart, softStep: c.gacha.standard.softStep, hard: c.gacha.standard.hard });
  expect(f.sectors.map((s) => s.id)).toEqual(DEFAULT_CONTENT.sectors.map((s) => s.id));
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
