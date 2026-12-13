# Pantallas panorámicas y Ajustes: Gráficos, Controles y escala del HUD

## Context

The owner asked for two small changes on 2026-12-13, to ship to PRE now.

**1. Panoramic screens.** On a 2560×1080 screen in full screen, the title screen is too big. The row Ajustes, Guía, Notas de versión, Tienda falls below the screen, and so does the tournaments card. In the browser on the same screen everything fits.

The cause: every «large screen» rule zooms by 1.25 as soon as the viewport is **2560 px wide**, with no check on height. The rule was meant for 2560×1440 monitors.
- At 2560×1080, the hub then has only 864 px of height to work with.
- In the browser the viewport is about 2500 px wide, so the zoom never kicks in. That is why the browser looks right.

**2. Ajustes**, in both the Ajustes screen and the run's pause:

| Today | After |
|---|---|
| Tab «Incursión» (icon `target`) | «Controles», with a new keyboard icon |
| Tab «Pantalla» | «Gráficos» |
| Row «Instalar el juego» in Pantalla | Removed |
| — | New row «Escala de HUD (interfaz)» in Gráficos |

**Owner's choices** (AskUserQuestion, 2026-12-13):
- The scale changes **only the run's HUD**: life, XP, coins, weapons, the Núcleo's bar, PERKINS's card, the group's panels and the cards over the map. Menus don't change.
- It is a **slider from 75 % to 150 %, in steps of 5**, like the volumes. 100 % is today's size.

## PR 1 `fix/galaxy-pantallas-panoramicas`

- In `apps/web/src/styles/app.css`, `codex.css` and `guide.css`, every large-screen rule gets `and (min-height: 1200px)`:
  - the `(min-width: 2560px)` rules;
  - the `(min-width: 2400px)` rules;
  - the `(min-width: 2400px) and (max-width: 2559px)` bar rule.

  That is about 15 rules: `.ui`, `.hub`, `.collection`, the arena HUD, `.pin-layer --pin-k`, `.lobby`, `.tn-screen`, the bars, `.modal.tch-dialog`, `.pop`, `.cx-page`, `.gd-root`, `.gd-page` and `.modal.gd-reader`.
- Why 1200 px:
  - A 2560×1440 or 3440×1440 screen keeps its zoom, whether in full screen or in a browser (viewport ≈ 1290 px).
  - A 2560×1080 screen looks like 1920×1080 does today, which is what the owner asked for.
  - 1200 / 1.25 = 960 px of effective height, and the hub needs about 905 px.
- One CSS comment, by the first rule, says what a «large screen» is: wide and tall.
- Release note: extend today's v1.7 (`id: 'v1-7-windows'` in `packages/shared/src/notes/entries.ts`) with `{ kind: 'arreglado', text: 'En pantallas panorámicas a pantalla completa, el menú de inicio vuelve a caber entero' }`.

**Tests (RED first):**
- `test/browser/hub-tournaments.browser.test.ts` already renders `TitleScreen` at several sizes. Add 2560×1080:
  - the hub does not scroll (`scrollHeight <= clientHeight`);
  - `.hub-foot` ends inside the viewport;
  - `.hub` has computed `zoom` 1.
- At 2560×1440 the zoom stays 1.25.
- `test/browser/screen-bars.browser.test.ts`: add `[2560, 1080]` to the sizes, so every screen's bar still lines up with the home's.

## PR 2 `feature/galaxy-ajustes-graficos`

**Tabs** (`src/settings/SettingsPanel.tsx`):
- `SETTINGS_TABS` becomes `['sonido', 'graficos', 'accesibilidad', 'controles', 'ayuda']`.
- `isSettingsTab` (or a small `settingsTab(v)` used by `SettingsScreen`) still accepts the old `pantalla` and `incursion`, so old links keep working. That includes the Guide's `CONTROLS_HREF` in `src/guide/content/start.tsx`, which changes to `?seccion=controles#controles`.
- Icons: `controles` uses a new `keyboard` icon in `src/ui/Icon.tsx`, in the set's stroke style. `graficos` keeps `display`.
- Copy in `src/copy/es.ts`:
  - `settings.display` becomes «Gráficos» and `settings.arena` becomes «Controles»;
  - the `intro` keys are renamed to the new tab keys (same lines);
  - `PauseMenu` already uses the panel, so it follows.

**Remove «Instalar el juego»:**
- Delete `InstallRow` and its imports from `src/settings/SettingsSections.tsx`.
- Delete `settings.install*` copy only if nothing else uses it. The home's install pill (`InstallPill`) stays.

**Escala de HUD (interfaz):**
- **Setting:** `hudScale: number`, a percent from 75 to 150, default 100.
  - `src/settings/prefs.ts`: in `Prefs`, `DEFAULT_PREFS`, and the stored-value check (clamped to 75–150 and rounded to steps of 5).
  - Kept on the account like the rest: `packages/shared/src/api/settings.ts` gets `hudScale: z.number().int().min(75).max(150).optional()`, and `src/settings/sync.ts` handles both directions.
- **Applying it:** `applyPrefs` sets `--hud-k` on `<html>` (`hudScale / 100`) through the CSSOM, which the CSP allows.
- **The CSS:**
  - The arena HUD rule becomes `zoom: var(--hud-k, 1)`, and on large screens `calc(var(--hud-k, 1) * 1.25)`. The rule covers `.arena-hud, .arena > :is(.hud-boss, .rn-wrap, .coop-team, .coop-life, .coop-spectate, .coop-cards)`.
  - `.pin-layer --pin-k` becomes `var(--hud-k, 1)`, times 1.25 on large screens.
  - Register `--pin-k` with `@property { syntax: '<number>'; inherits: true; initial-value: 1 }`. Then `getComputedStyle` gives `pins.ts` a number rather than a `calc()`.
  - The pin layer calls `refresh()` again when the setting changes, since it may change from the pause.
