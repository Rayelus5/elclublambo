# Sala de espera, la pantalla: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** when the game is full, the player sees the approved waiting room (radar, position, ETA, VIP, tips), hears a sound when it is their turn and enters by themselves.

**Architecture:**
- A 503 `queue` from any API call sets a UI flag, and `App` swaps the whole game for `WaitingRoom`, which unmounts every query and the live socket.
- The screen listens on `/galaxy/api/admission/ws`. Its claim (`POST /galaxy/api/admission/claim`) runs on `admit`, every 60 s to refresh the ticket, and after a 4409.
- A credentialed heartbeat keeps the pass of idle players alive.
- On the server, the claim becomes a way in by itself.

**Tech Stack:** React 19, Zustand, TanStack Query, plain CSS in `app.css` with the `wr-` prefix, Fastify 5 (server tweak).

**Spec:**
- `docs/superpowers/specs/2026-12-14-galaxy-escalado-design.md`, step 3.
- The approved mock-up: artifact «Sala de espera», option B polished, version `1797265226-b44b`.
- The contract the server review left for this screen: memory `project-galaxy-escalado`, and the ledger of the server plan.

## Global Constraints

- **Exact copy:**
  - «Sala de espera»; «El juego está lleno. Entras en cuanto haya hueco»; «Tu puesto»; «Tú»;
  - «VIP, tienes prioridad»; «Te avisamos con un sonido cuando te toque»; «Salir de la cola»;
  - «¡TE TOCA!»; «Entrando en la estación»; «Consejos».
  - The 5 tips of the mock-up, each shown between straight double quotes `"…"`, never «».
- Tips cross-fade one at a time over a 30 s cycle, 6 s each. Under reduced motion (`:root[data-motion='reduced']`) the first one stays and nothing moves.
- CSP: no `<style>`, no `style=""` in markup. CSS variables are set through React's style prop (the CSSOM), as `AuthLayout` does.
- No text arrows. Copy uses «tú», with no final period.
- The screen never grows sideways. It fits 1280×720 to 2560×1440 with no scroll.
- One release note per day: a new `1.8` dated the day it merges.
- No SIM_VERSION change.

## Review Focus

1. **A turn arrives while the tab is in the background:** the claim still runs, the sound plays (best effort) and the game opens when the player comes back.
2. **A deploy while waiting:** the socket drops and reconnects with backoff. The place comes back because the claim refreshed `gs_q` less than 60 s ago.
3. **A laptop sleeps over 3 min while queued:** the socket closes with 4409. The claim then enters directly if there is room, or gives a new place.
4. **«Salir de la cola»:** the session closes and the player lands on Entrar, with no request left running and nothing stale on the next login.
5. **The heartbeat:** one HEAD every 5 min, with cookies, renews a pass under 15 min. A hidden tab coming back sends one at once.

---

### Task 1: The claim is a way in by itself (server)

**Files:**
- Modify: `games/galaxy/apps/server/src/admission/service.ts`, `gate.ts`, `routes.ts`
- Test: `games/galaxy/apps/server/test/unit/admission-gate.test.ts`

**Interfaces:**
- Produces `Admission.enterOrQueue(reply: FastifyReply | null, s: SessionInfo, rawTicket: string | undefined, at: number): Promise<boolean>`. It returns true once the account was let in (grant), and false once it was queued (ticket set and enqueued).
- The gate runs it after the pass, open-route and claim checks.
- The claim route runs it when there is no turn, no pass and no presence. On true it answers `{ admitted: true }`; on false, 409 `queue`.

- [ ] **Step 1: Write the failing tests**
  - "reclamar sin puesto entra si hay hueco": cap 2, and C has no cookies. POST claim gives 200 `{ admitted: true }` and sets gs_adm.
  - "reclamar sin puesto con el juego lleno da puesto nuevo": cap 1 and A inside. C's POST claim gives 409. gs_q holds `arrivedAt = now`, and `position(C)` is 1.
