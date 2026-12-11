import { type CSSProperties, useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, Freeze, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { C } from '../theme';
import { clipFrames, square } from './marks';
import { CELL } from './pixels';
import { FOOTAGE, type FootageId } from './plan';

// The picture's layers: the pixel canvas (art pixels of CELL screen pixels, never smoothed) and the footage, always
// at a whole-number scale: 1× (the arena in its own shape, a menu's square in the vertical) or 2× about the centre.

/** True in the 9:16 composition. */
export function useVertical(): boolean {
  const { width, height } = useVideoConfig();
  return height > width;
}

/** A canvas of art pixels over the whole frame, painted by `paint` (into a fresh, clear buffer) every frame. */
export function Pixels({ paint, style }: { paint: (buf: Uint32Array, cols: number, rows: number) => void; style?: CSSProperties }) {
  const { width, height } = useVideoConfig();
  const cols = Math.round(width / CELL);
  const rows = Math.round(height / CELL);
  const ref = useRef<HTMLCanvasElement>(null);
  // Drawn before the browser paints, so the frame's picture always has it.
  useLayoutEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const img = ctx.createImageData(cols, rows);
    paint(new Uint32Array(img.data.buffer), cols, rows);
    ctx.putImageData(img, 0, 0);
  });
  return <canvas ref={ref} width={cols} height={rows} style={{ position: 'absolute', left: 0, top: 0, width, height, imageRendering: 'pixelated', pointerEvents: 'none', ...style }} />;
}

/** The kick on a cut, frame by frame: whole-pixel steps up and down, settling. */
const KICK = [-12, -12, 8, 8, -4, -4, 2, 0];

/** The vertical's menu square: 1080×1080 of the 1920×1080 menu clip at 1×, its top at this y. */
export const SQUARE_TOP = 440;

/**
 * A footage clip from clip frame `start`, at a whole-number scale. In the vertical, arena clips use their own portrait
 * recording and menu clips show the marked 1080×1080 square at SQUARE_TOP. Past the clip's end it holds the last
 * frame. `punch`: the cut lands with a kick, a jolt in whole pixels that settles in 8 frames (a scale would blur the
 * pixel art).
 */
export function Footage({ id, start, zoom = 1, punch = false }: { id: FootageId; start: number; zoom?: 1 | 2; punch?: boolean }) {
  const frame = useCurrentFrame();
  const vertical = useVertical();
  const menu = FOOTAGE[id].shapes === 'h';
  const portrait = vertical && !menu;
  const frames = clipFrames(id, portrait);
  const from = Math.max(0, Math.min(frames - 1, Math.round(start)));
  const last = frames - 1 - from;
  const ky = punch && frame < KICK.length ? KICK[frame] : 0;
  const scale = menu ? 1 : zoom;
  const transform = [ky ? `translate(0px, ${ky}px)` : '', scale !== 1 ? `scale(${scale})` : ''].join(' ').trim() || undefined;
  const [w, h] = portrait ? [1080, 1920] : [1920, 1080];
  const video = (
    <OffthreadVideo
      src={staticFile(`footage/${id}${portrait ? '-v' : ''}.mp4`)}
      trimBefore={from}
      muted
      style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, imageRendering: 'pixelated' }}
    />
  );
  const held = frame > last ? <Freeze frame={Math.max(0, last)}>{video}</Freeze> : video;
  if (vertical && menu) {
    // The square follows the marks as the clip plays (it may move at a given clip frame).
    const sq = square(id, from + Math.min(frame, Math.max(0, last)));
    return (
      <AbsoluteFill>
        <div style={{ position: 'absolute', left: 0, top: SQUARE_TOP, width: 1080, height: 1080, overflow: 'hidden', background: C.void }}>
          <div style={{ position: 'absolute', left: -sq.x, top: -sq.y, width: w, height: h, transform, transformOrigin: `${sq.x + 540}px ${sq.y + 540}px` }}>{held}</div>
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: C.void, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, transform, transformOrigin: '50% 50%' }}>{held}</div>
    </AbsoluteFill>
  );
}
