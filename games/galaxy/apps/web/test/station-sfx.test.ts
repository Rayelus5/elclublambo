import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { setSettings } from '../src/audio/mixer';
import { playLightOn, playPowerUp } from '../src/station/sfx';
import { FakeAudioContext } from './fake-audio';

// The station's repair (lote 1.1, PR8): a power-up synth (a hum that rises, then a sweep as the room wipes in), and a
// note in the pentatonic for each light, higher as they go, always in tune with the level-up's chord. On the effects
// bus: silent when muted.
let ctx: FakeAudioContext;
beforeEach(() => {
  localStorage.clear();
  setSettings({ muted: false, sfx: 0.8 });
  vi.stubGlobal(
    'AudioContext',
    class extends FakeAudioContext {
      constructor() {
        super();
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        ctx = this;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

test('el arranque zumba y después barre, a la vez que la sala se enciende', () => {
  playPowerUp();
  const starts = ctx.started.map((s) => s.at);
  expect(starts.length).toBeGreaterThan(1);
  expect(Math.min(...starts)).toBeCloseTo(ctx.currentTime, 6);
  // The sweep comes with the band of light (1.45 s).
  expect(starts.some((at) => Math.abs(at - (ctx.currentTime + 1.45)) < 0.01)).toBe(true);
});

test('cada luz suena, y cuanto más tarde, más aguda', () => {
  playLightOn(0);
  expect(ctx.started.length).toBeGreaterThan(0);
  // The notes each light plays (the first value each oscillator is set to).
  const oscs: { frequency: { moves: { kind: string; value: number }[] } }[] = [];
  const make = ctx.createOscillator.bind(ctx);
  ctx.createOscillator = () => {
    const o = make();
    oscs.push(o);
    return o;
  };
  const notes = (light: number) => {
    oscs.length = 0;
    playLightOn(light);
    return Math.min(...oscs.map((o) => o.frequency.moves.find((m) => m.kind === 'set')!.value));
  };
  expect(notes(9)).toBeGreaterThan(notes(0));
});

test('silenciado, no suena nada', () => {
  playLightOn(0);
  const before = ctx.started.length;
  setSettings({ muted: true });
  playPowerUp();
  playLightOn(3);
  expect(ctx.started.length).toBe(before);
});