- **The row:** in `DisplaySection`, both in the menu and in the run's pause. It is a `Slider` with `min 75`, `max 150`, `step 5` and `valueText={t.percent}`.
  - Label: «Escala de HUD (interfaz)».
  - Hint, menu only: «El tamaño de la vida, las armas y los avisos durante la incursión».
  - In the pause the HUD behind the dialog changes live.
- **Release note:** v1.7 gets `{ kind: 'nuevo', text: 'En Ajustes, Pantalla ahora es Gráficos, con una escala para el HUD de la incursión, e Incursión ahora es Controles' }`.

**Tests (RED first):**
- `test/settings-panel*.test.tsx`, or the existing settings web test:
  - the tabs are named Sonido, Gráficos, Accesibilidad, Controles, Ayuda;
  - Controles shows the controls;
  - `?seccion=incursion` and `?seccion=pantalla` open Controles and Gráficos;
  - Gráficos has no «Instalar el juego» and does have «Escala de HUD (interfaz)»;
  - moving the slider saves `hudScale`.
- prefs and sync tests:
  - `hudScale` defaults to 100, clamps 40 to 75 and 300 to 150, and round-trips to the account;
  - `applyPrefs` sets `--hud-k: 1.2` for 120.
- `test/browser/settings.browser.test.ts`:
  - the pause's Gráficos tab still fits 1280×720 with the new row;
  - with `hudScale` 120, `.arena-hud` has computed zoom 1.2 at 1920×1080 and 1.5 at 2560×1440;
  - `--pin-k` reads 1.2.
- `shared`: `api/settings` accepts 75 and 150 and rejects 70 and 155.

## Order and process

1. Short spec in `docs/superpowers/specs/` and a plan in `docs/superpowers/plans/` (writing-plans). Native execution with the ledger in `.superpowers/sdd/`.
2. PR 1, then PR 2, each from `develop`.
   - Lint and typecheck.
   - Local tests on the touched files: `web` and `unit`, plus the two or three `browser` files one at a time with `maxWorkers=1`.
   - Merge only when every check is SUCCESS, with `--match-head-commit`, then watch `preproduction`.
3. A final review on both ranges by a fresh reviewer (opus). Then the report: rulings and deferred minors.

## Rulings I made

- **The threshold is 1200 px of height.**
  - Cost if wrong: a 2560×1200–1300 screen (rare) keeps the zoom, which still fits.
  - A 2560×1080 screen loses the zoom; the HUD scale now covers anyone who wants it bigger.
- **The tab keys change** (`graficos`, `controles`) and the old ones still open the right tab. Cost: none.
- **The HUD scale is kept on the account,** like every other setting.
  - Cost: someone with two very different screens shares one scale.
- **The scale also applies on top of the large-screen 1.25.** At 150 % on 2560×1440 the HUD is 1.875×; that is the player's choice.

## Verification

- Screenshots of the title screen with `VITE_HUB_SHOTS=1` at:
  - 2560×1080 (before and after);
  - 1280×720, 1600×900, 1920×1080 and 2560×1440 (unchanged).
- Screenshots of the settings with `VITE_SETTINGS_SHOTS=1`: the Gráficos and Controles tabs in the menu and in the pause.
- An arena HUD shot at 75 %, 100 % and 150 % (`VITE_ARENA_SHOTS=1` or the settings browser test).
- These go to `C:\Users\rayel\Downloads\galaxy-ajustes-graficos\` for the owner.
- After both merges, PRE serves the new CSS, checked read-only by fetching the bundle.
- The owner tests on the panoramic screen and in Ajustes.
- No `SIM_VERSION` bump, and no change to the Windows app.

## Added during execution (2026-12-13)

- **The owner, mid-way:** a round full-screen button beside Discord on the home, in the web and in the app, showing only an icon. The icon is a square's corners, pointing out while full screen is off and in while it is on.
  - `TopBar` gains `FullscreenButton`, using `pwa/fullscreen.ts`. It has `aria-pressed` and the label «Pantalla completa».
  - Two new icons: `fullscreen` and `fullscreenExit`.
  - It also shows in the lobby's bar, which is the same `TopBar`.
- **The HUD scale stops at what fits.** At its fullest, the run's top row needs about 1380 px at 100 % to stay unbroken (measured with the game's fonts). The game's smallest screen is 720 px tall.
  - `hudLimit(width, height, base)` in `settings/prefs.ts` is the biggest scale that keeps the row whole and leaves 720 scaled pixels of height. It is a percent on the slider's steps of 5, never under 100 or over 150.
  - `hudFactor(scale, width, height, base)` is the player's scale, capped at that limit.
  - That gives 100 at 1280×720 and 1366×768, 115 at 1600×900, 135 at 1920×1080, 130 in a 1920 browser window (about 970 px tall), and 145 at 2560×1440 (on top of its 1.25).
  - `applyPrefs` recomputes it when the window resizes.
  - When the chosen scale is more than the screen fits, Gráficos says «En esta pantalla llega hasta el N %», in the menu and in the pause.
  - `hud-coin-fade.browser.test.ts` checks 75 %, 100 % and 150 % at 1280, 1600, 1920 and 2560: the HUD is whole, and no panel wraps more than at 100 %.
- **The final review (2026-12-13):**
  - An admin's replay and live watch (`.replay-stage`) keep the HUD at its own size.
  - The top bar was measured at its fullest from 1700 to 1960 px wide, with the full-screen button. It fits everywhere, with at least 105 px to spare, so its fold widths stay.
