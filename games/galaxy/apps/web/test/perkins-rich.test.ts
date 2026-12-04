import { expect, test } from 'vitest';
import { parseRich, richSlice, richUnits } from '../src/perkins/rich';

// PERKINS's rich text (tutorial v2): `{res:kind}` or `{res:kind:n}` is a resource chip with its icon and colour,
// `[[word]]` or `[[word|tone]]` a keyword in its colour; the typewriter reveals it a letter at a time, a chip whole.

test('separa el texto, los recursos con o sin cantidad y las palabras clave con su tono', () => {
  expect(parseRich('Te he dejado {res:components:30} para la [[Antena|solar]]. Pulsa [[Reparar]]')).toEqual([
    { t: 'text', v: 'Te he dejado ' },
    { t: 'res', kind: 'components', n: 30 },
    { t: 'text', v: ' para la ' },
    { t: 'kw', v: 'Antena', tone: 'solar' },
    { t: 'text', v: '. Pulsa ' },
    { t: 'kw', v: 'Reparar', tone: 'ice' },
  ]);
  expect(parseRich('El {res:material} es la materia prima')).toEqual([
    { t: 'text', v: 'El ' },
    { t: 'res', kind: 'material', n: null },
    { t: 'text', v: ' es la materia prima' },
  ]);
});

test('una marca desconocida o mal cerrada se queda como texto', () => {
  expect(parseRich('{res:oro:3} y [[sin cerrar')).toEqual([{ t: 'text', v: '{res:oro:3} y [[sin cerrar' }]);
  expect(parseRich('[[Hola|morado]]')).toEqual([{ t: 'text', v: '[[Hola|morado]]' }]);
  expect(parseRich('')).toEqual([]);
});

test('cada letra cuenta uno y cada recurso uno, entero', () => {
  const parts = parseRich('Ab {res:coins:5} [[Cd]]');
  expect(richUnits(parts)).toBe(3 + 1 + 1 + 2);
  expect(richSlice(parts, 0)).toEqual([]);
  expect(richSlice(parts, 2)).toEqual([{ t: 'text', v: 'Ab' }]);
  expect(richSlice(parts, 4)).toEqual([
    { t: 'text', v: 'Ab ' },
    { t: 'res', kind: 'coins', n: 5 },
  ]);
  expect(richSlice(parts, 6)).toEqual([
    { t: 'text', v: 'Ab ' },
    { t: 'res', kind: 'coins', n: 5 },
    { t: 'text', v: ' ' },
    { t: 'kw', v: 'C', tone: 'ice' },
  ]);
  expect(richSlice(parts, 99)).toEqual(parts);
});
