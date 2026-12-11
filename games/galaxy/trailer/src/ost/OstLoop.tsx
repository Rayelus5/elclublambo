// «Club espacial»: the OST album's 30 s loop, 1080 x 1080 at 60 fps, silent and with no text. 120 BPM, 15 bars.
// Props: `offset` shifts the frame (the seam check renders frame 0 with offset 1800), `only` limits the layers
// (scene.ts LAYERS), `bloom: false` leaves the crisp pixels only.

import { useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, continueRender, useCurrentFrame } from 'remotion';
import { useArt } from './art';
import { P, PX, VH, VW } from './loop';
import { paint } from './paint';

export type OstProps = { offset?: number; only?: string[]; bloom?: boolean };

export function OstLoop({ offset = 0, only, bloom = true }: OstProps) {
  const frame = useCurrentFrame() + offset;
  const { art, handle } = useArt();
  const ref = useRef<HTMLCanvasElement>(null);
  const released = useRef(false);
  const layers = (only ?? []).join(',');
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !art) return;
    paint(el.getContext('2d')!, 0, 0, PX, frame, art, { only: layers ? layers.split(',') : undefined, bloom });
    if (!released.current) {
      released.current = true;
      continueRender(handle);
    }
  }, [frame, art, handle, layers, bloom]);
  return (
    <AbsoluteFill style={{ background: P.void }}>
      <canvas ref={ref} width={VW * PX} height={VH * PX} style={{ width: '100%', height: '100%' }} />
    </AbsoluteFill>
  );
}
