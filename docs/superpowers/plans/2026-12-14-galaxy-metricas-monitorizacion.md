# Métricas del juego y monitorización de PRE: plan de implementación

> **Para agentes:** SUB-SKILL REQUERIDA: usa superpowers:subagent-driven-development (recomendada) o superpowers:executing-plans para implementar este plan tarea a tarea. Los pasos usan casillas (`- [ ]`) para seguir el avance.

**Objetivo:** que el juego publique sus números en un puerto interno, y que PRE los guarde, los dibuje y avise a Discord cuando algo va mal.

**Arquitectura:** `prom-client` vive en el servidor del juego, con un registro por app. Las fuentes son las mismas que usa el panel de carga del admin. Las métricas se sirven en un servidor HTTP aparte, en el puerto `METRICS_PORT` (9464), que solo existe dentro de la red de Docker. En el compose de PRE entran cuatro servicios:

- **Prometheus:** lee las métricas y aplica las reglas de alerta.
- **Alertmanager:** manda las alertas a Discord.
- **node-exporter:** mide el contenedor.
- **Grafana:** las gráficas, en el puerto 3030 y solo desde la red de casa.

Las reglas de alerta se prueban con `promtool test rules`.

**Tecnología:** Node 22, Fastify 5, prom-client, Vitest; Prometheus, Alertmanager, node-exporter y Grafana OSS, con imágenes fijadas a una versión.

**Spec:** `docs/superpowers/specs/2026-12-14-galaxy-escalado-design.md` (Paso 2a y 2b)

## Restricciones generales

- **El repo es público.** Ni IPs de casa ni secretos. El webhook de Discord y la contraseña de Grafana viven en el contenedor de PRE (CT 103).
- **Nada nuevo se ve desde internet.**
  - El puerto 9464 no se publica.
  - Prometheus, Alertmanager y node-exporter no publican ningún puerto.
  - Grafana publica solo `3030:3000`. El 3000 del contenedor ya es de la web.
- **Las alertas de la spec van en castellano**, con estos nombres y umbrales:

  | Alerta | Cuándo salta |
  |---|---|
  | «El juego no responde» | 2 min |
  | «El juego va justo de CPU» | más del 80 % de un núcleo, 10 min |
  | «El juego va a tirones» | p99 del bucle mayor de 100 ms, 5 min |
  | «Las respuestas van lentas» | p95 de la API mayor de 1 s, 10 min |
  | «Salas llenas» | en el tope, 15 min |
  | «La base de datos no da abasto» | peticiones esperando conexión, 5 min |
  | «Poca memoria» | más del 85 %, 10 min |
  | «Disco casi lleno» | más del 85 % |

- **Prometheus** guarda 30 días, lee cada 15 s y tiene 512 MB. **Grafana** tiene 256 MB.
- **Sin métricas en pruebas ni en desarrollo:** `METRICS_PORT` vacío o ausente significa apagado.
- Comentarios del código en inglés; tests, commits y documentación en castellano.
- **TDD:** la prueba se escribe primero y se ve fallar. Pruebas unitarias con `pnpm -C games/galaxy vitest run --project unit <archivo>`.

## Puntos a vigilar en la revisión

1. **Un WebSocket abierto no puede entrar en el histograma de tiempos.** Duraría minutos y dispararía «Las respuestas van lentas». Lo cubre la Tarea 3.
2. **Una URL que no casa con ninguna ruta va como `route="other"`,** nunca con su texto. Si no, un rastreador con URLs aleatorias haría crecer las series sin límite. Lo cubre la Tarea 2.
3. **Si una fuente lanza un error, `/metrics` sigue respondiendo.** Por ejemplo, una sala a medio crear. Lo cubre la Tarea 2.
4. **Ni los puertos 9464, 9090 y 9093 ni Grafana salen por el túnel ni se publican fuera de su sitio.** Lo cubre la Tarea 5.
5. **Un reinicio corto del juego (un despliegue) no da la alerta «El juego no responde».** La prueba de las reglas con `up == 0` durante 1 minuto no da alerta, y durante 3 minutos sí. Lo cubre la Tarea 4.

