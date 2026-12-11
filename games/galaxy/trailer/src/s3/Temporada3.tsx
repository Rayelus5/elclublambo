import type { ReactNode } from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame } from 'remotion';
import { Fonts } from '../parts';
import { C } from '../theme';
import { DURATION } from './beats';
import { Caption, ColdTitle, DropTitle, EndBack, EndCard, IceFlash, Showcase, SkinTag, SquareBackdrop, SquareFrame } from './cards';
import { at, type Shot, SHATTERS, SHOTS, SKIN_BARS, WORDS } from './edit';
import { Frost } from './frost';
import { Footage, Pixels, useVertical } from './layers';
import { paintStars, px } from './pixels';
import { FOOTAGE } from './plan';
import { Sound } from './Sound';

// The Season 3 trailer «El Gran Frío» (src/s3/plan.ts): 58 s on the owner's track, cut on its grid. 16:9 (Temporada3)
// and 9:16 (Temporada3V) share the timeline (edit.ts) and the sound; the vertical swaps in the portrait recordings
// and shows the menus as a 1080×1080 square with the words above it. Layers, back to front: the footage and the
// showcases, the frost (rim, closes and shatters), the words.

export function Temporada3() {
  return <Trailer3 />;
}

export function Temporada3V() {
  return <Trailer3 />;
}

/** The hits that shake the picture: [frame, pixels]. */
const SHAKES: [number, number][] = [
  [SHATTERS[0], 16],
  [SHATTERS[1], 12],
  [at(22), 6],
  [at(23), 18],
  [SHATTERS[2], 12],
];

function Shake({ children }: { children: ReactNode }) {
  const f = useCurrentFrame();
  let dx = 0;
  let dy = 0;
  for (const [hit, amp] of SHAKES) {
    const t = f - hit;
    if (t < 0 || t >= 14) continue;
    const a = amp * Math.exp(-t / 4);
    // A fixed zigzag (the same every render), in whole pixels.
    dx += Math.round(a * Math.sin(t * 2.7 + hit));
    dy += Math.round(a * Math.cos(t * 3.1 + hit * 0.5));
  }
  return <AbsoluteFill style={{ transform: dx || dy ? `translate(${dx}px, ${dy}px)` : undefined }}>{children}</AbsoluteFill>;
}

/** The dark of the cold open: a few still stars. */
function Dark() {
  const f = useCurrentFrame();
  return (
    <Pixels
      paint={(buf, cols, rows) => {
        buf.fill(px('#05061a'));
        paintStars(buf, cols, rows, f, Math.round((cols * rows) / 700), 3);
      }}
    />
  );
}

function ShotView({ s }: { s: Shot }) {
  const v = useVertical();
  const start = typeof s.in === 'number' ? s.in : s.in.at(v && FOOTAGE[s.clip].shapes === 'both') - (s.in.off ?? 0);
  const square = v && FOOTAGE[s.clip].shapes === 'h';
  return (
    <AbsoluteFill>
      {square ? <SquareBackdrop /> : null}
      <Footage id={s.clip} start={start} zoom={s.zoom} punch={s.punch} />
      {square ? <SquareFrame /> : null}
      {s.flash ? <IceFlash peak={s.flash} frames={10} /> : null}
    </AbsoluteFill>
  );
}

const shotAt = (f: number) => SHOTS.find((s) => f >= s.from && f < s.to);

/** The last frames step down to the dark as the music ends. */
function FadeOut() {
  const f = useCurrentFrame();
  const step = Math.min(4, Math.floor(f / 6) + 1);
  return <AbsoluteFill style={{ background: C.void, opacity: step / 4, pointerEvents: 'none' }} />;
}

function Trailer3() {
  return (
    <AbsoluteFill style={{ background: C.void, overflow: 'hidden' }}>
      <Fonts />
      <Sound />
      <Shake>
        <Sequence from={0} durationInFrames={at(4)} name="cold open">
          <Dark />
        </Sequence>
        {SHOTS.map((s, i) => (
          <Sequence key={i} from={s.from} durationInFrames={s.to - s.from} name={s.clip}>
            <ShotView s={s} />
          </Sequence>
        ))}
        {SKIN_BARS.map((s) => (
          <Sequence key={s.id} from={s.from} durationInFrames={s.to - s.from} name={s.name}>
            <Showcase probe={s.probe} name={s.name} label={s.label} />
          </Sequence>
        ))}
        {SHATTERS.map((s) => (
          <Sequence key={s} from={s} durationInFrames={12} layout="none">
            <IceFlash peak={0.85} frames={12} color="#ffffff" />
          </Sequence>
        ))}
        <Sequence from={at(26)} durationInFrames={DURATION - at(26)} name="end card">
          <EndBack />
        </Sequence>
        <Frost />
      </Shake>
      <Sequence from={at(1)} durationInFrames={at(4) - at(1)} name="Temporada 3">
        <ColdTitle />
      </Sequence>
      <Sequence from={at(4)} durationInFrames={at(5) - at(4)} name="El Gran Frío">
        <DropTitle />
      </Sequence>
      {WORDS.map((w, i) => (
        <Sequence key={i} from={w.from} durationInFrames={w.to - w.from} name={w.lines.join(' / ')}>
          <Caption w={w} clip={shotAt(w.from)?.clip} />
        </Sequence>
      ))}
      {SKIN_BARS.map((s) => (
        <Sequence key={s.id} from={s.to} durationInFrames={s.to - s.from} name={`${s.name} (run)`}>
          <SkinTag name={s.name} />
        </Sequence>
      ))}
      <Sequence from={at(26)} durationInFrames={DURATION - at(26)} name="end card words">
        <EndCard />
      </Sequence>
      <Sequence from={DURATION - 24} durationInFrames={24}>
        <FadeOut />
      </Sequence>
    </AbsoluteFill>
  );
}
