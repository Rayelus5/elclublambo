import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { expect, test } from 'vitest';
import { ENGINE_VERSION, renderBraille } from '../src/index';
import { LODS, loadCases, lodOf } from './golden';

// ENGINE_PORT «Versionado»: what a seed draws changes only with a new ENGINE_VERSION (the cache keys and the server
// read it). The golden braille of v1 (exported from the Python engine) stays frozen with its hash, and the braille the
// current engine draws for the same cases is pinned with the current version: an engine change that alters any of it
// needs a new version and a new pin here (and the owner's OK: players' galaxies change with it).
const FROZEN_V1 = '7c9c9815ea891cb6063b447f9c6f9259ac82b9094d05b4871ee02402bba4df81';
const CURRENT = { version: '1.1.0', braille: '7bf94685c4522906c12519e385e1dfb9f5b95246deb2a809bfe00bd94e517e90' };

const digest = (parts: string[]) => bytesToHex(sha256(new TextEncoder().encode(parts.join('\n\u0000\n'))));

test('las referencias del motor v1 siguen congeladas, y el motor aún las dibuja en la 1.0.0', () => {
  const cases = loadCases();
  expect(digest(cases.flatMap((c) => LODS.map((columns) => lodOf(c, columns).braille)))).toBe(FROZEN_V1);
  expect(digest(cases.flatMap((c) => LODS.map((columns) => renderBraille(c.traits, BigInt(c.seed), { columns, engine: '1.0.0' }).text))), '1.0.0').toBe(FROZEN_V1);
});

test('lo que dibuja el motor actual está fijado con su versión', () => {
  const all = loadCases().flatMap((c) => LODS.map((columns) => renderBraille(c.traits, BigInt(c.seed), { columns }).text));
  expect({ version: ENGINE_VERSION, braille: digest(all) }).toEqual(CURRENT);
});
