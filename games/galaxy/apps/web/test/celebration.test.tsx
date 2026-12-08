import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { Celebration } from '../src/ui/Celebration';

// A moment of triumph (ui/Celebration): its banner says what happened; its flash and sparks start in the middle, or
// where the thing happened (the station's room that was repaired, lote 1.1 PR8). Reduced motion: the banner alone.

test('el cartel dice lo que ha pasado, con su destello en el centro', () => {
  const { container } = render(<Celebration title="¡Antena reparada!" subtitle="Ya capta señales de galaxia" reduced={false} />);
  expect(screen.getByRole('status')).toHaveTextContent('¡Antena reparada!Ya capta señales de galaxia');
  expect(container.querySelector('.celebrate-flash')).not.toBeNull();
  expect(container.querySelector<HTMLElement>('.celebrate')!.style.getPropertyValue('--celebrate-x')).toBe('');
});

test('su destello y sus chispas pueden salir de donde ocurrió', () => {
  const { container } = render(<Celebration title="¡Antena reparada!" subtitle="" reduced={false} at={{ x: 412, y: 530 }} />);
  const root = container.querySelector<HTMLElement>('.celebrate')!;
  expect(root.style.getPropertyValue('--celebrate-x')).toBe('412px');
  expect(root.style.getPropertyValue('--celebrate-y')).toBe('530px');
});

test('con movimiento reducido, solo el cartel: ni destello ni chispas', () => {
  const { container } = render(<Celebration title="¡Antena reparada!" subtitle="Ya capta señales de galaxia" reduced at={{ x: 10, y: 10 }} />);
  expect(screen.getByRole('status')).toHaveTextContent('¡Antena reparada!');
  expect(container.querySelector('.celebrate-flash')).toBeNull();
  expect(container.querySelector('.celebrate-sparks')).toBeNull();
});
