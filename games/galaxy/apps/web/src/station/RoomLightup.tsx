import { useEffect, useRef } from 'react';
import { FRAME_H, FRAME_W, frameAt, lampNote, LIGHTUP, lightOnAt, lightsOf, lit, type Pixels } from './lightup';

// A room repaired lighting up (lote 1.1, PR8; the approved demo): a canvas laid exactly over the room's art. The
// broken room warms up under a faint ghost of the working one, its lamps pop on one by one (each with a stutter, a
// glow and a note), a band of light sweeps the working room in from the left, and the whole room flashes white and
// fades to it. Pixel-sharp: the strips are drawn without smoothing. If a strip cannot be read, it draws nothing and the
// room simply changes at the flash.

/** A box on the screen, in CSS px. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = src;
  });
}

/**
 * A strip's pixels, read from a canvas kept in memory (`willReadFrequently`): reading one on the GPU waits for every
 * frame the GPU still has queued, and a busy one (another page drawing, a software GPU) froze the page for seconds and
 * the light-up skipped to its end (lote 1.1). Null without a canvas.
 */
export function stripPixels(strip: HTMLImageElement): (Pixels & { data: Uint8ClampedArray }) | null {
  const off = document.createElement('canvas');
  off.width = strip.naturalWidth;
  off.height = strip.naturalHeight;
  const og = off.getContext('2d', { willReadFrequently: true });
  if (!og) return null;
  og.drawImage(strip, 0, 0);
  return { data: og.getImageData(0, 0, off.width, off.height).data, w: off.width, h: off.height };
}

export function RoomLightup({ box, from, to, onLight }: { box: Box; from: string; to: string; onLight: (i: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sound = useRef(onLight);
  useEffect(() => {
    sound.current = onLight;
  });
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    let alive = true;
    let raf = 0;
    const start = performance.now();
    Promise.all([load(from), load(to)]).then(([broken, working]) => {
      if (!alive) return;
      const px = stripPixels(working);
      if (!px) return;
      const lamps = lightsOf(px);
      const on = lamps.map((_, i) => lightOnAt(i, lamps.length));
      const cw = c.width;
      const ch = c.height;
      const s = cw / FRAME_W;
      let heard = 0;
      const draw = (now: number) => {
        const t = (now - start) / 1000;
        const fr = frameAt(t);
        g.imageSmoothingEnabled = false;
        g.clearRect(0, 0, cw, ch);
        // The broken room, warming up under a ghost of the working one.
        g.drawImage(broken, fr * FRAME_W, 0, FRAME_W, FRAME_H, 0, 0, cw, ch);
        if (t < LIGHTUP.sweep + 0.6) {
          g.globalAlpha = Math.max(0, Math.min(1, (t - LIGHTUP.lights) / (LIGHTUP.sweep - LIGHTUP.lights))) * 0.22;
          g.drawImage(working, fr * FRAME_W, 0, FRAME_W, FRAME_H, 0, 0, cw, ch);
          g.globalAlpha = 1;
        }
        // Light by light: each lamp of the working room pops on, glows, then settles. One note a frame at most: after a
        // stall the lamps that came on meanwhile sound as one, never as a chord.
        const note = lampNote(t, on, heard);
        heard = note.heard;
        if (note.note !== null) sound.current(note.note);
        lamps.forEach((lamp, i) => {
          if (!lit(t, on[i]!, false)) return;
          for (const j of lamp.px) {
            const x = j % FRAME_W;
            const y = (j / FRAME_W) | 0;
            const p = (y * px.w + fr * FRAME_W + x) * 4;
            g.fillStyle = `rgb(${px.data[p]},${px.data[p + 1]},${px.data[p + 2]})`;
            g.fillRect(x * s, y * s, s, s);
          }
          const since = t - on[i]!;
          const glow = since < 0.25 ? 1 - (since / 0.25) * 0.6 : 0.4;
          const gx = (lamp.cx + 0.5) * s;
          const gy = (lamp.cy + 0.5) * s;
          const gr = s * (4 + Math.min(4, lamp.px.length / 3));
          const halo = g.createRadialGradient(gx, gy, 0, gx, gy, gr);
          halo.addColorStop(0, `rgba(191,227,255,${0.55 * glow})`);
          halo.addColorStop(1, 'rgba(191,227,255,0)');
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = halo;
          g.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
          g.restore();
        });
        // The sweep: the working room wipes in from the left behind a band of light.
        if (t >= LIGHTUP.sweep) {
          const k = Math.min(1, (t - LIGHTUP.sweep) / (LIGHTUP.flash - LIGHTUP.sweep));
          const eased = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
          const edge = Math.round(-6 + 76 * eased);
          if (edge > 0) g.drawImage(working, fr * FRAME_W, 0, Math.min(FRAME_W, edge), FRAME_H, 0, 0, Math.min(FRAME_W, edge) * s, ch);
          if (k < 1) {
            const bx = edge * s;
            const band = g.createLinearGradient(bx - 8 * s, 0, bx + 2 * s, 0);
            band.addColorStop(0, 'rgba(111,227,255,0)');
            band.addColorStop(0.75, 'rgba(191,240,255,0.75)');
            band.addColorStop(1, 'rgba(255,255,255,0)');
            g.save();
            g.globalCompositeOperation = 'lighter';
            g.fillStyle = band;
            g.fillRect(bx - 8 * s, 0, 10 * s, ch);
            g.restore();
          }
        }
        // The flash: the whole room white, fading to the working art.
        if (t >= LIGHTUP.flash) {
          g.drawImage(working, fr * FRAME_W, 0, FRAME_W, FRAME_H, 0, 0, cw, ch);
          const k = (t - LIGHTUP.flash) / LIGHTUP.fade;
          if (k < 1) {
            g.fillStyle = `rgba(255,255,255,${0.95 * (1 - k)})`;
            g.fillRect(0, 0, cw, ch);
          } else {
            g.clearRect(0, 0, cw, ch);
            return;
          }
        }
        raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);
    }, () => undefined);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [from, to]);
  return <canvas ref={ref} className="repair-lightup" width={Math.max(1, Math.round(box.w))} height={Math.max(1, Math.round(box.h))} style={{ left: box.x, top: box.y, width: box.w, height: box.h }} aria-hidden="true" />;
}
