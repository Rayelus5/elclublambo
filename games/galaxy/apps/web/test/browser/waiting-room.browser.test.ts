import type { AdmissionEvent } from '@galaxy/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { WaitingRoom } from '../../src/admission/WaitingRoom';
import '../../src/styles/app.css';

// The waiting room (scaling spec, step 3; the owner's mock-up B) with the app's styles: from 1280×720 to 2560×1440 it
// fills the screen without scrolling, and the radar, the pills, the bell line and the tips never overlap.
// VITE_WAITING_SHOTS=1 saves each size, waiting as a VIP and at the turn.

class QueueSocket {
  static last: QueueSocket | null = null;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  constructor(readonly url: string) {
    QueueSocket.last = this;
  }
  send() {}
  close() {
    this.readyState = 3;
  }
  push(e: AdmissionEvent) {
    this.onmessage?.({ data: JSON.stringify(e) });
  }
}

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const box = (sel: string) => document.querySelector<HTMLElement>(sel)!.getBoundingClientRect();

for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`la sala de espera cabe a ${w}×${h} sin solapes`, async () => {
    await page.viewport(w, h);
    QueueSocket.last = null;
    vi.stubGlobal('WebSocket', QueueSocket);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ admitted: true }), { status: 200, headers: { 'content-type': 'application/json' } })));
    document.body.style.margin = '0';
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => root!.render(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, null, createElement(WaitingRoom)))));
    await vi.waitFor(() => expect(QueueSocket.last).not.toBeNull());
    await act(async () => QueueSocket.last!.push({ type: 'position', position: 128, lane: 'vip', etaMinutes: 4 }));
    await vi.waitFor(() => expect(document.querySelector('.wr-pill-vip')).not.toBeNull());

    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(h);
    const top = box('.wr-top');
    const title = box('.wr-title');
    const radar = box('.wr-radar');
    const pills = box('.wr-pills');
    const bell = box('.wr-bell');
    const tips = box('.wr-tips-title');
    expect(top.bottom).toBeLessThanOrEqual(title.top);
    expect(radar.bottom).toBeLessThanOrEqual(pills.top);
    expect(pills.bottom).toBeLessThanOrEqual(bell.top);
    expect(bell.bottom).toBeLessThanOrEqual(tips.top);
    expect(box('.wr-tips-row').bottom).toBeLessThanOrEqual(h);
    expect(radar.width).toBeGreaterThanOrEqual(220);
    // The player's tag stays whole inside the screen, next to the radar.
    const tag = box('.wr-me-tag');
    expect(tag.left).toBeGreaterThanOrEqual(radar.left - 24);
    if (import.meta.env['VITE_WAITING_SHOTS']) {
      await document.fonts.ready;
      await new Promise((r) => setTimeout(r, 600));
      await page.screenshot({ path: `__shots__/waiting-room-${w}.png` });
    }

    // The turn: the claim answers admitted, the center says so and the green pill takes the pills' place.
    await act(async () => QueueSocket.last!.push({ type: 'admit' }));
    await vi.waitFor(() => expect(document.querySelector('.wr-pill-go')).not.toBeNull());
    expect(box('.wr-radar').bottom).toBeLessThanOrEqual(box('.wr-pill-go').top);
    // Nothing jumps: the radar stays where it was.
    expect(box('.wr-radar').top).toBe(radar.top);
    if (import.meta.env['VITE_WAITING_SHOTS'] && w === 1920) await page.screenshot({ path: `__shots__/waiting-room-turn-${w}.png` });
  });
}
