import Fastify from 'fastify';
import { expect, test } from 'vitest';
import { CSP, LANDING_CSP, registerSecurityHeaders, SECURITY_HEADERS } from '../../src/security/headers';

// The CSP is a security contract copied verbatim from the plan's Global Constraints (GDD §18.1): same-origin, but for
// Stripe.js (the shop's payment, as Stripe's CSP guide lists it). The landing's home alone adds the trailer's frame,
// YouTube's privacy-enhanced player, loaded only when the visitor presses play (portada v2, PR 3): the game never
// frames YouTube.
test('CSP exacta', () => {
  expect(CSP).toBe(
    "default-src 'self'; script-src 'self' https://js.stripe.com https://*.js.stripe.com; style-src 'self'; img-src 'self' data: blob: https://*.stripe.com; font-src 'self'; connect-src 'self' https://api.stripe.com; frame-src https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
  );
});

test('la portada tiene la suya: la del juego más el reproductor del tráiler, y nada más', () => {
  expect(LANDING_CSP).toBe(
    "default-src 'self'; script-src 'self' https://js.stripe.com https://*.js.stripe.com; style-src 'self'; img-src 'self' data: blob: https://*.stripe.com; font-src 'self'; connect-src 'self' https://api.stripe.com; frame-src https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://www.youtube-nocookie.com; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
  );
});

test('la CSP de la portada solo sale donde la pide la portada; cualquier otra respuesta lleva la del juego', async () => {
  const app = Fastify();
  registerSecurityHeaders(app);
  app.get('/portada', (_req, reply) => reply.header('content-security-policy', LANDING_CSP).send('ok'));
  app.get('/otra', (_req, reply) => reply.header('content-security-policy', "default-src *").send('ok'));
  app.get('/juego', (_req, reply) => reply.send('ok'));
  const csp = async (url: string) => (await app.inject({ method: 'GET', url })).headers['content-security-policy'];
  expect(await csp('/portada')).toBe(LANDING_CSP);
  expect(await csp('/otra')).toBe(CSP);
  expect(await csp('/juego')).toBe(CSP);
  expect(await csp('/no-existe')).toBe(CSP);
  await app.close();
});

test('cabeceras de seguridad completas', () => {
  expect(SECURITY_HEADERS).toEqual({
    'content-security-policy': CSP,
    'strict-transport-security': 'max-age=63072000; includeSubDomains',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'same-origin',
    'cross-origin-opener-policy': 'same-origin-allow-popups',
  });
});
