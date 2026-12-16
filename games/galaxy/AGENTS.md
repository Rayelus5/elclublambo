# Galaxy Survivor: guía para agentes

Léela entera antes de tocar nada en `games/galaxy`. Vale para cualquier IA (Claude, Codex, Cursor, Gemini…) y para personas nuevas. Rutas relativas a `games/galaxy/` salvo que digan otra cosa.

## Qué es

Galaxy Survivor es un juego web de pixel art espacial que vive dentro de elclub.party en `/galaxy`. Se juega en ordenador, con ratón y a 1280×720 o más. Mezcla:
- **una estación espacial** que produce mientras no juegas;
- **incursiones** de tipo survivors, con sondas que disparan solas y mejoras a elegir al subir de nivel, solo o en grupo de hasta 4;
- **un escáner** (gacha) que genera galaxias únicas por semilla, con un motor de arte braille. Las galaxias se coleccionan, se fusionan y se equipan como reliquias, que dan poderes en la incursión.

Encima hay temporadas, eventos, misiones, logros, clanes, mercado, chat y amigos.

Desde el 2026-11-10 es una **beta abierta en PRE**, con jugadores reales. Desde el 2026-11-17 vive en **`galaxysurvivor.es/galaxy`**, con su portada en la raíz (`apps/landing`). `pre.elclub.party/galaxy` enseña el aviso de la mudanza (DEPLOY_PRE, «Dominio propio»). Producción todavía no existe para el juego (`docs/PRODUCCION.md`).

## Mapa

| Carpeta | Qué es |
|---|---|
| `packages/engine` | Port en TypeScript del generador de galaxias (Python `galaxy-nft`): RNG PCG64, rasgos (`config/traits.yaml`), dibujo braille y posproceso WebGL. `ENGINE_VERSION` congelado |
| `packages/sim` | Simulación determinista de la incursión a 60 Hz: `createSim`/`step`, contenido (`src/content`), sistemas, bot, registro de entradas y repeticiones. Sin DOM ni relojes |
| `packages/shared` | Esquemas Zod y reglas puras que comparten servidor y web: tipos de la API, **registro de configuración viva** (`src/config/registry.ts`), gacha, economía, misiones, temporada |
| `apps/server` | Fastify 5 + Kysely (Postgres de Supabase, esquema `galaxy`). Una carpeta por dominio en `src/`. Sirve la API en `/galaxy/api/*` y la web compilada. CLI en `src/cli.ts`, y el generador de la prueba de carga en `load/` |
| `apps/web` | React 19, React Router 7, TanStack Query, Zustand y Tailwind v4. La arena se pinta con PixiJS 8 (`src/arena`) y el inspector 3D con three.js. Textos en `src/copy/es.ts` |
| `apps/landing` | La portada de galaxysurvivor.es y sus páginas legales: HTML generado al compilar desde un diccionario (`src/i18n/es.ts`), con Vite. El servidor la sirve en la raíz (`apps/server/src/landing.ts`). Comprobación en Chromium: `node scripts/check.mjs` (DEPLOY_PRE, «La portada») |
| `apps/desktop` | La app de Windows: un programa de Tauri (Rust) que abre el juego en WebView2, con su página de inicio local (`start/`) y su puente con el juego (`src-tauri/bridge.js`). Sin `package.json`: Rust se compila y se prueba en CI (`galaxy-desktop.yml`), y el puente y la página, con Vitest. Ver DEPLOY_PRE, «App de Windows» |
| `art/` | Fuentes de Aseprite, scripts `paint-*.lua` y los iconos de la marca (`brand/brand.py`) |
| `ops/` | Configuración publicada o por publicar (`launch/`), plantillas (`plantillas/`) y el borrado de la beta (`reset-beta.sql`, que solo usa el propietario) |
| `tools/` | Goldens del motor |
| `docs/` | Ver la tabla de documentos |

**Fuera de esta carpeta:**
- Migraciones SQL en `../../supabase/migrations/*_galaxy_*.sql`, que se comparten con la web de la raíz.
- CI en `../../.github/workflows/galaxy-ci.yml`, y la app de Windows en `galaxy-desktop.yml`. `leantime.yml` comprueba que cada PR diga su tarea.
- Despliegue de PRE en `../../.github/workflows/preproduction.yml` y `../../deploy/preprod/`.

## Comandos

pnpm viene de corepack y se usa Node 22. Desde la raíz del repo, con `-C games/galaxy`, o desde esta carpeta. Los comandos están escritos para Git Bash; en PowerShell, las variables van como `$env:VITE_ARENA_SHOTS=1;` delante, y nunca guardes JSON con `>` ni `Set-Content` (añaden BOM).

