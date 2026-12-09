import type { Finish, Tier } from '@galaxy/shared';
import {
  CanvasTexture,
  Color,
  Group,
  NeutralToneMapping,
  NoColorSpace,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { type Bag, buildCardBody } from './card-body';
import { buildWindow } from './card-window';
import { foilAnimates } from './foil';
import { keeper, type Lease } from './keeper';
import { approach, dragSpin, type Face, faceOf, settle, toFace } from './spin';
import { buildBackdrop, studioEnvironment, studioLights } from './studio';

// The 3D inspector's scene (GDD §8.1), in its own chunk so three.js only downloads when the inspector opens. Since the
// owner's request of 2026-11-28 (plan «inspector 3D profesional») the card is a physical object (card-body.ts): a
// slab with a metal edge and a varnished print, shot in a studio built in code (studio.ts) with filmic light, its
// window a portal onto the galaxy (card-window.ts) that can never show outside the card. Tilting it with the pointer
// gives real parallax and moves the reflections; dragging it sideways or the button turns it, and it settles on the
// nearest face when let go (M6d-1). It moves by time, not by frame, and stops drawing once it is still. Units: the
// card is 5 × 7.
export interface InspectorFaces {
  /** The front: frame and plate, its window cut out (textures.ts drawFront, without its chips). */
  front: HTMLCanvasElement;
  /** The level and finish chips over the window (drawBadges). */
  badges?: HTMLCanvasElement;
  /** The braille finish's relief as a normal map (drawFrontNormal). */
  frontNormal?: HTMLCanvasElement;
  back: HTMLCanvasElement;
  /** The back's braille as a normal map (drawBackNormal). */
  backNormal?: HTMLCanvasElement;
  galaxy: HTMLCanvasElement;
  /** The galaxy's blurred glow (textures.ts glowGalaxy); the pro view only. */
  glow?: HTMLCanvasElement;
  /** A nebula haze in the galaxy's palette (drawHaze); the pro view only. */
  haze?: HTMLCanvasElement;
  mask: HTMLCanvasElement;
  finish: Finish;
  tier: Tier;
  /** The tier's colour as `#rrggbb` (from the design tokens, so the colour-blind palettes apply). */
  tierColor: string;
  /** The palette's tones as `#rrggbb`, for the stars' tints. */
  tones: readonly string[];
  /** The galaxy's seed: its stars are always the same ones. */
  seed: string;
  reduced: boolean;
  /**
   * An inverted palette (Antimateria): dark structure on a light field. Its window is warm white paper, its stars dark
   * motes, and its galaxy is laid on as an image (normal blending, its edges feathered) without the additive glow.
   */
  inverted?: boolean;
}

export interface InspectorScene {
  flip(back: boolean): void;
  /**
   * Holds the card still at `yaw` (its turn: π shows the back) and `pitch`, in radians, drawn at once: for tests and
   * screenshots. Any input lets it go again.
   */
  hold(yaw: number, pitch?: number): void;
  /** Where a point of the card (its own units: the centre at 0, 0, the front at z 0.06) lands on the canvas, in pixels. */
  project(x: number, y: number, z?: number): [number, number];
  /** Whether it is drawing frames: it stops once the card is still and starts again with any input. */
  readonly running: boolean;
  dispose(): void;
}

/** What the scene tells the inspector: the face a drag left showing. */
export interface InspectorEvents {
  onFace?: (face: Face) => void;
}

/**
 * `pro`: the whole studio (environment map, haze, glow, dust). `classic`: the same card under plain lights, for a
 * computer that cannot make the pro view (the owner's request).
 */
export type InspectorVariant = 'pro' | 'classic';

/** The field of view: narrow, as a long lens, so the card is not distorted. */
const FOV = 24;
/** How much of the card's height the view shows, in its units (the card is 7 tall). */
const FRAMING = 8.9;
/** How fast the card follows (per second): under the hand, on its own, with reduced motion, and the finish's light. */
const RATE = { drag: 30, free: 6, reduced: 18, light: 5 } as const;
/** The turn it opens with, to show it is a card with depth; none with reduced motion. */
const ENTRANCE = { yaw: -0.45, pitch: 0.1 } as const;
/**
 * Where the card rests with no pointer on it: a little turned, never square to the eye, so its finish catches the light
 * and its edge shows (2026-11-29, the owner: «los acabados no se aprecian»).
 */
const REST = { yaw: 0.14, pitch: -0.05 } as const;
/** Closer than this to its pose, the card is still. */
const STILL = 2e-4;

/**
 * The renderer the inspector keeps between opens (beta 1.2, M2): its WebGL context, its compiled shaders (the last
 * card's materials stay until the next card has drawn, so the programs they share are not built again) and the
 * studio's light (its environment map, made once). Closing hands it back; nobody opening one for `KEEP_MS`, it goes
 * with its context. A second inspector open at the same time gets one of its own, gone when it closes.
 */
interface Studio {
  renderer: WebGLRenderer;
  /** The studio's environment map, made the first time a pro card needs it. */
  env: Texture | null;
  /** The last card's materials, kept until the next card has drawn (their programs stay compiled meanwhile). */
  warm: Bag['materials'];
}
/** How long the renderer is kept with nobody using it (ms). */
const KEEP_MS = 45_000;
const context = { antialias: true, alpha: true, preserveDrawingBuffer: true, stencil: true } as const;
const studios = keeper<Studio>(
  () => ({ renderer: new WebGLRenderer(context), env: null, warm: [] }),
  (s) => {
    for (const m of s.warm.splice(0)) m.dispose();
    s.env?.dispose();
    s.renderer.dispose();
    // Give the context back now: browsers cap live WebGL contexts.
    s.renderer.forceContextLoss();
    s.renderer.domElement.remove();
  },
  KEEP_MS,
  (s) => !s.renderer.getContext().isContextLost(),
);

/** Lets the kept renderer go now (its context with it), unless an inspector is using it: for tests. */
export function releaseInspectorCache(): void {
  studios.drop();
}

/**
 * The scene, drawn into `target`: a canvas of its own (its own renderer and context, all gone on dispose), or a host
 * element the kept renderer's canvas is put in (class `inspector-gl`), handed back on dispose.
 */
export function createInspectorScene(target: HTMLCanvasElement | HTMLElement, faces: InspectorFaces, events: InspectorEvents = {}, variant: InspectorVariant = 'pro'): InspectorScene {
  if (target instanceof HTMLCanvasElement) {
    const renderer = new WebGLRenderer({ canvas: target, ...context });
    const own: Studio = { renderer, env: null, warm: [] };
    try {
      return build(own, target, faces, events, variant, () => {
        for (const m of own.warm.splice(0)) m.dispose();
        own.env?.dispose();
        renderer.dispose();
        // Give the context back now: browsers cap live WebGL contexts.
        renderer.forceContextLoss();
      });
    } catch (err) {
      // What was made goes, but the context stays: the classic view may still use this canvas.
      own.env?.dispose();
      renderer.dispose();
      throw err;
    }
  }
  const lease: Lease<Studio> = studios.lease();
  const canvas = lease.value.renderer.domElement;
  canvas.className = 'inspector-gl';
  target.append(canvas);
  const handBack = () => {
    canvas.remove();
    // A small drawing buffer while it waits: the context stays, its memory does not.
    lease.value.renderer.setSize(1, 1, false);
    lease.release();
  };
  try {
    return build(lease.value, canvas, faces, events, variant, handBack);
  } catch (err) {
    // What was made goes, but the renderer stays: the classic view may still use it.
    handBack();
    throw err;
  }
}

function build(studio: Studio, canvas: HTMLCanvasElement, faces: InspectorFaces, events: InspectorEvents, variant: InspectorVariant, done: () => void): InspectorScene {
  const { renderer } = studio;
  const pro = variant === 'pro';
  const inverted = faces.inverted ?? false;
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  // Neutral (Khronos PBR Neutral): filmic highlights that keep the print's own colours, which ACES and AgX shift.
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;

  const bag: Bag = { geometries: [], materials: [], textures: [] };
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = (c: HTMLCanvasElement, data = false): Texture => {
    const t = new CanvasTexture(c);
    t.colorSpace = data ? NoColorSpace : SRGBColorSpace;
    t.anisotropy = anisotropy;
    bag.textures.push(t);
    return t;
  };

  const scene = new Scene();
  const env = pro ? (studio.env ??= studioEnvironment(renderer)) : null;
  scene.environment = env;
  scene.add(studioLights(pro));
  const camera = new PerspectiveCamera(FOV, 1, 1, 80);

  const tint = new Color(faces.tierColor);
  const card = new Group();
  scene.add(card);
  const body = buildCardBody(
    {
      front: tex(faces.front),
      frontNormal: faces.frontNormal ? tex(faces.frontNormal, true) : undefined,
      back: tex(faces.back),
      backNormal: faces.backNormal ? tex(faces.backNormal, true) : undefined,
      badges: faces.badges ? tex(faces.badges) : undefined,
      mask: tex(faces.mask),
      finish: faces.finish,
      metal: tint,
      mythic: faces.tier === 'mythic',
      paper: inverted,
      env,
    },
    bag,
  );
  card.add(body.group);
  const portal = buildWindow(
    {
      galaxy: tex(faces.galaxy),
      glow: faces.glow ? tex(faces.glow) : undefined,
      haze: faces.haze ? tex(faces.haze) : undefined,
      tones: faces.tones,
      seed: faces.seed,
      rim: tint,
      inverted,
      pro,
    },
    bag,
  );
  card.add(portal.group);
  const backdrop = buildBackdrop({ tint, mythic: faces.tier === 'mythic', inverted }, bag);
  scene.add(backdrop.group);

  const tilt = faces.reduced ? 0.09 : 0.34;
  // Where the pointer leans the card (x its pitch, y its yaw): at rest, a little turned (REST).
  const target = new Vector2(REST.pitch, REST.yaw);
  const pointer = new Vector2(0.5, 0.5);
  // The card's pose now (x its pitch, y its yaw), easing towards its goal.
  const pose = faces.reduced ? new Vector2() : new Vector2(ENTRANCE.pitch, ENTRANCE.yaw);
  let active = 0;
  let wantActive = 0;
  // The card's yaw, by the button or by hand (spin.ts): free while dragging, on a face once let go.
  let spin = 0;
  let drag: { x0: number; spin0: number; id: number } | null = null;
  // A finish whose light changes with time keeps drawing while the pointer is on the card.
  const animated = foilAnimates(faces.finish) && !faces.reduced;
  const start = performance.now();
  let raf = 0;
  let running = false;
  let last = 0;

  const goal = () => new Vector2(target.x, (drag ? 0 : target.y) + spin);

  function draw(now: number): void {
    card.rotation.set(pose.x, pose.y, 0);
    card.updateMatrixWorld();
    backdrop.pose(pose.y, pose.x);
    if (body.uniforms) {
      body.uniforms.uPointer.value.copy(pointer);
      // With reduced motion the finish holds still: no twinkle, no glitch rows changing.
      body.uniforms.uTime.value = faces.reduced ? 0 : (now - start) / 1000;
      body.uniforms.uActive.value = active;
    }
    renderer.render(scene, camera);
  }

  function frame(now: number): void {
    // A slow frame still moves the card by the time it took (up to a quarter second), so a slow computer settles as
    // soon as a fast one instead of crawling through many capped steps.
    const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    const to = goal();
    const rate = drag ? RATE.drag : faces.reduced ? RATE.reduced : RATE.free;
    pose.set(approach(pose.x, to.x, rate, dt), approach(pose.y, to.y, rate, dt));
    active = approach(active, wantActive, RATE.light, dt);
    const still = !drag && Math.abs(pose.x - to.x) < STILL && Math.abs(pose.y - to.y) < STILL && Math.abs(active - wantActive) < 2e-3 && !(animated && wantActive > 0);
    if (still) {
      pose.copy(to);
      active = wantActive;
    }
    draw(now);
    if (still) {
      running = false;
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  /** Starts drawing frames again, if it had stopped. */
  function wake(): void {
    if (running) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function resize(): void {
    const w = canvas.clientWidth || 600;
    const h = canvas.clientHeight || 600;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // The whole card in view on wide and tall boxes alike.
    const lens = 2 * Math.tan((FOV * Math.PI) / 360);
    camera.position.set(0, 0, Math.max(FRAMING / lens, (FRAMING / lens) * (0.72 / camera.aspect)));
    camera.updateProjectionMatrix();
    portal.setScale(renderer.getDrawingBufferSize(new Vector2()).y / lens);
    if (!running) draw(performance.now());
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function onMove(e: PointerEvent): void {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    pointer.set(Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, 1 - y)));
    target.set((y - 0.5) * 2 * tilt, (x - 0.5) * 2 * tilt);
    wantActive = 1;
    wake();
  }
  function onLeave(): void {
    if (drag) return;
    target.set(REST.pitch, REST.yaw);
    wantActive = 0;
    wake();
  }
  function onDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    drag = { x0: e.clientX, spin0: spin, id: e.pointerId };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // A synthetic or already-gone pointer: the drag still follows the canvas's own events.
    }
    canvas.classList.add('dragging');
    wake();
  }
  function onDrag(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.id) return;
    spin = dragSpin(drag.spin0, e.clientX - drag.x0, canvas.getBoundingClientRect().width);
  }
  function onUp(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    spin = settle(spin);
    canvas.classList.remove('dragging');
    events.onFace?.(faceOf(spin));
    wake();
  }
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointermove', onDrag);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  draw(start);
  // Drawn: the shaders the last card used are this card's now too, so its materials can go.
  for (const m of studio.warm.splice(0)) m.dispose();
  wake();

  return {
    get running() {
      return running;
    },
    flip(showBack) {
      if (drag) return;
      spin = toFace(spin, showBack ? 'back' : 'front');
      wake();
    },
    hold(yaw, pitch = 0) {
      cancelAnimationFrame(raf);
      running = false;
      drag = null;
      spin = yaw;
      target.set(pitch, 0);
      wantActive = active = 0;
      pose.set(pitch, yaw);
      draw(performance.now());
    },
    project(x, y, z = 0) {
      card.updateMatrixWorld();
      const v = new Vector3(x, y, z).applyMatrix4(card.matrixWorld).project(camera);
      const size = renderer.getDrawingBufferSize(new Vector2());
      return [((v.x + 1) / 2) * size.x, ((1 - v.y) / 2) * size.y];
    },
    dispose() {
      cancelAnimationFrame(raf);
      running = false;
      observer.disconnect();
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointermove', onDrag);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.classList.remove('dragging');
      for (const g of bag.geometries) g.dispose();
      for (const t of bag.textures) t.dispose();
      // Its materials wait for the next card (their programs stay compiled); the studio's light stays with the renderer.
      for (const m of studio.warm.splice(0)) m.dispose();
      studio.warm.push(...bag.materials);
      done();
    },
  };
}
