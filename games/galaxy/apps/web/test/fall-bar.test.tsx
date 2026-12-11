import { render } from '@testing-library/react';
import { expect, test } from 'vitest';
import { FallBar } from '../src/arena/hud/Overlays';
import { copy } from '../src/copy/es';

// Lote 1.1: while a Núcleo falls its bar says «Núcleo purgado» and its light drains as the Núcleo fills with white; once
// it bursts the bar fades out (`gone`).

test('la barra de la caída dice «Núcleo purgado» y se vacía mientras el Núcleo se llena de luz', () => {
  const { container } = render(<FallBar fall={{ name: 'La Colmena Rota', title: 'Núcleo de la Estática', progress: 0.25 }} />);
  const bar = container.querySelector('.cine-fall')!;
  expect(bar).toHaveTextContent(copy.arena.fall.title);
  expect(bar).toHaveTextContent('La Colmena Rota');
  expect(bar).not.toHaveClass('is-gone');
  expect(container.querySelector<HTMLElement>('.cine-fall-bar')!.style.getPropertyValue('--p')).toBe('75%');
});

test('al estallar se funde, vacía', () => {
  const { container } = render(<FallBar fall={{ name: 'La Colmena Rota', title: '', progress: 1 }} gone />);
  expect(container.querySelector('.cine-fall')).toHaveClass('is-gone');
  expect(container.querySelector<HTMLElement>('.cine-fall-bar')!.style.getPropertyValue('--p')).toBe('0%');
});
