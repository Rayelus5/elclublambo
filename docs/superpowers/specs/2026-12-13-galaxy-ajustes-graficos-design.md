# Pantallas panorámicas, Ajustes (Gráficos y Controles) y botón de pantalla completa

The owner asked for these on 2026-12-13, to ship to PRE the same day. The plan is in `docs/superpowers/plans/2026-12-13-galaxy-ajustes-graficos.md`.

## What the owner asked for

1. **Panoramic screens.** At 2560×1080 in full screen, the title screen must look as it does in the browser, with the foot row and the tournaments card on screen.
2. **Ajustes, in the menu and in the run's pause:**
   - «Incursión» is renamed «Controles» and gets a keyboard icon.
   - «Pantalla» is renamed «Gráficos».
   - The «Instalar el juego» row is removed.
   - A new row, «Escala de HUD (interfaz)».
3. **A full-screen button** beside Discord on the home:
   - round, only an icon;
   - a square's corners, its icon changing with the state;
   - in the web and in the Windows app.

## The owner's choices (AskUserQuestion)

- The scale changes only the run's HUD; the menus stay as they are.
- It is a slider from 75 % to 150 % in steps of 5, with 100 % as today's size.

## Approaches

**Panoramic screens.** A large screen needs both width and height: every large-screen rule gets `and (min-height: 1200px)`.
- Rejected: a different zoom per aspect ratio. More rules, and nothing to gain.

**HUD scale.** A CSS variable `--hud-k` on `<html>` multiplies the HUD's `zoom` (already used at 2560) and the map cards' `--pin-k`.
- Rejected: scaling with `transform`, which would break the HUD's anchoring and its hit areas.

**Full-screen button.** It reuses `pwa/fullscreen.ts`, which already handles both the browser and the app's bridge.

## Calls made while building it

- The 1200 px threshold.
- Old tab addresses still work.
- The scale is kept on the account.
- The scale stops at what fits the HUD's fullest top row.
- The button also appears in the lobby's bar, which is the same top bar.