---

### Tarea 1: estadísticas del pool de la base de datos

**Archivos:**
- Modificar: `games/galaxy/apps/server/src/db.ts`
- Test: `games/galaxy/apps/server/test/unit/db-pool-stats.test.ts`

**Interfaces:**
- Produce: `dbPoolStats(db: Kysely<DB>): { total: number; idle: number; waiting: number } | null`. Lee `totalCount`, `idleCount` y `waitingCount` del `pg.Pool` que `createDb` guardó en un `WeakMap` con la instancia como clave. Para un Kysely que no salió de `createDb`, devuelve `null`.

- [ ] **Paso 1: test en rojo.** `db-pool-stats.test.ts`:
  - `createDb('postgres://x@127.0.0.1:1/none')` da `{ total: 0, idle: 0, waiting: 0 }` sin conectar;
  - un `Kysely` con `DummyDriver`, como en `health-app.test.ts`, da `null`;
  - `await db.destroy()` al final.
- [ ] **Paso 2:** ejecutarlo. Esperado: FALLA (`dbPoolStats` no existe).
- [ ] **Paso 3: implementar** el `WeakMap` y `dbPoolStats` en `db.ts`. `createDb` no cambia de firma.
- [ ] **Paso 4:** ejecutarlo. Esperado: PASA.
- [ ] **Paso 5: commit.** «feat(galaxy): el servidor sabe cuántas conexiones de su pool están ocupadas o esperando»

### Tarea 2: el registro de métricas

**Archivos:**
- Crear: `games/galaxy/apps/server/src/metrics.ts`
- Modificar: `games/galaxy/apps/server/package.json`, para añadir `prom-client` con la última versión estable.
- Test: `games/galaxy/apps/server/test/unit/metrics.test.ts`

**Interfaces:**
- Consume `LoadSources['rooms']` y `LoadSources['coop']` de `admin/load.ts`, y lo que devuelve `dbPoolStats` (Tarea 1).
- Produce:

```ts
export interface MetricsSources {
  live: () => { sockets: number; online: number };
  rooms: LoadSources['rooms'];
  coop: LoadSources['coop'];
  solo: () => number;
  pool: () => { total: number; idle: number; waiting: number } | null;
}
export interface GalaxyMetrics {
  readonly registry: Registry;
  setSources(s: MetricsSources): void;
  observeRequest(route: string | undefined, method: string, status: number, seconds: number): void;
  render(): Promise<string>;
}
export function createMetrics(): GalaxyMetrics;
```

**Las series:**
- `galaxy_http_requests_total{route,method,status}`: un contador. `status` va por clase, como `2xx`, y `route` vale `other` si llega `undefined`.
- `galaxy_http_request_duration_seconds{route,method}`: un histograma con los cubos `[0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5]`.
- Medidores con `collect()`:
  - `galaxy_live_sockets`
  - `galaxy_online_players`
  - `galaxy_coop_rooms{state="lobby|starting|running"}`
  - `galaxy_coop_rooms_max`
  - `galaxy_coop_players`
  - `galaxy_coop_runs`
  - `galaxy_referee_core_share`
  - `galaxy_referee_step_p99_ms`
  - `galaxy_solo_feeds`
  - `galaxy_db_pool_connections{state="total|idle|waiting"}`

Cada `collect()` va envuelto en try/catch. Si su fuente falla, deja el medidor sin valor y `render()` sigue funcionando.

