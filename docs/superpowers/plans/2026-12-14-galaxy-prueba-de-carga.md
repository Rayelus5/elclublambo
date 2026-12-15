# Prueba de carga con bots: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** dar el número real de jugadores a la vez que aguanta un proceso del juego, con 0 y con 10 salas en marcha, y de ahí el tope de la sala de espera.

**Arquitectura:**
- Un generador de bots en TypeScript, en `games/galaxy/apps/server/load/`. tsup lo empaqueta junto a `@galaxy/sim` y `@galaxy/shared`, que hacen falta para que una partida en solitario sea válida.
- Cada bot es una cuenta con su socket en vivo, y hace de uno de tres papeles:
  - en los menús;
  - en una partida en solitario;
  - en una sala de 4.
- El juego corre compilado, con su imagen de PRE limitada a un núcleo, contra un Postgres de Supabase de usar y tirar (otro nombre de proyecto, puertos +1000).
- Las cifras del servidor salen de su propio `/metrics`.

**Tecnología:** Node 22/24, tsup, `ws`, Vitest, Docker y la CLI de Supabase del repo.

**Spec:** `docs/superpowers/specs/2026-12-14-galaxy-escalado-design.md`, apartado 2c.

## Restricciones globales

- Nunca contra PRE. El generador se niega a cualquier dirección que no sea `localhost` o `127.0.0.1`.
- La base de datos local del propietario (54322) no se toca: la de la prueba es el proyecto `galaxy-carga`, en el 55322.
- El juego va limitado con `--cpus 1` y la base de datos con `--cpus 2`, para parecerse al reparto de PRE. Los bots corren con prioridad baja (`os.setPriority`).
- La medida de aguante es el p95 por debajo de 300 ms, medido en los bots y en el histograma del servidor.
- Nada de esto toca `SIM_VERSION` ni PRE. El único gasto en PRE es `bench-referee`, que es solo CPU y dura unos segundos.
- Textos y documentos en castellano; código y comentarios en inglés.

## Puntos que vigilar en la revisión

1. Una cuenta nueva sin test de sonda no puede empezar una sala (409 `probe_test_required`). El bot responde `[0,1,2,0,1]`, no `[0,0,0,0,0]`, que empata.
2. Un registro por IP y hora. Cada bot manda su propia `cf-connecting-ip` 10.x.y.z, que el juego cree porque `TRUST_CF_IP` vale `true` por defecto.
3. El bucle de eventos de los bots no puede inflar las latencias. Por eso los bots van con prioridad baja, las plantillas de partida se calculan antes de medir y la medida del servidor sale de su histograma.
4. Si un bot abandona varias partidas en grupo, el juego le hace esperar (403 `coop_wait`). En la base de usar y tirar se publica `coop.abandonLimit = 0`.
5. A partir de 10 salas el juego responde 503 `room_limit`. Para más salas se publica `coop.maxRooms` en la base de usar y tirar.

---

### Tarea 1: piezas puras del generador, con sus pruebas

**Archivos:**
- Crear: `games/galaxy/apps/server/load/lib.ts`
- Prueba: `games/galaxy/apps/server/test/unit/load-bots.test.ts`

**Interfaces que da:**
- `assertLocalBase(base: string): URL`. Lanza un error si el host no es `localhost` ni `127.0.0.1`.
- `parseProm(text: string): Map<string, number>`. La clave es `name{label="v",…}` con las etiquetas ordenadas.
- `histogramQuantile(before: Map<string, number>, after: Map<string, number>, metric: string, q: number, filter?: (labels: string) => boolean): number | null`. Calcula el cuantil del aumento entre dos lecturas, sumando todas las series, con interpolación lineal como Prometheus.
- `counterDelta(before, after, metric, filter?): number`.
- `walkInput(rng: () => number, prev?: { mx: number; my: number; aim: number }): { t: 'in'; mx: number; my: number; aim: number }`. Un paseo que cambia de rumbo poco a poco.
- `MENU_MIX: ReadonlyArray<{ path: string; every: number }>`. Las rutas que consulta cada pantalla y cada cuántos segundos, sacadas de los `refetchInterval` del cliente, con un clic de navegación cada 20 s de media.
- `soloTemplate(seconds: number, seed: string): { finish: FinishRunRequest; chunks: SoloStreamMessage[] }`. Juega con `botInput`/`botPick` en `createSim`, con `DEFAULT_CONTENT`, el primer sector y la primera sonda. Los trozos se cortan cada 2 s de juego, como `run-stream.ts`.

