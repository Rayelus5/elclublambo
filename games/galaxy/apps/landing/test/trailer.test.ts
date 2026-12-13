import { landingSeasonBlocks, landingSeasonView } from '@galaxy/shared';
import { expect, test } from 'vitest';
import { CSP, LANDING_CSP } from '../../server/src/security/headers';
import { embedUrl, pickVideo } from '../src/client/trailer';
import { LEGAL_ES } from '../src/i18n/legal/es';

// Portada v2, PR 3: the trailer from YouTube, loaded only on a click (client/trailer.ts). The page holds our poster and
// a link to YouTube; the click opens a dialog with YouTube's privacy-enhanced player, the Short on a phone held upright.

test('el reproductor es el de privacidad mejorada de YouTube, y solo la CSP de la portada lo deja entrar', () => {
  const url = embedUrl('BplLUfiuIM8');
  expect(url).toBe('https://www.youtube-nocookie.com/embed/BplLUfiuIM8?autoplay=1&rel=0&playsinline=1');
  const frames = (csp: string) => csp.split('; ').find((d) => d.startsWith('frame-src '))!.split(' ');
  expect(frames(LANDING_CSP)).toContain(new URL(url).origin);
  expect(frames(CSP)).not.toContain(new URL(url).origin);
  // An id that is not one is never put into the address.
  expect(() => embedUrl('x"><script>')).toThrow();
});

test('en un móvil en vertical sale el Short; en lo demás, el vídeo horizontal', () => {
  const v = { youtube: 'BplLUfiuIM8', short: '1YjlwP1uPtY' };
  expect(pickVideo(v, false)).toEqual({ id: 'BplLUfiuIM8', tall: false });
  expect(pickVideo(v, true)).toEqual({ id: '1YjlwP1uPtY', tall: true });
  expect(pickVideo({ youtube: 'BplLUfiuIM8', short: '' }, true)).toEqual({ id: 'BplLUfiuIM8', tall: false });
});

test('la portada no trae nada de YouTube hasta que se pulsa: ni un iframe en lo que escribe el servidor', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const view = landingSeasonView({
    now,
    seasons: [{ id: 'season-3', name: 'El Gran Frío', state: 'scheduled', startsAt: '2026-12-31T23:00:00.000Z', endsAt: '2027-02-28T23:00:00.000Z', rules: { anomaly: null }, route: { currency: { name: 'Esquirlas' }, steps: [], shop: [] } }],
    anomalies: [],
    skins: [],
    events: [],
  })!;
  const { hero, section } = landingSeasonBlocks(view, now);
  for (const html of [hero, section]) {
    expect(html).not.toMatch(/<iframe|youtube-nocookie|ytimg|<script/);
    expect(html).toContain('data-trailer="BplLUfiuIM8"');
  }
});

test('las páginas de cookies y de privacidad cuentan lo del tráiler, con su fecha nueva', () => {
  const text = (k: 'cookies' | 'privacidad') => JSON.stringify(LEGAL_ES[k].sections);
  for (const k of ['cookies', 'privacidad'] as const) {
    expect(text(k)).toContain('YouTube');
    expect(text(k)).toContain('youtube-nocookie.com');
    expect(text(k)).toContain('solo si pulsas');
    // Privacy changed again on 13 December (the Windows app, from GitHub: render.test.ts).
    expect(LEGAL_ES[k].updated >= '2026-12-12', k).toBe(true);
  }
  // The other two did not change.
  expect(LEGAL_ES.avisoLegal.updated).toBe('2026-11-17');
  expect(LEGAL_ES.condiciones.updated).toBe('2026-11-17');
});
