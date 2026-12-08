import { render } from '@testing-library/react';
import { expect, test } from 'vitest';
import { BossBar } from '../src/arena/hud/Overlays';
import { copy } from '../src/copy/es';

// Lote 1.1 (SIM 1.23.0): while a Núcleo chains two attacks (HudSnapshot.boss.combo) its bar wears a «¡Combo!» chip.

const boss = { name: 'La Madre Glaciar', title: 'Núcleo de la Estática', hp: 4000, maxHp: 9000, phase: 2 };

test('mientras encadena dos ataques, su barra lleva el chip del combo', () => {
  const { container } = render(<BossBar boss={{ ...boss, combo: true }} />);
  const chip = container.querySelector('.hud-boss .atk-combo');
  expect(chip).toHaveTextContent(copy.arena.combo);
  expect(chip).toHaveAttribute('role', 'status');
});

test('sin combo, la barra no lo lleva', () => {
  const { container } = render(<BossBar boss={{ ...boss, combo: false }} />);
  expect(container.querySelector('.atk-combo')).toBeNull();
});
