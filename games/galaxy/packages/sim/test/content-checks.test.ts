import { expect, test } from 'vitest';
import { type Content, contentWarnings, DEFAULT_CONTENT } from '../src/index';

// What the content allows but probably does not want (the content editor, 2026-11-16, P7): warnings, never refusals.
// The panel shows them before publishing and asks to read them; the default content has none.

const clone = (): Content => structuredClone(DEFAULT_CONTENT);
const codes = (c: Content) => contentWarnings(c).map((w) => `${w.code}@${w.path}`);

test('el contenido por defecto no tiene avisos', () => {
  expect(contentWarnings(DEFAULT_CONTENT)).toEqual([]);
});

test('un sector más fácil que el anterior, o uno de temporada que no es el más duro', () => {
  const c = clone();
  c.sectors[1]!.enemyHp = c.sectors[0]!.enemyHp;
  expect(codes(c)).toContain('sector_hp_order@sectors.1.enemyHp');
  const d = clone();
  const season = d.sectors.findIndex((s) => s.season);
  d.sectors[season]!.enemyHp = d.sectors[0]!.enemyHp;
  expect(codes(d)).toContain(`season_not_hardest@sectors.${season}.enemyHp`);
  const e = clone();
  e.sectors[2]!.coreDamage = e.sectors[1]!.coreDamage;
  expect(codes(e)).toContain('sector_core_order@sectors.2.coreDamage');
});

// Beta 1.2 S2: a sector's own Núcleo growth by the account level goes up sector by sector too, the season's the strictest.
test('un sector cuyo Núcleo crece menos con el nivel de cuenta que el del anterior, o uno de temporada que no es el más estricto', () => {
  const owner = (c: Content) => {
    const rows = [
      [0.01, 0.25, 0, 0],
      [0.015, 0.375, 0.005, 0.125],
      [0.02, 0.5, 0.01, 0.25],
      [0.025, 0.625, 0.015, 0.375],
      [0.03, 0.75, 0.02, 0.5],
    ];
    c.sectors.forEach((s, i) => {
      const [hpPerLevel, hpMax, damagePerLevel, damageMax] = rows[i]!;
      s.coreAccount = { hpPerLevel: hpPerLevel!, hpMax: hpMax!, damagePerLevel: damagePerLevel!, damageMax: damageMax! };
    });
    return c;
  };
  // The owner's values (2026-12-09) go up in every field: no warning. Equal is allowed too.
  expect(contentWarnings(owner(clone()))).toEqual([]);
  const same = owner(clone());
  same.sectors[2]!.coreAccount = { ...same.sectors[1]!.coreAccount! };
  expect(codes(same).filter((c) => c.includes('coreAccount'))).toEqual([]);
  // Any one field lower than the sector before's.
  for (const key of ['hpPerLevel', 'hpMax', 'damagePerLevel', 'damageMax'] as const) {
    const c = owner(clone());
    c.sectors[2]!.coreAccount![key] = c.sectors[1]!.coreAccount![key] / 2;
    expect(contentWarnings(c), key).toEqual([{ code: 'sector_core_account_order', path: 'sectors.2.coreAccount', arg: c.sectors[1]!.name }]);
  }
  // A sector without its own, or after one without it, is not compared: each follows a different rule.
  const gap = owner(clone());
  delete gap.sectors[1]!.coreAccount;
  gap.sectors[2]!.coreAccount = { hpPerLevel: 0.001, hpMax: 0.01, damagePerLevel: 0, damageMax: 0 };
  expect(codes(gap).filter((c) => c.includes('coreAccount'))).toEqual([]);
  // The season's below any normal sector's.
  const d = owner(clone());
  const season = d.sectors.findIndex((s) => s.season);
  d.sectors[season]!.coreAccount = { ...d.sectors[season]!.coreAccount!, damageMax: 0.3 };
  expect(codes(d)).toContain(`season_not_hardest@sectors.${season}.coreAccount`);
});

test('un sector con pocas familias de enemigos', () => {
  const c = clone();
  c.sectors[0]!.spawns = c.sectors[0]!.spawns.slice(0, 2);
  expect(codes(c)).toContain('sector_families@sectors.0.spawns');
});

test('un arma base sin evolución', () => {
  const c = clone();
  const evo = c.weapons.findIndex((w) => w.evolution);
  const base = c.weapons.findIndex((w) => w.id === c.weapons[evo]!.evolution!.from);
  c.weapons.splice(evo, 1);
  expect(codes(c)).toContain(`weapon_no_evolution@weapons.${base > evo ? base - 1 : base}`);
});

test('un enemigo o un Núcleo que no sale en ningún sitio', () => {
  const c = clone();
  c.enemies.push({ ...structuredClone(c.enemies[0]!), id: 'olvidado' });
  c.bosses.push({ ...structuredClone(c.bosses[0]!), id: 'olvidado-core' });
  expect(codes(c)).toEqual(expect.arrayContaining([`enemy_unused@enemies.${c.enemies.length - 1}`, `boss_unused@bosses.${c.bosses.length - 1}`]));
});

test('unos pesos de evento para un sector que no existe', () => {
  const c = clone();
  c.events.sectors['no-existe'] = { storm: 2 };
  expect(codes(c)).toContain('events_sector_unknown@events.sectors.no-existe');
});
