import { createSim, DEFAULT_CONTENT, hudSnapshot, type HudSnapshot } from '@galaxy/sim';
import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { Hud } from '../src/arena/hud/Hud';
import { copy } from '../src/copy/es';

// Beta 1.2 (SIM 1.24.0): in long runs the enemies drop fewer coins (content `lootDecay`). The HUD says how many fewer
// with a small coin pill, live from the simulation; before the first step it is not there.

const base = (): HudSnapshot => hudSnapshot(createSim({ seed: '5', content: DEFAULT_CONTENT, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }] }), 0);
const hudWith = (coins: number) => {
  const hud = base();
  return <Hud hud={{ ...hud, keep: { ...hud.keep, coins } }} content={DEFAULT_CONTENT} announce="" />;
};
const t = copy.arena.coinFade;

test('mientras sueltan todas las monedas no hay aviso', () => {
  render(hudWith(1));
  expect(screen.queryByRole('img', { name: t.label(1) })).toBeNull();
  expect(document.querySelector('.hud-res.coin-fade')).toBeNull();
});

test('con menos monedas dice cuántas menos, y cambia en vivo', () => {
  const { rerender } = render(hudWith(0.5));
  expect(screen.getByRole('img', { name: t.label(0.5) }).textContent).toBe(t.text(0.5));
  rerender(hudWith(0.1));
  expect(screen.getByRole('img', { name: t.label(0.1) }).textContent).toBe(t.text(0.1));
  expect(t.text(0.1)).toContain('90');
});
