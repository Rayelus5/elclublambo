import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { copy } from '../src/copy/es';
import { PerkinsCard } from '../src/perkins/PerkinsCard';
import { richPlain } from '../src/perkins/RichText';
import { parseRich } from '../src/perkins/rich';
import { setPrefs } from '../src/settings/prefs';
import { Icon } from '../src/ui/Icon';
import { resourceIcon } from '../src/ui/resources';

// PERKINS's card (tutorial v2): his portrait, his name, the chapter's name (never a counter), and a text that types
// itself out. A press on the text or on «Siguiente» finishes it; the next press moves on. With reduced motion it is
// all there at once. A screen reader hears the whole text once, never letter by letter.
const TEXT = 'Te he dejado {res:components:30} para la [[Antena|solar]]';
const PLAIN = 'Te he dejado 30 componentes para la Antena';

beforeEach(() => {
  vi.useFakeTimers();
  setPrefs({ motion: 'full' });
});
afterEach(() => {
  vi.useRealTimers();
  setPrefs({ motion: 'system' });
});

const typed = (el: HTMLElement) => el.querySelector('.pk-typed')!.textContent;
/** Lets time pass a little at a time: each letter is scheduled after React draws the one before. */
const run = (ms: number) => {
  for (let t = 0; t < ms; t += 10) act(() => vi.advanceTimersByTime(10));
};

test('el texto se escribe solo y el lector de pantalla lo oye entero desde el principio', () => {
  const { container } = render(<PerkinsCard text={TEXT} chapter="La estación" next={{ label: copy.tour.next, onClick: () => {} }} />);
  expect(richPlain(parseRich(TEXT))).toBe(PLAIN);
  expect(screen.getByText(PLAIN)).toHaveClass('sr-only');
  expect(screen.getByText('PERKINS')).toBeInTheDocument();
  expect(screen.getByText('La estación')).toBeInTheDocument();
  expect(typed(container)).toBe('');
  run(200);
  const midway = typed(container)!;
  expect(midway.length).toBeGreaterThan(0);
  expect(midway.length).toBeLessThan(PLAIN.length);
  run(5000);
  expect(typed(container)).toBe(PLAIN);
  // The chip carries its resource's icon (the same as the rest of the game's) and its tone.
  const chip = container.querySelector('.pk-res.k-components')!;
  expect(chip.textContent).toBe('30 componentes');
  const { container: nut } = render(<Icon name={resourceIcon('components')} />);
  expect(chip.querySelector('svg')!.innerHTML).toBe(nut.querySelector('svg')!.innerHTML);
  expect(container.querySelector('.pk-kw.solar')?.textContent).toBe('Antena');
});

test('Siguiente termina primero lo que se está escribiendo y después avanza', () => {
  const onNext = vi.fn();
  const { container } = render(<PerkinsCard text={TEXT} next={{ label: copy.tour.next, onClick: onNext }} />);
  run(100);
  fireEvent.click(screen.getByRole('button', { name: copy.tour.next }));
  expect(onNext).not.toHaveBeenCalled();
  expect(typed(container)).toBe(PLAIN);
  fireEvent.click(screen.getByRole('button', { name: copy.tour.next }));
  expect(onNext).toHaveBeenCalledOnce();
});

test('pulsar el texto también lo termina', () => {
  const { container } = render(<PerkinsCard text={TEXT} />);
  run(50);
  fireEvent.click(container.querySelector('.pk-text')!);
  expect(typed(container)).toBe(PLAIN);
});

test('con movimiento reducido el texto está entero y Siguiente avanza a la primera', () => {
  setPrefs({ motion: 'reduced' });
  const onNext = vi.fn();
  const { container } = render(<PerkinsCard text={TEXT} next={{ label: copy.tour.next, onClick: onNext }} />);
  expect(typed(container)).toBe(PLAIN);
  fireEvent.click(screen.getByRole('button', { name: copy.tour.next }));
  expect(onNext).toHaveBeenCalledOnce();
});

test('un texto nuevo vuelve a escribirse desde el principio', () => {
  const { container, rerender } = render(<PerkinsCard text="Hola" />);
  run(5000);
  expect(typed(container)).toBe('Hola');
  rerender(<PerkinsCard text="Adiós, piloto" />);
  expect(typed(container)).toBe('');
  run(5000);
  expect(typed(container)).toBe('Adiós, piloto');
});
