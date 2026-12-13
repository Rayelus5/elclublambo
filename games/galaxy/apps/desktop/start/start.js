// The Windows app's start page (plans «Galaxy Survivor para Windows» and «Pantalla de carga de la app de Windows»,
// 2026-12-13), bundled with the shell. It draws the loading screen «Salto» (scene.js), checks that the station answers,
// lets the shell update itself (only here, so an update never interrupts a run), and then hands the window to the game
// with the time the screen started: the app's bridge draws the same screen over the game and its bar goes on from
// there. Without a connection, or with the station down, it says so on the same screen and keeps trying. A plain
// script: the shell's local CSP allows only its own files. It starts by itself inside the app; `window.galaxyStart`
// is for its tests.
/* global galaxyScene */
(function (win, doc) {
  'use strict';

  // With its slash: the server sends /galaxy to /galaxy/ with a redirect that drops the query, and `arranque` with it.
  var GAME = 'https://galaxysurvivor.es/galaxy/';
  // The game's health, which allows this page's origin (apps/server/src/health.ts): ok, or the station is down.
  var HEALTH = 'https://galaxysurvivor.es/galaxy/api/health';
  // A small file of the game, asked without CORS: any answer, even Cloudflare's error page, means there is a network.
  var PROBE = 'https://galaxysurvivor.es/galaxy/favicon.svg';
  var TIMES = { probe: 8000, update: 4000, retry: 8000, tick: 50 };
  // The game's page counts the screen's 5 s from here; after a long wait offline, from a minute ago at most, so its
  // bar goes on from where this one was (src-tauri/bridge.js trusts two minutes).
  var LONGEST_WAIT = 60000;
  var FONTS = { bungee: 'fonts/bungee-latin.woff2', fredoka: 'fonts/fredoka-latin.woff2' };

  /** The promise, or a failure once `ms` pass. */
  function within(promise, ms) {
    return new Promise(function (resolve, reject) {
      var id = setTimeout(function () {
        reject(new Error('timeout'));
      }, ms);
      Promise.resolve(promise).then(
        function (value) {
          clearTimeout(id);
          resolve(value);
        },
        function (err) {
          clearTimeout(id);
          reject(err);
        },
      );
    });
  }

  /** Whether the station answers ('ok'), the network does but not the station ('down'), or nothing does ('offline'). */
  function health(fetch) {
    return within(fetch(HEALTH, { mode: 'cors', cache: 'no-store' }), TIMES.probe).then(
      function (res) {
        return res.ok ? 'ok' : 'down';
      },
      function () {
        return within(fetch(PROBE, { mode: 'no-cors', cache: 'no-store' }), TIMES.probe).then(
          function () {
            return 'down';
          },
          function () {
            return 'offline';
          },
        );
      },
    );
  }

  function reducedMotion() {
    return !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /** The shell's calls (Tauri's global, `withGlobalTauri`). */
  function shell() {
    var tauri = win.__TAURI__;
    return {
      health: function () {
        return health(win.fetch.bind(win));
      },
      checkUpdate: function () {
        return tauri.core.invoke('check_update');
      },
      installUpdate: function (onProgress) {
        var channel = new tauri.core.Channel();
        channel.onmessage = function (m) {
          onProgress(m.downloaded, m.total == null ? null : m.total);
        };
        return tauri.core.invoke('install_update', { onProgress: channel });
      },
      go: function (url) {
        win.location.replace(url);
      },
      wait: function (ms) {
        return new Promise(function (resolve) {
          setTimeout(resolve, ms);
        });
      },
      now: function () {
        return Date.now();
      },
      version: function () {
        return tauri.app.getVersion();
      },
    };
  }

  /**
   * Draws the screen and tries now; while there is no station it tries again every 8 s, and «Reintentar» tries at
   * once. Answers the first try's outcome: offline, down, updating or game.
   */
  function start(deps) {
    var t0 = deps.now();
    var scene = null;
    // The real step on (0 the signal, 1 the updates), or -1 when the bar is not the screen's own (offline, updating).
    var stage = 0;
    var round = 0;

    function drive() {
      if (stage >= 0) scene.progress(galaxyScene.pace(deps.now() - t0, stage));
    }

    function countDown(mine, left) {
      if (mine !== round) return;
      if (left <= 0) {
        attempt();
        return;
      }
      scene.countdown(left);
      deps.wait(1000).then(function () {
        countDown(mine, left - 1);
      });
    }

    /** One try: the station, then an update, then the game. */
    function attempt() {
      var mine = ++round;
      stage = 0;
      scene.countdown(null);
      return deps.health().then(function (state) {
        if (mine !== round) return state;
        if (state !== 'ok') {
          stage = -1;
          scene.view(state);
          countDown(mine, TIMES.retry / 1000);
          return state;
        }
        scene.view('loading');
        stage = 1;
        drive();
        return within(deps.checkUpdate(), TIMES.update)
          .catch(function () {
            return null;
          })
          .then(function (version) {
            if (!version) return 'game';
            stage = -1;
            scene.view('updating');
            scene.progress(0);
            // On Windows the shell closes as its installer starts: this only resolves if the update fails.
            return deps
              .installUpdate(function (done, total) {
                scene.progress(total ? done / total : 0);
              })
              .then(
                function () {
                  return 'updating';
                },
                function () {
                  return 'game';
                },
              );
          })
          .then(function (outcome) {
            if (outcome === 'game') {
              stage = 1;
              deps.go(GAME + '?arranque=' + Math.max(t0, deps.now() - LONGEST_WAIT));
            }
            return outcome;
          });
      });
    }

    return Promise.resolve()
      .then(function () {
        return deps.version();
      })
      .catch(function () {
        return '';
      })
      .then(function (version) {
        scene = galaxyScene.mount(doc.body, {
          version: version || '',
          fonts: FONTS,
          still: reducedMotion(),
          onRetry: function () {
            attempt();
          },
        });
        setInterval(drive, TIMES.tick);
        return attempt();
      });
  }

  win.galaxyStart = { health: health, start: start };
  if (win.__TAURI__) start(shell());
})(window, document);
