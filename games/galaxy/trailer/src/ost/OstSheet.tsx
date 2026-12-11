// A review sheet: 16 moments of the loop in a 4 x 4 grid (1728 x 1728, each cell at x2, so the pixels stay whole), labelled with the frame,
// bar.beat and section. One still shows the whole arc. Props: `frames`, `only`, `bloom` (as OstLoop).

import { useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, continueRender } from 'remotion';
import { useArt } from './art';
import { env, P, VW } from './loop';
import { paint } from './paint';

export const SHEET_FRAMES = [0, 45, 240, 465, 480, 600, 840, 945, 960, 966, 1080, 1320, 1440, 1560, 1740, 1799];
export const SHEET_SIZE = VW * 2 * 4;
export type SheetProps = { frames?: number[]; only?: string[]; bloom?: boolean };

export function OstSheet({ frames = SHEET_FRAMES, only, bloom = true }: SheetProps) {
  const { art, handle } = useArt();
  const ref = useRef<HTMLCanvasElement>(null);
  const key = `${frames.join(',')}|${(only ?? []).join(',')}|${bloom}`;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !art) return;
    const c = el.getContext('2d')!;
    c.fillStyle = P.void;
    c.fillRect(0, 0, SHEET_SIZE, SHEET_SIZE);
    const cols = 4;
    const scale = SHEET_SIZE / cols / VW;
    const cell = VW * scale;
    frames.slice(0, 16).forEach((f, i) => {
      const x = (i % cols) * cell;
      const y = Math.floor(i / cols) * cell;
      paint(c, x, y, scale, f, art, { only: only && only.length ? only : undefined, bloom });
      const e = env(f);
      const label = `f${f}  ${e.bar}.${e.beatInBar + 1}  ${e.section}`;
      c.font = '600 22px monospace';
      c.fillStyle = 'rgba(0,0,0,.7)';
      c.fillRect(x + 6, y + 6, c.measureText(label).width + 16, 32);
      c.fillStyle = '#fff';
      c.fillText(label, x + 14, y + 30);
    });
    continueRender(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [art, handle, key]);
  return (
    <AbsoluteFill style={{ background: P.void }}>
      <canvas ref={ref} width={SHEET_SIZE} height={SHEET_SIZE} style={{ width: '100%', height: '100%' }} />
    </AbsoluteFill>
  );
}
