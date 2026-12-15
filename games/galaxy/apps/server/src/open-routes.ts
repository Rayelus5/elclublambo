// What every gate lets through (waiting room minors, 2026-12-15): the maintenance gate and the waiting room's gate
// shared two hand-kept lists, and the maintenance one had lost the health probe's HEAD. One list now.

/** Reachable for everyone, during maintenance and with the game full: the health probe, the way in and out, Stripe's webhook. */
export const ALWAYS_OPEN: ReadonlySet<string> = new Set([
  'GET /galaxy/api/health',
  'HEAD /galaxy/api/health',
  'POST /galaxy/api/auth/login',
  'POST /galaxy/api/auth/totp',
  'GET /galaxy/api/auth/me',
  'POST /galaxy/api/auth/logout',
  // A payment taken during maintenance or with the game full is still delivered.
  'POST /galaxy/api/shop/webhook',
]);
