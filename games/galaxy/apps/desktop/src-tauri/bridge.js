// The Windows app's bridge (plan «Galaxy Survivor para Windows», 2026-12-13). The shell (src/lib.rs) injects it into
// every page its window loads, before the page's own scripts, with its version written in place of __VERSION__. Only
// on the game's own host and in the top frame does it leave `window.galaxyDesktop`, which the game reads
// (apps/web/src/pwa/desktop.ts):
// - full screen is the app window's own, read and set through Tauri, and F11 changes it (the game never sees F11);
// - every change is announced with the `galaxy-desktop-fullscreen` event, so the switch in Ajustes follows it;
// - `guard` tells the shell whether a run is on, so closing the app asks first, as the browser does with the tab;
// - WebView2's own right-click menu (back, reload, inspect) stays away, except in text fields.
// Tauri itself is only read when used: its global (`withGlobalTauri`) may come after this script. Other pages (a
// bank's 3-D Secure, say) get nothing from here, and the shell's capabilities let only this host call it.
(function (win) {
  'use strict';
  if (win.top !== win || win.location.host !== 'galaxysurvivor.es' || win.galaxyDesktop) return;

  var EVENT = 'galaxy-desktop-fullscreen';
  var told = null;

  function tauri() {
    var t = win.__TAURI__;
    if (!t) throw new Error('tauri_missing');
    return t;
  }

  function current() {
    return tauri().window.getCurrentWindow();
  }

  /** Announces the window's full screen when it changed since the last word. */
  function tell(on) {
    if (on !== told) {
      told = on;
      win.dispatchEvent(new win.CustomEvent(EVENT, { detail: on }));
    }
    return on;
  }

  function fullscreen() {
    return current()
      .isFullscreen()
      .then(function (on) {
        return on === true;
      });
  }

  function setFullscreen(on) {
    return current().setFullscreen(on === true).then(fullscreen).then(tell);
  }

  function guard(on) {
    try {
      tauri()
        .core.invoke('set_guard', { on: on === true })
        .catch(function () {});
    } catch {
      // Without Tauri there is no app to tell.
    }
  }

  win.galaxyDesktop = Object.freeze({ version: '__VERSION__', fullscreen: fullscreen, setFullscreen: setFullscreen, guard: guard });

  win.addEventListener(
    'keydown',
    function (e) {
      if (e.key !== 'F11') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      fullscreen()
        .then(function (on) {
          return setFullscreen(!on);
        })
        .catch(function () {});
    },
    true,
  );

  win.addEventListener('resize', function () {
    fullscreen()
      .then(tell)
      .catch(function () {});
  });

  win.addEventListener(
    'contextmenu',
    function (e) {
      var target = e.target;
      if (target && typeof target.closest === 'function' && target.closest('input, textarea, [contenteditable]')) return;
      e.preventDefault();
    },
    true,
  );
})(window);
