# Despliegues sin cortes (paso 4b) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deploy to PRE no longer cuts group runs. A new process takes the traffic while the old one drains: it finishes its running group runs (up to 40 min) and then exits.

**Architecture:**
- **Two colors.** Two identical game services, `galaxy-blue` and `galaxy-green`, sit behind a Caddy porter, `galaxy-proxy`.
  - The porter sends everything to the active color.
  - Requests about rooms carry the cookie `gs_srv=<color>` and go to that color while it lives.
- **Drain.** On `SIGTERM` the old color:
  - stops its background jobs;
  - closes the lobbies that have not started;
  - moves the live sockets with a "reconnect now" code;
  - waits for its runs.
- **Two PRs.**
  - PR A (Tasks 1–5): server and client. It changes nothing while `GALAXY_COLOR` is unset, which is today's PRE.
  - PR B (Tasks 6–7): the porter, the colors, the deploy, monitoring and docs.

**Tech Stack:** Fastify 5, `@fastify/websocket`, React; Caddy 2 (pinned image); Docker Compose on CT 103; GitHub Actions on the self-hosted runner; Prometheus rules (promtool).

**Spec:** `docs/superpowers/specs/2026-12-14-galaxy-escalado-design.md`, section "4b. Despliegues sin cortes". Read it with the facts below.

## Global Constraints

- No `SIM_VERSION` bump. The Torneo Navideño runs until 31/12.
- Nothing secret or private goes in the repo: no IPs, passwords or webhooks. Host state lives in `/opt/elclub/pre/galaxy/`.
- Language:
  - Spanish for UI copy, commits, PRs and test names;
  - English for code comments;
  - copy uses "tú";
  - no text arrows;
  - straight quotes "…" in new copy, never «».
- CSP: no inline styles.
- TDD with RED first.
- Never run `config.test.ts` locally, nor unfiltered `pnpm test`/`vitest run`. Integration tests run in CI only. `pnpm -C games/galaxy test:unit` is safe.
- The cookie is exactly `gs_srv=<blue|green>; Path=/galaxy/api; HttpOnly; Secure; SameSite=Strict`.
- Time limits:
  - the drain lasts at most 40 min;
  - a deploy waits at most 10 min for a color still draining, then sends a second `SIGTERM` ("hurry").
- The porter keeps existing sockets across a reload: `stream_close_delay` is longer than the drain.
- Merge only on all checks green, then watch `preproduction`. Before merging, check read-only that `galaxy_coop_runs` is 0. PR B merges at a quiet hour, because its first deploy still cuts once.
- One release note per day: extend the note of the day PR A merges.

## Facts the tasks rely on (from the codebase, 2026-12-14)

**Shutdown today**
- `app.close()` answers 503 and closes every socket with no close code before any close hook runs. The drain must happen before `app.close()`, never inside it.
- `CoopService.close()` saves logs and leaves runs `running`. The next process's `recover()` pays them as interrupted.
- `recover()`'s first 5 s `setTimeout` (`coop/service.ts:60-65`) is never cleared.

**Background jobs**
- Started in `main.ts` (retention, market) and `app.ts`:
  - season import, mail, seasons, tournaments;
  - room sweep (`room-routes.ts:189-198`);
  - solo-feed sweep;
  - coop `recover()`.
- All are safe if two processes run them for a short overlap: skip-locked, guarded state changes, per-seat payment keys.

**Rooms**
- Rooms live in memory (`coop/rooms.ts`). Routes use literal `/galaxy/api/rooms*` paths.
- Create `:213`, join `:224`, quick `:240`, leave `:260`, start `:352`, list `GET :200` (polled every 20 s by the client).
- `onRunEnded` calls `rooms.backToLobby`.
- `tell(room, extra[{accountId, why}])` sends `{type:'room', room:null, why}` on the live hub.
- Room chat `/galaxy/api/chat/room` and `/galaxy/api/chat/room/messages` uses `roomOf`.

