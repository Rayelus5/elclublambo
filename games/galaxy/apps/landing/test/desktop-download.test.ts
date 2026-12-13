import { expect, test } from 'vitest';
import { isWindowsComputer } from '../src/client/desktop-download';

// The Windows app's link on the landing (plan «Galaxy Survivor para Windows», 2026-12-13): only a Windows computer
// sees it. A phone or a tablet never does, even one that says it is Windows, with the same rule as «Jugar gratis»
// (@galaxy/shared/device).

const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const FIREFOX_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
const SAFARI_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const CHROME_LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

/** A browser with a mouse or trackpad, or (touchOnly) one with only a finger to point with. */
function env(userAgent: string, touchOnly = false) {
  return {
    navigator: { userAgent, maxTouchPoints: touchOnly ? 5 : 0 },
    matchMedia: (q: string) => ({ matches: q.includes('any-pointer: fine') ? !touchOnly : touchOnly }),
  };
}

test('un ordenador con Windows ve el enlace, con Chrome, Edge o Firefox', () => {
  expect(isWindowsComputer(env(CHROME_WIN))).toBe(true);
  expect(isWindowsComputer(env(`${CHROME_WIN} Edg/131.0.0.0`))).toBe(true);
  expect(isWindowsComputer(env(FIREFOX_WIN))).toBe(true);
});

test('un Mac, Linux, un móvil o una tableta no lo ven', () => {
  expect(isWindowsComputer(env(SAFARI_MAC))).toBe(false);
  expect(isWindowsComputer(env(CHROME_LINUX))).toBe(false);
  expect(isWindowsComputer(env(ANDROID))).toBe(false);
  expect(isWindowsComputer(env(IPHONE))).toBe(false);
});

test('una tableta con Windows y sin ratón ni panel táctil tampoco', () => {
  expect(isWindowsComputer(env(CHROME_WIN, true))).toBe(false);
});