- [ ] **Paso 1: tests en rojo.** `metrics.test.ts`, con fuentes falsas que dan `{sockets: 5, online: 3}`, rooms `{lobby: 1, starting: 0, running: 2, max: 10, players: 7}`, coop `{runs: 2, connected: 6, coreShare: 0.14, p99: 1.4}`, solo `4` y pool `{total: 3, idle: 2, waiting: 1}`:
  - «las métricas cuentan jugadores, salas y conexiones»: `render()` contiene `galaxy_online_players 3`, `galaxy_coop_rooms{state="running"} 2`, `galaxy_coop_rooms_max 10` y `galaxy_db_pool_connections{state="waiting"} 1`;
  - «una petición cuenta con su patrón y su clase»: `observeRequest('/galaxy/api/rooms/:id', 'GET', 204, 0.02)` da `galaxy_http_requests_total{route="/galaxy/api/rooms/:id",method="GET",status="2xx"} 1`;
  - «una ruta desconocida cuenta como other»: `observeRequest(undefined, 'GET', 404, 0.001)` da `route="other"` y `status="4xx"`;
  - «una fuente que falla no rompe las métricas»: con `rooms` que lanza, `render()` se resuelve y sigue llevando `galaxy_online_players 3`;
  - «sin fuentes también se pueden pedir»: sin `setSources`, `render()` se resuelve.
- [ ] **Paso 2:** ejecutarlo. Esperado: FALLA (el módulo no existe).
- [ ] **Paso 3: implementar** `createMetrics()` con un `new Registry()` propio para cada app, nunca el global, porque las pruebas crean muchas apps.
- [ ] **Paso 4:** ejecutarlo. Esperado: PASA.
- [ ] **Paso 5: commit.** «feat(galaxy): el servidor cuenta sus peticiones, jugadores, salas y conexiones para Prometheus»

### Tarea 3: medir las peticiones de la API y conectar las fuentes

**Archivos:**
- Modificar:
  - `games/galaxy/apps/server/src/metrics.ts`
  - `games/galaxy/apps/server/src/app.ts`, en la creación de la app (antes de `app.register` de la API) y junto a `createLoadMonitor`, alrededor de la línea 244
- Test: `games/galaxy/apps/server/test/unit/metrics-hook.test.ts`

**Interfaces:**
- Produce:
  - `registerRequestMetrics(api: FastifyInstance, metrics: GalaxyMetrics): void`. Es un `onResponse` que llama a `observeRequest(req.routeOptions.url, req.method, reply.statusCode, reply.elapsedTime / 1000)`, salvo que la ruta sea un WebSocket (`req.routeOptions.config`/`websocket`, o `req.ws === true` con `@fastify/websocket`).
  - Una decoración `app.galaxyMetrics: GalaxyMetrics`, declarada en `declare module 'fastify'` dentro de `metrics.ts`.
  - En el plugin de la API, `app.galaxyMetrics.setSources({...})` con las mismas lecturas que `createLoadMonitor`, más `live: () => ({ sockets: live.size(), online: live.online() })` y `pool: () => dbPoolStats(deps.db)`.

- [ ] **Paso 1: tests en rojo.** `metrics-hook.test.ts` monta un Fastify con `@fastify/websocket`, `registerRequestMetrics`, una ruta `GET /galaxy/api/eco/:id` y otra `/galaxy/api/eco/ws` con `{ websocket: true }`:
  - «una petición normal se mide»: tras `app.inject` a `/galaxy/api/eco/7`, `render()` contiene `route="/galaxy/api/eco/:id"`;
  - «un WebSocket no entra en los tiempos»: tras `app.listen({port: 0})` y abrir y cerrar un `WebSocket` a `/galaxy/api/eco/ws`, `render()` no contiene `route="/galaxy/api/eco/ws"`.
