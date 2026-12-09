import { act, render, screen } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Comms } from '../src/arena/hud/Comms';
import { ALERT_MS, CUT_MS, createComms, OUT_MS, radioLine } from '../src/arena/notices';
import { copy } from '../src/copy/es';
import { parseRich } from '../src/perkins/rich';
import { richPlain } from '../src/perkins/RichText';
import { setPrefs } from '../src/settings/prefs';

// PERKINS's channel on screen (lote 1.1, the owner's demo «perkins»): his face, the channel's tag, his rich text with
// keywords and loot chips, a bar for the time left, «Sigue» on a radio picked up again and the dots of what waits. The
// radio types itself out (whole at once with reduced motion) and is read once by the screen reader; the alerts are not
// (the HUD's live region reads them).

const t = copy.arena.comms;
const plain = (rich: string) => richPlain(parseRich(rich));
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));
/** The clock forward one channel tick at a time, each in its own act (React draws after each, as in a run). */
const ticks = (ms: number) => {
  for (let left = ms; left > 0; left -= 33) tick(Math.min(33, left));
};
const card = () => document.querySelector<HTMLElement>('.rn-card');
const typed = () => card()?.querySelector('.rn-typed')?.textContent ?? null;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  setPrefs({ motion: 'system' });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function show(opts: { hidden?: boolean; alertsOff?: boolean } = {}) {
  const comms = createComms();
  const host = document.createElement('div');
  host.className = 'arena';
  document.body.append(host);
  let renders = 0;
  const tree = (o: { hidden?: boolean; alertsOff?: boolean }) => (
    <Profiler id="comms" onRender={() => renders++}>
      <Comms comms={comms} hidden={o.hidden ?? false} alertsOff={o.alertsOff ?? false} />
    </Profiler>
  );
  const view = render(tree(opts), { container: host });
  return { comms, view, host, renders: () => renders, rerender: (o: { hidden?: boolean; alertsOff?: boolean }) => view.rerender(tree(o)) };
}

test('una alerta: su cara, su etiqueta, su texto rico y su barra de tiempo, oculta al lector de pantalla', () => {
  const { comms } = show();
  act(() => comms.push([{ kind: 'danger', text: copy.arena.notices.boss('La Madre Glaciar') }]));
  tick(40);
  const c = card()!;
  expect(c).toHaveClass('t-danger', 'rn-in', 'rn-glitch');
  expect(c).toHaveAttribute('aria-hidden', 'true');
  expect(c.querySelector('.rn-who')).toHaveTextContent(copy.perkins.name);
  expect(c.querySelector('.rn-tag')).toHaveTextContent(t.tags.danger);
  expect(c.querySelector('.pk-face')).not.toBeNull();
  // The name is a keyword in its tone; the alert is whole at once.
  expect(c.querySelector('.rn-typed .pk-kw.nova')).toHaveTextContent('La Madre Glaciar');
  expect(typed()).toBe(plain(copy.arena.notices.boss('La Madre Glaciar')));
  // Its bar thins in CSS (app.css `rn-time`): from what is left of it, over the time it has left.
  const bar = c.querySelector<HTMLElement>('.rn-time i')!;
  expect(Number(bar.style.getPropertyValue('--rn-left'))).toBeGreaterThan(0.97);
  const ms = Number.parseFloat(bar.style.getPropertyValue('--rn-ms'));
  expect(ms).toBeGreaterThan(ALERT_MS - 100);
  expect(ms).toBeLessThanOrEqual(ALERT_MS);
  tick(ALERT_MS);
  expect(card()).toHaveClass('rn-out');
  tick(OUT_MS + 50);
  expect(card()).toBeNull();
});

test('la radio se escribe sola con su cara hablando y el lector de pantalla oye la línea entera una vez', () => {
  const { comms } = show();
  const line = radioLine('PERKINS: Una [[nave abandonada|solar]]. Quédate dentro unos segundos y desmonto lo que lleve', 'event:wreck');
  act(() => comms.push([line]));
  tick(40);
  const status = screen.getByRole('status', { name: copy.perkins.name });
  expect(status).toHaveClass('t-radio');
  expect(status.querySelector('.rn-tag')).toHaveTextContent(t.tags.radio);
  expect(status.querySelector('.sr-only')).toHaveTextContent(plain(line.text));
  // Typing: a part of the line and its caret.
  expect(typed()!.length).toBeLessThan(plain(line.text).length);
  expect(status.querySelector('.rn-caret')).not.toBeNull();
  tick(3000);
  expect(typed()).toBe(plain(line.text));
  expect(status.querySelector('.rn-caret')).toBeNull();
});

