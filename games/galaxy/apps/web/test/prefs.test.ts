import { afterEach, expect, test, vi } from 'vitest';
import { applyPrefs, DEFAULT_PREFS, getPrefs, hudFactor, hudLimit, prefersReduced, readStoredPrefs, resetPrefs, setPrefs } from '../src/settings/prefs';

// The game's own preferences (plan «escáner pro», part A): the pro scanner, motion and colour vision, kept in this
// browser under one versioned key, applied to <html> at once, and never trusted blindly from storage.

function stubMotion(reduce: boolean) {
  const listeners = new Set<() => void>();
  const media = {
    matches: reduce,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  vi.stubGlobal('matchMedia', () => media);
  return {
    set(on: boolean) {
      media.matches = on;
      listeners.forEach((fn) => fn());
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetPrefs();
  localStorage.clear();
  delete document.documentElement.dataset['motion'];
  delete document.documentElement.dataset['cvd'];
});

test('sin nada guardado: escáner pro, movimiento del sistema y visión normal', () => {
  expect(getPrefs()).toEqual({ scannerPro: true, motion: 'system', colorVision: 'none', notesRead: null, musicStyle: 'ambient', probeGlow: false, runNotices: true, hudScale: 100, chatNotify: { global: false, clan: true, room: true, mentions: true } });
  expect(DEFAULT_PREFS.scannerPro).toBe(true);
});

test('se guardan con versión en galaxy.prefs y se leen al volver', () => {
  setPrefs({ scannerPro: false, motion: 'reduced' });
  expect(getPrefs()).toMatchObject({ scannerPro: false, motion: 'reduced' });
  const stored = JSON.parse(localStorage.getItem('galaxy.prefs')!);
  expect(stored.version).toBe(1);
  expect(readStoredPrefs()).toEqual({ scannerPro: false, motion: 'reduced', colorVision: 'none', notesRead: null, musicStyle: 'ambient', probeGlow: false, runNotices: true, hudScale: 100, chatNotify: { global: false, clan: true, room: true, mentions: true } });
});

test('lo guardado que no vale se cambia por el valor de siempre', () => {
  localStorage.setItem('galaxy.prefs', JSON.stringify({ state: { scannerPro: 'sí', motion: 'rapido', colorVision: 'deutan', notesRead: 'beta' }, version: 1 }));
  expect(readStoredPrefs()).toEqual({ scannerPro: true, motion: 'system', colorVision: 'deutan', notesRead: null, musicStyle: 'ambient', probeGlow: false, runNotices: true, hudScale: 100, chatNotify: { global: false, clan: true, room: true, mentions: true } });
  localStorage.setItem('galaxy.prefs', JSON.stringify({ state: { notesRead: '1.4' }, version: 1 }));
  expect(readStoredPrefs().notesRead).toBe('1.4');
  // The marker kept before the beta's notes became one 1.0 (2026-12-05): only the last of them counts, as the 1.0.
  localStorage.setItem('galaxy.prefs', JSON.stringify({ state: { notesSeen: '1.68' }, version: 1 }));
  expect(readStoredPrefs().notesRead).toBe('1.0');
  localStorage.setItem('galaxy.prefs', JSON.stringify({ state: { notesSeen: '1.40' }, version: 1 }));
  expect(readStoredPrefs().notesRead).toBeNull();
  localStorage.setItem('galaxy.prefs', JSON.stringify({ state: { notesSeen: '1.68', notesRead: '1.2' }, version: 1 }));
  expect(readStoredPrefs().notesRead).toBe('1.2');
  localStorage.setItem('galaxy.prefs', '{roto');
  expect(readStoredPrefs()).toEqual(DEFAULT_PREFS);
});

test('el movimiento reducido sigue al ajuste y, en «Sistema», al sistema', () => {
  const os = stubMotion(false);
  expect(prefersReduced()).toBe(false);
  os.set(true);
  expect(prefersReduced()).toBe(true);
  setPrefs({ motion: 'full' });
  expect(prefersReduced()).toBe(false);
  setPrefs({ motion: 'reduced' });
  os.set(false);
  expect(prefersReduced()).toBe(true);
});

test('applyPrefs marca <html> y lo mantiene al día con el ajuste y con el sistema', () => {
  const os = stubMotion(false);
  const stop = applyPrefs();
  const html = document.documentElement;
  expect(html.dataset['motion']).toBe('full');
  expect(html.dataset['cvd']).toBe('none');
  os.set(true);
  expect(html.dataset['motion']).toBe('reduced');
  setPrefs({ motion: 'full', colorVision: 'tritan' });
  expect(html.dataset['motion']).toBe('full');
  expect(html.dataset['cvd']).toBe('tritan');
  stop();
  setPrefs({ motion: 'reduced' });
  expect(html.dataset['motion']).toBe('full');
});

test('sin localStorage (ventana privada) funciona en memoria', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('denied');
    },
    setItem: () => {
      throw new Error('denied');
    },
    removeItem: () => {
      throw new Error('denied');
    },
  });
  expect(() => setPrefs({ motion: 'reduced' })).not.toThrow();
  expect(getPrefs().motion).toBe('reduced');
});

