import { useCallback, useSyncExternalStore } from 'react';

// The chapters of the Guide this account has read (beta 1.2, G1), kept on this device like the Códice's «Nuevo» marks
// (codex/seen.ts): opening a chapter counts it as read. Not synced: another device starts its own list.

const KEY = 'galaxy.guide.read';
const storeKey = (account: string | undefined) => (account ? `${KEY}.${account}` : KEY);
const listeners = new Set<() => void>();
const cache = new Map<string, readonly string[]>();

/** The chapters read on this device (ids). */
export function loadRead(account?: string): readonly string[] {
  const key = storeKey(account);
  const hit = cache.get(key);
  if (hit) return hit;
  let list: readonly string[] = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown;
    if (Array.isArray(parsed)) list = parsed.filter((x): x is string => typeof x === 'string');
  } catch {
    // A broken entry reads as nothing read.
  }
  cache.set(key, list);
  return list;
}

/** Counts a chapter as read (no change when it already was). */
export function markRead(id: string, account?: string): void {
  const before = loadRead(account);
  if (before.includes(id)) return;
  const after = [...before, id];
  cache.set(storeKey(account), after);
  try {
    localStorage.setItem(storeKey(account), JSON.stringify(after));
  } catch {
    // The Guide works the same without its marks.
  }
  listeners.forEach((l) => l());
}

/** Forgets the cached lists (tests clear the storage between them). */
export function resetReadCache(): void {
  cache.clear();
}

/** The chapters read, kept in step with `markRead`. */
export function useRead(account?: string): readonly string[] {
  const subscribe = useCallback((l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, []);
  return useSyncExternalStore(subscribe, () => loadRead(account));
}
