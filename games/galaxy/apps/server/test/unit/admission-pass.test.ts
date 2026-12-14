import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { admissionKey, readPass, readTicket, signPass, signTicket } from '../../src/admission/pass';

const totp = randomBytes(32);
const key = admissionKey(totp);
const id = '5f0c6c1e-8a3b-4c2d-9e1f-0a1b2c3d4e5f';

describe('pases y puestos de la sala de espera', () => {
  it('un pase firmado se lee igual', () => {
    const pass = { accountId: id, exp: 1_797_000_000_000 };
    expect(readPass(key, signPass(key, pass))).toEqual(pass);
  });

  it('un puesto firmado se lee igual', () => {
    const t = { accountId: id, arrivedAt: 1_797_000_000_123, lane: 'vip' as const, touchedAt: 1_797_000_060_000 };
    expect(readTicket(key, signTicket(key, t))).toEqual(t);
  });

  it('un pase con un byte cambiado no vale', () => {
    const raw = signPass(key, { accountId: id, exp: 1_797_000_000_000 });
    const [body, mac] = raw.split('.');
    const flipped = (s: string) => (s[0] === 'A' ? 'B' : 'A') + s.slice(1);
    expect(readPass(key, `${flipped(body!)}.${mac}`)).toBeNull();
    expect(readPass(key, `${body}.${flipped(mac!)}`)).toBeNull();
  });

  it('un puesto no vale como pase, ni al revés', () => {
    const ticket = signTicket(key, { accountId: id, arrivedAt: 1, lane: 'normal', touchedAt: 1 });
    const pass = signPass(key, { accountId: id, exp: 1 });
    expect(readPass(key, ticket)).toBeNull();
    expect(readTicket(key, pass)).toBeNull();
  });

  it('una clave distinta no lee el pase', () => {
    const raw = signPass(key, { accountId: id, exp: 1 });
    expect(readPass(admissionKey(randomBytes(32)), raw)).toBeNull();
  });

  it('basura, vacío o sin punto da null sin lanzar', () => {
    for (const raw of [undefined, '', 'abc', '.', 'a.b', '%%%.%%%', `${Buffer.from('{"accountId":1}').toString('base64url')}.x`]) {
      expect(readPass(key, raw)).toBeNull();
      expect(readTicket(key, raw)).toBeNull();
    }
  });

  it('la clave de la sala no es la de TOTP', () => {
    expect(key.equals(totp)).toBe(false);
    expect(key).toHaveLength(32);
    expect(admissionKey(totp).equals(key)).toBe(true);
  });
});