// Beta 1.2: the channel ticks 30 times a second, but React only draws the card again when something on it changes: an
// alert's face once, a radio line while its text grows. Its time bar is a CSS animation.
test('una alerta no se vuelve a pintar a cada paso del reloj, y la radio solo mientras crece el texto', () => {
  const { comms, renders } = show();
  act(() => comms.push([{ kind: 'info', text: copy.arena.notices.beacon }]));
  tick(40);
  const shown = renders();
  ticks(ALERT_MS - 300);
  // His face turns from talking to listening: one draw (React may look once more after a change before it sees that
  // nothing else did), never one per tick.
  expect(renders() - shown).toBeLessThanOrEqual(4);
  tick(300 + OUT_MS + 80);
  expect(card()).toBeNull();
  act(() => comms.push([radioLine('PERKINS: Una línea que se escribe sola, letra a letra')]));
  tick(40);
  const typing = renders();
  ticks(1500);
  expect(renders() - typing).toBeGreaterThan(10);
  expect(card()!.querySelector('.rn-caret')).toBeNull();
  const done = renders();
  ticks(2000);
  expect(renders()).toBe(done);
});

test('la barra de tiempo sigue donde se quedó: una radio que vuelve tras una alerta no empieza llena', () => {
  const { comms } = show();
  act(() => comms.push([radioLine('PERKINS: Una línea larga que se está escribiendo poco a poco, letra a letra')]));
  tick(2000);
  act(() => comms.push([{ kind: 'danger', text: copy.arena.notices.boss('El Yunque') }]));
  tick(CUT_MS + ALERT_MS + OUT_MS + 120);
  expect(card()).toHaveClass('t-radio');
  const bar = card()!.querySelector<HTMLElement>('.rn-time i')!;
  expect(Number(bar.style.getPropertyValue('--rn-left'))).toBeLessThan(0.8);
  expect(Number.parseFloat(bar.style.getPropertyValue('--rn-ms'))).toBeGreaterThan(0);
});

test('con movimiento reducido entra fundida y el texto sale entero de golpe', () => {
  setPrefs({ motion: 'reduced' });
  const { comms } = show();
  const line = radioLine('PERKINS: Capa 2. Aquí la [[Estática|nova]] muerde más fuerte');
  act(() => comms.push([line]));
  tick(40);
  expect(card()).toHaveClass('rn-fade');
  expect(card()).not.toHaveClass('rn-in');
  expect(typed()).toBe(plain(line.text));
});

test('una alerta corta la radio y la radio vuelve con «Sigue»; los puntos dicen lo que espera', () => {
  const { comms } = show();
  act(() => comms.push([radioLine('PERKINS: Una línea larga que se está escribiendo poco a poco, letra a letra')]));
  tick(600);
  act(() => comms.push([{ kind: 'danger', text: copy.arena.notices.boss('El Yunque') }]));
  tick(40);
  expect(card()).toHaveClass('t-radio', 'rn-cut');
  tick(CUT_MS + 40);
  expect(card()).toHaveClass('t-danger');
  // What waits: the cut radio, an outline dot.
  expect(card()!.querySelector('.rn-q')).toHaveTextContent(t.queued);
  expect(card()!.querySelectorAll('.rn-q i.t-radio.rn-held')).toHaveLength(1);
  tick(ALERT_MS + OUT_MS + 80);
  expect(card()).toHaveClass('t-radio');
  expect(card()!.querySelector('.rn-again')).toHaveTextContent(t.again);
  // A radio picked up again does not glitch in.
  expect(card()).not.toHaveClass('rn-glitch');
});