- [ ] **Paso 1: escribir las pruebas que fallan** en `load-bots.test.ts`:
  - «el generador nunca apunta fuera de este ordenador»: rechaza `https://galaxysurvivor.es/galaxy`, `https://pre.elclub.party/galaxy` y `http://10.0.0.5:8080`, y acepta `http://localhost:8090/galaxy` y `http://127.0.0.1:8090/galaxy`.
  - «los movimientos del bot son mensajes válidos del socket de juego»: 500 pasos de `walkInput` pasan `coopClientMessageSchema`.
  - «una partida en solitario de plantilla es un final válido»: `soloTemplate(60, 's')` pasa `finishRunRequestSchema`, cada trozo pasa `soloStreamMessageSchema`, y el último trozo llega al tick de `finish.ticks`.
  - «el cuantil del histograma coincide con el de Prometheus»: con buckets `le=0.1:10, 0.5:90, 1:100, +Inf:100` de diferencia, el p95 vale 0.75 y el p50 vale 0.3.
  - «las cifras del servidor se leen bien»: `parseProm` de un texto con `# HELP`, etiquetas y `+Inf` da los valores esperados.
- [ ] **Paso 2:** `pnpm -C games/galaxy exec vitest run --project unit apps/server/test/unit/load-bots.test.ts`. Resultado esperado: FAIL, porque `lib.ts` no existe.
- [ ] **Paso 3:** escribir `lib.ts` con las interfaces de arriba.
- [ ] **Paso 4:** la misma orden. Resultado esperado: PASS.
- [ ] **Paso 5:** commit `test(galaxy): piezas del generador de carga (movimientos, partidas de plantilla, cuantiles)`.

### Tarea 2: el generador y su compilación

**Archivos:**
- Crear: `games/galaxy/apps/server/load/players.ts`
- Modificar: `games/galaxy/package.json`, con el script `load:build`
- Modificar: `.gitignore` de `games/galaxy`, para ignorar `apps/server/load/dist`

**Interfaces:**
- Usa todo lo de la Tarea 1.
- Da la orden:

  ```
  node apps/server/load/dist/players.js --base URL --metrics URL --stages "100,200,…" --rooms N --hold S --ramp S --solo 0.5 --accounts FILE --out FILE
  ```

