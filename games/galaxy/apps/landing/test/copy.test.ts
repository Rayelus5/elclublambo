import { DEFAULT_CONTENT } from '../../../packages/sim/src';
import { expect, test } from 'vitest';
import { ES } from '../src/i18n/es';

// Portada v2, PR 4: the copy brought up to date with what came since November (the Núcleos' phases and their fall, the
// skins and the Taller, PERKINS and the Códice, tournaments with prizes, the seasons), with no number the admin can
// change (games/galaxy/AGENTS.md).

test('el Núcleo que nombra la portada es el del clip (la escena «boss» del tráiler, en el Arrecife Hueco)', () => {
  const sector = DEFAULT_CONTENT.sectors.find((s) => s.id === 'hollow-reef')!;
  expect(ES.boss.name).toBe(DEFAULT_CONTENT.bosses.find((b) => b.id === sector.boss)!.name);
  expect(ES.clips.boss).toContain(ES.boss.name);
  expect(ES.boss.text).toMatch(/fases/);
  expect(ES.boss.text).toMatch(/cae/);
});

test('lo nuevo desde noviembre está contado: el Taller, el Códice, los premios de los torneos y las temporadas', () => {
  expect(ES.hangar.points.join(' ')).toContain('Taller');
  expect(ES.lore.lines.join(' ')).toContain('Códice');
  const tile = (t: string) => ES.community.tiles.find((x) => x.title === t)!.text;
  expect(tile('Torneos')).toContain('premios');
  expect(tile('Temporadas')).toMatch(/anomalía/);
  const season = ES.faq.items.find((i) => /temporada/i.test(i.q));
  expect(season?.a).toMatch(/anomalía/);
  expect(season?.a).toMatch(/ruta/);
  expect(season?.a).toMatch(/tienda/);
});

test('los clips se describen como se ven en las grabaciones de diciembre', () => {
  // The Núcleo's clip runs on into its fall; the extraction's starts with its loot; the hangar shows each sector.
  expect(ES.clips.boss).toMatch(/cae/);
  expect(ES.clips.extract).toMatch(/botín/);
  expect(ES.clips.extract).toMatch(/extracción/);
  expect(ES.clips.lobby).toMatch(/sector/);
});

test('ningún texto nuevo lleva números que el admin pueda cambiar', () => {
  const texts = [ES.boss.text, ES.lore.lines.join(' '), ...ES.community.tiles.map((t) => t.text), ...ES.faq.items.map((i) => i.a), ...ES.hangar.points];
  // «cuatro» (the room's size) is a code constant; nothing else is counted.
  for (const t of texts) expect(t.replace(/hasta cuatro/gi, ''), t).not.toMatch(/\d/);
});
