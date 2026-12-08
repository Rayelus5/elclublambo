// The decoded loops' cache (lote 1.1, PR13): a decoded layer of 90 s is some 35 MB, so they are kept up to a budget
// (about 240 MB: a full sector, its Núcleo and the stingers) and the one unused the longest goes first. What is playing or about to is pinned and never goes: the
// cache holds more than its budget for a moment rather than cut a piece.

export function createLru<V>(max: number, sizeOf: (v: V) => number, onEvict?: (key: string, v: V) => void) {
  const map = new Map<string, V>();
  const pins = new Map<string, number>();
  let bytes = 0;

  function evict() {
    for (const [key, v] of map) {
      if (bytes <= max) return;
      if (pins.has(key)) continue;
      map.delete(key);
      bytes -= sizeOf(v);
      onEvict?.(key, v);
    }
  }

  return {
    get(key: string): V | undefined {
      const v = map.get(key);
      if (v !== undefined) {
        map.delete(key);
        map.set(key, v);
      }
      return v;
    },
    has: (key: string) => map.has(key),
    set(key: string, v: V) {
      const old = map.get(key);
      if (old !== undefined) {
        bytes -= sizeOf(old);
        map.delete(key);
      }
      map.set(key, v);
      bytes += sizeOf(v);
      evict();
    },
    /** Keeps it (counted: pin twice, unpin twice). */
    pin(key: string) {
      pins.set(key, (pins.get(key) ?? 0) + 1);
    },
    unpin(key: string) {
      const n = (pins.get(key) ?? 0) - 1;
      if (n > 0) pins.set(key, n);
      else pins.delete(key);
      evict();
    },
    get bytes() {
      return bytes;
    },
    get size() {
      return map.size;
    },
  };
}
