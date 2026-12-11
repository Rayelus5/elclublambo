// The Season 3 trailer's clock. The music (public/s3/music.wav, made by tools/s3_music.sh) is the owner's track
// «7.boss&nova» (120 BPM, C minor), cut on its own grid: its kick lands on 1.000 s + 2 s per bar, sample-exact, so
// trailer frame 0 is a downbeat and every bar starts on a multiple of 120 frames.
//   Trailer bars 0–17  = track bars 4–21  (9.000–45.000 s): quiet intro, the build (bar 3), the drop (bar 4).
//   Trailer bars 18–28 = track bars 46–56 (93.000–115.000 s): the break (18), the build (19), the climax (20 on),
//   then the track's own fade, with a 2 s fade-out over bar 28.
// The join sits 6 bars into an 8-bar phrase on both sides, so it sounds as if that phrase ended in the break.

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
export const trackSeconds = (f: number) => (f < bar(JOIN_BAR) ? 9 + f / FPS : 93 + (f - bar(JOIN_BAR)) / FPS);

/**
 * What the music does, by trailer bar [from, to). Measured on the track (RMS and the bass band, bar by bar):
 * quiet intro 0.03–0.06, the bass enters on the build, a steady 0.11 from the drop, the break drops the bass, the
 * climax peaks at 0.129 and fades from bar 22.
 */
export const MUSIC = {
  intro: [0, 3],
  build: [3, 4],
  drop: [4, 18],
  break: [18, 19],
  rise: [19, 20],
  climax: [20, 24],
  fade: [24, 29],
} as const satisfies Record<string, readonly [number, number]>;
