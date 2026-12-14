# Árbitros en hilos: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** que los árbitros de las partidas en grupo corran en hilos de trabajo, repartidos por los núcleos, y no en el hilo principal que atiende a todos los jugadores.

**Arquitectura:**
- **`CoopRun` no cambia por dentro.** En un hilo corre la misma clase, con sockets de mentira (`ProxySocket`) que apuntan sus envíos en una bandeja. La bandeja sale hacia el hilo principal una vez por vuelta.
- **El hilo principal guarda los sockets de verdad.** Pasa al hilo cada mensaje en cuanto llega, en lotes de una vuelta del bucle (`setImmediate`), y reparte los envíos que vuelven.
- **`CoopService` habla con cualquier partida por `LiveRun`.** Lo cumplen las dos:
  - `CoopRun`, con `REFEREE_WORKERS=0`, como hoy;
  - `RemoteRun`, que es la cara en el hilo principal de una partida que vive en un hilo.
- **El pago recibe una `RefereeView`,** un objeto plano, en lugar del `Sim`. La crea `refereeView(sim)`, tanto en el hilo como en `recover()`.

**Tecnología:** Node 22 `worker_threads`, tsup (un cuarto punto de entrada), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-galaxy-escalado-design.md`, apartado 4a.

## Restricciones globales

- **Sin cambios de simulación.** Ni `SIM_VERSION` ni `packages/sim`: el Torneo Navideño corre hasta el 31/12.
- **Cuántos hilos.** `REFEREE_WORKERS` sin valor da `max(1, os.availableParallelism() - 2)`; en PRE son 2, porque el contenedor ve 4. `0` deja el árbitro en el hilo principal.
- **Los tests** construyen la app con `0`, salvo los que piden hilos a propósito.
- **Si un hilo muere,** sus partidas se dan por interrumpidas. No se pagan en el momento, se paga `recover()`, y el hilo se vuelve a crear.
- **`coop.maxRooms` no cambia solo:** lo sube el propietario tras la prueba de carga.
- **Pruebas:**
  - Los tests de integración corren solo en CI.
  - En local se corren `test:unit` y archivos concretos `--project unit|web`.
- **Textos** en castellano y código en inglés. No hay nota de versión: el jugador no ve nada nuevo.

## Puntos que vigilar en la revisión

1. **El orden al terminar.** El último lote `f` llega a los jugadores antes que `end`, y entra en el registro que se guarda.
2. **Un hilo que se cuelga o muere a mitad de partida.** Los sockets de sus partidas se cierran con 1011, la sala vuelve a esperar y `recover()` paga lo guardado. Ninguna partida queda viva para siempre en el mapa.
3. **Apagar el servidor con partidas en hilos.** Cada registro se pide al hilo y se guarda antes de cerrar. Si un hilo no contesta en 2 s, vale lo último guardado, que tiene menos de 5 s.
4. **Un socket que se cierra mientras el hilo le escribe.** El envío se pierde sin error, y el hilo deja de escribirle tras el `detach`.
5. **Desincronizaciones.** El hilo compara la suma de cada cliente y el hilo principal escribe `coop_desync` como hoy.

---

### Task 1: El pago con una vista plana del árbitro

**Files:**
- Create: `games/galaxy/apps/server/src/coop/view.ts`
- Modify:
  - `games/galaxy/apps/server/src/coop/settle.ts`: `CoopSettlement.referee` pasa a `view: RefereeView`.
  - `games/galaxy/apps/server/src/coop/relay.ts`
  - `games/galaxy/apps/server/src/coop/service.ts`: `finish` y `settleFromLog`.
- Test: `games/galaxy/apps/server/test/unit/referee-view.test.ts`

**Interfaces:**
- Produces:
  - `RefereeView`: `{ status: SimStatus; tick: number; summary: RunSummary; probes: { kills: number; level: number; death: Death | null; revives: number }[] }`
  - `refereeView(sim: Sim): RefereeView`
  - `RunSnapshot`: `{ log: Uint8Array; closed: number }`
  - `RunEnding extends RunSnapshot`: `{ view: RefereeView; gone: (Gone | null)[]; playersByLayer: number[]; idle: boolean[]; cpu: StepSummary }`
  - `CoopRun.snapshot(): RunSnapshot`
  - `CoopRun.ending(): RunEnding`

- [ ] **Step 1:** Write `referee-view.test.ts`.
  - «la vista del árbitro es la de la simulación, plana»: a 2-player `CoopRun` (helper as in `relay.test.ts`) pumped to the first sum tick. Then:
    - `refereeView(r.referee).summary` equals `runSummary(r.referee)`;
    - `probes[i]` has the probe's `kills`, `level`, `death` and `revives`;
    - `structuredClone(view)` is deep-equal to the view.
  - «el final de la partida lleva su registro y su vista»: `r.ending()` gives:
    - `closed === r.closed`;
    - `log` deep-equal to `r.log()`;
    - `view.tick === r.referee.tick`;
    - `idle.length === 2`.
- [ ] **Step 2:** Run `pnpm -C games/galaxy exec vitest run --project unit apps/server/test/unit/referee-view.test.ts`.
  - Expected: FAIL, the module is not found.
- [ ] **Step 3:** Implement `view.ts`, then `snapshot()` and `ending()` in `relay.ts`.
  - `settleCoop` reads `s.view.summary` and `s.view.probes[slot]`.
  - `finish` passes `run.ending().view`.
  - `settleFromLog` passes `refereeView(replayer.sim)`.
- [ ] **Step 4:** Run the same file, plus `relay.test.ts` and `pnpm -C games/galaxy typecheck`.
  - Expected: PASS, 0 errors.
- [ ] **Step 5:** Commit `refactor(galaxy): el pago de una partida en grupo lee una vista plana del árbitro`.

### Task 2: El árbitro que corre dentro de un hilo

**Files:**
- Create:
  - `games/galaxy/apps/server/src/referee/protocol.ts`
  - `games/galaxy/apps/server/src/referee/host.ts`
- Test: `games/galaxy/apps/server/test/unit/referee-host.test.ts`

**Interfaces:**
- Consumes: `CoopRun`, `RunSnapshot`, `RunEnding` (Task 1).
- Produces:
  - `RunInit`: `{ id; roomId; base: CoopRunBase; slots: CoopSlot[]; t0: number; gate: StartGate }`
  - `RefereeIn`, a union:
    - `start{run: RunInit}`;
    - `attach{run, slot, sock, now}` and `detach{run, slot, sock, now}`;
    - `watch{run, sock, now}` and `unwatch{run, sock}`;
    - `msg{run, slot, m: CoopClientMessage, now}`, for `in`, `pick`, `dash`, `mark` and `sum`;
    - `leave{run, slot}`, `snapshot{id, run}`, `forget{run}`;
    - `pump{now}`, for the manual clock only.
  - `RefereeOut`, a union:
    - `send{socks: number[], data: string}`;
    - `snapshot{id, snap: RunSnapshot | null}`;
    - `end{run, ending: RunEnding}`;
    - `dropped{run, snap: RunSnapshot, err: string}`;
    - `desync{run, slot, tick}`;
    - `stats{runs: {run, coreShare, p99}[]}`.
  - `class RefereeHost { constructor(post: (batch: RefereeOut[]) => void, opts?: { manual?: boolean }); handle(batch: RefereeIn[]): void; tick(now: number): void; stop(): void }`
  - `STATS_EVERY_MS = 1000`

- [ ] **Step 1:** Write `referee-host.test.ts`, with a host in manual mode whose `post` collects batches.
  - «al entrar un jugador recibe el hola de la partida»: `start` then `attach`. One `send` reaches that sock, and its data has `t: 'hello'`.
  - «las entradas se sellan y salen en lotes»:
    - two players attach, then `msg in` for one;
    - `pump` up to 60 ticks;
    - an `f` batch carries a MOVE event for that slot.
  - «un mismo envío a varios sockets sale una vez»: one `send` with both socks for each `f`.
  - «si todos se van, la partida termina con su vista y su registro»:
    - `leave` for both, then pump;
    - an `end` arrives whose `ending.view.status` is `'dead'` and whose `ending.closed` is above 0;
    - later `msg` for that run is ignored without throwing.
  - «una partida que falla al avanzar se aparta sin tirar las demás»:
    - two runs; `vi.spyOn` the first run's `pump` to throw;
    - `dropped` arrives for it with its snapshot;
    - the second keeps sending `f`.
  - «una suma distinta avisa de la desincronización»:
    - pump past `COOP_SUM_EVERY`, then `msg sum` with a wrong hash at 300;
    - `desync{slot, tick: 300}` arrives, and the client's sock gets `t: 'desync'`.
  - «el hilo principal puede pedir el registro»: `snapshot{id: 7}` answers `snapshot{id: 7}` with `closed` and `log`. For an unknown run, `snap: null`.
  - «las cifras salen cada segundo»: pumping 1 s of time gives one `stats` with the run's `coreShare` ≥ 0.
- [ ] **Step 2:** Run `pnpm -C games/galaxy exec vitest run --project unit apps/server/test/unit/referee-host.test.ts`.
  - Expected: FAIL, the module is not found.
- [ ] **Step 3:** Implement `protocol.ts` and `host.ts`.
  - `ProxySocket` has `readyState` 1 until its `detach` or `unwatch`. Its `send` appends its sock to the last outbox entry when the `data` string is the same; otherwise it pushes a new entry.
  - Every run is pumped in its own try/catch.
  - The outbox is posted once, at the end of `handle` and at the end of `tick`.
  - In auto mode, a 16 ms `setInterval` calls `tick(Date.now())`. In manual mode only `pump` does.
- [ ] **Step 4:** Run the same file.
  - Expected: PASS.
- [ ] **Step 5:** Commit `feat(galaxy): el árbitro de una partida en grupo puede correr dentro de un hilo`.

### Task 3: El reparto en hilos y la prueba de paridad

**Files:**
- Create:
  - `games/galaxy/apps/server/src/referee/worker.ts`
  - `games/galaxy/apps/server/src/referee/pool.ts`
  - `games/galaxy/apps/server/src/referee/remote-run.ts`
  - `games/galaxy/apps/server/test/unit/referee-bundle.ts`, a test helper.
- Modify: `games/galaxy/apps/server/tsup.config.ts`, which gains the entry `'referee-worker': 'src/referee/worker.ts'`.
- Test: `games/galaxy/apps/server/test/unit/referee-pool.test.ts`

**Interfaces:**
- Consumes: `RefereeHost` and the protocol (Task 2).
- Produces:
  - `refereeWorkers(env: string | undefined, cores: number): number`
  - `REFEREE_WORKER_URL(): URL`
  - `RunHandlers`: `{ ended(e: RunEnding): void; dropped(s: RunSnapshot | null): void; desync(slot: number, tick: number): void }`
  - `class RefereePool { constructor(opts: { size: number; url: URL; manual?: boolean; log?: { error(o: object, m: string): void } }); start(init: RunInit, h: RunHandlers): RemoteRun; size(): number; load(): number[]; tick(now: number): void; close(): Promise<void> }`
  - `class RemoteRun implements LiveRun`, with `LiveRun` from Task 4. Until then, its own exported shape.
  - `buildRefereeWorker(): Promise<URL>`, the test helper. It builds once per process with tsup's `build()` into `apps/server/node_modules/.cache/referee-worker-test/`, so the bundle's npm imports resolve like `dist/`.

- [ ] **Step 1:** Write `referee-pool.test.ts`.
  - «cuántos hilos»:
    - `refereeWorkers(undefined, 4) === 2`, `(undefined, 2) === 1`, `('0', 8) === 0` and `('3', 8) === 3`;
    - `('x', 4) === 2` and `('-1', 4) === 2`.
  - «cada partida va al hilo con menos partidas»: a pool of 2 (manual) with three runs started gives `load()` `[2, 1]` in some order.
  - «la misma partida guionizada da lo mismo en el hilo principal y en un hilo» (60 s timeout):
    - the same 2-player script runs on a `CoopRun` and on `pool.start` in a real worker (`buildRefereeWorker`, manual clock):
      - attach both;
      - `in` at fixed pump counts (10, 200, 450, 700);
      - one `dash` and a client `sum` with the inline hash at 300 and 600;
      - both leave at pump 900;
    - the concatenated `f` events are equal;
    - the `ending.view` deep-equals the inline `ending().view`;
    - `ending.log` equals the inline log;
    - no `desync` arrives.
  - «si un hilo muere, sus partidas se dan por caídas y el hilo vuelve»: terminate the worker of one run (a test hook `pool.kill(i)`). Then:
    - its handlers get `dropped(null)`;
    - `size()` is still 2;
    - a new run starts and plays on it.
  - «al cerrar, nada se queda colgado»: `close()` resolves, and pending snapshots reject.
- [ ] **Step 2:** Run `pnpm -C games/galaxy exec vitest run --project unit apps/server/test/unit/referee-pool.test.ts`.
  - Expected: FAIL, the module is not found.
- [ ] **Step 3:** Implement `worker.ts`, `pool.ts` and `remote-run.ts`, and add the tsup entry.
  - `worker.ts` wires `parentPort` to a `RefereeHost`, with `workerData.manual`.
  - The pool:
    - posts inbound messages in one batch per turn, with `setImmediate`;
    - holds a global sock → socket map for `send`;
    - `unref()`s its workers;
    - on `error` or `exit` outside `close()`, drops that worker's runs and respawns it;
    - rejects snapshots after 2 s.
  - `RemoteRun` keeps the sockets on the main thread, so these never cross the thread: `hasSocket`, `connectedCount`, `sendTo`, `broadcast`, `tellWatchers` and `closeAll`. Its `sum()` returns `'unknown'`, because desyncs arrive through `RunHandlers.desync`.
- [ ] **Step 4:** Run the same file.
  - Expected: PASS.
- [ ] **Step 5:** Commit `feat(galaxy): las partidas en grupo se reparten en hilos y juegan igual que en el principal`.

### Task 4: El servicio de partidas en grupo, en los hilos

**Files:**
- Modify:
  - `games/galaxy/apps/server/src/coop/service.ts`
  - `games/galaxy/apps/server/src/coop/play-routes.ts`: the types only.
  - `games/galaxy/apps/server/src/app.ts`
  - `games/galaxy/apps/server/src/main.ts`
  - `games/galaxy/apps/server/src/metrics.ts`
- Docs: `games/galaxy/docs/DEPLOY_PRE.md` gets a short entry on `REFEREE_WORKERS`.
- Test:
  - `games/galaxy/apps/server/test/unit/metrics.test.ts`, extended;
  - `games/galaxy/apps/server/test/unit/metrics-server.test.ts`, the fixture;
  - `games/galaxy/apps/server/test/integration/coop-referee-workers.test.ts`, new, CI only.

**Interfaces:**
- Consumes: `RefereePool`, `RemoteRun` and `RunHandlers` (Task 3); `RunSnapshot` and `RunEnding` (Task 1).
- Produces:
  - `LiveRun`, exported from `service.ts`: what the service uses of a run. That is the socket methods, `input`, `pick`, `dash`, `mark`, `leave`, `hasLeft`, `sum`, `slotOf`, `connectedCount`, `cpu`, `ended`, and `snapshot(): RunSnapshot | Promise<RunSnapshot>`, plus an optional `release?(): void`.
  - `CoopDeps.referees?: RefereePool | null`
  - `AppDeps.referees?: { workers: number; url: URL }`
  - `liveStats()` returns `{ runs, connected, coreShare, p99, workers }`.
  - A new gauge, `galaxy_referee_workers`.

- [ ] **Step 1:** Write the tests.
  - `metrics.test.ts`: «los hilos del árbitro se cuentan». With a coop source of `workers: 2`, the text has `galaxy_referee_workers 2`.
  - `coop-referee-workers.test.ts`: the app is built with `referees: { workers: 1, url: await buildRefereeWorker() }` and a short start gate, following `coop-runs.test.ts`.
    - «una partida en grupo en un hilo se juega y se paga»:
      - the two players' play sockets get `hello` and then `f`;
      - both send `leave`;
      - both get `end` with a result;
      - both rows are paid (`finished_at` set), and the room is back in its lobby.
    - «al apagar, el registro de la partida en un hilo se guarda»: after `app.close()`, `coop_run_inputs.ticks` is above 0.
- [ ] **Step 2:** Run `pnpm -C games/galaxy exec vitest run --project unit apps/server/test/unit/metrics.test.ts`.
  - Expected: FAIL on `galaxy_referee_workers`.
  - The integration file runs in CI only.
- [ ] **Step 3:** Implement.
  - **The service** keeps `Map<string, LiveRun>`. The clock pumps only `CoopRun`s, and saves every 5 s for every run.
  - **Saving:**
    - `save(run, snap?)` takes `snap ?? await run.snapshot()`;
    - `saveLast(run, snap)` waits for the save in flight;
    - `drop(run, snap | null)` skips the save when null.
  - **Ending:**
    - `finish(run, ending)` uses `ending.view.status`, `.tick` and `.cpu`;
    - with a pool, `launch` calls `pool.start` with handlers that call `finish`, `drop` and the `coop_desync` log.
  - **Shutdown:** `close()` saves every run's snapshot, waiting at most 2 s for a remote one, then calls `closeAll(4503)`.
  - **The app** builds the pool when `deps.referees.workers > 0`, with `app.log`, and closes it after the service.
  - **`main.ts`** passes `{ workers: refereeWorkers(process.env.REFEREE_WORKERS, availableParallelism()), url: REFEREE_WORKER_URL() }`.
- [ ] **Step 4:** Run `pnpm -C games/galaxy test:unit` and `pnpm -C games/galaxy typecheck`.
  - Expected: all green, 0 errors.
- [ ] **Step 5:** Commit `feat(galaxy): las partidas en grupo juegan en hilos de árbitro repartidos por los núcleos`.

### Task 5: Antes y después, con los 4 núcleos de PRE

Not code: the measurement that sizes the caps, and the owner's report.

- [ ] **Step 1:** Build two images in the load test's throwaway environment (`apps/server/load/README.md`):
  - **antes:** `origin/develop` at the start of this branch;
  - **después:** this branch.
- [ ] **Step 2:** Run the same series on both, with the game at `--cpuset-cpus 0-3`.
  - With `--cpuset-cpus` the process sees 4 cores, as in PRE. With `--cpus`, it would see every core of the PC.
  - Steps of group rooms on the "full field", plus a fixed menu load. The game is the same in both runs; the only difference is where the referees run.
- [ ] **Step 3:** Write the report to `C:\Users\rayel\Downloads`: before and after, the improvement, the new capacity, and the proposed `coop.maxRooms` and `admission.maxOnline`. Update `games/galaxy/docs/PRUEBA_DE_CARGA.md`.
- [ ] **Step 4:** Commit `docs(galaxy): la prueba de carga con los árbitros en hilos`.
