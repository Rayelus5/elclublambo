// The arena camera (GDD §17.2, DESIGN_SYSTEM §8 quater): a whole-number zoom so every sprite pixel is a square of
// screen pixels, about 340 world units of height on any monitor, and at most 21:9 of width. Wider screens get side
// bars, never more of the field. The mouse wheel brings it closer (the owner's request, 2026-11-11), in whole steps up
// to twice as close; the base view is the widest there is. Only the drawing changes, never the simulation.

export const VIEW_HEIGHT = 340;
export const MAX_ASPECT = 21 / 9;

export interface Camera {
  zoom: number;
  /** Visible world size (units). */
  worldW: number;
  worldH: number;
  /** Top-left screen pixel of the field inside the canvas (bars on the sides). */
  bars: number;
  /** World point at the centre of the field, snapped to whole screen pixels. */
  x: number;
  y: number;
}

/**
 * Where the stage drew the world on its last frame (plan del lote 1.1, PR2): a world point (x, y) is on the screen at
 * (posX + x·zoom, posY + y·zoom), the shake and the zoom's glide included. The world cards follow it every frame.
 */
export interface StageView {
  zoom: number;
  /** The world's origin on the screen (px). */
  posX: number;
  posY: number;
  /** The canvas (px). */
  w: number;
  h: number;
  /** The world point the camera looks at (the followed probe, snapped to whole screen pixels). */
  camX: number;
  camY: number;
  /** The ultrawide's side bars (px each). */
  bars: number;
  /** My probe's death leans the camera in and tilts it (probe-death.ts): the world cards step aside meanwhile. */
  lens?: boolean;
}

/** How much closer the wheel may bring the view: twice the base zoom at most. */
export const MAX_CLOSER = 2;

/** The base zoom of a viewport: whole, about VIEW_HEIGHT of world (less zoom with a relic's wider vision). */
export function baseZoom(viewportH: number, vision: number): number {
  return Math.max(1, Math.round(viewportH / (VIEW_HEIGHT * (1 + Math.max(0, vision)))));
}

/** How many whole steps closer than its base zoom the wheel can go. */
export function zoomSteps(base: number): number {
  return Math.max(1, Math.floor(base * MAX_CLOSER) - base);
}

/**
 * The camera for a viewport and a focus. `closer` is how many steps nearer than the base view (the wheel), kept within
 * its limits; between two steps it may be a fraction for a moment (the zoom's short glide).
 */
export function cameraFor(viewportW: number, viewportH: number, focus: { x: number; y: number }, vision: number, closer = 0): Camera {
  const base = baseZoom(viewportH, vision);
  const zoom = base + Math.min(Math.max(0, closer), zoomSteps(base));
  const worldH = viewportH / zoom;
  const worldW = Math.min(viewportW / zoom, worldH * MAX_ASPECT);
  const bars = Math.max(0, Math.round((viewportW - worldW * zoom) / 2));
  return {
    zoom,
    worldW,
    worldH,
    bars,
    x: Math.round(focus.x * zoom) / zoom,
    y: Math.round(focus.y * zoom) / zoom,
  };
}

/** Whether a world point is within the camera's view, widened by `margin` world units on every side. */
export function inView(c: Camera, x: number, y: number, margin: number): boolean {
  return Math.abs(x - c.x) <= c.worldW / 2 + margin && Math.abs(y - c.y) <= c.worldH / 2 + margin;
}

/**
 * Wheel turns as zoom steps: a mouse notch is one (up comes closer); a trackpad's small deltas add up to one. With
 * SHIFT held (a dash) the browser turns the wheel sideways: its sideways delta zooms the same.
 */
export function wheelSteps(rest: number, e: { deltaY: number; deltaX?: number; shiftKey?: boolean; deltaMode: number }): { steps: number; rest: number } {
  const delta = e.deltaY === 0 && e.shiftKey ? (e.deltaX ?? 0) : e.deltaY;
  const total = rest + delta * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1);
  const whole = Math.trunc(total / 100);
  return { steps: whole === 0 ? 0 : -whole, rest: total - whole * 100 };
}