| Para | Comando |
|---|---|
| Instalar | `pnpm -C games/galaxy install --frozen-lockfile` |
| Tipos | `pnpm -C games/galaxy typecheck` |
| Lint | `pnpm -C games/galaxy lint` |
| Unit + web (seguro) | `pnpm -C games/galaxy test:unit` |
| Un archivo | `pnpm -C games/galaxy exec vitest run --project <unit\|web\|browser\|integration> <ruta>` |
| Navegador real | `pnpm -C games/galaxy exec playwright install chromium` una vez; después `--project browser` |
| Capturas para revisar | `VITE_ARENA_SHOTS=1`, `VITE_CARD_SHOTS=1`, `VITE_REVEAL_SHOTS=1`; guardan en `apps/web/test/browser/__shots__/` |
| Build | `pnpm -C games/galaxy build` |

**Proyectos de Vitest** (`vitest.config.ts`):

| Proyecto | Entorno | Escribe en la base de datos local |
|---|---|---|
| `unit` | Node | no |
| `web` | jsdom | no |
| `browser` | Chromium real con WebGL por software | no |
| `integration` | Postgres local migrado | **sí** |

**Ojo con los tests de integración:**
- La base de datos local es del propietario. Los tests de integración déjalos a CI salvo los que van en una transacción que se deshace, como `cli-config.test.ts`.
- **Nunca ejecutes `apps/server/test/integration/config.test.ts` en local**: publica configuración viva.
- Por eso nunca lances `pnpm test` ni `vitest run` sin filtro; usa `test:unit` o rutas concretas.

## Reglas que no se rompen

- **Simulación determinista.**
  - Lo que cambie cómo juega la misma semilla sube `SIM_VERSION` (`packages/sim/src/version.ts`) y regenera las partidas de referencia (`packages/sim/test/golden-runs.ts`).
  - En `packages/sim/src` está prohibido `Math.random`, `Date` y la trigonometría nativa.
- **El motor de galaxias está congelado.** Un rasgo nuevo, o un cambio en cómo se dibuja, cambia galaxias que ya tienen los jugadores: decisión del propietario. La versión 1.1.0 (2026-11-29) quitó los bloques cuadrados del polvo y del fondo de microondas: ver «Versionado» en `docs/ENGINE_PORT.md`.
- **El contenido son datos.** `DEFAULT_CONTENT` es el valor por defecto de la clave viva `content`. En PRE manda lo publicado; lo nuevo hay que volver a publicarlo. Detalles en `docs/CONTENIDO.md`.
- **Los admins editan el contenido en el panel** (`/admin/configuracion/content`, el editor de contenido). Por eso un campo nuevo de `content` necesita su descripción en `apps/web/src/admin/content/descriptors/` (`admin-content-descriptors.test.ts` falla hasta tenerla), un dibujo nuevo regenerar el catálogo de arte y un tipo de arma nuevo su fila en `WEAPON_FIELDS` (CONTENIDO A6 y A7).
- **La configuración viva** se publica por clave y sustituye los campos de primer nivel enteros. Ids permanentes. Temporadas y eventos, a medianoche de Madrid.
- **CSP estricta:** nada de `<style>` ni `style=""` en línea (se usan variables CSS o el CSSOM). Sonidos sintetizados (los del escáner pro pueden venir de archivos propios en `apps/web/src/assets/audio/escaner/`, con su versión sintetizada siempre detrás), fuentes propias. Pixi se importa como `pixi.js/unsafe-eval`.
- **Migraciones:**
  - nombre `YYYYMMDDHHMMSS_galaxy_<nombre>.sql`, nunca con fecha futura (hay un test que lo comprueba);
  - compatibles hacia atrás: al desplegar, el color viejo sigue jugando hasta 40 minutos con el esquema nuevo. Se añade (con null o valor por defecto, sin restricciones que rompan el código viejo) y lo que se quita va en un despliegue posterior, al menos 40 minutos después del que dejó de usarlo (DEPLOY_PRE, «Despliegues sin cortes»);
  - si añades tablas, actualiza `apps/server/src/db/schema.ts`;
  - nunca hagas UPDATE ni DELETE en tablas de solo añadir (`ledger`, `runs`, `gacha_pulls`, `operations`…).
- **Economía:**
  - toda acción que mueve moneda va con clave de idempotencia (`runOperation`);
  - los errores de la API son códigos (`{ error }`) y su texto vive en `es.ts`.

## Peligros

