import type { FastifyReply } from 'fastify';
import type { ServerColor } from '../env';

/**
 * Blue/green deploys (scaling step 4b): rooms live in one process' memory, so the porter (deploy/preprod/galaxy) sends
 * a player's room requests (/galaxy/api/rooms*, /galaxy/api/coop/*, room chat) to the color in this cookie while that
 * process lives, and to the active one when it is gone. Without a color (dev, CI, one process) nothing is set.
 */
export const STICKY_COOKIE = 'gs_srv';

const OPTIONS = { path: '/galaxy/api', httpOnly: true, secure: true, sameSite: 'strict' } as const;

/** The player is in a room of this process now. */
export function stick(reply: FastifyReply, color: ServerColor | null): void {
  if (color) reply.setCookie(STICKY_COOKIE, color, OPTIONS);
}

/** The player is in no room of this process any more. */
export function unstick(reply: FastifyReply, color: ServerColor | null): void {
  if (color) reply.clearCookie(STICKY_COOKIE, OPTIONS);
}

/**
 * What the room list (polled every 20 s) does with the cookie: in a room here without this color's cookie, set it; in
 * no room with any cookie, clear it (a room closed while nobody asked, or a stale color the porter fell back from).
 */
export function healSticky(color: ServerColor | null, inRoom: boolean, cookie: string | undefined): 'set' | 'clear' | null {
  if (!color) return null;
  if (inRoom) return cookie === color ? null : 'set';
  return cookie === undefined ? null : 'clear';
}
