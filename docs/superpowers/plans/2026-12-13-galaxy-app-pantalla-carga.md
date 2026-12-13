# App de Windows: pantalla de carga «Salto», plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** que la app de Windows 1.0.2 abra con la escena «Salto». La escena sigue sin cortes encima del juego hasta que este avisa de que está listo, con un mínimo de 5 segundos. Sin conexión, sin servidor o actualizando, el aviso sale en esa misma pantalla. Además se arreglan los fallos de la revisión final.

**Arquitectura:**
- La escena vive en un solo script, `apps/desktop/start/scene.js` (DOM y estilos por CSSOM). La usan:
  - la página de inicio local;
  - el puente inyectado en el juego, que la monta encima y la quita al recibir `galaxy-ready`.
- Al pasar de la página de inicio al juego, la hora de arranque viaja en `?arranque=<ms>`; el puente la quita de la dirección.
- El servidor deja que la app lea `/galaxy/api/health` con CORS para distinguir «Sin conexión» de «La estación no responde».

**Tecnología:**
- La app: Tauri 2.13 (Rust), JS plano en la app.
- El juego y la portada: React 19 y TypeScript.
- El servidor: Fastify 5.
- Tests: Vitest (jsdom en el proyecto `web`, Node en `unit`) y `cargo test`, solo en CI.

**Spec:** `docs/superpowers/specs/2026-12-13-galaxy-app-pantalla-carga-design.md`

**Maqueta de referencia:** `.superpowers/sdd/2026-12-13-galaxy-app-pantalla-carga/maqueta-salto.dc.html`, copia del tablero «Salto» aprobado. De ahí salen los colores, los tamaños, las estrellas, la sonda y la curva de la barra.

## Restricciones globales

- **Copia** en español y de «tú». Los títulos no llevan punto final ni `· : — → //`, y no hay flechas de texto. Los textos exactos están en las tareas.
- **CSP del juego** (`style-src 'self'`, `font-src 'self'`): la escena no crea `<style>` ni usa `setAttribute('style')`. Todo va por CSSOM (`el.style.x = …`), y las fuentes con `FontFace`.
- **La escena no deja variables globales** en páginas de terceros. La app inyecta `(function(){ scene.js; bridge.js })()`.
- **PRE:** solo lectura, sin cuentas de prueba. Nunca se toca `main`. Se fusiona solo con todo en verde (`--match-head-commit`) y después se vigila `preproduction`.
- **Tests:**
  - Vitest de un archivo cada vez, nunca la suite entera sin filtrar;
  - nunca integración ni E2E en local;
  - Rust solo en CI.
- **Probar la app instalada en este PC:**
  - copiar antes «Galaxy Survivor.lnk» de Inicio (es la PWA del propietario) y reponerlo después;
  - cerrar solo los PID propios, nunca `taskkill /IM`.
- **Una nota de versión por día:** la 1.7 (13/12) gana la línea si la 1.0.2 sale el 13/12; si no, va en la nota de ese día.
- **Capturas:** de la app a 1920×1080, la pantalla de este PC, y del aviso de la portada a 1280, 1600, 1920 y 2560 (`check.mjs`).

## Puntos de revisión

1. **El juego carga pero nunca avisa de «listo»** (un error de JS, o un shell en caché sin el aviso). La escena se funde a los 20 s y nunca se queda colgada. Lo cubre la Tarea 6.
2. **Lo que carga no es el juego** (el 502 o 530 de Cloudflare, sin `#root`). Sale «La estación no responde», y «Reintentar» o la cuenta atrás vuelven a la página de inicio. Tarea 6.
3. **`?arranque` no puede llegar al router ni quedarse en la dirección:** se quita antes de que arranque el juego y se conservan la ruta, el resto de parámetros y el `#`. Tarea 6.
4. **Movimiento reducido:** estrellas quietas, la barra salta a su valor y `finish()` se resuelve al momento. Tarea 4.
5. **La cabecera CORS de salud es exactamente `http://tauri.localhost`**, nunca `*`, también en el 503. Tarea 1.

