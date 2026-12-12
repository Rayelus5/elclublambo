import { afterEach, expect, test } from 'vitest';
import '../../src/styles/app.css';

// While my probe dies the HUD fades away (app.css, `.arena.dying`), and nothing in it may take a click (plan «pulir los
// detalles», 2026-12-12): its buttons asked for clicks of their own (`.arena-hud button`), so a click on a faded button
// did nothing instead of skipping the end. Every click lands on the field, which skips it.

afterEach(() => {
  document.body.innerHTML = '';
});

test('mientras muere la sonda, ni el HUD ni sus botones se pueden pulsar', () => {
  const arena = document.createElement('div');
  arena.className = 'arena dying';
  const canvas = document.createElement('canvas');
  const hud = document.createElement('div');
  hud.className = 'arena-hud';
  const button = document.createElement('button');
  hud.appendChild(button);
  const info = document.createElement('div');
  info.className = 'debug-info';
  arena.append(canvas, hud, info);
  document.body.appendChild(arena);
  expect(getComputedStyle(hud).pointerEvents).toBe('none');
  expect(getComputedStyle(button).pointerEvents).toBe('none');
  expect(getComputedStyle(info).pointerEvents).toBe('none');
  expect(getComputedStyle(canvas).pointerEvents).not.toBe('none');
  arena.className = 'arena';
  expect(getComputedStyle(button).pointerEvents).toBe('auto');
});
