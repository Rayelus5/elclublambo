import { Filter, GlProgram, UniformGroup } from 'pixi.js';

// The pixel mosaic that closes a probe's death (the owner's storyboard, 2026-12-12; probe-death.ts): the whole screen
// breaks into ever bigger squares on its way to the results. Pixi has no pixelate filter of its own (pixi-filters is not
// a dependency), so this is one fragment over the default filter vertex. WebGL only: the arena asks for WebGL, and
// without it the death fades to black instead (probe-death.ts gets no mosaic).

const vertex = `in vec2 aPosition;
out vec2 vTextureCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition(void)
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord(void)
{
    return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void)
{
    gl_Position = filterVertexPosition();
    vTextureCoord = filterTextureCoord();
}
`;

const fragment = `in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uInputClamp;
uniform float uBlock;

void main(void)
{
    // Every pixel takes the colour of the middle of its square, squares laid on the screen's own grid (the filter's
    // texture may start anywhere on it). A square that crosses the edge of what is filtered takes it from inside: past
    // it, a pooled texture bigger than the screen holds only blank pixels.
    vec2 px = vTextureCoord * uInputSize.xy + uOutputFrame.xy;
    vec2 snapped = (floor(px / uBlock) + 0.5) * uBlock - uOutputFrame.xy;
    finalColor = texture(uTexture, clamp(snapped * uInputSize.zw, uInputClamp.xy, uInputClamp.zw));
}
`;

export interface MosaicFilter {
  readonly filter: Filter;
  /** The squares' side in screen pixels (1: untouched). */
  block: number;
  destroy(): void;
}

/** A pixel mosaic filter whose square size the death sets each frame. */
export function createMosaicFilter(): MosaicFilter {
  const uniforms = new UniformGroup({ uBlock: { value: 1, type: 'f32' } });
  const filter = new Filter({ glProgram: GlProgram.from({ vertex, fragment, name: 'death-mosaic', preferredFragmentPrecision: 'highp' }), resources: { mosaicUniforms: uniforms } });
  return {
    filter,
    get block() {
      return uniforms.uniforms.uBlock as number;
    },
    set block(v: number) {
      uniforms.uniforms.uBlock = Math.max(1, v);
    },
    destroy() {
      filter.destroy();
    },
  };
}