- **PRE es la beta abierta.**
  - Nunca crees cuentas de prueba allí y nunca ejecutes nada que escriba en PRE sin el OK explícito del propietario. Mirar (solo lectura) está bien.
  - Un merge a `develop` despliega PRE solo, migraciones incluidas, y no hay vuelta atrás.
- **`main` es producción** de la web de la raíz: nunca se toca sin el propietario.
- **El repo es público.** Nada secreto en commits: ni `.env`, ni contraseñas, ni datos de jugadores. No leas ni imprimas los `.env` de la raíz.
- **Secretos de admin:** `create-admin` y `reset-totp` imprimen secretos; solo los ejecuta el propietario en su sesión SSH.
- **`trailer/`** solo existe en la rama `feature/galaxy-trailer`: lleva música sin derechos confirmados y nunca se integra.
- **Raíz del repo:** `pnpm db:reset`, `pnpm db:test`, `pnpm test:e2e` y `supabase db reset` borran o ensucian la base de datos local. No los ejecutes. Las migraciones se aplican con `pnpm exec supabase migration up`.

## Convenciones

**Idioma:**
- Interfaz, textos, commits, PR, nombres de tests y documentos en español.
- Identificadores y comentarios del código en inglés.

**Textos:**
- De tú, frases cortas, títulos sin punto final y sin `· : — → //`. Números con `fmt` (es-ES).
- La información secundaria va en popups que el jugador abre (Noticias, Condiciones de hoy), no suelta por la pantalla.
- Los títulos importantes se le proponen al propietario como pregunta de opciones.
- Ningún texto lleva escrito un valor que el admin pueda cambiar.

**Pantallas:**
- Nunca crecen de lado: los módulos anchos hacen scroll por dentro.
- Antes de dar algo por bueno, captura a 1280, 1600, 1920 y 2560.
- «Volver» dice adónde vuelve.

**Código:**
- Cabecera `//` en inglés que explica el porqué y cita el GDD (`GDD §8.3`).
- JSDoc en lo exportado.

**Proceso:**
- **Todo trabajo lleva su tarea en Leantime** (el propietario, 16/12/2026): código, contenido, documentos y operación, por pequeño que sea. **Antes de tocar nada, sigue la skill `galaxy-leantime`** (`../../.claude/skills/galaxy-leantime/SKILL.md`): busca o crea la tarea y muévela al empezar, al abrir el PR y al terminar. Solo quedan fuera las preguntas y las consultas de solo lectura. Si no puedes entrar en Leantime, dilo al principio y deja en la respuesta final lo que falta por registrar.
- TDD: primero el test que falla, después el código.
- **Notas de versión:** todo PR con algo que nota el jugador añade su nota en `packages/shared/src/notes/entries.ts`. **Una nota por día** (el propietario, 10/12/2026: «todo lo que se haga en un mismo día debe quedar en una única nota de versión para no saturar»): si la de arriba es de hoy, amplíala aunque ya esté desplegada; si es de otro día, crea la versión siguiente (`1.3` → `1.6`, ver abajo) con su id fijo. Un test lo vigila. **Numeración:** las de la beta abierta son `1.x` hasta el 31/12/2026. El 5/12/2026 sus 69 notas se juntaron en una sola 1.0 (el propietario), así que la siguiente es la 1.1. El 10/12/2026 la 1.4 y la 1.5 se juntaron en la 1.3; como algunos jugadores ya las habían abierto, la siguiente es la 1.6 (`RETIRED_NOTE_VERSIONS`). Lo último que ha leído cada jugador se guarda en `notesRead`; la marca anterior, `notesSeen`, contaba con los números viejos y solo se lee con `readSinceBeta`. Desde el 1/1/2027 (temporada 3), la versión es el año con dos cifras y su número de cambio en el año, también con dos cifras: `27.01`, `27.02`… El número sigue todo el año, nunca vuelve a 01 en un mes nuevo. Se muestra «v27.01» y la página la agrupa por año y mes (`nextNoteVersion` y `noteShelf` en `notes/schema.ts`); si es de tu misma rama, amplíala. Así nadie se pierde un cambio añadido a una versión que ya vio. Se escriben para el jugador: de tú, cortas, sin punto final y sin nada del panel de admin. El propietario puede corregirlas u ocultarlas desde Administración, en Notas de versión.
- Antes de diseñar interfaz, la skill ui-ux-pro-max. Nada de estilo genérico de IA.
- Ver `../../INSTRUCCIONES_PROYECTO.md`.

