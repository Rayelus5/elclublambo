// The waiting room's gate (scaling spec, step 3): a preHandler of the API plugin, after the session reader and the
// maintenance gate. Nobody inside is ever sent out: a valid pass always passes, whatever the cap is now. Without a
// pass, a signed-in player enters while there is room; when the game is full they get 503 { error: 'queue' } and a
// signed ticket that keeps their lane and arrival time. Decided by the matched route, never by the raw URL.
import type { FastifyInstance } from 'fastify';
import { isStaff } from '../auth/guards';
import { HttpError } from '../errors';
import { readPass, readTicket, type Ticket } from './pass';
import { ADMISSION_COOKIE, type Admission, RENEW_MS, TICKET_COOKIE } from './service';

/** Reachable without a pass: the health probe, the way in and out, Stripe's webhook and the waiting room itself. */
const ALWAYS_OPEN = new Set([
  'GET /galaxy/api/health',
  'HEAD /galaxy/api/health',
  'POST /galaxy/api/auth/login',
  'POST /galaxy/api/auth/totp',
  'GET /galaxy/api/auth/me',
  'POST /galaxy/api/auth/logout',
  'POST /galaxy/api/shop/webhook',
  'GET /galaxy/api/admission/ws',
  'POST /galaxy/api/admission/claim',
]);

/** Registers the gate on the API plugin. */
export function registerAdmissionGate(api: FastifyInstance, admission: Admission): void {
  api.addHook('preHandler', async (req, reply) => {
    const s = req.session;
    if (!s) return;
    const at = admission.now();
    // A websocket upgrade (req.ws, from @fastify/websocket) cannot carry cookies back.
    const out = req.ws ? null : reply;
    const pass = readPass(admission.key, req.cookies[ADMISSION_COOKIE]);
    if (pass && pass.accountId === s.accountId && pass.exp > at) {
      if (pass.exp - at < RENEW_MS) admission.grant(out, s.accountId, at);
      else admission.store.seen(s.accountId, at);
      return;
    }
    if (ALWAYS_OPEN.has(`${req.method} ${req.routeOptions.url}`)) return;
    // A turn given while they were not listening on the socket: the request claims it.
    if (admission.claimTurn(out, s.accountId, at)) return;
    // Already counted inside (another device, or a pass lost with the cookies): no queue for the same account.
    if (isStaff(s) || admission.store.present(s.accountId)) return admission.grant(out, s.accountId, at);
    const cfg = await admission.settings();
    if (!cfg.enabled || admission.hasRoom(cfg, at)) return admission.grant(out, s.accountId, at);
    let ticket: Ticket | null = readTicket(admission.key, req.cookies[TICKET_COOKIE]);
    if (!ticket || ticket.accountId !== s.accountId) {
      ticket = { accountId: s.accountId, arrivedAt: at, lane: (await admission.isVip(s.accountId)) ? 'vip' : 'normal' };
      if (out) admission.setTicket(out, ticket);
    }
    admission.store.enqueue(ticket, at);
    throw new HttpError(503, 'queue');
  });
}