**Sockets**
- Live socket: `/galaxy/api/live/ws`. Client `apps/web/src/live/LiveConnection.tsx`:
  - `FINAL = {4401, 4403, 4008}`;
  - any other code retries after `min(30 s, 1000·2^attempt)`.
- Queue socket: `/galaxy/api/admission/ws`.
- Solo stream: `/galaxy/api/runs/stream/ws`. `soloFeeds.close()` sends 1012.
- Play socket: `/galaxy/api/coop/play/ws`. An unknown run gives 4404, which the client shows as "gone".

**Other**
- Health: `GET /galaxy/api/health` returns `{ok, db}`.
- Client IP comes from `cf-connecting-ip` (`security/client-ip.ts`), which a proxy passes through untouched.
- The landing, static files and `/galaxy/*` are all served by the game process. The porter sends everything to the active color.
- PRE host:
  - the runner `gh-runner` owns `/opt/elclub/pre` (mode 750) and is in the docker group;
  - Compose project `elclub-pre`; today's container is `elclub-pre-galaxy-1`.
- These name the container or `galaxy:8080`:
  - the skills `.claude/skills/galaxy-*` and `games/galaxy/docs/{BRIEF,CONTENIDO,DEPLOY_PRE}.md`;
  - `docs/deploy/preproduccion-homelab.md`;
  - `deploy/preprod/cloudflared/config.yml`;
  - `deploy/preprod/monitoring/{prometheus.yml,rules.test.yml}`;
  - `tests/unit/deploy/preprod-wiring.test.ts`;
  - `games/galaxy/apps/server/test/unit/deploy-config.test.ts`.

## Review Focus

1. **A player in a lobby when the deploy starts:**
   - they get the toast "El servidor se ha actualizado. Vuelve a crear la sala";
   - their next `GET /rooms` clears the cookie;
   - creating a room right after lands on the new color.
2. **A group run in progress during the deploy:**
   - the play socket, room chat and `GET /rooms` keep reaching the old color;
   - when the run ends, the room closes instead of going back to the lobby;
   - the process exits once no run is left.
3. **The old color is gone** (crashed, or exited after the drain) and a stale cookie points at it: the porter falls back to the active color, and that color clears the cookie.
4. **Two processes recover the same orphan at once:** each seat is paid once.
5. **The new color fails health:** the porter never switches, the old color keeps serving, and the deploy turns red.

---

### Task 1: Color and sticky cookie

**Files:**
- Modify:
  - `apps/server/src/env.ts` (`color`);
  - `apps/server/src/health.ts` (adds `color`);
  - `apps/server/src/coop/room-routes.ts` (set and clear `gs_srv`);
  - `apps/server/src/app.ts` (passes `env.color`).
- Create: `apps/server/src/coop/sticky.ts`.
- Test: `test/unit/env.test.ts`, `test/unit/health-app.test.ts`, and the room routes' unit test (find it with `grep -l "api/rooms/quick" apps/server/test`; create `test/unit/room-sticky.test.ts` if only integration tests cover the routes).

**Interfaces:**
- Produces:
  - `Env.color: 'blue' | 'green' | null`, from `GALAXY_COLOR`. Anything else is `null`, with a domain-style warning `galaxy_color_invalid` in `env.domainIssues`-like issues; never fatal.
  - `STICKY_COOKIE = 'gs_srv'`.
  - `stick(reply, color)` and `unstick(reply)`, both no-ops when `color` is null.
  - `RoomRouteDeps.color: 'blue' | 'green' | null`.

