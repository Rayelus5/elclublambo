import { FINISHES, type Finish } from '@galaxy/shared';
import { type Texture, Vector2 } from 'three';

// A card finish's light as a shader (DESIGN_SYSTEM §7, GDD §8.1), shared by the 3D inspector and the pro scanner's
// cinematic (plan «escáner pro», part B). Since the physical card (plan «inspector 3D profesional», the owner's request
// of 2026-11-28) it depends on the angle the card is seen from, as a real foil does: the vertex hands the fragment the
// direction to the eye in the card's own axes (`vView`), and each finish's colour and strength follow the tilt. It is
// faint, it plays on the frame only (`uMask`: never the window nor the plate's text), and the specular itself comes
// from the scene's environment, not from here. `uFinish` is the finish's index in FINISHES, `uActive` (0–1) how much
// the pointer is on it, `uOpacity` its fade (the scanner's cards fade in and out).

export const FOIL_VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vView;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 eye = normalize(-mv.xyz);
  vView = vec3(
    dot(eye, normalize(normalMatrix * vec3(1.0, 0.0, 0.0))),
    dot(eye, normalize(normalMatrix * vec3(0.0, 1.0, 0.0))),
    dot(eye, normalize(normalMatrix * vec3(0.0, 0.0, 1.0))));
  gl_Position = projectionMatrix * mv;
}`;

// Holo, a diffraction foil whose rainbow slides with the angle; Prismatic, glitter (each fleck a tiny mirror that
// flashes when the card leans its way); Relieve braille, only a breath of sheen (its dots are real relief, a normal
// map under the scene's light); Corrupto, faint scan lines and, under the pointer, rows that glitch; Fisura (M8c),
// violet static and two crystal veins that catch the light as the card leans.
export const FOIL_FRAGMENT = /* glsl */ `
uniform int uFinish;
uniform vec2 uPointer;
uniform float uTime;
uniform float uActive;
uniform float uOpacity;
uniform sampler2D uMask;
varying vec2 vUv;
varying vec3 vView;
vec3 spectrum(float t) { return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float m = texture2D(uMask, vUv).a;
  if (m < 0.05) discard;
  vec3 view = normalize(vView);
  // How far the card leans from the eye, on its own axes (the sine of the angle), and a fresnel-like rise with it.
  vec2 tilt = view.xy;
  float fres = smoothstep(0.0, 0.6, length(tilt));
  // The pointer nudges the light a little (the scanner moves it on its own).
  vec2 shift = tilt + (uPointer - 0.5) * 0.25;
  float glance = 0.6 + 0.4 * uActive;
  vec3 col = vec3(0.0);
  if (uFinish == 1) {
    float band = fract((vUv.x + vUv.y) * 1.4 + shift.x * 2.6 + shift.y * 1.7);
    float lines = 0.7 + 0.3 * step(0.5, fract((vUv.x - vUv.y) * 110.0));
    col = spectrum(band) * lines * (0.035 + 0.17 * fres) * glance;
  } else if (uFinish == 2) {
    vec2 cell = vUv * vec2(70.0, 98.0);
    vec2 id = floor(cell);
    float on = step(0.35, hash(id));
    vec2 facet = (vec2(hash(id + 1.3), hash(id + 7.1)) - 0.5) * 0.8;
    float flash = smoothstep(0.24, 0.02, length(shift - facet));
    float fleck = smoothstep(0.3, 0.0, length(fract(cell) - 0.5));
    float twinkle = 0.75 + 0.25 * sin(uTime * 2.0 + hash(id + 3.1) * 6.28);
    col = mix(vec3(1.0), spectrum(hash(id + 5.7) + shift.x), 0.6) * fleck * on * (0.08 + flash) * twinkle * 0.85;
    col += spectrum(atan(shift.y, shift.x + 0.0001) / 6.28318 + vUv.y * 0.6) * (0.04 + 0.13 * fres) * glance;
  } else if (uFinish == 3) {
    col = vec3(0.02 + 0.03 * fres) * glance;
  } else if (uFinish == 4) {
    float scan = step(0.6, fract(vUv.y * 160.0)) * 0.03;
    float row = floor(vUv.y * 48.0);
    float glitch = step(0.94, hash(vec2(row, floor(uTime * 2.5)))) * uActive;
    col = vec3(1.0, 0.18, 0.36) * (scan + glitch * 0.22) + vec3(0.2, 0.9, 1.0) * glitch * 0.1 + vec3(1.0, 0.25, 0.4) * fres * 0.05;
  } else if (uFinish == 5) {
    float s1 = smoothstep(0.012, 0.0, abs(fract(vUv.x * 0.9 + vUv.y * 1.7 + uTime * 0.05) - 0.5));
    float s2 = smoothstep(0.01, 0.0, abs(fract(vUv.x * 1.6 - vUv.y * 0.6 - uTime * 0.04) - 0.5));
    col = vec3(0.55, 0.42, 1.0) * (0.035 + (s1 + s2) * 0.3 * (0.2 + 0.8 * fres) * glance);
    vec2 shard = vUv * vec2(40.0, 56.0);
    float spark = step(0.985, hash(floor(shard) + floor(uTime * 1.5))) * smoothstep(0.32, 0.0, length(fract(shard) - 0.5));
    col += vec3(0.75, 0.6, 1.0) * spark * 0.35;
  }
  gl_FragColor = vec4(col * m * uOpacity, 1.0);
}`;

/** The foil's uniforms, as three.js takes them. */
export interface FoilUniforms {
  [name: string]: { value: unknown };
  uFinish: { value: number };
  uPointer: { value: Vector2 };
  uTime: { value: number };
  uActive: { value: number };
  uOpacity: { value: number };
  uMask: { value: Texture | null };
}

/** The uniforms of `finish`'s foil over `mask` (textures.ts drawMask): fully shown unless told, the pointer off it. */
export function foilUniforms(finish: Finish, mask: Texture | null, { opacity = 1, active = 0 }: { opacity?: number; active?: number } = {}): FoilUniforms {
  return {
    uFinish: { value: FINISHES.indexOf(finish) },
    uPointer: { value: new Vector2(0.5, 0.5) },
    uTime: { value: 0 },
    uActive: { value: active },
    uOpacity: { value: opacity },
    uMask: { value: mask },
  };
}

/** Whether a finish's light changes with time: it keeps the inspector drawing while the pointer is on the card. */
export function foilAnimates(finish: Finish): boolean {
  return finish === 'prismatic' || finish === 'corrupt' || finish === 'rift';
}