---

## PR A `feature/galaxy-app-carga-juego`: juego, servidor y portada

### Tarea 1: el servidor deja que la app lea su salud

**Archivos:**
- Modificar: `games/galaxy/packages/shared/src/links.ts`, para añadir `DESKTOP_APP_ORIGIN`.
- Modificar: `games/galaxy/apps/server/src/health.ts`.
- Test: `games/galaxy/apps/server/test/unit/health-app.test.ts`, nuevo.

**Interfaces:**
- Produce: `export const DESKTOP_APP_ORIGIN = 'http://tauri.localhost'` (en `@galaxy/shared`).
- Produce: `GET /galaxy/api/health` con `access-control-allow-origin: http://tauri.localhost` y `cache-control: no-store`, en el 200 y en el 503.

- [ ] **Paso 1: test en rojo.** `describe('la salud del servidor para la app de Windows')`:
  - `test('responde a la app con su origen y sin caché')`: Fastify con `registerHealth(app, db)`, donde `db` es un `new Kysely<DB>({ dialect: { createAdapter: () => new PostgresAdapter(), createDriver: () => new DummyDriver(), createIntrospector: (d) => new PostgresIntrospector(d), createQueryCompiler: () => new PostgresQueryCompiler() } })`. `inject GET /galaxy/api/health` da 200, `headers['access-control-allow-origin'] === DESKTOP_APP_ORIGIN` y `headers['cache-control'] === 'no-store'`.
  - `test('también cuando la base de datos no responde')`: con `db = { getExecutor() { throw new Error('down') } } as unknown as Kysely<DB>` da 503 y las mismas dos cabeceras.
  - `test('el origen es exactamente el de la app')`: `DESKTOP_APP_ORIGIN === 'http://tauri.localhost'`.
- [ ] **Paso 2:** `pnpm -C games/galaxy exec vitest run --project unit apps/server/test/unit/health-app.test.ts`. Esperado: falla por la cabecera, que no existe.
- [ ] **Paso 3:** en `registerHealth`, poner las dos cabeceras con `reply.header(…)` antes de responder, en ambos caminos. Comentario en inglés: la sonda de la app de Windows, desde `http://tauri.localhost`.
- [ ] **Paso 4:** el mismo comando. Esperado: 3 en verde.
- [ ] **Paso 5:** commit `feat(galaxy): la app de Windows puede preguntar por la salud del servidor`.

### Tarea 2: el juego avisa de que está listo

**Archivos:**
- Modificar: `games/galaxy/apps/web/src/pwa/desktop.ts`.
- Crear: `games/galaxy/apps/web/src/pwa/ReadySignal.tsx`.
- Modificar: `games/galaxy/apps/web/src/App.tsx`, para pintar `<ReadySignal />` junto a `<MusicStarter />`.
- Test: `games/galaxy/apps/web/test/desktop.test.ts`, que ya existe; se le añaden casos.

**Interfaces:**
- Produce: `export const DESKTOP_READY_EVENT = 'galaxy-ready'`.
- Produce: `export function announceReady(win: Window = window): void`, en `desktop.ts`:
  - no hace nada fuera de la app (`desktopApp(win) === null`);
  - en la app, una sola vez por ventana (`WeakSet<Window>`) y tras dos `requestAnimationFrame`, dispara `new Event(DESKTOP_READY_EVENT)` en `win`.
- Produce: `export function ReadySignal(): null`. Usa `useMe()` y, cuando `isPending` es falso, llama a `announceReady()` en un efecto.

- [ ] **Paso 1: tests en rojo**, en `describe('el aviso de listo para la app de Windows')`:
  - `test('fuera de la app no avisa de nada')`: sin `galaxyDesktop`, tras 2 fotogramas, ningún evento `galaxy-ready`.
  - `test('en la app avisa una sola vez y ya pintado')`: con el `galaxyDesktop` falso de los tests existentes, `announceReady()` dos veces:
    - antes de los fotogramas, 0 eventos;
    - tras 2 fotogramas, exactamente 1.
  - `test('la primera pantalla avisa al dejar la espera de la sesión')`: `<ReadySignal />` dentro de un `QueryClientProvider` con `setQueryData(ME_KEY, null)`. Tras 2 fotogramas, 1 evento.