- [ ] **Step 1: Write failing tests**
  - `env`: "GALAXY_COLOR blue o green da el color, y cualquier otra cosa lo deja sin color".
  - `health`: "la salud dice el color del proceso cuando lo tiene" (`color: 'green'`). Without a color, `color` is absent.
  - Rooms:
    - "crear, unirse y entrar rápido dejan la cookie gs_srv con el color", with exact attributes `Path=/galaxy/api`, `HttpOnly`, `Secure`, `SameSite=Strict`;
    - "salir de la sala borra gs_srv";
    - "la lista de salas borra gs_srv si ya no estás en ninguna y la pone si estás en una y te falta";
    - "sin color no se pone ninguna cookie de sala".
- [ ] **Step 2: Run them.** `pnpm -C games/galaxy exec vitest run --project unit <files>`. Expected: FAIL.
- [ ] **Step 3: Implement.** Handlers take `reply`.
  - `GET /rooms` heals: no room but a cookie → clear it; a room but no cookie for this color → set it.
- [ ] **Step 4: Run them.** Expected: PASS. Also run `pnpm -C games/galaxy typecheck` and `lint`.
- [ ] **Step 5: Commit.** `feat(galaxy): cada proceso sabe su color y las salas recuerdan en cuál viven`

### Task 2: One registry of background jobs

**Files:**
- Create: `apps/server/src/jobs.ts`.
- Modify:
  - `apps/server/src/app.ts` (registers season import, mail, seasons, tournaments, room sweep, solo-feed sweep, coop recovery);
  - `apps/server/src/main.ts` (retention, market);
  - `apps/server/src/coop/service.ts` (`stopRecovery()` clears the interval and the first timeout);
  - `apps/server/src/coop/room-routes.ts` (the sweep registers instead of its own `onClose`).
- Test: `test/unit/jobs.test.ts`; `test/unit/coop-service*.test.ts` (whichever unit file builds a `CoopService`).

**Interfaces:**
- Produces:
  ```ts
  type Jobs = {
    add(name: string, stop: () => void | Promise<void>): void;
    stopAll(): Promise<void>;
    names(): string[];
  };
  ```
  - `createJobs(): Jobs`.
  - `app.jobs: Jobs` (Fastify decoration).
  - `buildApp` registers one `onClose` that awaits `jobs.stopAll()`.
  - `CoopService.stopRecovery(): void`. `close()` calls it.

- [ ] **Step 1: Write failing tests**
  - "parar todos los trabajos para cada uno una sola vez, aunque se pida dos veces";
  - "un trabajo que falla al pararse no impide parar los demás";
  - "la app apunta todos sus trabajos de fondo": `names()` contains `season-import`, `mail`, `seasons`, `tournaments`, `room-sweep`, `solo-sweep` and `coop-recover` when built with those jobs on;
  - "parar la recuperación de partidas antes de su primera vuelta no deja ninguna pendiente" (fake timers; `recover` never runs after `stopRecovery()`).
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** `main.ts` adds `retention` and `market` to `app.jobs`. Its `shutdown()` stops them through `app.jobs.stopAll()` (idempotent) instead of calling each stop fn.
- [ ] **Step 4: Run them, plus typecheck and lint.** Expected: PASS.
- [ ] **Step 5: Commit.** `refactor(galaxy): los trabajos de fondo se apuntan en un solo sitio y se paran una vez`

### Task 3: The drain

