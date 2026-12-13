// The Windows app's bridge (plan «Galaxy Survivor para Windows», 2026-12-13). The shell (src/lib.rs) injects it into
// every page its window loads, before the page's own scripts, with its version written in place of __VERSION__. Only
// on the game's own host and in the top frame does it leave `window.galaxyDesktop`, which the game reads
// (apps/web/src/pwa/desktop.ts):
// - full screen is the app window's own, read and set through Tauri, and F11 changes it (the game never sees F11);
// - every change is announced with the `galaxy-desktop-fullscreen` event, so the switch in Ajustes follows it;
// - `guard` tells the shell whether a run is on, so closing the app asks first, as the browser does with the tab;
// - WebView2's own right-click menu (back, reload, inspect) stays away, except in text fields;
// - the loading screen «Salto» (plan «Pantalla de carga de la app de Windows», 2026-12-13; ../start/scene.js, which
//   the shell puts in front of this file inside one function) goes on over the game when the start page sent the
//   window here, and fades into the game once it is ready.
// Tauri itself is only read when used: its global (`withGlobalTauri`) may come after this script. Other pages (a
// bank's 3-D Secure, say) get nothing from here, and the shell's capabilities let only this host call it.
/* global galaxyScene */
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

  /**
   * Closes the app as its window's X does, so the usual close runs (it would ask during a run). The game asks first
   * (Esc on the title or sign-in screen, plan «Salir del juego con Esc en la app de Windows»). Never rejects.
   */
  function quit() {
    try {
      return current()
        .close()
        .then(
          function () {},
          function () {},
        );
    } catch {
      // Without Tauri there is no app to close.
      return Promise.resolve();
    }
  }

  win.galaxyDesktop = Object.freeze({
    version: '__VERSION__',
    fullscreen: fullscreen,
    setFullscreen: setFullscreen,
    guard: guard,
    quit: quit,
  });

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

  // The start page's address for coming back, and the loading screen's times: at least 5 s from the start page's own
  // start; the game's page loaded within 2 min (its code is big, and a slow connection takes long, which is no station
  // down) and its word within 20 s of that; 8 s before trying again; and a start time trusted for 2 min.
  var START = 'http://tauri.localhost/index.html';
  var MIN_MS = 5000;
  var ARRIVE_MS = 120000;
  var READY_MS = 20000;
  var RETRY_MS = 8000;
  var TRUST_MS = 120000;

  /** The start page's time in `?arranque=`, taken off the address before the game reads it; null without one. */
  function takeStart() {
    var loc = win.location;
    var params = new URLSearchParams(loc.search || '');
    if (!params.has('arranque')) return null;
    var raw = params.get('arranque');
    params.delete('arranque');
    var rest = params.toString();
    try {
      win.history.replaceState(win.history.state, '', loc.pathname + (rest ? '?' + rest : '') + (loc.hash || ''));
    } catch {
      // The game then sees the parameter, and ignores it.
    }
    var now = Date.now();
    var t = /^[0-9]+$/.test(raw) ? Number(raw) : NaN;
    return t <= now && t >= now - TRUST_MS ? t : now;
  }

  /** Draws the loading screen over the game, from the start page's `t0`, until the game is ready or fails to come. */
  function loadingScreen(t0) {
    var doc = win.document;
    var scene = null;
    var ready = false;
    var over = false;
    var failed = false;
    // What loaded is not the game: it will never say it is ready.
    var stranger = false;
    var arrived = false;
    var timer = 0;
    // Each countdown's own number: a newer one, or the game coming after all, stops the older.
    var round = 0;
    var still = !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);

    function elapsed() {
      return Date.now() - t0;
    }

    function back() {
      win.location.replace(START);
    }

    function drive() {
      if (!scene || over || failed) return;
      scene.progress(galaxyScene.pace(elapsed(), ready ? 3 : 2));
      if (ready && elapsed() >= MIN_MS) {
        over = true;
        clearInterval(timer);
        scene.finish().then(function () {
          scene.remove();
        });
      }
    }

    function countDown(left, mine) {
      if (mine !== round || !failed) return;
      if (left <= 0) {
        back();
        return;
      }
      scene.countdown(left);
      setTimeout(function () {
        countDown(left - 1, mine);
      }, 1000);
    }

    /** What loaded is not the game (Cloudflare's error page, say), or the game never showed: the station is down. */
    function fail() {
      if (!scene || over || failed) return;
      failed = true;
      clearInterval(timer);
      scene.view('down');
      countDown(RETRY_MS / 1000, ++round);
    }

    /** The game said it is ready after the wait ran out: the countdown stops and the screen goes on. */
    function recover() {
      if (!failed || stranger || over) return;
      failed = false;
      round++;
      scene.view('loading');
      timer = setInterval(drive, 50);
    }

    function mount(host) {
      scene = galaxyScene.mount(host, {
        version: '__VERSION__',
        fonts: { bungee: '/galaxy/fonts/bungee-latin.woff2', fredoka: '/galaxy/fonts/fredoka-latin.woff2' },
        still: still,
        from: galaxyScene.pace(elapsed(), 1),
        onRetry: back,
      });
      timer = setInterval(drive, 50);
      drive();
    }

    // This script runs as the page's document is created, maybe before its first element.
    if (doc.documentElement) {
      mount(doc.documentElement);
    } else {
      var watch = new MutationObserver(function () {
        if (!doc.documentElement) return;
        watch.disconnect();
        mount(doc.documentElement);
      });
      watch.observe(doc, { childList: true });
    }

    win.addEventListener('galaxy-ready', function () {
      ready = true;
      recover();
      drive();
    });
    // The page is loaded once its scripts (the game's code) have come and run.
    doc.addEventListener('DOMContentLoaded', function () {
      arrived = true;
      if (!doc.getElementById('root')) {
        stranger = true;
        fail();
        return;
      }
      setTimeout(function () {
        if (ready || over || failed) return;
        var root = doc.getElementById('root');
        if (root && root.childElementCount > 0) {
          // The game is on screen but never said so (an old copy of it, say): the screen goes anyway.
          ready = true;
          drive();
        } else {
          fail();
        }
      }, READY_MS);
    });
    setTimeout(function () {
      if (!arrived) fail();
    }, ARRIVE_MS);
  }

  var started = takeStart();
  if (started !== null) loadingScreen(started);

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