test('el estilo de música: Ambiente espacial por defecto; uno que no existe vuelve a él', () => {
  expect(getPrefs().musicStyle).toBe('ambient');
  setPrefs({ musicStyle: 'own' });
  expect(readStoredPrefs().musicStyle).toBe('own');
  // Lote 1.1: the OST is kept too (it plays once its files are there).
  setPrefs({ musicStyle: 'ost' });
  expect(readStoredPrefs().musicStyle).toBe('ost');
  localStorage.setItem('galaxy.prefs', JSON.stringify({ state: { musicStyle: 'reguetón' }, version: 1 }));
  expect(readStoredPrefs().musicStyle).toBe('ambient');
});

// The run's HUD scale (the owner, 2026-12-13): a percent from 75 to 150 in steps of 5, 100 by default, and <html>'s
// --hud-k for the CSS.
test('la escala del HUD: 100 por defecto, acotada entre 75 y 150 y de 5 en 5', () => {
  expect(getPrefs().hudScale).toBe(100);
  localStorage.setItem('galaxy.prefs', JSON.stringify({ state: { hudScale: 40 }, version: 1 }));
  expect(readStoredPrefs().hudScale).toBe(75);
  localStorage.setItem('galaxy.prefs', JSON.stringify({ state: { hudScale: 300 }, version: 1 }));
  expect(readStoredPrefs().hudScale).toBe(150);
  localStorage.setItem('galaxy.prefs', JSON.stringify({ state: { hudScale: 117 }, version: 1 }));
  expect(readStoredPrefs().hudScale).toBe(115);
  localStorage.setItem('galaxy.prefs', JSON.stringify({ state: { hudScale: 'grande' }, version: 1 }));
  expect(readStoredPrefs().hudScale).toBe(100);
});

test('applyPrefs pone la escala del HUD en <html> y la sigue', () => {
  stubMotion(false);
  vi.stubGlobal('innerWidth', 1920);
  vi.stubGlobal('innerHeight', 1080);
  const stop = applyPrefs();
  const html = document.documentElement;
  expect(html.style.getPropertyValue('--hud-k')).toBe('1');
  setPrefs({ hudScale: 120 });
  expect(html.style.getPropertyValue('--hud-k')).toBe('1.2');
  setPrefs({ hudScale: 75 });
  expect(html.style.getPropertyValue('--hud-k')).toBe('0.75');
  stop();
  html.style.removeProperty('--hud-k');
});

// Where the HUD's top row at its fullest would not fit whole (about 1380 px at 100 %), or the HUD would be left with
// less height than the game's smallest screen (720 px), a bigger scale stops at the biggest step of 5 that fits; a
// smaller one is always what the player chose.
test('la escala del HUD se queda en lo que cabe en la pantalla, de ancho y de alto, de 5 en 5', () => {
  expect(hudFactor(75, 1280, 720)).toBe(0.75);
  expect(hudFactor(100, 1280, 720)).toBe(1);
  expect(hudFactor(150, 1280, 720)).toBe(1);
  expect(hudFactor(150, 1600, 900)).toBe(1.15);
  expect(hudFactor(150, 1920, 1080)).toBe(1.35);
  expect(hudFactor(120, 1920, 1080)).toBe(1.2);
  // A browser's window under its tabs and bars: the height decides.
  expect(hudFactor(150, 1920, 970)).toBe(1.3);
  // A large screen already draws it a quarter bigger: that counts.
  expect(hudFactor(150, 2560, 1440, 1.25)).toBe(1.45);
  expect(hudFactor(150, 3440, 1440, 1.25)).toBe(1.5);
  expect(hudFactor(150, 2560, 1080)).toBe(1.5);
  // A tiny window never shrinks the HUD under its own size.
  expect(hudFactor(150, 1000, 600)).toBe(1);
});

test('hudLimit dice hasta qué escala llega cada pantalla, en porcentaje', () => {
  expect(hudLimit(1280, 720)).toBe(100);
  expect(hudLimit(1366, 768)).toBe(100);
  expect(hudLimit(1536, 864)).toBe(110);
  expect(hudLimit(1920, 1080)).toBe(135);
  expect(hudLimit(1920, 970)).toBe(130);
  expect(hudLimit(2560, 1440, 1.25)).toBe(145);
  // Never past the slider's end.
  expect(hudLimit(3440, 1440, 1.25)).toBe(150);
  expect(hudLimit(3840, 2160)).toBe(150);
});

test('applyPrefs vuelve a calcular la escala al cambiar el tamaño de la ventana', () => {
  stubMotion(false);
  vi.stubGlobal('innerWidth', 1920);
  vi.stubGlobal('innerHeight', 1080);
  setPrefs({ hudScale: 150 });
  const stop = applyPrefs();
  const html = document.documentElement;
  expect(html.style.getPropertyValue('--hud-k')).toBe('1.35');
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 720);
  window.dispatchEvent(new Event('resize'));
  expect(html.style.getPropertyValue('--hud-k')).toBe('1');
  stop();
  html.style.removeProperty('--hud-k');
});
