import { rng } from './draw';

// Real six-dot braille for the Crónica's and the Fragmentos' art (1.1, C1; GDD §15: the ECN transcribes to braille what
// the Estática cannot rewrite): 1-2-3 down the left column, 4-5-6 down the right. A locked record shows cells drawn from
// its seed instead, so its art never spells its title.

const BR: Record<string, string> = {
  a: '1', b: '12', c: '14', d: '145', e: '15', f: '124', g: '1245', h: '125', i: '24', j: '245', k: '13', l: '123', m: '134',
  n: '1345', o: '135', p: '1234', q: '12345', r: '1235', s: '234', t: '2345', u: '136', v: '1236', w: '2456', x: '1346',
  y: '13456', z: '1356', á: '12356', é: '2346', í: '34', ó: '346', ú: '23456', ñ: '12456', ü: '1256',
};
const DIGITS = 'jabcdefghi';

/** The braille cells of a text (a number goes after the number sign, 3456), one string of raised dots per cell. */
export function brailleCells(text: string): string[] {
  const out: string[] = [];
  for (const ch of text.toLowerCase()) {
    if (/[0-9]/.test(ch)) out.push('3456', BR[DIGITS[Number(ch)]!]!);
    else out.push(BR[ch] ?? '');
  }
  return out;
}

/** Cells that spell nothing, drawn from a seed (a locked record's art). */
export function noiseCells(seed: number, n: number): string[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => [1, 2, 3, 4, 5, 6].filter(() => r() < 0.45).join(''));
}

/** The (column, row) of each of a cell's six dots. */
export const DOT: Record<string, [number, number]> = { 1: [0, 0], 2: [0, 1], 3: [0, 2], 4: [1, 0], 5: [1, 1], 6: [1, 2] };