- [ ] **Paso 1:** el script `load:build` de `apps/server`, que ejecuta `tsup --config load/tsup.config.ts` y deja el generador en `apps/server/load/dist`. Corrección del 15/12/2026: el plan decía `tools/load`, pero el generador se hizo en `apps/server/load`.
- [ ] **Paso 2:** `players.ts`. Los papeles reparten cada escalón con la proporción `--solo` (por defecto la mitad en solitario y la mitad en menús), más `--rooms` × 4 bots en grupo.
  - **Cuentas.** Se reutilizan desde `--accounts`, un JSON con usuario y contraseña de cada bot. Si faltan, se registran antes de medir, de 8 en 8, cada una con su IP 10.x.y.z, con el test de sonda y saltándose el tutorial.
  - **Menús.** Socket en vivo con `{"type":"ping"}` cada 20 s y peticiones según `MENU_MIX`.
  - **Solitario.** `POST /runs`, `runs/stream/ws` con un trozo cada 2 s sacado de una plantilla, `{t:'end'}` y `POST /runs/:id/finish` con una clave de idempotencia. Después, 10–30 s de menús y otra partida.
  - **Grupo.**
    1. El líder crea una sala `private` en `outer-nebula`.
    2. Los otros tres se unen y se ponen listos. El líder la empieza.
    3. Los cuatro abren `coop/play/ws` y mandan `walkInput` cada 50–150 ms.
    4. Cuando llega `end`, vuelta al paso 2 con la misma sala.
  - **Escalones.** Cada escalón añade los jugadores en `--ramp` s, espera `--hold` s y mide desde el principio de la espera:
    - en los bots, el p50, p95 y p99 por ruta y los errores;
    - en el servidor, el p95 de `galaxy_http_request_duration_seconds` sin las rutas de admin, la CPU del proceso (aumento de `process_cpu_seconds_total` entre los segundos), el máximo de `nodejs_eventloop_lag_p99_seconds`, `galaxy_coop_runs`, `galaxy_referee_core_share` y la memoria (`process_resident_memory_bytes`).

    Escribe una tabla por escalón y el JSON en `--out`. Para en cuanto un escalón pasa de 300 ms de p95, o de un 1 % de errores.
- [ ] **Paso 3:** prueba de humo contra el juego local con `--stages 8 --rooms 1 --hold 30`. Resultado esperado: una partida en grupo empieza (`galaxy_coop_runs` vale 1), una en solitario termina con 200, y no hay errores 4xx inesperados.
- [ ] **Paso 4:** typecheck y lint de los archivos nuevos. Commit `feat(galaxy): generador de carga con jugadores en menús, en solitario y en grupo`.

### Tarea 3: el entorno, la medida y el informe

**Archivos:**
- Crear: `games/galaxy/apps/server/load/README.md`, con la receta del entorno
- Crear: `games/galaxy/docs/PRUEBA_DE_CARGA.md`, con el informe
- Modificar: `games/galaxy/AGENTS.md`, cuya tabla de documentos gana el informe

- [ ] **Paso 1: la receta**, en el README:
  - la copia de `supabase/` con `project_id = "galaxy-carga"`, los puertos +1000 y sin semillas;
  - `pnpm exec supabase db start --workdir …`;
  - la contraseña de `galaxy_api`, puesta con `psql` dentro del contenedor;
  - `docker update --cpus 2` a la base de datos;
  - `docker build` y `docker run --cpus 1`, con `DATABASE_URL` hacia `host.docker.internal:55322`, `GALAXY_PUBLIC_ORIGINS`, una `GALAXY_TOTP_KEY` aleatoria y `METRICS_PORT`;
  - `publish-config coop` con `{"maxRooms":50,"abandonLimit":0}`, publicado con la CLI dentro del contenedor;
  - el desmontaje: `supabase stop --no-backup --workdir …`, `docker rm -f` y cerrar Docker Desktop si estaba cerrado.
- [ ] **Paso 2: la proporción de velocidad.** `bench-referee --ticks 3600 --players 4` en el contenedor local (`--cpus 1`) y en PRE (`docker compose exec galaxy node dist/cli.js bench-referee …`). Se compara la media por paso.
- [ ] **Paso 3: las dos series.** `--stages 50,100,200,300,400,600,800`, `--hold 90`, con `--rooms 0` y con `--rooms 10`.
- [ ] **Paso 4: el informe.** Una página que recoge:
  - cuántos jugadores aguanta con 0 y con 10 salas, en el PC y traducido a PRE con la proporción;
  - qué se acaba antes: la CPU del juego, la base de datos o la memoria;
  - el tope propuesto para `admission.maxOnline`;
  - qué cambia cuando los árbitros vayan a sus hilos (4a).
- [ ] **Paso 5:** commit `docs(galaxy): informe de la prueba de carga y receta del entorno`. Desmontar el entorno.
