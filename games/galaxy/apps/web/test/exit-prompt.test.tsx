import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { ExitPrompt } from '../src/pwa/ExitPrompt';
import { Entrar } from '../src/routes/Entrar';
import { mockApi, renderAt } from './render';

// Esc to leave inside the Windows app (plan «Salir del juego con Esc en la app de Windows», 2026-12-13): on the title
// and sign-in screens Esc asks «¿Salir del juego?», and «Salir» closes the app. Only apps that can close (1.0.3+).

type Bridge = { version: string; fullscreen: () => Promise<boolean>; setFullscreen: () => Promise<boolean>; guard: () => void; quit?: ReturnType<typeof vi.fn> };

function fakeApp(quit: Bridge['quit'] | null = vi.fn(async () => undefined)): Bridge {
  const app: Bridge = { version: '1.0.3', fullscreen: async () => true, setFullscreen: async () => true, guard: () => {} };
  if (quit) app.quit = quit;
  (window as unknown as { galaxyDesktop?: unknown }).galaxyDesktop = app;
  return app;
}

const escape = (repeat = false) => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', code: 'Escape', repeat });
const prompt = () => screen.queryByRole('alertdialog', { name: '¿Salir del juego?' });

afterEach(() => {
  delete (window as unknown as { galaxyDesktop?: unknown }).galaxyDesktop;
  vi.unstubAllGlobals();
});

test('con la app 1.0.3, Esc pregunta si quieres salir', () => {
  fakeApp();
  render(<ExitPrompt />);
  escape();
  expect(prompt()).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Seguir jugando' })).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Salir' })).toBeInTheDocument();
});

test('«Salir» cierra la app', async () => {
  const app = fakeApp();
  render(<ExitPrompt />);
  escape();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Salir' }));
  expect(app.quit).toHaveBeenCalledTimes(1);
});

test('«Seguir jugando» y Esc cierran la pregunta sin salir', async () => {
  const app = fakeApp();
  render(<ExitPrompt />);
  escape();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Seguir jugando' }));
  expect(prompt()).toBeNull();
  escape();
  expect(prompt()).toBeInTheDocument();
  escape();
  expect(prompt()).toBeNull();
  expect(app.quit).not.toHaveBeenCalled();
});

test('mantener Esc pulsado abre una sola pregunta y no la cierra', () => {
  fakeApp();
  render(<ExitPrompt />);
  fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape' });
  // The repeats reach whatever has the focus: «Seguir jugando», inside the question.
  expect(screen.getByRole('button', { name: 'Seguir jugando' })).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: 'Escape', code: 'Escape', repeat: true });
  fireEvent.keyDown(document.activeElement!, { key: 'Escape', code: 'Escape', repeat: true });
  expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
  // Let go and press again: that one closes it.
  escape();
  expect(prompt()).toBeNull();
});

test.each([
  ['una ventana', <div role="dialog" aria-label="Noticias" />],
  ['un menú', <div role="menu" aria-label="Cuenta" />],
  ['una lista desplegada', <div role="listbox" aria-label="Sector" />],
  ['un consejo del tutorial', <div className="tour-card" role="dialog" aria-label="Consejo" />],
  ['un paso del tutorial que pide pulsar algo', <div className="tour-card" role="region" aria-label="Pulsa el Escáner" />],
  ['la pantalla de carga de la app', <div data-galaxy-scene="" />],
])('con %s encima, Esc no pregunta', (_name, above) => {
  fakeApp();
  render(
    <>
      <ExitPrompt />
      {above}
    </>,
  );
  fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape' });
  expect(prompt()).toBeNull();
});

test('sin la app o con una app sin quit, Esc no hace nada', () => {
  const view = render(<ExitPrompt />);
  escape();
  expect(prompt()).toBeNull();
  view.unmount();
  fakeApp(null);
  render(<ExitPrompt />);
  escape();
  expect(prompt()).toBeNull();
});

test('si la app no puede cerrarse, el juego sigue', async () => {
  const rejected = vi.fn();
  window.addEventListener('unhandledrejection', rejected);
  fakeApp(vi.fn(async () => Promise.reject(new Error('not allowed'))));
  render(<ExitPrompt />);
  escape();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Salir' }));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  expect(prompt()).toBeNull();
  expect(rejected).not.toHaveBeenCalled();
  window.removeEventListener('unhandledrejection', rejected);
});

test('en la pantalla de entrar, con el foco en el usuario, Esc pregunta', () => {
  mockApi({});
  fakeApp();
  renderAt('/entrar', { '/entrar': <Entrar /> });
  screen.getByLabelText('Usuario').focus();
  fireEvent.keyDown(screen.getByLabelText('Usuario'), { key: 'Escape', code: 'Escape' });
  expect(prompt()).toBeInTheDocument();
});
