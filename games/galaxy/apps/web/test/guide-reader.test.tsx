import { defaultGuideConfigs, guideFacts } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CONTENT_KEY } from '../src/api/content';
import { GUIDE_KEY } from '../src/api/guide';
import { copy } from '../src/copy/es';
import { PauseReader } from '../src/guide/PauseReader';
import type { PauseFocus } from '../src/guide/pause';
import { resetReadCache } from '../src/guide/read';

// The Guide in the pause, cleaned like the chapters (Guía limpia, G3; approved demo «La Guía desde la pausa»): the
// chapter's title and «En pausa» on top, an index without numbers, then what is in front of the player open first and
// the rest folded under «Detalles», with the same fold as the chapter pages.

const r = copy.guide.reader;
const L = copy.guide.ch.layers;

function mount(focus: PauseFocus) {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(GUIDE_KEY, guideFacts(defaultGuideConfigs(DEFAULT_CONTENT)));
  client.setQueryData(CONTENT_KEY, { version: 0, content: DEFAULT_CONTENT });
  render(
    <QueryClientProvider client={client}>
      <PauseReader focus={focus} onBack={() => {}} onResume={() => {}} />
    </QueryClientProvider>,
  );
  return screen.getByRole('dialog', { name: copy.guide.title });
}

const shown = (el: Element) => !el.closest('[hidden]');

beforeEach(() => {
  localStorage.clear();
  resetReadCache();
});
afterEach(() => vi.unstubAllGlobals());

test('la pausa enseña primero lo que tienes delante y pliega el resto en Detalles', () => {
  const guide = mount({ chapter: 'layers', sections: ['fases', 'baliza'], now: r.things.core });
  // On top: the chapter and «En pausa», no «Guía» badge.
  expect(within(guide).getByRole('heading', { level: 3, name: copy.guide.chapters['layers']!.title })).toBeInTheDocument();
  expect(within(guide).getByText(r.paused)).toBeInTheDocument();
  expect(r.paused).toBe('En pausa');
  expect(guide.querySelector('.gd-rbadge')).toBeNull();
  // The index names the chapters, without numbers.
  const index = within(guide).getByRole('navigation', { name: copy.guide.nav });
  for (const b of within(index).getAllByRole('button')) expect(b.textContent).not.toMatch(/\d/);
  // Lo esencial as on the chapter's page: three plain lines.
  expect(guide.querySelectorAll('.gd-ess li')).toHaveLength(3);
  expect(guide.querySelector('.gd-ess em, .gd-rlistess')).toBeNull();
  // What is in front of the player, open and first; the rest folded under «Detalles».
  const phases = guide.querySelector('#gd-fases')!;
  const details = within(guide).getByRole('region', { name: copy.guide.details });
  expect(shown(phases)).toBe(true);
  expect(details.contains(phases)).toBe(false);
  expect(phases.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(shown(guide.querySelector('#gd-baliza')!)).toBe(true);
  const fall = within(details).getByRole('button', { name: L.fall.title });
  expect(fall).toHaveAttribute('aria-expanded', 'false');
  expect(shown(guide.querySelector('#gd-la-caida .gd-lead')!)).toBe(false);
  fireEvent.click(fall);
  expect(fall).toHaveAttribute('aria-expanded', 'true');
  expect(shown(guide.querySelector('#gd-la-caida .gd-lead')!)).toBe(true);
  expect(guide.querySelector('.gd-rmore')).toBeNull();
});

test('un enlace dentro del lector cambia de capítulo y deja el foco en la página', () => {
  const guide = mount({ chapter: 'run', sections: ['como-se-juega'], now: r.things.layer(1) });
  fireEvent.click(within(guide).getByRole('button', { name: copy.guide.ch.run.end.title }));
  // A click focuses what it clicks: the link goes away with its chapter, and the focus must not fall to the page.
  const link = within(guide).getByRole('button', { name: new RegExp(copy.guide.ch.run.end.link) });
  link.focus();
  fireEvent.click(link);
  expect(within(guide).getByRole('heading', { level: 3, name: copy.guide.chapters['loot']!.title })).toBeInTheDocument();
  expect(document.activeElement).toBe(guide.querySelector('.gd-rscroll'));
});