- [ ] **Paso 2:** ejecutarlo. Esperado: FALLA (`registerRequestMetrics` no existe).
- [ ] **Paso 3: implementar** el hook. En `app.ts`, crear `createMetrics()` en `buildApp`, decorar con `galaxyMetrics`, llamar a `registerRequestMetrics(api, metrics)` como primer hook del plugin de la API, y añadir `setSources` junto al monitor de carga.
- [ ] **Paso 4:** ejecutar `metrics-hook.test.ts`, `metrics.test.ts` y `load-monitor.test.ts`, más `pnpm -C games/galaxy -F @galaxy/server typecheck`. Esperado: todo PASA.
- [ ] **Paso 5: commit.** «feat(galaxy): cada petición a la API cuenta su tiempo, sin contar los sockets»

### Tarea 4: el puerto de métricas y las reglas de alerta

**Archivos:**
- Crear:
  - `games/galaxy/apps/server/src/metrics-server.ts`
  - `deploy/preprod/monitoring/rules.yml`
  - `deploy/preprod/monitoring/rules.test.yml`
- Modificar:
  - `games/galaxy/apps/server/src/env.ts`: `METRICS_PORT`
  - `games/galaxy/apps/server/src/main.ts`
- Test:
  - `games/galaxy/apps/server/test/unit/metrics-server.test.ts`
  - `games/galaxy/apps/server/test/unit/env.test.ts`, ampliado

**Interfaces:**
- Produce `startMetricsServer(metrics: GalaxyMetrics, port: number, host = '0.0.0.0'): Promise<{ port: number; close(): Promise<void> }>`.
  - Es un `node:http` que responde `GET /metrics` con 200, el `contentType` del registro y `render()`.
  - Cualquier otra ruta responde 404.
- `METRICS_PORT` es opcional: `''` o ausente da `undefined`; `'9464'` da `9464`; `'abc'` es un error de entorno.
- En `main.ts`, si hay puerto, se llama a `collectDefaultMetrics({ register: app.galaxyMetrics.registry })` y a `startMetricsServer`, y el apagado lo cierra.

**Las reglas** de `rules.yml`, en el grupo `galaxy`, cada una con `annotations.summary` en castellano y la etiqueta `severity`:
- `GalaxyCaido`: `up{job="galaxy"} == 0`, durante 2m.
- `GalaxyCPU`: `rate(process_cpu_seconds_total{job="galaxy"}[5m]) > 0.8`, durante 10m.
- `GalaxyTirones`: `nodejs_eventloop_lag_p99_seconds{job="galaxy"} > 0.1`, durante 5m.
- `GalaxyLento`: `histogram_quantile(0.95, sum by (le) (rate(galaxy_http_request_duration_seconds_bucket[5m]))) > 1`, durante 10m.
- `GalaxySalasLlenas`: `sum without (state) (galaxy_coop_rooms) >= on() group_left galaxy_coop_rooms_max`, o una forma equivalente que `promtool` acepte, durante 15m.
- `GalaxyBaseDatos`: `galaxy_db_pool_connections{state="waiting"} > 0`, durante 5m.
- `ContenedorMemoria`: `1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes > 0.85`, durante 10m.
- `ContenedorDisco`: `1 - node_filesystem_avail_bytes{fstype!~"tmpfs|overlay|squashfs|nsfs"} / node_filesystem_size_bytes{fstype!~"tmpfs|overlay|squashfs|nsfs"} > 0.85`, durante 15m.

- [ ] **Paso 1: tests en rojo.**
  - `metrics-server.test.ts`: con `port 0`, `GET /metrics` da 200 y contiene `galaxy_online_players`; `GET /` da 404.
  - `env.test.ts`: los tres casos de `METRICS_PORT`.
  - `rules.test.yml`:
    - `up{job="galaxy"}` en 0 durante 1m no da alerta y durante 3m da `GalaxyCaido`;
    - 6 peticiones esperando durante 6m dan `GalaxyBaseDatos`;
    - 9 salas de un tope de 10 no dan alerta y 10 de 10 durante 16m dan `GalaxySalasLlenas`.
