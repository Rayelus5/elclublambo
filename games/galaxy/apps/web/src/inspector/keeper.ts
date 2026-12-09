// Something costly kept between uses (beta 1.2, M2: the 3D inspector's renderer, its compiled shaders and its studio
// light, which every open built again): one is kept while it is used and for `idleMs` after, so opening again reuses
// it; nobody using it for that long, it goes. While the kept one is in use, another user gets one of its own, gone as
// soon as it is released. `alive` says whether the kept one still works (a lost WebGL context does not): if not, it
// goes and a new one is made.

export interface Lease<T> {
  value: T;
  /** Whether it is the kept one (false: one of its own, gone on release). */
  kept: boolean;
  /** Done with it: the kept one waits `idleMs` for the next use, one of its own goes now. Twice does nothing more. */
  release(): void;
}

export interface Keeper<T> {
  lease(): Lease<T>;
  /** Lets the kept one go now, unless it is in use. */
  drop(): void;
  /** Whether one is kept. */
  readonly holding: boolean;
}

export function keeper<T>(make: () => T, dispose: (value: T) => void, idleMs: number, alive: (value: T) => boolean = () => true): Keeper<T> {
  let kept: T | null = null;
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const stopTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const letGo = () => {
    stopTimer();
    if (kept === null) return;
    const v = kept;
    kept = null;
    dispose(v);
  };

  return {
    get holding() {
      return kept !== null;
    },
    lease() {
      if (busy) {
        const own = make();
        let done = false;
        return {
          value: own,
          kept: false,
          release() {
            if (done) return;
            done = true;
            dispose(own);
          },
        };
      }
      stopTimer();
      if (kept !== null && !alive(kept)) letGo();
      const value = kept ?? make();
      kept = value;
      busy = true;
      let done = false;
      return {
        value,
        kept: true,
        release() {
          if (done) return;
          done = true;
          busy = false;
          stopTimer();
          timer = setTimeout(letGo, idleMs);
        },
      };
    },
    drop() {
      if (!busy) letGo();
    },
  };
}
