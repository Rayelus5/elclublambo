// The Season 3 trailer's clock. The music (public/s3/music.wav, made by tools/s3_music.sh) is the owner's track
// «7.boss&nova» (120 BPM, C minor), cut on its own grid: its kick lands on 1.000 s + 0.5 s per beat, sample-exact, so
// trailer frame 0 is a beat and every bar starts on a multiple of 120 frames.
// The track brings its big entries in half a bar early (the kick into the drop at 16.0 s, the climax at 96.0 s), so
// the excerpts start half a bar before its bars and those entries land on the trailer's downbeats:
//   Trailer bars 0–17  = track 8.000–44.000 s: quiet intro, the build (bar 3), the kick and the drop (bar 4).
//   Trailer bars 18–28 = track 92.000–114.000 s: full to 18.5, kick alone to 19, a hush (bar 19), the climax
//   (bar 20 on), then the track's own fade, with a 2 s fade-out over bar 28.
// The join sits at the same place of an 8-bar phrase on both sides (5.5 bars in).

export const FPS = 60;
/** Frames per beat (120 BPM). */
export const BEAT = 30;
/** Frames per bar (4 beats). */
export const BAR = 120;
export const BARS = 29;
/** 3480 frames, 58 s. */
export const DURATION = BARS * BAR;

/** The frame where trailer bar `b` starts (fractions are fine: 4.5 is half a bar in, 4.25 one beat in). */
export const bar = (b: number) => Math.round(b * BAR);

/** The trailer bar where the second excerpt starts. */
export const JOIN_BAR = 18;

/** Where trailer frame `f` is in the original track, in seconds (for lining a sound up with the music). */
export const trackSeconds = (f: number) => (f < bar(JOIN_BAR) ? 8 + f / FPS : 92 + (f - bar(JOIN_BAR)) / FPS);

/**
 * What the music does, by trailer bar [from, to). Measured on the cut (bands every half-beat): a quiet intro, the
 * build, the kick and hats from the drop (a steady 0.11 RMS), the kick alone from 18.5, a hush through bar 19 (only
 * the pads), the climax's groove from bar 20 (the loudest, 0.129), fading from bar 22.
 */
export const MUSIC = {
  intro: [0, 3],
  build: [3, 4],
  drop: [4, 18.5],
  break: [18.5, 19],
  rise: [19, 20],
  climax: [20, 24],
  fade: [24, 29],
} as const satisfies Record<string, readonly [number, number]>;
