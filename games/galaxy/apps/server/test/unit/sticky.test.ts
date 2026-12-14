import cookie from '@fastify/cookie';
import Fastify from 'fastify';
import { describe, expect, test } from 'vitest';
import { healSticky, STICKY_COOKIE, stick, unstick } from '../../src/coop/sticky';

// Blue/green deploys (scaling step 4b): a room lives in one process' memory, so the porter sends its requests to the
// color in the gs_srv cookie while that process lives. Each process sets it when a player enters a room and clears it
// when they are in none.
async function reply(fn: Parameters<typeof stick>[0] extends infer R ? (r: R) => void : never) {
  const app = Fastify();
  await app.register(cookie);
  app.get('/x', async (_req, r) => {
    fn(r);
    return {};
  });
  const res = await app.inject({ method: 'GET', url: '/x' });
  await app.close();
  return res.headers['set-cookie'];
}

describe('la cookie de la sala', () => {
  test('se llama gs_srv', () => {
    expect(STICKY_COOKIE).toBe('gs_srv');
  });

  test('entrar en una sala deja el color con ruta /galaxy/api, solo para el servidor y del mismo sitio', async () => {
    expect(await reply((r) => stick(r, 'blue'))).toBe('gs_srv=blue; Path=/galaxy/api; HttpOnly; Secure; SameSite=Strict');
  });

  test('salir la borra con la misma ruta', async () => {
    const set = String(await reply((r) => unstick(r, 'green')));
    expect(set).toMatch(/^gs_srv=; /);
    expect(set).toContain('Path=/galaxy/api');
    expect(set).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/);
  });

  test('sin color no se pone ni se borra nada', async () => {
    expect(await reply((r) => stick(r, null))).toBeUndefined();
    expect(await reply((r) => unstick(r, null))).toBeUndefined();
  });

  test('la lista de salas la pone si estás en una y te falta, y la borra si ya no estás en ninguna', () => {
    expect(healSticky('blue', true, undefined)).toBe('set');
    expect(healSticky('blue', true, 'green')).toBe('set');
    expect(healSticky('blue', true, 'blue')).toBeNull();
    expect(healSticky('blue', false, 'blue')).toBe('clear');
    expect(healSticky('green', false, 'blue')).toBe('clear');
    expect(healSticky('blue', false, undefined)).toBeNull();
    expect(healSticky(null, true, undefined)).toBeNull();
    expect(healSticky(null, false, 'blue')).toBeNull();
  });
});
