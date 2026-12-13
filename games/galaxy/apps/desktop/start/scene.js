// The Windows app's loading screen «Salto» (plan «Pantalla de carga de la app de Windows», 2026-12-13; the owner chose
// it among three mock-ups). One plain script for two pages: the app's local start page (start/index.html) and, over the
// game while it boots, the bridge (src-tauri/bridge.js). The app injects this file and the bridge inside one function,
// so nothing is left global on any page; on the start page `galaxyScene` is the start script's. Everything is built
// with the DOM and styled through the CSSOM: the game's CSP forbids <style> and inline style attributes in its HTML,
// not the CSSOM. Fonts come through FontFace under names of their own, so the game's own faces are never touched.
/* exported galaxyScene */
var galaxyScene = (function () {
  'use strict';

  /** The bar's story, real steps stretched to at least 5 s: [from this progress, the status line]. */
  var STEPS = [
    [0, 'Comprobando la señal'],
    [0.2, 'Buscando actualizaciones'],
    [0.38, 'Cargando la estación'],
    [0.93, 'Abriendo la estación'],
  ];
  /** Where each real step holds the bar until it is done: the signal, the updates, the game booting, the game ready. */
  var CAPS = [0.18, 0.36, 0.92, 1];

  var INK = '#f3f5ff';
  var SOLAR = '#ffc94a';
  var NOVA = '#ff6b7a';
  var MUTED = '#b9bfe6';
  var DIM = '#8890c4';
  var VOID = '#070a1c';
  var BUNGEE = "'GS Salto Bungee', 'Bungee', sans-serif";
  var FREDOKA = "'GS Salto Fredoka', 'Fredoka', sans-serif";
  var OUTLINE =
    '6px 0 #15163f, -6px 0 #15163f, 0 6px #15163f, 0 -6px #15163f, 4px 4px #15163f, -4px 4px #15163f, 4px -4px #15163f, -4px -4px #15163f, 0 14px 0 #0c0d2b, 0 26px 44px rgba(0,0,0,.55)';
  var FLAME = 'linear-gradient(90deg,#ffc94a,#ff9a3c)';
  var STRIPES = 'repeating-linear-gradient(135deg,#ff6b7a 0 14px,#e8435a 14px 28px)';
  var STAR_COLORS = ['#f3f5ff', '#bfe3ff', '#9b86ff', '#6fb7ff', '#ffc94a'];

  /** The game's Lumen probe (apps/web/src/arena/sprites/probe-art.ts, kept equal by a test): rides the bar's edge. */
  var LUMEN = {
    palette: { A: '#0b0c24', B: '#b9bfe6', C: '#f3f5ff', D: '#8890c4', E: '#bfe3ff', F: '#6fb7ff', G: '#ffc94a', H: '#6fe3ff', I: '#3a58e0', J: '#ff9a3c', K: '#c25f1c' },
    frames: [
      [
        '........................',
        '.......AAAA.............',
        '......ABBCBA............',
        '.......ACCBBA...........',
        '.......ABBBBBA..........',
        '........ABDDDBA.........',
        '........AACCCCEAA.......',
        '......AACCEEEEECEAA.....',
        '.....ACCEEEEEEFFFEEA....',
        '...AAACEEEEEEFAAAAAA....',
        '..AGGCEEEEEEFAACCHAEA...',
        '..AGGCEEEEEEFACHHHHA....',
        '..AGGCEEEEEEFAHHHHIA....',
        '..AGGEEEEEEEFAAHIIAEA...',
        '...AAACEEEEEEEAAAAAA....',
        '.....AEFEEEEEECCCEEA....',
        '......AAEFFFFFFFFAA.....',
        '........ACCCCCBAA.......',
        '........ACBBBDA.........',
        '.......ABBBBDA..........',
        '.......ACBDDA...........',
        '........AAAA............',
        '........................',
        '........................',
      ],
      [
        '........................',
        '.......AAAA.............',
        '......ABBCBA............',
        '.......ACCBBA...........',
        '.......ABBBBBA..........',
        '........ABDDDBA.........',
        '........AACCCCEAA.......',
        '......AACCEEEEECEAA.....',
        '.....ACCEEEEEEFFFEEA....',
        '...AAACEEEEEEFAAAAAA....',
        '..AJJCEEEEEEFAACCHAEA...',
        '..AJJCEEEEEEFACHHHHA....',
        '..AJJCEEEEEEFAHHHHIA....',
        '..AJJEEEEEEEFAAHIIAEA...',
        '...AAACEEEEEEEAAAAAA....',
        '.....AEFEEEEEECCCEEA....',
        '......AAEFFFFFFFFAA.....',
        '........ACCCCCBAA.......',
        '........ACBBBDA.........',
        '.......ABBBBDA..........',
        '.......ACBDDA...........',
        '........AAAA............',
        '........................',
        '........................',
      ],
      [
        '........................',
        '.......AAAA.............',
        '......ABBCBA............',
        '.......AICBBA...........',
        '.......ABBBBBA..........',
        '........ABDDDBA.........',
        '........AACCCCEAA.......',
        '......AACCEEEEECEAA.....',
        '.....ACCEEEEEEFFFEEA....',
        '...AAACEEEEEEFAAAAAA....',
        '..AGGCEEEEEEFAACCHAEA...',
        '..AGGCEEEEEEFACHHHHA....',
        '..AGGCEEEEEEFAHHHHIA....',
        '..AGGEEEEEEEFAAHIIAEA...',
        '...AAACEEEEEEEAAAAAA....',
        '.....AEFEEEEEECCCEEA....',
        '......AAEFFFFFFFFAA.....',
        '........ACCCCCBAA.......',
        '........ACBBBDA.........',
        '.......ABBBBDA..........',
        '.......AIBDDA...........',
        '........AAAA............',
        '........................',
        '........................',
      ],
      [
        '........................',
        '.......AAAA.............',
        '......ABBCBA............',
        '.......AICBBA...........',
        '.......ABBBBBA..........',
        '........ABDDDBA.........',
        '........AACCCCEAA.......',
        '......AACCEEEEECEAA.....',
        '.....ACCEEEEEEFFFEEA....',
        '...AAACEEEEEEFAAAAAA....',
        '..AKKCEEEEEEFAACCHAEA...',
        '..AKKCEEEEEEFACHHHHA....',
        '..AKKCEEEEEEFAHHHHIA....',
        '..AKKEEEEEEEFAAHIIAEA...',
        '...AAACEEEEEEEAAAAAA....',
        '.....AEFEEEEEECCCEEA....',
        '......AAEFFFFFFFFAA.....',
        '........ACCCCCBAA.......',
        '........ACBBBDA.........',
        '.......ABBBBDA..........',
        '.......AIBDDA...........',
        '........AAAA............',
        '........................',
        '........................',
      ],
    ],
  };
  /** The bar's progress `ms` after the scene started, with no step holding it. */
  function curve(ms) {
    var s = ms / 1000;
    if (s <= 0) return 0;
    if (s >= 5) return 1;
    if (s < 0.8) return 0.2 * (s / 0.8);
    if (s < 1.5) return 0.2 + 0.18 * ((s - 0.8) / 0.7);
    if (s < 4.4) return 0.38 + 0.55 * (1 - Math.pow(1 - (s - 1.5) / 2.9, 1.6));
    return Math.min(1, 0.93 + 0.07 * ((s - 4.4) / 0.6));
  }

  /** Where the bar goes `ms` after the scene started, while the real step `stage` (0 to 3) is on. */
  function pace(ms, stage) {
    return Math.min(curve(ms), CAPS[stage]);
  }

  function el(tag, css, text) {
    var e = document.createElement(tag);
    Object.assign(e.style, css);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function cover(css) {
    return Object.assign({ position: 'absolute', left: '0', top: '0', right: '0', bottom: '0' }, css);
  }

  /** The scene's two faces, from the page's own address for them. */
  function loadFonts(urls) {
    var faces = [];
    if (typeof FontFace !== 'function' || !document.fonts) return faces;
    [
      ['GS Salto Bungee', urls.bungee, {}],
      ['GS Salto Fredoka', urls.fredoka, { weight: '300 700' }],
    ].forEach(function (f) {
      try {
        // `block`: the text waits for its face (a few ms, it is cached) instead of flashing another font.
        var face = new FontFace(f[0], 'url(' + f[1] + ')', Object.assign({ display: 'block' }, f[2]));
        document.fonts.add(face);
        face.load().catch(function () {});
        faces.push(face);
      } catch {
        // The fallback font then.
      }
    });
    return faces;
  }

  /** The Lumen's four frames, each on a canvas of its own. */
  function paintSprites() {
    return LUMEN.frames.map(function (rows) {
      var c = document.createElement('canvas');
      c.width = 24;
      c.height = 24;
      var g = c.getContext('2d');
      if (!g) return null;
      rows.forEach(function (row, y) {
        for (var x = 0; x < row.length; x++) {
          if (row[x] === '.') continue;
          g.fillStyle = LUMEN.palette[row[x]];
          g.fillRect(x, y, 1, 1);
        }
      });
      return c;
    });
  }

  function newStar(anywhere) {
    return {
      x: (Math.random() - 0.5) * 2,
      y: (Math.random() - 0.5) * 2,
      z: anywhere ? Math.random() : 1,
      c: STAR_COLORS[Math.floor(Math.pow(Math.random(), 2) * STAR_COLORS.length)],
    };
  }

  /**
   * Draws the scene on `host` and returns its handle. `opts`: `version` (the app's), `fonts` ({ bungee, fredoka }
   * addresses), `still` (reduced motion: nothing moves, the bar jumps), `from` (the progress it already showed on the
   * page before: it goes on from there, with no fade in) and `onRetry` («Reintentar»).
   */
  function mount(host, opts) {
    var still = !!opts.still;
    var faces = loadFonts(opts.fonts);
    var mode = 'loading';
    var target = opts.from || 0;
    var shownP = target;
    var ending = false;
    var gone = false;
    var raf = 0;
    var last = 0;
    var painted = '';

    var root = el('div', {
      position: 'fixed',
      left: '0',
      top: '0',
      right: '0',
      bottom: '0',
      zIndex: '2147483647',
      overflow: 'hidden',
      background: VOID,
      color: INK,
      fontFamily: FREDOKA,
      lineHeight: '1.2',
      textAlign: 'left',
      userSelect: 'none',
      cursor: 'default',
    });
    root.setAttribute('data-galaxy-scene', '');

    var sky = el('canvas', cover({ display: 'block', width: '100%', height: '100%', maxWidth: 'none' }));
    sky.setAttribute('aria-hidden', 'true');
    var vignette = el('div', cover({ pointerEvents: 'none', background: 'radial-gradient(ellipse 60% 55% at 50% 46%, rgba(7,10,28,0) 0%, rgba(7,10,28,.55) 70%, rgba(7,10,28,.9) 100%)' }));
    vignette.setAttribute('aria-hidden', 'true');

    // The composition is the mock-up's 1920×1080, scaled to fit the window; the sky covers the whole window.
    var stage = el('div', {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: '1920px',
      height: '1080px',
      boxSizing: 'border-box',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '92px',
      paddingBottom: '40px',
      transformOrigin: '50% 50%',
    });

    var logo = el('div', { position: 'relative', textAlign: 'center' });
    var h1 = el('h1', { margin: '0', fontFamily: BUNGEE, fontWeight: '400', fontSize: '196px', lineHeight: '.86', letterSpacing: '.01em' });
    h1.append(el('span', { display: 'block', color: INK, textShadow: OUTLINE }, 'Galaxy'), el('span', { display: 'block', color: SOLAR, textShadow: OUTLINE }, 'Survivor'));
    var braille = el(
      'div',
      { marginTop: '26px', font: "34px/1 'Segoe UI Symbol', 'Noto Sans Symbols 2', monospace", letterSpacing: '.14em', color: '#bfe3ff', textShadow: '0 0 18px rgba(150,205,255,.75)' },
      '⠛⠁⠇⠁⠭⠽ ⠎⠥⠗⠧⠊⠧⠕⠗',
    );
    braille.setAttribute('aria-hidden', 'true');
    logo.append(h1, braille);

    var lower = el('div', { width: '960px', display: 'flex', flexDirection: 'column', gap: '22px' });
    var row = el('div', { position: 'relative', display: 'flex', alignItems: 'center', gap: '26px' });
    var bar = el('div', { position: 'relative', flex: '1', height: '34px', borderRadius: '17px', background: '#0b0c24', boxShadow: 'inset 0 0 0 3px #20234f, 0 6px 0 #05061a' });
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', 'Carga de la app');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    bar.setAttribute('aria-valuenow', '0');
    var fill = el('div', { position: 'absolute', left: '5px', top: '5px', bottom: '5px', width: '0', borderRadius: '12px' });
    var probe = el('canvas', { position: 'absolute', top: '-31px', width: '120px', height: '96px', maxWidth: 'none', imageRendering: 'pixelated' });
    probe.width = 120;
    probe.height = 96;
    probe.setAttribute('aria-hidden', 'true');
    bar.append(fill, probe);
    var pct = el('div', { width: '118px', flex: 'none', fontFamily: BUNGEE, fontSize: '34px', textAlign: 'right' }, '0 %');
    row.append(bar, pct);

    var status = el('p', { margin: '0', fontSize: '26px', fontWeight: '500', color: MUTED }, STEPS[0][1]);
    status.setAttribute('role', 'status');
    var sub = el('p', { margin: '-10px 0 0', fontSize: '20px', color: DIM, display: 'none' }, 'Se abrirá sola al terminar');

    var panel = el('div', { display: 'none', alignItems: 'center', gap: '36px', padding: '26px 32px', borderRadius: '22px', background: 'rgba(24,26,61,.86)', boxShadow: 'inset 0 0 0 3px #2b2e63, 0 8px 0 #0b0c24' });
    panel.setAttribute('role', 'alert');
    var texts = el('div', { flex: '1', display: 'flex', flexDirection: 'column', gap: '8px' });
    var title = el('h2', { margin: '0', fontFamily: BUNGEE, fontWeight: '400', fontSize: '38px', lineHeight: '1.1', color: NOVA });
    var body = el('p', { margin: '0', fontSize: '22px', lineHeight: '1.35', color: MUTED });
    var wait = el('p', { margin: '0', fontSize: '18px', color: DIM }, 'Probando la señal');
    texts.append(title, body, wait);
    var retry = el(
      'button',
      { flex: 'none', minHeight: '64px', padding: '0 34px', border: '0', borderRadius: '18px', fontFamily: BUNGEE, fontSize: '24px', color: '#3a1700', background: SOLAR, boxShadow: 'inset 0 -7px 0 #ff9a3c, 0 7px 0 #c25f1c', cursor: 'pointer', outline: 'none' },
      'Reintentar',
    );
    retry.type = 'button';
    retry.addEventListener('click', function () {
      opts.onRetry();
    });
    retry.addEventListener('focus', function () {
      var keyboard = true;
      try {
        keyboard = retry.matches(':focus-visible');
      } catch {
        // An engine without :focus-visible: always show the ring.
      }
      if (keyboard) {
        retry.style.outline = '4px solid #bfe3ff';
        retry.style.outlineOffset = '4px';
      }
    });
    retry.addEventListener('blur', function () {
      retry.style.outline = 'none';
    });
    retry.addEventListener('pointerdown', function () {
      retry.style.transform = 'translateY(3px)';
    });
    ['pointerup', 'pointerleave'].forEach(function (type) {
      retry.addEventListener(type, function () {
        retry.style.transform = '';
      });
    });
    panel.append(texts, retry);

    lower.append(row, status, sub, panel);
    stage.append(logo, lower);
    var version = el('p', { position: 'absolute', margin: '0', color: DIM, fontSize: '18px' }, 'Versión ' + opts.version);
    root.append(sky, vignette, stage);
    // The start page asks the app for it; without an answer the corner stays empty.
    if (opts.version) root.append(version);

    var stars = [];
    for (var i = 0; i < 460; i++) stars.push(newStar(true));
    var sprites = paintSprites();
    var skyG = sky.getContext('2d');
    var probeG = probe.getContext('2d');

    function lost() {
      return mode === 'offline' || mode === 'down';
    }

    function stepAt(p) {
      var text = STEPS[0][1];
      for (var k = 0; k < STEPS.length; k++) if (p + 1e-9 >= STEPS[k][0]) text = STEPS[k][1];
      return text;
    }

    function paint() {
      var p = shownP;
      var off = lost();
      fill.style.width = 'calc(' + p * 100 + '% - ' + p * 10 + 'px)';
      probe.style.left = 'calc(' + p * 100 + '% - ' + (70 + p * 10) + 'px)';
      var n = Math.round(p * 100);
      var key = n + mode;
      if (key === painted) return;
      painted = key;
      bar.setAttribute('aria-valuenow', String(n));
      pct.textContent = n + ' %';
      pct.style.color = off ? NOVA : SOLAR;
      fill.style.background = off ? STRIPES : FLAME;
      fill.style.boxShadow = 'inset 0 -6px 0 ' + (off ? '#9c2238' : '#c25f1c') + ', inset 0 4px 0 rgba(255,255,255,.35)';
      probe.style.opacity = off ? '0.55' : '1';
      status.textContent = mode === 'updating' ? 'Actualizando la app' : stepAt(p);
    }

    function layout() {
      var w = window.innerWidth || 1920;
      var h = window.innerHeight || 1080;
      var k = Math.min(w / 1920, h / 1080);
      stage.style.transform = 'translate(-50%, -50%) scale(' + k + ')';
      version.style.right = Math.round(44 * k) + 'px';
      version.style.bottom = Math.round(34 * k) + 'px';
      version.style.fontSize = Math.max(12, Math.round(18 * k)) + 'px';
      var r = Math.min(window.devicePixelRatio || 1, 2);
      sky.width = Math.round(w * r);
      sky.height = Math.round(h * r);
      if (still) drawAll(0);
    }

    function drawSky(dt, speed, dim) {
      if (!skyG) return;
      var g = skyG;
      var W = sky.width;
      var H = sky.height;
      var cx = W / 2;
      var cy = H * 0.46;
      var u = H / 1080;
      g.globalAlpha = 1;
      g.fillStyle = VOID;
      g.fillRect(0, 0, W, H);
      var neb = function (x, y, r, col) {
        var gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, col);
        gr.addColorStop(1, 'rgba(7,10,28,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, W, H);
      };
      neb(cx - 380 * u, cy - 120 * u, 760 * u, dim ? 'rgba(80,40,70,.22)' : 'rgba(114,89,238,.24)');
      neb(cx + 460 * u, cy + 180 * u, 680 * u, 'rgba(71,103,242,.16)');
      g.lineCap = 'round';
      for (var s = 0; s < stars.length; s++) {
        var st = stars[s];
        var z0 = st.z;
        st.z -= speed * dt;
        if (st.z <= 0.02) {
          stars[s] = newStar(false);
          continue;
        }
        var k0 = 0.5 / z0;
        var k1 = 0.5 / st.z;
        var x0 = cx + st.x * W * k0 * 0.5;
        var y0 = cy + st.y * H * k0 * 0.5;
        var x1 = cx + st.x * W * k1 * 0.5;
        var y1 = cy + st.y * H * k1 * 0.5;
        g.globalAlpha = Math.min(1, (1 - st.z) * 1.4) * (dim ? 0.35 + (still ? 0.1 : Math.random() * 0.25) : 1);
        g.strokeStyle = dim ? DIM : st.c;
        g.lineWidth = (1 + (1 - st.z) * 2.4) * u;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1 + (x1 - x0) * 0.001, y1 + 0.01);
        g.stroke();
      }
      g.globalAlpha = 1;
    }

    function drawProbe(now, off) {
      if (!probeG) return;
      var g = probeG;
      g.clearRect(0, 0, 120, 96);
      g.imageSmoothingEnabled = false;
      var sprite = sprites[still ? 0 : Math.floor(now / 125) % 4];
      if (!off && !still) {
        for (var k = 0; k < 5; k++) {
          g.fillStyle = k % 2 ? '#ff9a3c' : SOLAR;
          var len = 8 + ((now / 40 + k * 7) % 14);
          g.fillRect(28 - len, 36 + k * 4, len, 4);
        }
      }
      var jitter = off && !still && Math.random() < 0.3 ? (Math.random() - 0.5) * 8 : 0;
      if (sprite) g.drawImage(sprite, 24 + jitter, 0, 96, 96);
    }

    function drawAll(now) {
      var off = lost();
      var speed = still ? 0 : off ? 0.04 : 0.12 + shownP * 1.1 + (ending ? 3 : 0);
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      drawSky(dt, speed, off);
      drawProbe(now, off);
    }

    function frame(now) {
      if (gone) return;
      if (target > shownP) shownP = Math.min(target, shownP + Math.max(0.002, (target - shownP) * 0.12));
      paint();
      drawAll(now);
      raf = requestAnimationFrame(frame);
    }

    function progress(p) {
      target = Math.max(0, Math.min(1, p));
      // Forward the bar glides; back (an update starting at 0) or with reduced motion it jumps.
      if (still || target < shownP) {
        shownP = target;
        paint();
      }
    }

    function view(v) {
      mode = v;
      var off = lost();
      // A stalled bar shows a stub of its red stripes even right at the start.
      if (off && shownP < 0.12) shownP = target = 0.12;
      status.style.display = off ? 'none' : '';
      sub.style.display = v === 'updating' ? '' : 'none';
      panel.style.display = off ? 'flex' : 'none';
      if (v === 'offline') {
        title.textContent = 'Sin conexión';
        body.textContent = 'Tu sonda ha perdido la señal con la estación. Comprueba tu conexión a internet';
      } else if (v === 'down') {
        title.textContent = 'La estación no responde';
        body.textContent = 'Nuestro servidor no contesta ahora mismo. Suele volver en unos minutos';
      }
      painted = '';
      paint();
    }

    function countdown(s) {
      wait.textContent = s === null || s === undefined ? 'Probando la señal' : 'Lo volvemos a intentar en ' + s + ' s';
    }

    function finish() {
      target = 1;
      if (still) {
        shownP = 1;
        paint();
        root.style.opacity = '0';
        return Promise.resolve();
      }
      ending = true;
      return new Promise(function (resolve) {
        setTimeout(function () {
          shownP = 1;
          paint();
          root.style.transition = 'opacity 600ms ease-in';
          root.style.opacity = '0';
          setTimeout(resolve, 600);
        }, 300);
      });
    }

    function remove() {
      gone = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', layout);
      if (root.parentNode) root.parentNode.removeChild(root);
      faces.forEach(function (face) {
        try {
          document.fonts.delete(face);
        } catch {
          // Already gone.
        }
      });
    }

    window.addEventListener('resize', layout);
    host.appendChild(root);
    layout();
    paint();
    if (!still) {
      if (!opts.from) {
        // A fresh start comes out of the dark; a page that goes on from another shows at once.
        root.style.opacity = '0';
        requestAnimationFrame(function () {
          root.style.transition = 'opacity 500ms ease-out';
          root.style.opacity = '1';
        });
      }
      raf = requestAnimationFrame(frame);
    }

    return { root: root, progress: progress, view: view, countdown: countdown, finish: finish, remove: remove };
  }

  return { pace: pace, mount: mount, LUMEN: LUMEN };
})();