- [ ] **Paso 2:** ejecutar los tests de Vitest. Esperado: FALLAN. Después, `promtool test rules`: en el contenedor de PRE, con `nice`, `docker run --rm -v <ruta>:/m --entrypoint promtool prom/prometheus:<tag> test rules /m/rules.test.yml`. Esperado: FALLA, porque aún no hay `rules.yml`.
- [ ] **Paso 3: implementar** `metrics-server.ts`, `METRICS_PORT` en `env.ts`, el arranque en `main.ts` y `rules.yml`.
- [ ] **Paso 4:** ejecutar Vitest y `promtool test rules` otra vez. Esperado: PASA, con `SUCCESS` en promtool.
- [ ] **Paso 5: commit.** «feat(galaxy): las métricas se sirven en un puerto interno y las reglas de alerta tienen su prueba»

### Tarea 5: la monitorización en el compose de PRE

**Archivos:**
- Crear, en `deploy/preprod/monitoring/`:
  - `prometheus.yml`
  - `alertmanager.yml`
  - `grafana/provisioning/datasources/prometheus.yml`
  - `grafana/provisioning/dashboards/galaxy.yml`
  - `grafana/dashboards/galaxy.json`
- Crear: `.github/workflows/monitoring-check.yml`
- Modificar:
  - `deploy/preprod/docker-compose.yml`
  - `.github/workflows/preproduction.yml`, en el paso `up -d`
  - `games/galaxy/docs/DEPLOY_PRE.md`
  - `games/galaxy/apps/server/test/unit/deploy-config.test.ts`

**Interfaces:**
- **`prometheus.yml`:** `scrape_interval: 15s`, `rule_files: [/etc/prometheus/rules.yml]` y `alerting` hacia `alertmanager:9093`. Los trabajos:
  - `galaxy` en `galaxy:9464`;
  - `node` en `node-exporter:9100`;
  - `prometheus` en `localhost:9090`;
  - `alertmanager` en `alertmanager:9093`.
- **`alertmanager.yml`:** un receptor `discord`, con `discord_configs` hacia `webhook_url_file: /etc/alertmanager/discord-webhook`.
  - Si la versión fijada no admite `webhook_url_file`, el plan B es un `entrypoint` que escribe la URL en el config al arrancar.
  - `send_resolved: true`, `group_wait: 30s`, `repeat_interval: 4h`.
  - El título y el mensaje en castellano: `[ALERTA]` o `[RESUELTO]` más `summary`.
- **Los servicios del compose**, con las imágenes fijadas a versiones que existan (se comprueba con `docker manifest inspect`) y todos con `restart: unless-stopped`:
  - `prometheus`: `mem_limit: 512m`, `--storage.tsdb.retention.time=30d`, volumen `prometheus-data` y sin `ports`;
  - `alertmanager`: `mem_limit: 64m`; monta `/opt/elclub/pre/alertmanager/discord-webhook:/etc/alertmanager/discord-webhook:ro` y no publica `ports`;
  - `node-exporter`: `--path.rootfs=/host`, `/:/host:ro,rslave` y `pid: host`, sin `ports`;
  - `grafana`: imagen `grafana/grafana-oss`, `mem_limit: 256m`, `ports: ["3030:3000"]` y `env_file: /opt/elclub/pre/monitoring.env` (`GF_SECURITY_ADMIN_PASSWORD`). Además, en `environment`: `GF_USERS_ALLOW_SIGN_UP: "false"`, `GF_AUTH_ANONYMOUS_ENABLED: "false"`, `GF_ANALYTICS_REPORTING_ENABLED: "false"` y `GF_ANALYTICS_CHECK_FOR_UPDATES: "false"`. Volumen `grafana-data`.
- **El servicio `galaxy`** gana `METRICS_PORT: "9464"` en `environment`, y `DEPLOY_PRE.md` lo explica, porque el test exige que cada clave aparezca en la guía.
- **El tablero `galaxy.json`**, «Galaxy Survivor», con paneles de:
  - jugadores conectados y sockets;
  - salas por estado frente al tope;
  - partidas en grupo y núcleo de los árbitros;
  - peticiones por segundo;
  - p95 por ruta (las 10 peores);
  - retraso del bucle p99;
  - CPU y memoria del proceso;
  - CPU, memoria y disco del contenedor;
  - pool de la base de datos.