- [ ] **Paso 2:** `pnpm -C games/galaxy exec vitest run --project web apps/web/test/desktop.test.ts`. Esperado: falla porque `announceReady` no existe.
- [ ] **Paso 3:** implementar según las Interfaces y añadir `<ReadySignal />` en `App`.
- [ ] **Paso 4:** el mismo comando. Esperado: todo en verde, también los casos que ya había.
- [ ] **Paso 5:** commit `feat(galaxy): el juego avisa a la app de Windows cuando su primera pantalla está pintada`.

### Tarea 3: el paso de Edge en la portada, y el PR A

**Archivos:**
- Modificar: `games/galaxy/apps/landing/src/i18n/types.ts`, con `desktop.keep: [string, string, string, string]`.
- Modificar: `games/galaxy/apps/landing/src/i18n/es.ts`, con `keep: ['Si el navegador te avisa, elige', 'Conservar', 'y luego', 'Conservar de todos modos']`.
- Modificar: `games/galaxy/apps/landing/src/render/home.ts` (`desktopNotice`). Los pasos quedan en este orden: keep, open, warn, login. Keep se arma como warn, con dos `<b>`.
- Test: `games/galaxy/apps/landing/test/render.test.ts` (`'al descargar la app, un aviso cuenta qué hacer con el aviso de Windows'`).

- [ ] **Paso 1: test en rojo.** Los `<li>` esperados pasan a 4, y el primero es `'Si el navegador te avisa, elige Conservar y luego Conservar de todos modos'`.
- [ ] **Paso 2:** `pnpm -C games/galaxy exec vitest run --project unit apps/landing/test/render.test.ts`. Esperado: falla, porque hay 3 pasos.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando en verde. Después, `pnpm -C games/galaxy -F @galaxy/landing typecheck` y `node games/galaxy/apps/landing/scripts/check.mjs`, que debe acabar en «all good». Revisar las capturas `windows-*-notice.png`.
- [ ] **Paso 5:** commit `feat(galaxy): el aviso de descarga explica la retención de Edge`.
- [ ] **Paso 6:** abrir el PR A hacia `develop` con el diseño y este plan. Con todo en verde, fusionar con `--match-head-commit` y vigilar `preproduction`.
- [ ] **Paso 7:** comprobación en PRE, solo lectura:
  - `curl -s -D - -o /dev/null https://galaxysurvivor.es/galaxy/api/health` lleva `access-control-allow-origin: http://tauri.localhost`;
  - la portada lleva el paso nuevo.

## PR B `feature/galaxy-app-carga`: la app 1.0.2

### Tarea 4: la escena «Salto»

**Archivos:**
- Crear: `games/galaxy/apps/desktop/start/scene.js`.
- Test: `games/galaxy/apps/desktop/test/scene.test.ts`.

**Interfaces:**
- Produce `var galaxyScene = { pace, mount, LUMEN }`. Es un script plano: en la página de inicio queda global, y dentro de la función de la app queda local.
- `pace(ms: number, stage: 0 | 1 | 2 | 3): number`: el progreso objetivo, de 0 a 1.
  - Curva base:
    - lineal hasta 0,2 a los 800 ms;
    - lineal hasta 0,38 a los 1500 ms;
    - con salida suave (`1 - (1 - x)^1.6`) hasta 0,93 a los 4400 ms;
    - lineal hasta 1 a los 5000 ms.
  - Tope por etapa: `[0.18, 0.36, 0.92, 1]`.
  - Resultado: `min(curva, tope)`.
