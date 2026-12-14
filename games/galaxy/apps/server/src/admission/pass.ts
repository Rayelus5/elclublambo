// The waiting room's signed cookies (scaling spec, step 3). A pass (gs_adm) lets its account through the gate while
// it lasts; a ticket (gs_q) keeps a queued account's lane and arrival time, so a new process after a deploy rebuilds
// the same order. Both are base64url JSON plus an HMAC-SHA256 over a kind prefix, so a ticket never works as a pass.
// The key is derived from GALAXY_TOTP_KEY with HKDF: no new secret for the owner to create, and both colours of the
// blue/green deploy (step 4b) share it.
import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export type Lane = 'vip' | 'normal';

/** Lets `accountId` through the gate until `exp` (ms since the epoch). */
export interface Pass {
  accountId: string;
  exp: number;
}

/** A place in the queue: who, which lane, when they first arrived and when the place was last refreshed (ms). */
export interface Ticket {
  accountId: string;
  arrivedAt: number;
  lane: Lane;
  touchedAt: number;
}

const passSchema = z.object({ accountId: z.string().uuid(), exp: z.number().int().nonnegative() }).strict();
const ticketSchema = z
  .object({
    accountId: z.string().uuid(),
    arrivedAt: z.number().int().nonnegative(),
    lane: z.enum(['vip', 'normal']),
    touchedAt: z.number().int().nonnegative(),
  })
  .strict();

type Kind = 'adm' | 'q';

/** The waiting room's own 32-byte key, derived from the TOTP key so it never equals it. */
export function admissionKey(totpKey: Buffer): Buffer {
  return Buffer.from(hkdfSync('sha256', totpKey, Buffer.alloc(0), 'galaxy-admission-v1', 32));
}

function mac(key: Buffer, kind: Kind, payload: string): Buffer {
  return createHmac('sha256', key).update(`${kind}:${payload}`).digest();
}

function sign(key: Buffer, kind: Kind, value: object): string {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${payload}.${mac(key, kind, payload).toString('base64url')}`;
}

function read<T>(key: Buffer, kind: Kind, raw: string | undefined, schema: z.ZodType<T>): T | null {
  if (!raw) return null;
  const dot = raw.indexOf('.');
  if (dot <= 0 || dot !== raw.lastIndexOf('.')) return null;
  const payload = raw.slice(0, dot);
  const given = Buffer.from(raw.slice(dot + 1), 'base64url');
  const want = mac(key, kind, payload);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Signs a pass. The caller decides `exp`. */
export function signPass(key: Buffer, pass: Pass): string {
  return sign(key, 'adm', { accountId: pass.accountId, exp: pass.exp });
}

/** The pass in `raw` if its signature holds, else null. Expiry is the caller's call, with its own clock. */
export function readPass(key: Buffer, raw: string | undefined): Pass | null {
  return read(key, 'adm', raw, passSchema);
}

/** Signs a queue ticket. */
export function signTicket(key: Buffer, t: Ticket): string {
  return sign(key, 'q', { accountId: t.accountId, arrivedAt: t.arrivedAt, lane: t.lane, touchedAt: t.touchedAt });
}

/** The ticket in `raw` if its signature holds, else null. */
export function readTicket(key: Buffer, raw: string | undefined): Ticket | null {
  return read(key, 'q', raw, ticketSchema);
}