**Git:**
1. Rama `feature/galaxy-<slug>`, `fix/…`, `docs/…` o `chore/…` desde `develop`.
2. Commit `feat(galaxy): <frase en español sobre lo que nota el jugador>`. Sin `Co-Authored-By` ni firmas de la IA (el propietario, 16/12/2026).
3. PR a `develop` con «Qué cambia», «Pruebas» y la línea `Leantime: LT-<número>`, con el número de su tarea. Sin ella falla la comprobación «Tarea en Leantime».
4. CI en verde y merge (despliega PRE). La tarea pasa a «Hecho» con el despliegue en verde y, si había que publicar algo, con la publicación comprobada.
- Sin force-push.
- `develop` → `main` solo con el propietario.

**Etiquetas del GDD:** [U] lo decidió el propietario (no se cambia sin preguntar), [D] decisión de diseño (ajustable con criterio), [C] libre.

## Documentos

| Documento | Para qué |
|---|---|
| `docs/GDD.md` | El diseño completo (§1–21): sistemas, economía, arquitectura (§18) e hitos (§19) |
| `docs/CONTENIDO.md` | **Cómo añadir o cambiar contenido** y operar la configuración viva |
| `docs/DESIGN_SYSTEM.md` | Sistema visual: color, tipografía, movimiento, sprites (§8 quater), textos (§9) |
| `docs/DEPLOY_PRE.md` | PRE: montaje, lista por hito, lanzamiento de la beta y tabla de operación (CLI) |
| `docs/LORE.md` | Lore del Códice |
| `docs/ENGINE_PORT.md` | Referencia del motor de galaxias (RNG, rasgos, dibujo) |
| `docs/BRIEF.md` | Encargo original; donde choque con el GDD, manda el GDD |
| `docs/PRODUCCION.md` | Lo pendiente para producción |
| `docs/PRUEBA_DE_CARGA.md` | Cuántos jugadores aguanta un proceso del juego, qué se acaba primero y los topes de la sala de espera y de las salas en grupo |
| `../../docs/superpowers/plans/` | Planes de cada hito, con su ledger |

## Skills del juego

`galaxy-leantime` va con cualquier trabajo; las demás son para crear contenido y publicarlo. Viven en `../../.claude/skills/`. Claude Code las carga solas; para cualquier otra IA, su `SKILL.md` es un procedimiento que se puede seguir a mano (donde dicen AskUserQuestion, pregunta al propietario con opciones).

| Skill | Para |
|---|---|
| `galaxy-leantime` | **Siempre, la primera:** la tarea de cada trabajo en Leantime, de principio a fin, y qué hay pendiente |
| `galaxy-habilidad` | Arma nueva, evolución, variante de nivel 4/8, pasiva o stat nueva de la incursión |
| `galaxy-reliquias` | Poderes de las galaxias equipadas: retoques, conjuntos, fondos, fenómenos, niveles y ranuras |
| `galaxy-enemigos-sectores-sondas` | Enemigos, élites, Núcleos, sectores, biomas y sondas |
| `galaxy-temporada` | Temporada nueva: fechas, ruta y tienda, misiones y logros, anomalía, cierre |
| `galaxy-evento` | Evento temporal con metas, escáner de evento con destacada, potenciadores y aviso |
| `galaxy-torneo` | Torneo dentro de una temporada: medida, filtros, entrada, premios por puesto o dinero; se guarda como borrador y lo programa el propietario |
| `galaxy-publicar-config` | Publicar en PRE una carpeta de `ops/launch/`, solo con el OK del propietario |

## Dónde empezar

| Tarea | Mira primero |
|---|---|
| Algo de la incursión (armas, enemigos, reliquias) | `docs/CONTENIDO.md` parte A y la skill que toque |
| Temporada, evento, potenciador, misiones | `docs/CONTENIDO.md` parte B, `ops/plantillas/` y la skill |
| Una pantalla | `apps/web/src/App.tsx` (rutas), la carpeta de su dominio en `apps/web/src`, `docs/DESIGN_SYSTEM.md` |
| Un endpoint | `apps/server/src/<dominio>/routes.ts` y `apps/server/src/app.ts` |
| Un valor ajustable desde el panel | `packages/shared/src/config/registry.ts` y `apps/web/src/admin/forms/labels.ts` |
| La partida en grupo | `apps/server/src/coop/` (salas, relevo, árbitro) y `apps/web/src/coop/` |
| Base de datos | `../../supabase/migrations/*_galaxy_*` y `apps/server/src/db/schema.ts` |
| Operar PRE | `docs/DEPLOY_PRE.md` (Operación) |
