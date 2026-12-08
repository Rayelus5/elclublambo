import { copy } from '../copy/es';

// What the Códice knows it showed you (1.1, C1; DESIGN_SYSTEM §8 septvicies): when each record opened and whether you
// read it, kept on this device. The first visit takes what is already open as known and read (a veteran does not get
// dozens of «Nuevo»); from then on a record that opens gets the time it was first seen open and stays «Nuevo» until read.
// «Desbloqueado hace poco» lists those, newest first. Not synced: another device starts its own list.

const KEY = 'galaxy.codex.seen';

/** A record's mark: when it was first seen open (0: before the first visit) and whether its page was read. */
export interface SeenMark {
  at: number;
  read: boolean;
}
export type SeenMarks = Record<string, SeenMark>;

const storeKey = (account: string | undefined) => (account ? `${KEY}.${account}` : KEY);

/** This device's marks for the account (none yet: null). */
export function loadSeen(account?: string): SeenMarks | null {
  try {
    const raw = localStorage.getItem(storeKey(account));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as SeenMarks) : null;
  } catch {
    return null;
  }
}

/** Keeps the marks (a full or blocked storage only loses the «Nuevo» badges). */
export function saveSeen(marks: SeenMarks, account?: string): void {
  try {
    localStorage.setItem(storeKey(account), JSON.stringify(marks));
  } catch {
    // Nothing to do: the Códice works the same without its marks.
  }
}

/**
 * The marks after seeing `openIds` open at `now`: on the first visit (no marks) all of them are known and read; later,
 * each one not marked yet is new from now. Returns the same object when nothing changed.
 */
export function noteOpen(marks: SeenMarks | null, openIds: readonly string[], now: number): SeenMarks {
  if (!marks) return Object.fromEntries(openIds.map((id) => [id, { at: 0, read: true }]));
  const fresh = openIds.filter((id) => !marks[id]);
  if (fresh.length === 0) return marks;
  return { ...marks, ...Object.fromEntries(fresh.map((id) => [id, { at: now, read: false }])) };
}

/** The mark that says the device has seen a section (C2): never «Nuevo», never in «Desbloqueado hace poco». */
const sectionKey = (id: string) => `section:${id}`;

/**
 * Like noteOpen, section by section (1.1, C2): a section this device never saw (a new one, like the Arsenal, whose
 * records are open from the start) takes what is open as known and read, so a release never floods «Nuevo». A section is
 * seen once it has its mark or one of its open records is marked (the marks of before C2). Returns the same object when
 * nothing changed.
 */
export function noteOpenBySection(marks: SeenMarks | null, sections: readonly { id: string; open: readonly string[] }[], now: number): SeenMarks {
  const base: SeenMarks = marks ?? {};
  let out: SeenMarks | null = marks ? null : {};
  const set = (id: string, m: SeenMark) => {
    out ??= { ...base };
    out[id] = m;
  };
  for (const s of sections) {
    const seen = !!marks && (!!base[sectionKey(s.id)] || s.open.some((id) => base[id]));
    if (!base[sectionKey(s.id)]) set(sectionKey(s.id), { at: 0, read: true });
    for (const id of s.open) if (!base[id]) set(id, seen ? { at: now, read: false } : { at: 0, read: true });
  }
  return out ?? base;
}

/** The marks after reading `id` (the same object when it was read already or is not open). */
export function noteRead(marks: SeenMarks, id: string): SeenMarks {
  const m = marks[id];
  if (!m || m.read) return marks;
  return { ...marks, [id]: { ...m, read: true } };
}

/** Whether a record is still «Nuevo». */
export const isNew = (marks: SeenMarks | null, id: string) => !!marks?.[id] && !marks[id]!.read;

/** The records that opened since the first visit, newest first. */
export function recentlyOpened(marks: SeenMarks | null, limit = 6): { id: string; at: number }[] {
  if (!marks) return [];
  return Object.entries(marks)
    .filter(([, m]) => m.at > 0)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, limit)
    .map(([id, m]) => ({ id, at: m.at }));
}

const DAY = 86_400_000;
const midnight = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** When a record opened, said by days: Hoy, Ayer, Hace N días. */
export function whenLabel(at: number, now: number): string {
  const days = Math.round((midnight(now) - midnight(at)) / DAY);
  if (days <= 0) return copy.codex.today;
  if (days === 1) return copy.codex.yesterday;
  return copy.codex.daysAgo(days);
}