- [ ] **Step 2: Run them.** `pnpm -C games/galaxy exec vitest run --project unit apps/server/test/unit/admission-gate.test.ts`. Expected: both FAIL.
- [ ] **Step 3: Implement.** Move the gate's tail (staff or present, then settings, then room, then place or VIP) into `enterOrQueue`. Both callers use it.
- [ ] **Step 4: Run** the three admission test files. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(galaxy): reclamar en la sala de espera también sirve para entrar`.

### Task 2: The flag, the heartbeat and the switch (web)

**Files:**
- Modify: `apps/web/src/state/ui.ts` (`queued: boolean`, `setQueued(on: boolean)`), `apps/web/src/api/client.ts`, `apps/web/src/App.tsx`
- Create: `apps/web/src/admission/heartbeat.ts`
- Test: `apps/web/test/admission-heartbeat.test.ts`, `apps/web/test/api-client-queue.test.ts`

**Interfaces:**
- `startHeartbeat(send?: () => void): () => void`. The default sends `fetch('/galaxy/api/health', { method: 'HEAD', credentials: 'same-origin' })` every 300 000 ms and on `visibilitychange` to visible. It returns the stop.
- `App` mounts it once, and renders `<WaitingRoom />` alone while `queued`.

- [ ] **Step 1: Write the failing tests**
  - "un 503 queue abre la sala de espera": `useUi.getState().queued` is true.
  - "un 409 queue no la abre".
  - "el latido manda un HEAD con cookies cada 5 min": fake timers, 2 calls after 10 min.
  - "y otro al volver a la pestaña".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(galaxy): el juego lleno abre la sala de espera y un latido mantiene el pase`.

### Task 3: The waiting room screen

**Files:**
- Create: `apps/web/src/admission/WaitingRoom.tsx`, `apps/web/src/admission/sfx.ts` (`playTurn(): void`, a bright rising arpeggio on the effects bus)
- Modify:
  - `apps/web/src/copy/es.ts`: `waitingRoom` with the exact copy, `eta(n)` and `tips: string[]`;
  - `apps/web/src/styles/app.css`: the `wr-` block;
  - `packages/shared/src/notes/entries.ts`: note 1.8.
- Test: `apps/web/test/waiting-room.test.tsx`, `apps/web/test/browser/waiting-room.browser.test.ts`

**Behaviour:**
- **The socket** sends the first `position` at once. The center shows «Tu puesto» and the number.
- **ETA pill:** `eta(n)` gives «Un minuto o menos» for 1, `Unos ${n} minutos` for 2 to 59, and «Más de una hora» for 60 or more. With `etaMinutes` null the pill is hidden.
- **VIP pill:** only for lane `vip`.
- **The blip «Tú»** sits at a distance from the center proportional to position over first position, from 85 % down to 25 %, with a 2 s transition.
- **On `admit` or every 60 s,** the screen claims.
  - With `{ admitted: true }`, the center shows «¡TE TOCA!» with the green pill and a hidden live region announces it. `playTurn()` plays. After 1.8 s, `setQueued(false)` and `invalidateQueries()`.
- **Socket closes:**
  - 4409: claim, then reconnect.
  - Any other close that wasn't an admit: reconnect with backoff of 1, 2, 4, 8 and then 10 s.
- **«Salir de la cola»:**
  - stops timers and the socket;
  - POST `/auth/logout`;
  - `qc.clear()`, `ME_KEY` set to null;
  - `setQueued(false)`;
  - navigate to `/entrar`.
- **Tips** are the five of the mock-up, in their order, each wrapped in `"`.

- [ ] **Step 1: Write the failing tests**
  - "enseña tu puesto y el tiempo": push position 128, ETA 4. Shows «Tu puesto», 128 and «Unos 4 minutos». No VIP pill.
  - "con la fila VIP enseña la prioridad".
  - "sin tiempo calculado no enseña la píldora".
  - "los consejos van entre comillas rectas": 5 tips, each `"…"`, the label «Consejos», no «».
  - "cuando te toca reclama, suena y entra": admit, then the claim is called. Shows «¡TE TOCA!» and «Entrando en la estación». `playTurn` was called. After 1.8 s `queued` is false.
  - "reclama cada minuto mientras espera".
  - "con 4409 reclama y vuelve a conectar".
  - "salir de la cola cierra la sesión y lleva a Entrar".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** the component, the sound, the copy, the CSS and the note.
- [ ] **Step 4: Run** the web tests. Expected: PASS.
- [ ] **Step 5: Browser test.** At 1280×720, 1600×900, 1920×1080 and 2560×1440:
  - there is no scroll, and `.wr` fits the viewport;
  - the radar, the pills and the tips don't overlap;
  - screenshots are taken with `VITE_WAITING_SHOTS=1`.
  - Run with `--maxWorkers=1`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(galaxy): pantalla de la sala de espera con radar, puesto, tiempo y consejos`.
