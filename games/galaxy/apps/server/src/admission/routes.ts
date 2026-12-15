// The waiting room's own routes (scaling spec, step 3): the queue socket, which tells a queued player their position
// and when it is their turn, and the claim that turns a turn into a pass.
import { type AdmissionClaim, type AdmissionEvent, RECONNECT_NOW } from '@galaxy/shared';
import type { FastifyInstance } from 'fastify';
import { requireSession } from '../auth/guards';
import { HttpError } from '../errors';
import { isAllowedOrigin } from '../security/origin';
import { readPass } from './pass';
import { ADMISSION_COOKIE, type Admission, TICKET_COOKIE } from './service';

/** Queue sockets one account may hold (tabs); one more closes with 4429. */
export const MAX_QUEUE_SOCKETS = 3;

/**
 * Registers GET /galaxy/api/admission/ws and POST /galaxy/api/admission/claim on the API plugin. The handle moves the
 * queue sockets to the new color when this one drains (scaling step 4b): a queued player's ticket is signed, so the
 * new color keeps their place.
 */
export function registerAdmissionRoutes(api: FastifyInstance, admission: Admission, origins: string[]): { moveAll(): void } {
  const open = new Set<{ close(code: number, reason: string): void }>();
  let moved = false;
  api.get('/galaxy/api/admission/ws', { websocket: true }, (socket, req) => {
    if (moved) return socket.close(RECONNECT_NOW, 'moved');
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
    if (admission.listeners(s.accountId) >= MAX_QUEUE_SOCKETS) return socket.close(4429, 'too_many');
    admission.store.enqueue({ accountId: s.accountId, ...place, touchedAt: at }, at);
    const gen = admission.store.connected(s.accountId, at);
    const unsubscribe = admission.subscribe(s.accountId, send);
    open.add(socket);
    socket.on('close', () => {
      open.delete(socket);
      unsubscribe();
      admission.store.disconnected(s.accountId, gen, admission.now());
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
    if (pass && pass.accountId === s.accountId && pass.exp > at) {
      admission.grant(reply, s.accountId, at, rawTicket !== undefined);
      return { admitted: true };
    }
    // The claim is also a way in: room enters, a full game keeps or gives a place and refreshes its ticket, so the
    // screen's periodic claim keeps the ticket fresh and a place lost (a long sleep) comes back as a new arrival.
    if (await admission.enterOrQueue(reply, s, rawTicket, at)) return { admitted: true };
    throw new HttpError(409, 'queue');
  });
  return {
    moveAll() {
      moved = true;
      for (const socket of [...open]) socket.close(RECONNECT_NOW, 'moved');
      open.clear();
    },
  };
}