- `mount(host: Element, opts): Scene`, con `opts = { version: string, fonts: { bungee: string, fredoka: string }, still: boolean, from?: number, onRetry(): void }`.
- `Scene`:
  - `progress(p)`: el objetivo; lo mostrado se acerca en cada fotograma, o salta si `still`;
  - `view(v: 'loading' | 'updating' | 'offline' | 'down')`;
  - `countdown(s: number | null)`;
  - `finish(): Promise<void>`: el salto y un fundido de 600 ms, o al momento si `still`;
  - `remove()`;
  - `readonly root: HTMLElement`, con `data-galaxy-scene`.
- **Textos exactos:**
  - Estados según el progreso mostrado:

    | Desde | Texto |
    |---|---|
    | 0 | «Comprobando la señal» |
    | 0,2 | «Buscando actualizaciones» |
    | 0,38 | «Cargando la estación» |
    | 0,93 | «Abriendo la estación» |

  - `updating`: «Actualizando la app» y «Se abrirá sola al terminar».
  - `offline`: h2 «Sin conexión» y «Tu sonda ha perdido la señal con la estación. Comprueba tu conexión a internet».
  - `down`: h2 «La estación no responde» y «Nuestro servidor no contesta ahora mismo. Suele volver en unos minutos».
  - Cuenta atrás: «Lo volvemos a intentar en N s», o «Probando la señal» con `null`.
  - El botón «Reintentar» y la versión «Versión X».
- **Aspecto:** el de la maqueta.
  - Estrellas en un `<canvas>` a pantalla completa.
  - La barra con `role="progressbar"` y `aria-valuenow`.
  - El panel con `role="alert"`.
  - La sonda en un `<canvas>` de 120×96 con `image-rendering: pixelated`.
  - Sin `<style>`. Si `getContext('2d')` devuelve null (jsdom), no se dibuja.

- [ ] **Paso 1: tests en rojo** (`describe('la escena de carga de la app de Windows')`):
  - `test('la curva llega a 1 a los 5 s y cada etapa tiene su tope')`:
    - `pace(5000, 3) === 1`;
    - `pace(800, 3) ≈ 0.2`, `pace(1500, 3) ≈ 0.38` y `pace(4400, 3) ≈ 0.93`;
    - `pace(60000, 0) === 0.18`, `pace(60000, 1) === 0.36` y `pace(60000, 2) === 0.92`;
    - no decrece con `ms` en ninguna etapa.
  - `test('pinta el logo, la barra y la versión')`: el `h1` lee «GalaxySurvivor», `aria-valuenow="0"` y «Versión 1.0.2».
  - `test('la línea de estado sigue a la barra')`: con `still`, `progress(0.5)` da `aria-valuenow="50"` y «Cargando la estación».
  - `test('sin conexión y sin estación avisan con Reintentar')`:
    - `view('offline')` saca el `role="alert"` con sus textos;
    - el clic en «Reintentar» llama a `onRetry`;
    - `view('down')` saca su texto.
  - `test('actualizando lo dice')`.
  - `test('la cuenta atrás')`: 8 da «Lo volvemos a intentar en 8 s» y `null` da «Probando la señal».
  - `test('con movimiento reducido termina al momento y se va')`: `await finish()` y luego `remove()` saca `root` del DOM.
  - `test('no crea estilos que la CSP del juego bloquearía')`: `root.querySelectorAll('style').length === 0`.
  - `test('la sonda es la Lumen del juego')`: `LUMEN` es igual a `PROBE_ART['probe-lumen']` (paleta y fotogramas) de `apps/web/src/arena/sprites/probe-art.ts`.
- [ ] **Paso 2:** `pnpm -C games/galaxy exec vitest run --project web apps/desktop/test/scene.test.ts`. Esperado: falla porque `scene.js` no existe.
- [ ] **Paso 3:** implementar siguiendo la maqueta:
  - un solo bucle de `requestAnimationFrame`;
  - con `still`, nada se mueve;
  - las fuentes con `new FontFace(...)` solo si existe.
- [ ] **Paso 4:** el mismo comando en verde, y `pnpm -C games/galaxy exec eslint apps/desktop`.
- [ ] **Paso 5:** commit `feat(galaxy): la escena de carga «Salto» de la app de Windows`.

