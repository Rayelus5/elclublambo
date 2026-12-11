// Visual version of the engine. test/golden/v1 freezes v1 (exported from the Python engine): any change to the
// braille or the traits a seed produces needs a new version, because what players see changes with it.
//
// 1.1.0 (2026-11-29, the owner's decision «a todas»): the «Polvo nebular» and «Fondo de microondas» backgrounds are
// drawn with gradient noise and, where the background outweighs the galaxy, a random stipple, so they no longer leave
// square blocks. It applies to every galaxy (owned ones too); traits, rarity and names do not change. Version 1.0.0 is
// still drawn on request (`engine: '1.0.0'`), so the golden references keep checking everything else dot by dot.
export const ENGINE_VERSION = '1.1.0';

/** The versions the engine can draw: the current one and 1.0.0 (the golden references). */
export type EngineVersion = '1.0.0' | '1.1.0';
