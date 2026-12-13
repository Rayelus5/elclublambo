# Salir del juego con Esc en la app de Windows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Inside the Windows app, Esc on the title and sign-in screens asks «¿Salir del juego?» and «Salir» closes the app.

**Architecture:** The game gets an optional `quit()` on the bridge type and an `ExitPrompt` piece (window keydown in capture, the shared `Dialog`). The app's bridge gets `quit()` (closes the window through Tauri, so the usual close path runs) and the game capability gets `core:window:allow-close`. App 1.0.3.

**Tech Stack:** React 19 + Vitest (jsdom) in `apps/web`; plain JS bridge + Tauri 2.13 capabilities in `apps/desktop`.

**Spec:** `docs/superpowers/specs/2026-12-13-galaxy-app-salir-design.md`

## Global Constraints

- Copy, verbatim: title «¿Salir del juego?», buttons «Seguir jugando» (first, autofocus) and «Salir» (danger).
- Only inside the app and only when the bridge has `quit` (apps before 1.0.3 show nothing); the browser is unchanged.
- Only on the title screen (`hub/TitleScreen.tsx`) and the sign-in screen (`routes/Entrar.tsx`).
- CSP: no inline styles. Spanish UI, commits, PRs and test names; English code comments. TDD, red first.
- One release note per day: extend today's v1.7 (2026-12-13).
- Merge only on all-green with `--match-head-commit`; watch `preproduction`. Never `main`.

## Review Focus