test('el botín: fichas de cada recurso con su cantidad, que se juntan y cuentan hacia arriba', () => {
  const { comms } = show();
  const n = copy.arena.notices.loot;
  act(() => comms.push([{ kind: 'loot', text: n.wreck.title, tail: n.wreck.tail, loot: { coins: 120, dust: 18 } }]));
  tick(40);
  expect(card()).toHaveClass('t-loot');
  expect(card()!.querySelector('.rn-tag')).toHaveTextContent(t.tags.loot);
  const chips = () => [...card()!.querySelectorAll('.rn-chip')].map((c) => c.textContent);
  expect(chips()).toEqual([t.chip('coins', 120), t.chip('dust', 18)]);
  act(() => comms.push([{ kind: 'loot', text: n.capsule.title, tail: n.capsule.tail, loot: { coins: 40, components: 1 } }]));
  tick(40);
  expect(typed()).toBe(plain(copy.arena.notices.joined([n.wreck.title, n.capsule.tail])));
  // Counting up to what joined.
  const coins = () => Number(card()!.querySelector('.rn-chip.k-coins')!.textContent!.replace(/\D/g, ''));
  expect(coins()).toBeGreaterThanOrEqual(120);
  expect(coins()).toBeLessThan(160);
  tick(800);
  expect(chips()).toEqual([t.chip('coins', 160), t.chip('dust', 18), t.chip('components', 1)]);
});

test('oculto, el canal no se ve y su reloj no corre', () => {
  const { comms, rerender } = show();
  act(() => comms.push([{ kind: 'info', text: copy.arena.notices.beacon }]));
  tick(40);
  rerender({ hidden: true });
  expect(document.querySelector('.rn-wrap')).toHaveClass('rn-hide');
  tick(ALERT_MS * 3);
  expect(card()).toHaveClass('t-info');
  expect(card()).not.toHaveClass('rn-out');
  rerender({ hidden: false });
  expect(document.querySelector('.rn-wrap')).not.toHaveClass('rn-hide');
  tick(ALERT_MS + OUT_MS + 80);
  expect(card()).toBeNull();
});

test('con los avisos apagados solo sale la radio', () => {
  const { comms } = show({ alertsOff: true });
  act(() => comms.push([{ kind: 'danger', text: copy.arena.notices.boss('El Yunque') }, radioLine('PERKINS: Hola')]));
  tick(40);
  expect(card()).toHaveClass('t-radio');
  tick(8000);
  expect(card()).toBeNull();
});

test('dice dónde acaba la tarjeta, para que lo de debajo se aparte', () => {
  const { comms, host } = show();
  const wrap = () => document.querySelector('.rn-wrap')!;
  expect(host.style.getPropertyValue('--rn-bottom')).toBe('0px');
  expect(wrap()).not.toHaveClass('rn-on');
  act(() => comms.push([{ kind: 'info', text: copy.arena.notices.beacon }]));
  tick(40);
  // While it shows, the HUD's top band counts it (the world cards at the top edge make room).
  expect(wrap()).toHaveClass('rn-on');
  // jsdom lays nothing out: the card is there, so the value is its (zero) height plus where it sits.
  expect(host.style.getPropertyValue('--rn-bottom')).toMatch(/^\d+px$/);
  // On its way out it already gives the room back.
  tick(ALERT_MS);
  expect(card()).toHaveClass('rn-out');
  expect(wrap()).not.toHaveClass('rn-on');
  tick(OUT_MS + 80);
  expect(host.style.getPropertyValue('--rn-bottom')).toBe('0px');
});

// Beta 1.2: where the card ends moves without the card changing (the Núcleo's bar coming or going moves it down or
// up): its box is watched, and what sits under it follows at once. The watch ends with the channel.
test('si la barra del Núcleo se va, lo de debajo sube con la tarjeta sin esperar a otra', () => {
  const watchers: { cb: () => void; observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      constructor(readonly cb: () => void) {
        watchers.push(this);
      }
    },
  );
  const { comms, host, view } = show();
  act(() => comms.push([{ kind: 'info', text: copy.arena.notices.beacon }]));
  tick(40);
  const wrap = document.querySelector<HTMLElement>('.rn-wrap')!;
  // Its border box: the bar going changes its padding over the card, not its content.
  const watch = watchers.find((w) => w.observe.mock.calls.some(([el, o]) => el === wrap && (o as ResizeObserverOptions | undefined)?.box === 'border-box'))!;
  expect(watch).toBeDefined();
  // jsdom lays nothing out: the wrapper's box (from the top of the arena to the card's foot) is set by hand.
  let foot = 270;
  Object.defineProperty(wrap, 'offsetHeight', { configurable: true, get: () => foot });
  act(() => watch.cb());
  expect(host.style.getPropertyValue('--rn-bottom')).toBe('270px');
  foot = 200;
  act(() => watch.cb());
  expect(host.style.getPropertyValue('--rn-bottom')).toBe('200px');
  view.unmount();
  expect(watch.disconnect).toHaveBeenCalled();
  expect(host.style.getPropertyValue('--rn-bottom')).toBe('');
});