- **`monitoring-check.yml`**, en las PR que tocan `deploy/preprod/monitoring/**`: `promtool check config`, `promtool test rules` y `amtool check-config`, con las mismas imágenes fijadas.

- [ ] **Paso 1: tests en rojo,** en `deploy-config.test.ts`:
  - «la monitorización no publica nada salvo Grafana en el 3030»: `prometheus`, `alertmanager` y `node-exporter` sin `ports`, y `grafana.ports` igual a `['3030:3000']`;
  - «el túnel nunca lleva a la monitorización»: ninguna regla de `cloudflared/config.yml` contiene `9464`, `9090`, `9093`, `3030` ni `grafana`;
  - «Prometheus lee el juego en el puerto interno»: el trabajo `galaxy` apunta a `galaxy:9464` y `services.galaxy.environment.METRICS_PORT` es `'9464'`;
  - «cada alerta tiene su resumen en castellano»: cada regla de `rules.yml` tiene `annotations.summary`, y los 8 resúmenes son exactamente las frases de la spec;
  - «el despliegue levanta la monitorización»: el `up -d` de `preproduction.yml` nombra `prometheus alertmanager node-exporter grafana`;
  - el test existente del `environment` de `galaxy` incluye ahora `METRICS_PORT`.
- [ ] **Paso 2:** ejecutar `deploy-config.test.ts`. Esperado: FALLA.
- [ ] **Paso 3: implementar** los archivos, el compose, el workflow y la guía.
- [ ] **Paso 4:** ejecutar `deploy-config.test.ts`. Esperado: PASA. Después, en el contenedor de PRE con `nice`, `promtool check config`, `promtool test rules` y `amtool check-config` sobre los archivos. Esperado: `SUCCESS`.
- [ ] **Paso 5: commit.** «feat(pre): Prometheus, Alertmanager, node-exporter y Grafana vigilan el juego y avisan a Discord»

### Tarea 6: los secretos en el contenedor, la fusión y la comprobación en PRE

Esta tarea no lleva código del repo. Son pasos en el contenedor de PRE, hechos por mí con el permiso del propietario.

- [ ] **Paso 1: preparar los secretos.**
  - Generar `/root/.config/elclub/grafana-admin-password`: 32 caracteres alfanuméricos, en modo 600.
  - Escribir `/opt/elclub/pre/monitoring.env` con `GF_SECURITY_ADMIN_PASSWORD=<esa>`, dueño `gh-runner` y modo 600.
  - Copiar `/root/.config/elclub/discord-webhook` a `/opt/elclub/pre/alertmanager/discord-webhook`, en modo 644 dentro de una carpeta 700 del usuario del contenedor, o con el uid que use la imagen.
- [ ] **Paso 2:** abrir la PR con las Tareas 1 a 5. Fusionar solo con todo en verde y `--match-head-commit`. Vigilar `preproduction`.
- [ ] **Paso 3: comprobar en PRE.**
  - Que los 4 trabajos de Prometheus están `up`.
  - Que node-exporter da unos 8 GB y 4 núcleos (como `free` y `nproc`), y el disco de 80 GB.
  - Que `curl -u admin:… http://127.0.0.1:3030/api/health` responde.
  - Mandar una alerta de prueba con `amtool alert add` (nombre «Prueba de alertas», resumen «Prueba: si ves esto, las alertas llegan») y ver que llega a Discord.
- [ ] **Paso 4:** marcar en `C:\Users\rayel\Downloads\Galaxy Survivor - pasos a mano (escalado).txt` que el paso de Grafana ya se puede hacer, y avisar al propietario.