### Tarea 5: la página de inicio con la escena

**Archivos:**
- Modificar: `games/galaxy/apps/desktop/start/index.html`. Solo deja `<body>` con `scene.js` y `start.js` (los dos `defer`).
- Modificar: `start/start.css`, que se queda en fondo #070a1c, sin márgenes ni desbordamiento, y pierde los `@font-face`.
- Modificar: `start/start.js`.
- Test: `games/galaxy/apps/desktop/test/start.test.ts`, que se reescribe.

**Interfaces:**
- Consume: `galaxyScene` (Tarea 4).
- `galaxyStart = { health, run, start }`:
  - `health(fetch): Promise<'ok' | 'down' | 'offline'>`:
    1. `fetch(HEALTH, { mode: 'cors', cache: 'no-store' })`, con un máximo de 8 s. Si `res.ok`, `'ok'`; si no, `'down'`.
    2. Si lanza, `fetch(PROBE, { mode: 'no-cors', cache: 'no-store' })`, con un máximo de 8 s. Si responde, `'down'`; si no, `'offline'`.
  - `run(deps, scene, t0): Promise<'offline' | 'down' | 'updating' | 'game'>`;
  - `start(deps): Promise<…>`: monta la escena, toma `t0 = deps.now()` e intenta; tras `offline` o `down`, cuenta atrás de 8 s y vuelve a probar. «Reintentar» prueba al momento.
- `deps = { health(), checkUpdate(), installUpdate(onProgress), go(url), wait(ms), now(), version() }`. `version` es `__TAURI__.app.getVersion()`, que ya permite `core:default`.
- **Constantes:**
  - `GAME = 'https://galaxysurvivor.es/galaxy'`;
  - `HEALTH = 'https://galaxysurvivor.es/galaxy/api/health'`;
  - `PROBE = 'https://galaxysurvivor.es/galaxy/favicon.svg'`;
  - `TIMES = { probe: 8000, update: 4000, retry: 8000 }`.
- **Al juego** se va con `go(GAME + '?arranque=' + t0)`.

- [ ] **Paso 1: tests en rojo**, en `describe('la página de inicio de la app de Windows')`:
  - `test('sin la app alrededor no arranca sola')`;
  - `test('con estación y sin versión nueva, pasa al juego con la hora de arranque')`: `go` con `${GAME}?arranque=${t0}`;
  - `test('sin red dice «Sin conexión» y vuelve a probar a los 8 s')`;
  - `test('con red pero sin estación dice «La estación no responde» y vuelve a probar')`;
  - `test('Reintentar prueba al momento')`;
  - `test('una versión nueva enseña «Actualizando la app» con la descarga en la barra')`;
  - `test('si buscar la versión tarda más de 4 s, pasa al juego')`;
  - `test('si la actualización falla, pasa al juego')`;
  - `test.each` de `health`: CORS ok da `'ok'`; CORS 503 da `'down'`; CORS lanza y `no-cors` responde da `'down'`; los dos lanzan da `'offline'`.
- [ ] **Paso 2:** `pnpm -C games/galaxy exec vitest run --project web apps/desktop/test/start.test.ts`. Esperado: en rojo.
- [ ] **Paso 3:** implementar. La escena recibe `pace(now - t0, etapa)` en cada fotograma: etapa 0 mientras pregunta por la salud y 1 mientras busca la versión.
- [ ] **Paso 4:** en verde, y eslint de `apps/desktop`.
- [ ] **Paso 5:** commit `feat(galaxy): la página de inicio de la app de Windows estrena la escena «Salto»`.

### Tarea 6: el puente sigue la escena encima del juego

**Archivos:**
- Modificar: `games/galaxy/apps/desktop/src-tauri/bridge.js`.
- Test: `games/galaxy/apps/desktop/test/bridge.test.ts`. Se evalúa `SCENE + BRIDGE` dentro de una función, como hará la app.

