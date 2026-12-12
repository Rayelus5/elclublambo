// The Windows app's start page (plan «Galaxy Survivor para Windows», 2026-12-13), bundled with the shell. It checks
// that galaxysurvivor.es answers, lets the shell update itself (only here, so an update never interrupts a run), and
// then hands the window to the game. Without a connection it says so and keeps trying. A plain script: the shell's
// local CSP allows only its own files. It starts by itself inside the app; `window.galaxyStart` is for its tests.
(function (win, doc) {
  'use strict';

  var GAME = 'https://galaxysurvivor.es/galaxy';
  // A small file of the game, asked without CORS: any answer means the server is there.
  var PROBE = 'https://galaxysurvivor.es/galaxy/favicon.svg';
  var TIMES = { probe: 8000, update: 4000, retry: 10000 };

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

  function show(view) {
    doc.body.setAttribute('data-view', view);
  }

  function progress(downloaded, total) {
    var bar = doc.getElementById('progress');
    if (!bar) return;
    if (total) bar.value = Math.min(1, downloaded / total);
    else bar.removeAttribute('value');
  }

  /** The shell's calls (Tauri's global, `withGlobalTauri`). */
  function shell() {
    var tauri = win.__TAURI__;
    return {
      probe: function () {
        return within(win.fetch(PROBE, { mode: 'no-cors', cache: 'no-store' }), TIMES.probe).then(
          function () {
            return true;
          },
          function () {
            return false;
          },
        );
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
    };
  }

  /** One try: the server, then an update, then the game. Answers what it did: offline, updating or game. */
  function run(deps) {
    show('loading');
    return deps.probe().then(function (online) {
      if (!online) {
        show('offline');
        return 'offline';
      }
      return within(deps.checkUpdate(), TIMES.update)
        .catch(function () {
          return null;
        })
        .then(function (version) {
          if (!version) return 'game';
          show('updating');
          // On Windows the shell closes as its installer starts: this only resolves if the update fails.
          return deps.installUpdate(progress).then(
            function () {
              return 'updating';
            },
            function () {
              return 'game';
            },
          );
        })
        .then(function (outcome) {
          if (outcome === 'game') deps.go(GAME);
          return outcome;
        });
    });
  }

  /** Tries now, and again every few seconds while there is no connection; «Reintentar» tries at once. */
  function start(deps) {
    var round = 0;
    function attempt() {
      var mine = ++round;
      return run(deps).then(function (outcome) {
        if (outcome === 'offline') {
          deps.wait(TIMES.retry).then(function () {
            if (mine === round) attempt();
          });
        }
        return outcome;
      });
    }
    var retry = doc.getElementById('retry');
    if (retry) {
      retry.addEventListener('click', function () {
        attempt();
      });
    }
    return attempt();
  }

  win.galaxyStart = { run: run, start: start };
  if (win.__TAURI__) start(shell());
})(window, document);
