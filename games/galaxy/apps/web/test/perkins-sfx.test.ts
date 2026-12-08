import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { setSettings } from '../src/audio/mixer';
import { playPerkins, type PerkinsSound } from '../src/perkins/perkins-sfx';
import { FakeAudioContext } from './fake-audio';

// PERKINS's sounds (tutorial v2): soft, short and a little echoed, on the effects bus. The typing tick is faint and
// rate-limited; the interface's own sounds switch (Ajustes) silences his voice; the mute for all silences everything.
let ctx: FakeAudioContext;
beforeEach(() => {
  localStorage.clear();
  setSettings({ muted: false, sfx: 0.8, ui: true });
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

const count = (kind: PerkinsSound) => {
  playPerkins('appear');
  const before = ctx.started.length;
  ctx.currentTime += 1;
  playPerkins(kind);
  return ctx.started.length - before;
};

test('cada sonido suena', () => {
  for (const kind of ['appear', 'tick', 'pop', 'next', 'chapter', 'finish', 'radio', 'alert', 'cut', 'fly', 'collect', 'rush'] as const) expect(count(kind), kind).toBeGreaterThan(0);
});

// Lote 1.1: his channel in a run blips for an alert and crackles when an alert cuts his radio; both are his voice.
test('el aviso y el corte de la radio son su voz: callan sin los sonidos de la interfaz y no se amontonan', () => {
  playPerkins('appear');
  const before = ctx.started.length;
  ctx.currentTime += 1;
  playPerkins('alert');
  const once = ctx.started.length - before;
  expect(once).toBeGreaterThan(0);
  playPerkins('alert');
  expect(ctx.started.length - before).toBe(once);
  setSettings({ ui: false });
  ctx.currentTime += 1;
  playPerkins('alert');
  playPerkins('cut');
  expect(ctx.started.length - before).toBe(once);
});

test('el tic de la escritura no se amontona', () => {
  playPerkins('appear');
  const before = ctx.started.length;
  playPerkins('tick');
  playPerkins('tick');
  playPerkins('tick');
  expect(ctx.started.length - before).toBe(1);
  ctx.currentTime += 0.2;
  playPerkins('tick');
  expect(ctx.started.length - before).toBe(2);
});

test('sin los sonidos de la interfaz calla su voz, pero celebra los capítulos', () => {
  playPerkins('appear');
  setSettings({ ui: false });
  const before = ctx.started.length;
  ctx.currentTime += 1;
  playPerkins('appear');
  playPerkins('tick');
  playPerkins('next');
  expect(ctx.started.length).toBe(before);
  playPerkins('chapter');
  expect(ctx.started.length).toBeGreaterThan(before);
});

test('con todo silenciado no suena nada', () => {
  playPerkins('appear');
  setSettings({ muted: true });
  const before = ctx.started.length;
  ctx.currentTime += 1;
  for (const kind of ['appear', 'tick', 'chapter', 'finish', 'rush'] as const) playPerkins(kind);
  expect(ctx.started.length).toBe(before);
});