**Interfaces:**
- Consume: `galaxyScene` (Tarea 4), `galaxy-ready` (Tarea 2) y `?arranque` (Tarea 5).
- **Constantes:**
  - `START = 'http://tauri.localhost/index.html'`;
  - `MIN_MS = 5000`;
  - `READY_MS = 20000`;
  - `RETRY_MS = 8000`.
- **Qué hace el puente**, solo en el marco principal de `galaxysurvivor.es`, como hoy:
  1. Lee `arranque` de `location.search`. Si es un número entre `ahora - 120000` y `ahora`, esa es la hora; si no, cuenta desde ahora.
  2. Lo quita con `history.replaceState(history.state, '', ruta + resto de la búsqueda + #)`.
  3. Sin `arranque`, no hace nada más.
  4. Con `arranque`, monta la escena en `document.documentElement` en cuanto existe. Si aún no existe, la monta desde un `MutationObserver` sobre `document`.
  5. Mientras espera, la barra va con `pace(ahora - t0, 2)`.
  6. Con `galaxy-ready`, pasa a la etapa 3. Cuando `ahora - t0 >= MIN_MS`, llama a `finish()` y luego a `remove()`.
  7. En `DOMContentLoaded` sin `#root`, la escena pasa a `view('down')`. «Reintentar» o la cuenta atrás de 8 s llevan a `location.replace(START)`.
  8. A los `READY_MS` sin aviso:
     - si `#root` tiene hijos, pasa a la etapa 3;
     - si no, a `down`.

- [ ] **Paso 1: tests en rojo.** La ventana falsa gana `location: { host, pathname, search, hash, replace: vi.fn() }` y `history: { state: null, replaceState: vi.fn() }`, con temporizadores falsos.
  - `test('sin arranque no pinta nada')`.
  - `test('con arranque quita el parámetro y pinta la escena')`: `/galaxy?arranque=T&x=1#a` queda como `/galaxy?x=1#a`, con `[data-galaxy-scene]` y «Cargando la estación».
  - `test('espera al aviso del juego y a los 5 s del arranque')`:
    - con el aviso a los 2 s, la escena sigue a los 4,9 s;
    - ya no está tras los 5 s más el fundido.
  - `test('si el juego avisa pasados los 5 s, se va enseguida')`.
  - `test('si lo cargado no es el juego, la estación no responde y Reintentar vuelve al inicio')`: también la cuenta atrás de 8 s llama a `replace(START)`.
  - `test('si el juego no avisa en 20 s pero está pintado, se funde igual')`.
  - `test('un arranque sin sentido cuenta desde ahora')`.
  - Los tests que ya había siguen en verde.
- [ ] **Paso 2:** `pnpm -C games/galaxy exec vitest run --project web apps/desktop/test/bridge.test.ts`. Esperado: en rojo.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** en verde, y eslint.
- [ ] **Paso 5:** commit `feat(galaxy): la escena de carga sigue encima del juego hasta que está listo`.

### Tarea 7: la app (Rust), la ventana, los avisos y la 1.0.2

**Archivos:**
- Crear: `games/galaxy/apps/desktop/src-tauri/src/close.rs`.
- Crear: `src-tauri/src/fit.rs`.
- Modificar: `src-tauri/src/lib.rs`.
- Modificar: `src-tauri/tauri.conf.json`:
  - `width` 1280 y `height` 720;
  - `minWidth` 960 y `minHeight` 540;
  - `version` 1.0.2.
- Modificar: `Cargo.toml` y `Cargo.lock`, con la 1.0.2.
- Modificar: `games/galaxy/docs/DEPLOY_PRE.md` («App de Windows»: la escena, `?arranque`, la salud con CORS, la ventana que cabe).

**Interfaces:**
- `close::decide(guard: bool, asking: &AtomicBool) -> Close` con `enum Close { Now, Ask, Wait }`:
  - sin guarda, `Now`;
  - con guarda y nadie preguntando, `Ask`, y marca `asking`;
  - con guarda y ya preguntando, `Wait`.