1. Esc while something is open on top (a dialog, the chat, a menu or listbox, a tour card, the app's loading scene): no prompt; that thing's own Esc wins.
2. Esc held down (key repeat): one prompt, never a stack.
3. An app without `quit` (1.0.0–1.0.2) or the browser: Esc does nothing new.
4. `quit()` rejects (permission missing, Tauri trouble): no crash, the prompt closes, the game goes on.
5. Esc on the sign-in screen with the focus in the username field: the prompt still opens.

---

### Task 1: The game asks before leaving (PR `feature/galaxy-app-salir-juego`)

**Files:**
- Modify: `games/galaxy/apps/web/src/pwa/desktop.ts`
- Create: `games/galaxy/apps/web/src/pwa/ExitPrompt.tsx`
- Modify: `games/galaxy/apps/web/src/hub/TitleScreen.tsx`, `games/galaxy/apps/web/src/routes/Entrar.tsx` (mount `<ExitPrompt />`)
- Modify: `games/galaxy/apps/web/src/copy/es.ts` (new block `exitApp: { title, stay, leave }`)
- Modify: `games/galaxy/packages/shared/src/notes/entries.ts` (v1.7 gains a line)
- Test: `games/galaxy/apps/web/test/exit-prompt.test.tsx` (new)

**Interfaces:**
- Produces: `DesktopApp.quit?(): Promise<void>`; `canQuit(win?: Window): boolean`; `quitApp(win?: Window): Promise<void>` (never rejects); `ExitPrompt(): JSX.Element | null`.

- [ ] **Step 1: Write the failing tests** in `exit-prompt.test.tsx` (fake bridge on `window.galaxyDesktop`, `render(<ExitPrompt />)` plus whatever sits beside it):
  - `con la app 1.0.3, Esc pregunta si quieres salir` — Escape on `document.body` → `getByRole('alertdialog', { name: '¿Salir del juego?' })`; buttons «Seguir jugando» (focused) and «Salir».
  - `«Salir» cierra la app` — click «Salir» → `quit` called once.
  - `«Seguir jugando» y Esc cierran la pregunta sin salir` — both paths → no alertdialog, `quit` not called.
  - `mantener Esc pulsado abre una sola pregunta` — Escape, then Escape with `repeat: true` → one alertdialog, still open.
  - `con algo abierto encima, Esc no pregunta` — `test.each` over a rendered `<div role="dialog">`, `role="menu"`, `role="listbox"`, `<div class="tour-card" role="dialog">` and `<div data-galaxy-scene>` → Escape → no alertdialog.
  - `sin la app o con una app sin quit, Esc no hace nada` — no bridge; bridge without `quit` → no alertdialog.
  - `si la app no puede cerrarse, el juego sigue` — `quit` rejects → click «Salir» → no unhandled rejection, no alertdialog.
  - `en la pantalla de entrar, con el foco en el usuario, Esc pregunta` — render `Entrar` via the existing `renderAt` helper, focus the username field, Escape → alertdialog.

- [ ] **Step 2: Run** `pnpm -C games/galaxy exec vitest run --project web apps/web/test/exit-prompt.test.tsx`. Expected: FAIL (module `ExitPrompt` not found).

- [ ] **Step 3: Implement.**
  - `desktop.ts`: add `quit?` to `DesktopApp` (not required by `desktopApp()`), plus `canQuit` and `quitApp` (catches everything).
  - `ExitPrompt.tsx`: when `canQuit()`, a `window` keydown listener in capture. On `key === 'Escape' && !repeat` it opens the prompt unless something matching `[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-galaxy-scene]` is in the document. The prompt is `<Dialog role="alertdialog" className="confirm">` with the two buttons as in `PauseMenu`'s abandon confirmation («Seguir jugando» `data-autofocus`, «Salir» `lip pill danger`).
  - Copy: `exitApp: { title: '¿Salir del juego?', stay: 'Seguir jugando', leave: 'Salir' }`.
  - Note v1.7: `{ kind: 'nuevo', text: 'En la app de Windows, Esc en la pantalla principal te deja salir del juego' }`.

- [ ] **Step 4: Run** the new test file, `apps/web/test/desktop.test.ts`, `apps/web/test/entrar.test.tsx` and the release-notes tests (`--project unit packages/shared/test/release-notes.test.ts packages/shared/test/landing-notes.test.ts`), then `pnpm -C games/galaxy typecheck` and `pnpm -C games/galaxy lint`. Expected: all pass.

- [ ] **Step 5: Commit** `feat(galaxy): en la app de Windows, Esc en la pantalla principal pregunta si quieres salir`, open the PR to `develop`, merge on all-green and watch `preproduction`.

### Task 2: The app closes when the game asks (PR `feature/galaxy-app-salir`)

**Files:**
- Modify: `games/galaxy/apps/desktop/src-tauri/bridge.js` (`quit` in `galaxyDesktop`)
- Modify: `games/galaxy/apps/desktop/src-tauri/capabilities/game.json` (`core:window:allow-close`)
- Modify: `tauri.conf.json`, `Cargo.toml`, `Cargo.lock` (1.0.3); `games/galaxy/docs/DEPLOY_PRE.md` («App de Windows»)
- Test: `games/galaxy/apps/desktop/test/bridge.test.ts`

**Interfaces:**
- Consumes: Task 1's `DesktopApp.quit`.
- Produces: `galaxyDesktop.quit(): Promise<void>` that calls `__TAURI__.window.getCurrentWindow().close()`.

- [ ] **Step 1: Write the failing tests** in `bridge.test.ts`: `quit cierra la ventana de la app` (the fake current window gets `close: vi.fn(async () => undefined)`; `await win.galaxyDesktop.quit()` → `close` called once), and `quit sin Tauri responde sin romper` (no `__TAURI__` → resolves).
- [ ] **Step 2: Run** `pnpm -C games/galaxy exec vitest run --project web apps/desktop/test/bridge.test.ts`. Expected: FAIL (`quit` is not a function).
- [ ] **Step 3: Implement** `quit` (resolves even when Tauri throws), add the permission, bump the three version files to 1.0.3 and add a line to DEPLOY_PRE: the game can ask the window to close (Esc on the title or sign-in screen).
- [ ] **Step 4: Run** the desktop tests and `pnpm -C games/galaxy exec eslint apps/desktop`. Expected: pass. Push and check the «Escritorio (Windows)» job (fmt, tests, clippy, build).
- [ ] **Step 5: Commit** `feat(galaxy): la app de Windows se cierra cuando el juego se lo pide` and `chore(galaxy): la app de Windows pasa a la 1.0.3`. Merge on all-green.

### Task 3: Release 1.0.3

- [ ] **Step 1:** Tag `desktop-v1.0.3` on the merge commit. Wait for the signed draft.
- [ ] **Step 2:** Install the draft over the owner's 1.0.2 with a separate WebView2 profile (logged out). Back up and restore the window state after the test app has closed. Check:
  - the start page shows «Versión 1.0.3»;
  - on the sign-in screen, Esc opens «¿Salir del juego?»; «Seguir jugando» closes it; Esc again then «Salir» closes the app (no process left);
  - F11 still works.
- [ ] **Step 3:** `gh release edit desktop-v1.0.3 --draft=false --latest`; `latest.json` reports 1.0.3.