**Files:**
- Create: `apps/server/src/drain.ts`.
- Modify:
  - `apps/server/src/realtime/live-hub.ts` (`moveAll()`);
  - `apps/server/src/admission/routes.ts` or `service.ts` (close queue sockets with the same code);
  - `apps/server/src/coop/room-routes.ts` (the rooms' drain);
  - `apps/server/src/coop/service.ts` (`running(): number`);
  - `apps/server/src/app.ts` (`app.drain`);
  - `apps/server/src/main.ts` (signals);
  - `packages/shared` (the `LiveEvent` room `why` gains `'updated'`; a constant `RECONNECT_NOW = 4012`).
- Test: `test/unit/drain.test.ts`, `test/unit/live-hub.test.ts`, the rooms test from Task 1, `test/unit/main-signals.test.ts` (if `main.ts` cannot be imported, extract `onSignals(drain, shutdown)` into `src/signals.ts` and test that).

**Interfaces:**
- Consumes: `Jobs` (Task 2); `Env.color` and `stick`/`unstick` (Task 1).
- Produces:
  - `LiveHub.moveAll(): void`:
    - closes every client with `RECONNECT_NOW`, reason `'moved'`;
    - drops offline-grace timers without announcing;
    - closes later upgrades the same way.
  - `RoomRouteDeps.rooms.drain(): Promise<void>`. It sets `draining`; every room in `lobby` or `starting` closes with `tell(room, members.map(why: 'updated'))`.
  - While draining:
    - create, join and quick throw `HttpError(503, 'server_updating')` and clear `gs_srv`;
    - start throws `HttpError(503, 'server_updating')`;
    - `onRunEnded` closes the room (why `'updated'`) instead of `backToLobby`.
  - `CoopService.running(): number`.
  - `createDrain(deps)`:
    - deps: `{ jobs: Jobs; rooms: { drain(): Promise<void> }; live: { moveAll(): void }; queue: { moveAll(): void }; coop: { running(): number }; log; maxMs?: number /* 40 min */; pollMs?: number /* 1000 */ }`;
    - returns `{ start(): Promise<'empty' | 'timeout' | 'hurry'>; hurry(): void; draining(): boolean }`.
  - `start()`:
    - runs once, in this order: `jobs.stopAll()`, `rooms.drain()`, `live.moveAll()`, `queue.moveAll()`;
    - then it resolves when `coop.running()` is 0, when `maxMs` passes, or on `hurry()`;
    - logs `drain_started` and `drain_done {why, runs}`.
  - `onSignals({ color, drain, shutdown })`:
    - `SIGTERM` with a color: the first starts the drain and then `shutdown`; the second calls `hurry()`;
    - `SIGTERM` without a color: `shutdown` at once, as today;
    - `SIGINT`: `hurry()` and then `shutdown` at once.

- [ ] **Step 1: Write failing tests**
  - drain:
    - "el drenaje para los trabajos, cierra las salas sin empezar, mueve los sockets y espera a las partidas en ese orden";
    - "acaba en cuanto no queda ninguna partida";
    - "acaba a los 40 minutos aunque queden partidas";
    - "un segundo SIGTERM le mete prisa";
    - "empezar dos veces drena una sola vez".
  - live hub:
    - "mover los sockets los cierra con el código de reconectar ya y no avisa a los amigos de que te has ido";
    - "un socket que llega después de mover también se cierra con ese código".
  - rooms:
    - "al drenar, una sala sin empezar se cierra con el aviso de que el servidor se ha actualizado";
    - "al drenar, crear o unirse responde server_updating y borra gs_srv";
    - "al drenar, una partida que acaba cierra su sala en vez de devolverla a la espera".
  - signals:
    - "sin color, SIGTERM apaga como siempre";
    - "con color, SIGTERM drena y luego apaga";
    - "SIGINT nunca espera".
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Mind the order:
  - the rooms' `tell` must go out before `live.moveAll()`, or the toast is lost;
  - `shutdown()` stays as today (it saves logs, then `app.close()`).
- [ ] **Step 4: Run them, plus `pnpm -C games/galaxy test:unit`, typecheck and lint.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(galaxy): al desplegar, el proceso viejo deja terminar las partidas en grupo antes de apagarse`

### Task 4: The client

**Files:**
- Modify:
  - `apps/web/src/live/LiveConnection.tsx` (`RECONNECT_NOW`: retry with no delay, `attempt` stays 0);
  - the queue socket's client (`grep -rn "admission/ws" apps/web/src`): same;
  - `apps/web/src/live/Toasts.tsx` and `LiveConnection.tsx` toast kinds (`'updated'`);
  - `apps/web/src/copy/es.ts`:
    - `coop.updated`: "El servidor se ha actualizado. Vuelve a crear la sala";
    - the error copy for `server_updating`: "El servidor se está actualizando. Vuelve a intentarlo";
  - `packages/shared/src/notes/entries.ts`: the day's note gets `{ kind: 'mejorado', text: 'Las actualizaciones del servidor ya no cortan las partidas en grupo en marcha' }`. Extend that day's note if it exists; otherwise create the next version.
- Test: the existing web tests for `LiveConnection`, the toasts and the queue socket (`grep -rln "LiveConnection\|Toasts" apps/web/test`); the notes test.

- [ ] **Step 1: Write failing tests**
  - "si el servidor dice reconecta ya, el directo vuelve a conectar al momento";
  - "el aviso de sala cerrada por actualización usa su texto";
  - "un error server_updating se explica con su texto";
  - the same "reconecta ya" test for the queue socket.
- [ ] **Step 2: Run them.** `pnpm -C games/galaxy exec vitest run --project web <files>`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them, plus typecheck and lint.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat(galaxy): el directo vuelve al momento tras una actualización y la sala explica por qué se cerró`

### Task 5: Paying an orphan from two processes at once (integration, CI)

**Files:** Test `apps/server/test/integration/coop-recover-twice.test.ts`, following `coop-referee-workers.test.ts`.

- [ ] **Step 1: Write the test.** "dos servidores recuperan a la vez la misma partida huérfana y cada plaza se paga una sola vez":
  - a played run's log is saved and left `running` past `ORPHAN_MS`;
  - two `CoopService`s run `recover(later)` concurrently;
  - expect:
    - one `galaxy.operations` row per seat;
    - one payout per seat in balances and mail;
    - the run `interrupted`.
- [ ] **Step 2: Push PR A.** The test runs in CI. Expected: green. It guards behaviour that already holds, so no RED is expected. A red result is a finding: fix it with TDD.
- [ ] **Step 3: Commit.** `test(galaxy): una partida huérfana que recuperan dos servidores a la vez se paga una vez`

PR A: `feature/galaxy-despliegues-sin-cortes-servidor` → `develop`. Merge on green.

### Task 6: The porter

**Files:**
- Create:
  - `deploy/preprod/galaxy/Caddyfile`;
  - `deploy/preprod/galaxy/rutas.sh` (prints the routes for an active color);
  - `deploy/preprod/galaxy/proxy.test.sh`;
  - `deploy/preprod/galaxy/test/fake-galaxy.mjs`.
- Modify: `.github/workflows/monitoring-check.yml` (a step "Portero" in `deploy-tests`).
- Test: `apps/server/test/unit/deploy-config.test.ts` (static checks); `proxy.test.sh` (CI, Docker).

**Interfaces:**
- Produces:
  - `rutas.sh <blue|green>` prints a Caddy fragment:
    - matchers `@pegado_blue` and `@pegado_green`: the paths `/galaxy/api/rooms`, `/galaxy/api/rooms/*`, `/galaxy/api/coop/*`, `/galaxy/api/chat/room` and `/galaxy/api/chat/room/*`, plus `header_regexp Cookie (^|;\s*)gs_srv=<color>(;|$)`;
    - each handled by `reverse_proxy galaxy-<color>:8080 galaxy-<active>:8080`, with the active one listed once;
    - a final `handle { reverse_proxy galaxy-<active>:8080 }`.
  - The Caddyfile:
    - globals `admin localhost:2019`, `auto_https off`, `servers { trusted_proxies static private_ranges }`;
    - a snippet `(arriba)`: `lb_policy first`, `lb_try_duration 3s`, `fail_duration 5s`, `health_uri /galaxy/api/health`, `health_interval 2s`, `health_timeout 2s`, `stream_close_delay 45m`;
    - `:8080 { import /etc/caddy/estado/rutas.caddy }`;
    - `:9180 { metrics }` (internal only).

- [ ] **Step 1: Write failing tests**
  - static (`deploy-config`):
    - "el portero conserva los sockets al recargar más tiempo que el drenaje";
    - "rutas.sh manda las salas con cookie a su color y lo demás al activo";
    - "el portero no publica nada salvo 127.0.0.1:8080".
  - `proxy.test.sh`, using two `fake-galaxy.mjs` upstreams (health with color, a `/whoami` echo of color and headers, a raw upgrade stream that writes a byte every 200 ms). Checks:
    1. With no cookie, requests go to the active color.
    2. `gs_srv=blue` on `/galaxy/api/rooms` goes to blue while green is active.
    3. Blue is stopped: the same request goes to green.
    4. Switching the active color and running `caddy reload` keeps an open upgraded stream alive for 3 s more.
    5. `Host` and `CF-Connecting-IP` reach the upstream unchanged.
- [ ] **Step 2: Run them.**
  - The unit ones locally. Expected: FAIL.
  - `proxy.test.sh` needs Docker. Run it in CI. Locally it runs only if Docker Desktop is already up; never start it just for this.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS. CI's "Pruebas del despliegue" must be green.
- [ ] **Step 5: Commit.** `feat(deploy): un portero Caddy reparte entre dos colores del juego y conserva los sockets al cambiar`

### Task 7: The colors in PRE, the deploy, monitoring and docs

**Files:**
- Modify:
  - `deploy/preprod/docker-compose.yml`:
    - `x-galaxy` anchor;
    - `galaxy-blue`: image `elclub-galaxy:blue`, `GALAXY_COLOR: blue`, `127.0.0.1:8081:8080`;
    - `galaxy-green`: image `elclub-galaxy:green`, `127.0.0.1:8082:8080`;
    - both with `stop_grace_period: 2m`;
    - `galaxy-proxy`: Caddy pinned, `127.0.0.1:8080:8080`, read-only, `cap_drop: ALL`, a memory limit, the Caddyfile mounted `:ro`, and `/opt/elclub/pre/galaxy` mounted on `/etc/caddy/estado:ro`;
    - `galaxy` removed.
  - `deploy/preprod/cloudflared/config.yml` (`galaxy-proxy:8080`).
  - `deploy/preprod/monitoring/prometheus.yml`:
    - targets `galaxy-blue:9464` and `galaxy-green:9464`;
    - a `galaxy-proxy` job on `:9180`.
  - `rules.yml` and `rules.test.yml`:
    - "down" becomes `max(up{job="galaxy"}) == 0`;
    - a new "porter down" rule;
    - instance labels move to colors.
  - The Grafana dashboard: stat panels `sum()` across colors.
  - `.github/workflows/preproduction.yml`:
    - Build: `$COMPOSE build web` and `docker build -t elclub-galaxy:$GITHUB_SHA games/galaxy`;
    - Restart: `bash deploy/preprod/galaxy/desplegar.sh "$GITHUB_SHA"`, then `web cron cloudflared` as today;
    - Smoke: also checks the health `color` equals `/opt/elclub/pre/galaxy/activo`;
    - Prune: removes old `elclub-galaxy:<sha>` tags.
  - Docs:
    - `games/galaxy/docs/DEPLOY_PRE.md`: a section "Despliegues sin cortes" covering colors, rollback with `activar.sh`, compatible migrations ("the old code runs up to 40 min on the new schema: add, never drop or rename in the same deploy") and the helpers;
    - `docs/deploy/preproduccion-homelab.md`, `games/galaxy/docs/{BRIEF,CONTENIDO}.md`;
    - every `.claude/skills/galaxy-*` command that names `elclub-pre-galaxy-1`.
  - Tests: `tests/unit/deploy/preprod-wiring.test.ts` and `apps/server/test/unit/deploy-config.test.ts`.
- Create:
  - `deploy/preprod/galaxy/desplegar.sh <sha>`;
  - `deploy/preprod/galaxy/activar.sh <color>`;
  - `deploy/preprod/galaxy/bin/galaxy-cli`: `docker exec -i "elclub-pre-galaxy-$(cat /opt/elclub/pre/galaxy/activo)-1" node dist/cli.js "$@"`;
  - `deploy/preprod/galaxy/bin/galaxy-activo`: prints the active container's name.

**`desplegar.sh <sha>` steps** (`set -euo pipefail`; state in `/opt/elclub/pre/galaxy`; `C(x)=elclub-pre-galaxy-x-1`):
1. Read the active color from `activo`; with none, `ACTIVE=none` and `NEW=blue`. Otherwise `NEW` is the other color.
2. Wait for the `NEW` container if it is still draining. If it is still running after 10 min, send a second `SIGTERM`. If it is still running 2 min after that, `docker rm -f` it.
3. `docker tag elclub-galaxy:<sha> elclub-galaxy:$NEW`; `$COMPOSE up -d --no-build --no-deps --force-recreate galaxy-$NEW`.
4. Within 120 s, `127.0.0.1:<port of NEW>/galaxy/api/health` must answer `ok:true` with `color == NEW`, and `/` must contain `<h1`. If not, stop `galaxy-$NEW`, print its last logs and exit 1. The porter never switches.
5. Switch through `activar.sh $NEW`, which:
   - writes `rutas.caddy` (`rutas.sh`) and `activo` atomically;
   - brings the porter up the first time (`$COMPOSE up -d --no-build galaxy-proxy`), and otherwise runs `docker exec <proxy> caddy reload --config /etc/caddy/Caddyfile`;
   - on a reload error, restores both files and exits 1.
6. First time only, before step 5: the legacy `elclub-pre-galaxy-1` holds `127.0.0.1:8080`, so stop it (`docker stop -t 60`) and remove it. This is the one cut.
7. The old color (`ACTIVE != none`): `docker update --restart=no C(ACTIVE)`, then `docker kill -s TERM C(ACTIVE)`. It exits on its own when drained.
8. Copy `bin/*` to `/opt/elclub/pre/bin/` with mode 755.

**Steps:**
- [ ] **Step 1: Write failing tests**
  - wiring:
    - "el túnel lleva el juego al portero";
    - "compose tiene dos colores iguales salvo color, imagen y puerto, y ningún servicio galaxy suelto";
    - "el despliegue construye una imagen por commit, despliega con desplegar.sh y comprueba el color activo";
    - "las skills y las guías ya no nombran el contenedor viejo" (`grep` over `.claude/skills` and docs for `elclub-pre-galaxy-1` finds nothing outside the first-deploy notes of `desplegar.sh` and `DEPLOY_PRE.md`).
  - promtool rule tests:
    - "un color parado no salta, los dos caídos sí";
    - "el portero caído salta".
  - `desplegar.sh`: a shellcheck-clean dry-run test with stub `docker` and `curl` on `PATH` (a vitest unit test that runs `bash` with a temp dir). It covers:
    - the first deploy;
    - a normal switch;
    - a new color failing health (no switch, exit 1);
    - a color still draining (waits, then hurries).
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them, plus the site's `pnpm exec vitest run tests/unit/deploy`.** Expected: PASS, and CI fully green.
- [ ] **Step 5: Commit.** `feat(deploy): PRE despliega el juego en el color libre, cambia el portero y deja drenar el viejo`

PR B: `feature/galaxy-despliegues-sin-cortes-portero` → `develop`.
- Merge at a quiet hour, after checking that `galaxy_coop_runs` is 0.
- Watch `preproduction`, then check read-only that:
  - `activo` is `blue`;
  - the porter answers;
  - health says `color: blue`;
  - Prometheus reads `galaxy-blue`.
- The second deploy after it (any small PR) proves a switch without a cut: `green` answers, `blue` drains and exits.
