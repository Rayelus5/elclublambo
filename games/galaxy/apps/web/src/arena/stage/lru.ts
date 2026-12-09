// A small least-recently-used cache (beta 1.2): the beacon's glow textures (beacon.ts) and the player effects' rings and
// glows (player-fx.ts) keep a handful of sizes each, built once, and drop the one used least long ago.

/** Keeps up to `limit` values; past it the least recently used is dropped (and handed to `drop`, to free a texture). */
export class Lru<K, V> {
  private readonly kept = new Map<K, V>();

  constructor(
    private readonly limit: number,
    private readonly drop?: (value: V) => void,
  ) {}

  /** The value kept for `key`, or `make()`'s the first time; either way it becomes the most recently used. */
  get(key: K, make: () => V): V {
    let v = this.kept.get(key);
    if (v !== undefined) {
      this.kept.delete(key);
      this.kept.set(key, v);
      return v;
    }
    v = make();
    this.kept.set(key, v);
    if (this.kept.size > this.limit) {
      const [oldest, old] = this.kept.entries().next().value!;
      this.kept.delete(oldest);
      this.drop?.(old);
    }
    return v;
  }

  get size(): number {
    return this.kept.size;
  }

  /** Drops everything (each handed to `drop`). */
  clear(): void {
    if (this.drop) for (const v of this.kept.values()) this.drop(v);
    this.kept.clear();
  }
}
