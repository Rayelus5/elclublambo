import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { useLoopsOn } from '../src/ui/in-view';

// The screens' CSS loops (beta 1.2, M2): a room's strip, a glow, a probe hovering on its pad keep repainting while
// nobody sees them. They play only while their element is on screen and the page is visible; where there is no
// IntersectionObserver they always play (an old engine never freezes them).

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Probe() {
  const ref = useRef<HTMLDivElement>(null);
  const on = useLoopsOn(ref);
  return <div ref={ref} data-testid="loops" data-on={on} />;
}

const loops = () => screen.getByTestId('loops').getAttribute('data-on');

test('se paran fuera de la pantalla y con la página oculta, y vuelven', () => {
  let seen: (list: { isIntersecting: boolean }[]) => void = () => {};
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: (list: { isIntersecting: boolean }[]) => void) {
        seen = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
  render(<Probe />);
  expect(loops()).toBe('true');
  act(() => seen([{ isIntersecting: false }]));
  expect(loops()).toBe('false');
  act(() => seen([{ isIntersecting: true }]));
  expect(loops()).toBe('true');
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(loops()).toBe('false');
  hidden.mockReturnValue(false);
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(loops()).toBe('true');
});

test('sin IntersectionObserver siguen moviéndose', () => {
  vi.stubGlobal('IntersectionObserver', undefined);
  render(<Probe />);
  expect(loops()).toBe('true');
});
