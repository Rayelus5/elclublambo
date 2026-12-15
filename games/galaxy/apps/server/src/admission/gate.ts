// The waiting room's gate (scaling spec, step 3): a preHandler of the API plugin, after the session reader and the
// maintenance gate. Nobody inside is ever sent out: a valid pass always passes, whatever the cap is now. Without a
// pass, a signed-in player enters while there is room; when the game is full they get 503 { error: 'queue' } and a
// signed ticket that keeps their lane and arrival time. Decided by the matched route, never by the raw URL.
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../errors';
import { markQueued } from '../metrics';
import { ALWAYS_OPEN } from '../open-routes';
import { readPass } from './pass';
import { ADMISSION_COOKIE, type Admission, RENEW_MS, TICKET_COOKIE } from './service';

/** The waiting room's own door, open without a pass on top of what every gate lets through. */
const QUEUE_DOOR = new Set(['GET /galaxy/api/admission/ws', 'POST /galaxy/api/admission/claim']);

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
    const route = `${req.method} ${req.routeOptions.url}`;
    if (ALWAYS_OPEN.has(route) || QUEUE_DOOR.has(route)) return;
    // A turn given while they were not listening on the socket: the request claims it. Never a socket upgrade, which
    // cannot set the pass: the turn waits for the claim.
    if (out && admission.claimTurn(out, s.accountId, at)) return;
    if (await admission.enterOrQueue(out, s, req.cookies[TICKET_COOKIE], at)) return;
    // A full game is no server error: the metrics count it apart.
    markQueued(req);
    throw new HttpError(503, 'queue');
  });
}
