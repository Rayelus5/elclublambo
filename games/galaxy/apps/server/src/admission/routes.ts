// The waiting room's own routes (scaling spec, step 3): the queue socket, which tells a queued player their position
// and when it is their turn, and the claim that turns a turn into a pass.
import type { AdmissionClaim, AdmissionEvent } from '@galaxy/shared';
import type { FastifyInstance } from 'fastify';
import { requireSession } from '../auth/guards';
import { HttpError } from '../errors';
import { isAllowedOrigin } from '../security/origin';
import { readPass } from './pass';
import { ADMISSION_COOKIE, type Admission, TICKET_COOKIE } from './service';

/** Registers GET /galaxy/api/admission/ws and POST /galaxy/api/admission/claim on the API plugin. */
export function registerAdmissionRoutes(api: FastifyInstance, admission: Admission, origins: string[]): void {
  api.get('/galaxy/api/admission/ws', { websocket: true }, (socket, req) => {
    if (!isAllowedOrigin(req.headers.origin, origins)) return socket.close(4403, 'origin');
    const s = req.session;
    if (!s) return socket.close(4401, 'session');
    const send = (e: AdmissionEvent) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(e));
    };
    const at = admission.now();
    const pass = readPass(admission.key, req.cookies[ADMISSION_COOKIE]);
    const inside = (pass && pass.accountId === s.accountId && pass.exp > at) || admission.store.present(s.accountId);
    if (inside || admission.store.admitted(s.accountId)) {
      send({ type: 'admit' });
      return socket.close(1000, 'admit');
    }
    const place = admission.placeFor(s.accountId, req.cookies[TICKET_COOKIE], at);
    if (!place) return socket.close(4409, 'ticket');
    admission.store.enqueue({ accountId: s.accountId, ...place, touchedAt: at }, at);
    admission.store.connected(s.accountId, at);
    const unsubscribe = admission.subscribe(s.accountId, send);
    socket.on('close', () => {
      unsubscribe();
      admission.store.disconnected(s.accountId, admission.now());
    });
    const p = admission.store.position(s.accountId);
    const perMinute = admission.store.perMinute(at);
    if (p) send({ type: 'position', position: p.position, lane: p.lane, etaMinutes: perMinute > 0 ? Math.max(1, Math.ceil(p.position / perMinute)) : null });
  });

  api.post('/galaxy/api/admission/claim', async (req, reply): Promise<AdmissionClaim> => {
    const s = requireSession(req);
    const at = admission.now();
    if (admission.claimTurn(reply, s.accountId, at)) return { admitted: true };
    const rawTicket = req.cookies[TICKET_COOKIE];
    const pass = readPass(admission.key, req.cookies[ADMISSION_COOKIE]);
    // Inside already (a valid pass, or counted with the cookies lost): the pass again.
    if ((pass && pass.accountId === s.accountId && pass.exp > at) || admission.store.present(s.accountId)) {
      admission.grant(reply, s.accountId, at, rawTicket !== undefined);
      return { admitted: true };
    }
    // Still waiting: the claim refreshes the place, so the screen's periodic claim keeps the ticket fresh.
    const place = admission.placeFor(s.accountId, rawTicket, at);
    if (place) {
      const ticket = { accountId: s.accountId, ...place, touchedAt: at };
      admission.setTicket(reply, ticket);
      admission.store.enqueue(ticket, at);
    }
    throw new HttpError(409, 'queue');
  });
}