- `fit::fit(size: (u32, u32), area: (u32, u32)) -> Option<(u32, u32)>`:
  - si cabe, `None`;
  - si no, `Some((min(w, 90 % del área), min(h, 90 % del área)))`.
- **`lib.rs`:**
  - script inyectado = `format!("(function(){{\n{SCENE}\n{bridge}\n}})();")`, con `SCENE = include_str!("../start/scene.js")`;
  - `.on_page_load`: con `PageLoadEvent::Started`, guarda a `false`;
  - `CloseRequested` según `decide`. En `Ask`: `prevent_close`, `unminimize`, `set_focus` y el diálogo, cuyo callback libera `asking`;
  - `WindowEvent::Resized`: fuera de pantalla completa y sin maximizar, `fit` contra el `work_area` del monitor actual, y con `Some`, `set_size` y `center`;
  - el actualizador con `app.updater_builder().timeout(Duration::from_secs(120)).build()`.

- [ ] **Paso 1: tests de Rust en rojo**, en `#[cfg(test)]`:
  - `close`: los tres casos, y que tras `Ask` un segundo cierre da `Wait`.
  - `fit`:
    - `fit((1600, 900), (1920, 1040))` da `None`;
    - `fit((1600, 900), (1536, 824))` da `Some((1382, 741))`;
    - `fit((1000, 900), (1536, 824))` da `Some((1000, 741))`.
- [ ] **Paso 2:** push del borrador del PR B. Esperado: «Escritorio (Windows)» en rojo por los tests.
- [ ] **Paso 3:** implementar `close.rs`, `fit.rs` y el cableado de `lib.rs`. Subir la versión a la 1.0.2 en los tres archivos.
- [ ] **Paso 4:** push. Esperado: fmt, tests, clippy y compilación en verde. Si rustfmt sugiere cambios, aplicar su diff.
- [ ] **Paso 5:** commits:
  - `feat(galaxy): la app de Windows cabe en su pantalla y pregunta una sola vez al cerrar`;
  - `chore(galaxy): la app de Windows pasa a la 1.0.2`.

### Tarea 8: publicar la 1.0.2 y probarla instalada

- [ ] **Paso 1:** la nota de versión, según la regla de un día una nota: `{ kind: 'nuevo', text: 'La app de Windows estrena pantalla de carga: el logo en grande, la barra con tu sonda y el aviso sin conexión en la misma pantalla' }`. Ejecutar el test de notas del proyecto `unit` (`packages/shared/test/notes*.test.ts`). Commit.
- [ ] **Paso 2:** con todo en verde, fusionar el PR B (`--match-head-commit`) y vigilar `preproduction`. Etiquetar `desktop-v1.0.2` y esperar al borrador.
- [ ] **Paso 3:** instalar el borrador en este PC:
  1. copiar antes el acceso de la PWA;
  2. instalar desde PowerShell con `Start-Process … /S`;
  3. borrar `.window-state.json`.

  Ampliar `.superpowers/sdd/2026-12-13-galaxy-app-pantalla-carga/app-check.mjs`, copia del de la tarea anterior, con estas comprobaciones:
  - la página de inicio enseña `[data-galaxy-scene]` y el logo;
  - en el juego, la escena sigue encima con `galaxyDesktop` presente, la dirección no lleva `arranque` y la escena se va pasados ≥5 s desde la apertura;
  - sin red (`--host-resolver-rules`), «Sin conexión» con su cuenta atrás;
  - al salir de pantalla completa, la ventana cabe en la pantalla;
  - las 16 comprobaciones de antes siguen bien.

  Capturas de la carga, de la escena sobre el juego y de «Sin conexión».
- [ ] **Paso 4:**
  1. desinstalar en silencio, borrar los datos y reponer el acceso de la PWA;
  2. publicar con `gh release edit desktop-v1.0.2 --draft=false --latest`;
  3. comprobar que `latest.json` da la 1.0.2;
  4. enviar las capturas al propietario.
