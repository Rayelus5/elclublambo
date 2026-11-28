import { FINISHES } from '@galaxy/shared';
import { expect, test } from 'vitest';
import { FOIL_FRAGMENT, FOIL_VERTEX, foilUniforms } from '../src/inspector/foil';
import { coverHalf } from '../src/inspector/card-window';

// The finish's light (inspector/foil.ts) is shared by the 3D inspector and the pro scanner. The scanner used to patch
// the shader by replacing its text to fade it, which a rewording would break without a sound: now the fade is a real
// uniform, and every uniform the helper hands out is declared by the shader (and the other way round).

const declared = (src: string) => new Set([...src.matchAll(/uniform\s+\w+\s+(\w+)\s*;/g)].map((m) => m[1]!));

test('cada uniforme del foil está en su shader, la opacidad incluida, y ninguno sobra', () => {
  const u = foilUniforms('holo', null);
  expect(Object.keys(u).sort()).toEqual([...declared(FOIL_FRAGMENT)].sort());
  expect(u.uOpacity.value).toBe(1);
  expect(FOIL_FRAGMENT).toMatch(/\buOpacity\b[^;]*;[\s\S]*gl_FragColor[^;]*uOpacity/);
});

test('el acabado va por su índice y la opacidad se puede dar al crearlo', () => {
  for (const f of FINISHES) expect(foilUniforms(f, null).uFinish.value).toBe(FINISHES.indexOf(f));
  expect(foilUniforms('prismatic', null, { opacity: 0 }).uOpacity.value).toBe(0);
});

test('el brillo depende del ángulo de la vista: el vértice da la dirección de la mirada en los ejes de la carta', () => {
  expect(FOIL_VERTEX).toMatch(/varying\s+vec3\s+vView/);
  expect(FOIL_FRAGMENT).toMatch(/varying\s+vec3\s+vView/);
});

test('cada capa de la ventana es lo bastante grande para cubrirla en el ángulo máximo', () => {
  // A ray through the window's edge at angle a, past a tunnel t deep, is half + (d − t)·tan a out at depth d.
  expect(coverHalf(2.25, 1, 0.3, 0)).toBeCloseTo(2.25);
  expect(coverHalf(2.25, 1, 0.3, Math.PI / 4)).toBeCloseTo(2.95);
  expect(coverHalf(2.25, 2, 0.3, Math.PI / 3)).toBeCloseTo(2.25 + 1.7 * Math.sqrt(3));
  // Inside the tunnel the walls hide everything wider than the window.
  expect(coverHalf(2.25, 0.2, 0.3, 1)).toBeCloseTo(2.25);
});
