import { DEFAULT_CONTENT, ELEMENT_IDS, WEAPON_KINDS } from '@galaxy/sim';
import { describe, expect, test } from 'vitest';
import type { ColorVisionMode } from '../src/a11y/color-vision';
import { SPRITES } from '../src/arena/sprites';
import { stagePalette } from '../src/arena/stage/palette';
import { colorFamily, LOOK_BY_KIND, nearEnemy, tonesOf, weaponStyleOf } from '../src/arena/stage/weapon-style';

// Beta 1.2, V1 (DESIGN_SYSTEM §8 quater, «Lenguaje visual de los ataques»; the demo the owner approved on 2026-12-09):
// the player's weapons glow in ice, cyan, white and Solar gold (lilac for gravity), tinted by their element, and never
// in the enemies' red; orange only for burn, always with a white-hot heart. Under a colour-vision palette an element
// whose colour is the enemies' danger or bad goes towards gold.

const MODES: ColorVisionMode[] = ['none', 'protan', 'deutan', 'tritan'];
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const whiteHot = (c: number) => ((c >> 16) & 255) >= 0xf0 && ((c >> 8) & 255) >= 0xf0 && (c & 255) >= 0xd8;
const dist = (a: number, b: number) => Math.hypot(((a >> 16) & 255) - ((b >> 16) & 255), ((a >> 8) & 255) - ((b >> 8) & 255), (a & 255) - (b & 255));
/** How far `c` is from the nearest of the enemies' colours (danger, bad) of `mode`; with `gold`, how far from it instead. */
const fromEnemy = (c: number, mode: ColorVisionMode, gold?: number) => {
  if (gold !== undefined) return dist(c, gold);
  const pal = stagePalette(mode);
  return Math.min(dist(c, pal.danger), dist(c, pal.bad));
};

describe('los sprites de las armas del jugador', () => {
  test('el misil, la mina, el proyectil de mortero y la marca orbital no llevan rojo ni naranja', () => {
    for (const id of ['missile', 'mine', 'strike-mark', 'mortar-shell', 'split-shard']) {
      const def = SPRITES[id]!;
      for (const frame of def.frames) {
        for (const row of frame) {
          for (const ch of row) {
            if (ch === '.') continue;
            const c = Number.parseInt(def.palette[ch]!.slice(1), 16);
            expect(colorFamily(c), `${id} «${ch}» ${def.palette[ch]}`).toBe('other');
          }
        }
      }
    }
  });
});

describe('las familias de color', () => {
  test('el rojo de la Estática y del Nova es rojo; el Solar 2 es naranja; el oro, el cian y el lila no', () => {
    for (const c of [0xff4d6d, 0xff6b7a, 0xe8435a, 0x9c2238]) expect(colorFamily(c), hex(c)).toBe('red');
    for (const c of [0xff9a3c, 0xff6a00, 0xff8a1f, 0xff6a1a]) expect(colorFamily(c), hex(c)).toBe('orange');
    for (const c of [0xffc94a, 0xffe08a, 0x6fe3ff, 0xbfe3ff, 0xb39dff, 0xffffff, 0x8890c4, 0x02030c, 0xe05cff]) expect(colorFamily(c), hex(c)).toBe('other');
  });
});

