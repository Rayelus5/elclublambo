// What the co-op referee costs (2026-11-16): the time of each simulation step, kept for the last `keep` steps, and its
// summary — mean, p50, p99, max — plus the share of one CPU core a real second of play takes (60 steps a second).
// The percentiles come from fixed log-spaced buckets (scaling step 4a minors, 2026-12-15): a thread summarizes each of
// its runs every second, and sorting 3,600 times each time was the costliest part of it. Within 1 %; mean and max exact.

export interface StepSummary {
  /** Every step recorded, even those no longer kept. */
  steps: number;
  mean: number;
  p50: number;
  p99: number;
  max: number;
  /** Mean × 60 / 1000: the share of a core one run of this size keeps busy. */
  coreShare: number;
}

export interface StepTimes {
  record(ms: number): void;
  summary(): StepSummary;
}

/** Buckets from 1 µs, each 1 % wider than the last, up to about 1 s; anything outside counts in the first or last. */
const MIN_MS = 0.001;
const GROWTH = 1.01;
const LOG_GROWTH = Math.log(GROWTH);
const BUCKETS = Math.ceil(Math.log(1000 / MIN_MS) / LOG_GROWTH) + 1;

function bucketOf(ms: number): number {
  if (!(ms > MIN_MS)) return 0;
  return Math.min(BUCKETS - 1, Math.floor(Math.log(ms / MIN_MS) / LOG_GROWTH) + 1);
}

/** A bucket's middle (the first bucket holds everything up to 1 µs: 0). */
function valueOf(bucket: number): number {
  return bucket === 0 ? 0 : MIN_MS * GROWTH ** (bucket - 0.5);
}

export function createStepTimes(keep = 3600): StepTimes {
  const ring = new Float64Array(keep);
  const counts = new Uint32Array(BUCKETS);
  let steps = 0;
  let sum = 0;
  /** Nearest rank: the bucket holding the smallest kept time with at least `q` of them at or below it. */
  const percentile = (n: number, q: number, max: number): number => {
    const rank = Math.max(1, Math.ceil(q * n));
    let seen = 0;
    for (let b = 0; b < BUCKETS; b++) {
      seen += counts[b]!;
      if (seen >= rank) return Math.min(valueOf(b), max);
    }
    return max;
  };
  return {
    record(ms) {
      const at = steps % keep;
      if (steps >= keep) {
        const old = ring[at]!;
        counts[bucketOf(old)]!--;
        sum -= old;
      }
      ring[at] = ms;
      counts[bucketOf(ms)]!++;
      sum += ms;
      steps++;
    },
    summary() {
      const n = Math.min(steps, keep);
      if (n === 0) return { steps, mean: 0, p50: 0, p99: 0, max: 0, coreShare: 0 };
      let max = 0;
      for (let i = 0; i < n; i++) if (ring[i]! > max) max = ring[i]!;
      const mean = sum / n;
      return { steps, mean, p50: percentile(n, 0.5, max), p99: percentile(n, 0.99, max), max, coreShare: (mean * 60) / 1000 };
    },
  };
}