describe('weaponStyleOf', () => {
  test('cada tipo de arma declara su aspecto; los cuatro de la V1 tienen el suyo', () => {
    for (const kind of WEAPON_KINDS) expect(LOOK_BY_KIND[kind], kind).toBeDefined();
    expect(LOOK_BY_KIND.field).toBe('well');
    expect(LOOK_BY_KIND.trail).toBe('ribbon');
    expect(LOOK_BY_KIND.mortar).toBe('mortar');
    expect(LOOK_BY_KIND.homing).toBe('missile');
  });

  test('ninguna arma ni evolución pinta en rojo, y el naranja solo en quemadura con el centro blanco', () => {
    for (const mode of MODES) {
      for (const w of DEFAULT_CONTENT.weapons) {
        for (const element of [w.element ?? null, ...ELEMENT_IDS]) {
          const s = weaponStyleOf(w, !!w.evolution, element, mode);
          for (const c of s.colors) {
            const at = `${w.id} ${element ?? 'sin elemento'} ${mode} ${hex(c)}`;
            expect(colorFamily(c), at).not.toBe('red');
            if (colorFamily(c) === 'orange') {
              expect(element, at).toBe('burn');
              expect(whiteHot(s.tones.core), at).toBe(true);
            }
          }
        }
      }
    }
  });

  test('cada arma de las cuatro con su aspecto, base y evolución', () => {
    const look = (id: string) => {
      const w = DEFAULT_CONTENT.weapons.find((x) => x.id === id)!;
      return weaponStyleOf(w, !!w.evolution, w.element ?? null, 'none');
    };
    for (const id of ['field', 'field-wide', 'field-corrosion', 'event-horizon']) expect(look(id).look, id).toBe('well');
    for (const id of ['trail', 'plasma-wake']) expect(look(id).look, id).toBe('ribbon');
    for (const id of ['mortar', 'siege-mortar']) expect(look(id).look, id).toBe('mortar');
    for (const id of ['homing', 'missile-swarm']) expect(look(id).look, id).toBe('missile');
    expect(look('event-horizon').evolved).toBe(true);
    expect(look('field').evolved).toBe(false);
    // The evolutions' own light: the event horizon's white ring and gold accretion; the plasma's white-gold heart and
    // magenta edge with embers; the siege mortar's big blast.
    expect(look('event-horizon').ring).toBe(0xffffff);
    expect(look('event-horizon').tones.c).toBe(0xffc94a);
    expect(look('plasma-wake').ramp[0]![1]).toBe(0xfffbea);
    expect(look('plasma-wake').ramp.at(-1)![1]).toBe(0xc43cc0);
    expect(look('plasma-wake').embers).toBe(true);
    expect(look('trail').embers).toBe(false);
    expect(look('siege-mortar').blast).toBe('l');
    expect(look('mortar').blast).toBe('m');
    expect(look('homing').blast).toBe('m');
    // Without an element the well is gravity's lilac, the ion ribbon ice and cyan.
    expect(look('field').tones.c).toBe(0xb39dff);
    expect(look('trail').ramp.map(([, c]) => c)).toEqual([0xffffff, 0xbfe3ff, 0x4cc6ee, 0x1b318f]);
  });

  test('el resto del arsenal (V2): cada arma y su evolución con su aspecto, y solo las cuatro ya pulidas sin él', () => {
    const look = (id: string) => {
      const w = DEFAULT_CONTENT.weapons.find((x) => x.id === id)!;
      return weaponStyleOf(w, !!w.evolution, w.element ?? null, 'none');
    };
    const pairs: [string, string, string][] = [
      ['pulse', 'pulse-storm', 'bolt'],
      ['nova', 'stellar-collapse', 'nova'],
      ['lance', 'neutron-lance', 'lance'],
      ['orbit', 'asteroid-belt', 'orbit'],
      ['drone', 'sentinel-swarm', 'drone'],
      ['shards', 'crystal-crown', 'shards'],
      ['mine', 'minefield', 'mine'],
      ['boomerang', 'reaper-disc', 'disc'],
      ['strike', 'orbital-lance', 'strike'],
      ['turret', 'defense-battery', 'turret'],
      ['harpoon', 'tow-harpoon', 'harpoon'],
      ['sling', 'singularity-catapult', 'sling'],
      ['decoy', 'mirage-legion', 'decoy'],
    ];
    for (const [base, evo, l] of pairs) {
      expect(look(base).look, base).toBe(l);
      expect(look(evo).look, evo).toBe(l);
      expect(look(base).evolved, base).toBe(false);
      expect(look(evo).evolved, evo).toBe(true);
    }
    // Lanzallamas, Faro, Rayo continuo y Arco voltaico ya tienen el suyo en la arena: no se rehacen.
    const polished = WEAPON_KINDS.filter((k) => LOOK_BY_KIND[k] === 'polished');
    expect([...polished].sort()).toEqual(['beam', 'cone', 'lighthouse', 'ricochet']);
    for (const w of DEFAULT_CONTENT.weapons) expect(LOOK_BY_KIND[w.kind], w.id).toBeDefined();
    // Las salvas pesadas de las evoluciones: una explosión media por impacto y la grande solo para la última.
    for (const id of ['minefield', 'orbital-lance', 'singularity-catapult', 'mirage-legion']) expect(look(id).volley, id).toBe(true);
    for (const id of ['mine', 'strike', 'sling', 'decoy', 'neutron-lance', 'siege-mortar']) expect(look(id).volley, id).toBe(false);
    // El disco segador roba vida: estela cian y motas de vida en el color de lo bueno.
    expect(look('reaper-disc').tones.c).toBe(0x6fe3ff);
    expect(look('reaper-disc').life).toBe(stagePalette('none').good);
  });

  test('el elemento tiñe la luz del arma', () => {
    const pal = stagePalette('none');
    const field = DEFAULT_CONTENT.weapons.find((x) => x.id === 'field')!;
    const trail = DEFAULT_CONTENT.weapons.find((x) => x.id === 'trail')!;
    const mortar = DEFAULT_CONTENT.weapons.find((x) => x.id === 'mortar')!;
    for (const el of ['corrosion', 'slow', 'shock', 'chain', 'hack'] as const) {
      expect(weaponStyleOf(field, false, el, 'none').tones.c, el).toBe(pal.element[el]);
      expect(weaponStyleOf(trail, false, el, 'none').ramp.map(([, c]) => c), el).toContain(pal.element[el]);
      expect(weaponStyleOf(mortar, false, el, 'none').tones.c, el).toBe(pal.element[el]);
    }
    // The variant with its own element.
    const corrosive = DEFAULT_CONTENT.weapons.find((x) => x.id === 'field-corrosion')!;
    expect(weaponStyleOf(corrosive, false, corrosive.element ?? null, 'none').tones.c).toBe(pal.element['corrosion']);
  });

  test('con daltonismo, el color de un elemento que es el de peligro de los enemigos se va hacia el oro', () => {
    for (const mode of MODES) {
      const pal = stagePalette(mode);
      for (const el of ELEMENT_IDS) {
        const t = tonesOf(el, mode);
        for (const c of [t.core, t.hot, t.c]) expect(nearEnemy(c, mode), `${el} ${mode} ${hex(c)}`).toBe(false);
        const own = pal.element[el]!;
        if (el !== 'leech' && nearEnemy(own, mode)) {
          // Pushed: farther from the enemies' colours than it was, towards gold, and never red.
          expect(t.c, `${el} ${mode}`).not.toBe(own);
          expect(fromEnemy(t.c, mode), `${el} ${mode}`).toBeGreaterThan(fromEnemy(own, mode));
          expect(fromEnemy(t.c, mode), `${el} ${mode}`).toBeGreaterThan(fromEnemy(t.c, mode, 0xffe08a));
          expect(colorFamily(t.c), `${el} ${mode}`).not.toBe('red');
        }
      }
    }
    // Burn is the enemies' orange in protan and deutan, and leech their red: both move.
    for (const mode of ['protan', 'deutan'] as const) expect(nearEnemy(stagePalette(mode).element['burn']!, mode)).toBe(true);
    expect(tonesOf('burn', 'protan').c).not.toBe(stagePalette('protan').element['burn']);
    // In Normal the demo's burn: its orange pushed a little towards gold.
    expect(tonesOf('burn', 'none').c).toBe(0xffc46b);
  });

  test('el robo de vida conserva estelas cian y sus motas de vida van en el color de lo bueno', () => {
    for (const mode of MODES) {
      const s = weaponStyleOf({ id: 'drone-leech', kind: 'trail' }, false, 'leech', mode);
      expect(s.tones.c, mode).toBe(0x6fe3ff);
      expect(s.life, mode).toBe(stagePalette(mode).good);
      expect(weaponStyleOf({ id: 'trail', kind: 'trail' }, false, null, mode).life, mode).toBeNull();
    }
  });

  test('la quemadura conserva su corazón blanco', () => {
    for (const mode of MODES) expect(whiteHot(tonesOf('burn', mode).core), mode).toBe(true);
  });
});
