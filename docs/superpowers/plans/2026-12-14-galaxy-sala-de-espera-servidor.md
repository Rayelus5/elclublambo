# Sala de espera, parte del servidor: plan de implementación

> **Para agentes:** SUB-SKILL OBLIGATORIA: superpowers:executing-plans (el propietario eligió ejecución nativa para los
> planes de Galaxy). Los pasos usan casillas (`- [ ]`).

**Objetivo:** cuando el juego se llena, los que llegan esperan su turno en una cola, con una fila VIP para quien ha
comprado en la tienda, sin echar nunca a nadie de dentro. Esta PR deja el servidor, la configuración, las métricas, la
alerta y el panel de admin. La pantalla de la sala va en la PR siguiente, con maquetas antes.

**Arquitectura:** una barrera `preHandler` en el plugin de la API, como `maintenance.ts`. Deja pasar a quien trae un
pase de entrada firmado (cookie `gs_adm`) y, si no hay sitio, responde 503 `queue` y apunta su llegada en otra cookie
firmada (`gs_q`). La cola vive en memoria detrás de la interfaz `AdmissionStore`. Un reloj de 1 s admite a los primeros
(VIP antes) y les avisa por el socket `/galaxy/api/admission/ws`. El cliente pide el pase con `POST
/galaxy/api/admission/claim`.

**Tecnología:** Fastify 5, `@fastify/cookie`, `@fastify/websocket` 11 (`injectWS` en las pruebas), `node:crypto` (HKDF
y HMAC-SHA256), Zod, `@prometheus-io/client`.

**Spec:** `docs/superpowers/specs/2026-12-14-galaxy-escalado-design.md`, paso 3. Tope inicial:
`games/galaxy/docs/PRUEBA_DE_CARGA.md` (500).

## Restricciones globales

- Nunca se echa a nadie: un pase válido pasa siempre, se haya llenado el juego o haya bajado el tope.
- Los admins y moderadores (`isStaff`) no hacen cola. Iniciar y cerrar sesión, `/auth/me`, `health`, el webhook de la
  tienda y la propia sala siempre están abiertos.
- Sin sesión no hay nada que admitir: la barrera solo actúa sobre peticiones con sesión.
- Pase: 30 min, se renueva cuando le quedan menos de 15. Cuenta como dentro quien ha dado señales en los últimos 2 min.
  El puesto en la cola se guarda 60 s sin socket. Un turno sin reclamar caduca a los 60 s. Calentamiento: 90 s.
- Sin variable de entorno nueva: la clave sale de `GALAXY_TOTP_KEY` con HKDF (ver «Decisiones»).
- VIP: al menos una fila de `galaxy.shop_purchases` con `status = 'paid'`.
- Ni `SIM_VERSION` ni migraciones. Nada de pruebas de integración en local (van a CI).
- Textos de tú, sin punto final en títulos ni `· : — → //`. Identificadores y comentarios en inglés.

## Puntos que vigilar en la revisión

1. **Un despliegue.** Quien juega sigue dentro con su pase. Quien espera conserva su orden, porque la hora de llegada
   va en `gs_q` y el proceso nuevo la usa al reconectar el socket. Prueba en la Tarea 3.
2. **El tope baja por debajo de los que hay dentro.** Nadie sale: los pases siguen pasando y solo se deja de admitir.
   Prueba en la Tarea 4.
3. **Admins y la entrada.** Con el tope en 1 y lleno, un admin pasa y cualquiera puede iniciar sesión. Prueba en la
   Tarea 4.
4. **La respuesta 503 no va a la base de datos en cada petición.** Solo mira si es VIP cuando no trae `gs_q` válido.
   Prueba en la Tarea 4.
5. **Un jugador inactivo con la pestaña abierta sigue contando**, porque el `HEAD /health` del cliente cada 15 s
   renueva su señal. Pasa aunque la ruta esté siempre abierta. Prueba en la Tarea 4.

---

### Tarea 1: la clave `admission` y su formulario

**Archivos:**
- Modificar: `games/galaxy/packages/shared/src/config/registry.ts` (clave nueva en `configSchemas`)
- Modificar: `games/galaxy/apps/web/src/admin/forms/labels.ts` (título, descripción y campos)
- Probar: `games/galaxy/packages/shared/test/config-admission.test.ts` (nuevo); `apps/web/test/admin-forms.test.ts` ya
  exige etiqueta para cada campo

**Interfaces:**
- Produce: `configSchemas.admission`, `{ enabled: boolean; maxOnline: number }`.

- [ ] **Paso 1:** prueba «la sala de espera viene encendida con 500 dentro como máximo».
  - `configSchemas.admission.parse({})` da `{ enabled: true, maxOnline: 500 }`.
  - Rechaza `maxOnline` 0 y 100001, y un campo desconocido (`.strict()`).
- [ ] **Paso 2:** ejecutar `pnpm -C games/galaxy exec vitest run --project unit packages/shared/test/config-admission.test.ts`.
  Esperado: FALLA (`admission` no existe).
- [ ] **Paso 3:** `admission: z.object({ enabled: z.boolean().default(true), maxOnline: z.number().int().min(1).max(100_000).default(500) }).strict()`.
  - Su comentario cita el paso 3 del spec y el informe de carga.
  - En `labels.ts`, siguiendo la forma de `coop`:
    - **Título:** «Sala de espera». Descripción: «Cuántos jugadores caben dentro a la vez. Con el tope lleno, los que
      llegan esperan su turno».
    - **`enabled`:** «Sala de espera encendida». Pista: «Apagada, entra todo el mundo aunque se pase del tope».
    - **`maxOnline`:** «Jugadores dentro a la vez como máximo». Pista: «Nunca se echa a nadie. Si lo bajas, solo se
      deja de admitir».
- [ ] **Paso 4:** esa prueba y `pnpm -C games/galaxy exec vitest run --project web apps/web/test/admin-forms.test.ts
  apps/web/test/admin-config.test.tsx`. Esperado: PASAN.
- [ ] **Paso 5:** commit `feat(galaxy): clave de configuración de la sala de espera`.

### Tarea 2: pases y puestos firmados

**Archivos:**
- Crear: `games/galaxy/apps/server/src/admission/pass.ts`
- Probar: `games/galaxy/apps/server/test/unit/admission-pass.test.ts`

**Interfaces:**
- Produce:
  - `admissionKey(totpKey: Buffer): Buffer`: `hkdfSync('sha256', totpKey, '', 'galaxy-admission-v1', 32)`.
  - `type Pass = { accountId: string; exp: number }`, con `exp` en ms.
  - `type Ticket = { accountId: string; arrivedAt: number; lane: Lane }`.
  - `type Lane = 'vip' | 'normal'`.
  - `signPass(key, pass): string`, `readPass(key, raw: string | undefined): Pass | null`.
  - `signTicket(key, t): string`, `readTicket(key, raw): Ticket | null`.
  - Formato: `base64url(JSON) + '.' + base64url(HMAC-SHA256(kind + ':' + payload))`, con `kind` `adm` o `q`, para
    que un puesto nunca valga como pase. La comparación es con `timingSafeEqual`.
  - `readPass` y `readTicket` no miran la caducidad: eso lo decide quien llama, con su reloj.

- [ ] **Paso 1:** pruebas:
  - «un pase firmado se lee igual»;
  - «un pase con un byte cambiado no vale»;
  - «un puesto no vale como pase, ni al revés»;
  - «una clave distinta no lee el pase»;
  - «basura, vacío o sin punto da null sin lanzar»;
  - «la clave de la sala no es la de TOTP» (`admissionKey(k)` distinta de `k` y estable entre llamadas).
- [ ] **Paso 2:** `pnpm -C games/galaxy exec vitest run --project unit apps/server/test/unit/admission-pass.test.ts`.
  Esperado: FALLA (no existe el módulo).
- [ ] **Paso 3:** escribir `pass.ts`. JSON con Zod al leer: `accountId` uuid, números enteros, `lane` del enum.
- [ ] **Paso 4:** la misma orden. Esperado: PASA.
- [ ] **Paso 5:** commit `feat(galaxy): pases de entrada y puestos firmados de la sala de espera`.

### Tarea 3: la cola en memoria

**Archivos:**
- Crear: `games/galaxy/apps/server/src/admission/store.ts`
- Probar: `games/galaxy/apps/server/test/unit/admission-store.test.ts`

**Interfaces:**
- Consume: `Lane`, `Ticket` (Tarea 2).
- Produce `interface AdmissionStore`, implementado por `class MemoryAdmissionStore`. Todos los tiempos van en ms:
  - `seen(accountId, at)`: una señal de alguien con pase.
  - `inside(): number`: las cuentas vistas en los últimos 2 min más los turnos sin reclamar.
  - `enqueue(t: Ticket, at)`: añade a alguien o lo refresca, quedándose con la `arrivedAt` más antigua.
  - `connected(accountId, at)` y `disconnected(accountId, at)`: el socket de la cola.
  - `queued(): { vip: number; normal: number }`.
  - `position(accountId): { position: number; lane: Lane } | null`: el puesto, empezando por 1, en el orden global
    (toda la fila VIP antes que la normal, y dentro de cada una por `arrivedAt` y después por `accountId`).
  - `tick(at, room: number): string[]`:
    - quita las señales de más de 2 min, los de la cola que llevan más de 60 s sin socket y los turnos de más de 60 s;
    - después da turno (los aparta de la cola y los cuenta dentro) a los primeros `room` y devuelve sus cuentas.
  - `admitted(accountId): boolean` y `claim(accountId, at): Lane | null`: consume el turno y cuenta una señal.
  - `perMinute(at): number`: turnos reclamados en los últimos 10 min, entre 10.

- [ ] **Paso 1:** pruebas, con reloj falso:
  - «la fila VIP pasa antes aunque haya llegado después»;
  - «a la misma fila, por orden de llegada»;
  - «el proceso nuevo rehace el orden con las horas de los puestos» (un `enqueue` con `arrivedAt` vieja queda delante
    de uno anterior en el tiempo real);
  - «sin socket, el puesto se guarda 60 s y luego se pierde»;
  - «un turno sin reclamar caduca a los 60 s y deja el hueco»;
  - «tick con sitio para 2 da turno a 2 y los cuenta dentro»;
  - «tick con sitio 0 no admite a nadie»;
  - «la señal caduca a los 2 min»;
  - «perMinute cuenta los turnos reclamados de los últimos 10 min».
- [ ] **Paso 2:** `pnpm -C games/galaxy exec vitest run --project unit apps/server/test/unit/admission-store.test.ts`.
  Esperado: FALLA.
- [ ] **Paso 3:** escribir `store.ts`.
  - `seen` es un `Map` con borrado en `tick`, así que `inside()` sale del tamaño de los mapas y no del recorrido.
  - El orden se calcula al pedirlo, ordenando una copia. Con miles en cola son milisegundos cada 5 s.
- [ ] **Paso 4:** la misma orden. Esperado: PASA.
- [ ] **Paso 5:** commit `feat(galaxy): cola de la sala de espera con fila VIP`.

### Tarea 4: la barrera, el socket de la cola y el turno

**Archivos:**
- Crear: `games/galaxy/apps/server/src/admission/service.ts`, `gate.ts`, `routes.ts`, `vip.ts`
- Modificar: `games/galaxy/apps/server/src/app.ts`, para registrar la barrera justo después de
  `registerMaintenanceGate` y las rutas, y conectar `live.onlineIds()`
- Crear: `games/galaxy/packages/shared/src/api/admission.ts` (exportado desde el índice de `shared`)
- Probar:
  - `games/galaxy/apps/server/test/unit/admission-gate.test.ts`: una app Fastify mínima con cookie y websocket, y un
    `preHandler` falso que pone `req.session` desde una cabecera de prueba;
  - `games/galaxy/apps/server/test/integration/admission-vip.test.ts`: solo en CI.

**Interfaces:**
- Consume: `AdmissionStore` (Tarea 3), `signPass`/`readPass`/`signTicket`/`readTicket`/`admissionKey` (Tarea 2),
  `configSchemas.admission` (Tarea 1), `isStaff`, `isAllowedOrigin`.
- Produce:
  - En `shared`:
    - `type AdmissionEvent = { type: 'position'; position: number; lane: 'vip' | 'normal'; etaMinutes: number | null } | { type: 'admit' }`;
    - `type AdmissionClaim = { admitted: true }`.
  - `isVip(db, accountId): Promise<boolean>`, en `vip.ts`.
  - `createAdmission(deps: { config: ConfigReader; key: Buffer; now: () => number; online: () => Iterable<string>; isVip: (id: string) => Promise<boolean>; startedAt?: number; onAdmitted?: (lane: Lane) => void }): Admission`.
  - `Admission` lleva:
    - `store`;
    - `start()` y `stop()`: el reloj de 1 s y el de 5 s;
    - `counts(): { inside: number; cap: number; queued: { vip: number; normal: number }; perMinute: number }`, con
      `cap` del último `config.get` del reloj;
    - `warming(at): boolean`: los primeros 90 s.
  - `registerAdmissionGate(api, admission)` y `registerAdmissionRoutes(api, admission, origins)`.
  - Cookies: `ADMISSION_COOKIE = 'gs_adm'` y `TICKET_COOKIE = 'gs_q'`. Mismos atributos que `gs_sid` (HttpOnly,
    Secure, SameSite=Strict, Path=/galaxy). El pase dura 30 min y el puesto, 2 h.

**La barrera, en orden:**
1. Sin `req.session`, pasa.
2. Si trae un pase válido de su cuenta, sin caducar: `seen`. Si le quedan menos de 15 min, se renueva (no en las
   subidas a websocket). Pasa.
3. Ruta siempre abierta (`${method} ${routeOptions.url}`), pasa:
   - `GET` y `HEAD /galaxy/api/health`;
   - `POST /galaxy/api/auth/login`, `POST .../auth/totp`, `GET .../auth/me` y `POST .../auth/logout`;
   - `POST /galaxy/api/shop/webhook`;
   - `GET /galaxy/api/admission/ws` y `POST /galaxy/api/admission/claim`.
4. Si es staff, recibe un pase y pasa.
5. Con `admission.enabled` apagado, recibe un pase y pasa.
6. Si hay sitio, recibe un pase y pasa. Hay sitio si la cola está vacía y `inside()` es menor que el tope. Durante el
   calentamiento, el tope para entrar directo es `floor(maxOnline / 2)`.
7. Si no, se lee `gs_q`. Si no vale para esta cuenta, se mira `isVip` una sola vez y se pone un puesto nuevo con
   `arrivedAt = now`. Después `enqueue` y 503 `{ error: 'queue' }`.

**El reloj de 1 s:**
- `seen` para cada cuenta de `online()`;
- `room` es `maxOnline − inside()`, o 0 durante el calentamiento;
- `tick` y aviso `{ type: 'admit' }` a los sockets de los que han recibido turno.

**El reloj de 5 s:** envía a cada socket de la cola su `position`. `etaMinutes` es `position / perMinute`, o `null`
si `perMinute` es 0.

**El socket de la cola:**
1. Comprueba el origen (4403) y la sesión (4401).
2. Si la cuenta ya tiene pase válido o turno, manda `admit` y cierra.
3. Si no trae un `gs_q` válido de su cuenta, cierra con 4409.
4. Si no: `enqueue`, `connected`, la posición enseguida y, al cerrarse, `disconnected`.

**El turno:** `claim` pide sesión.
- Con turno o pase válido: pone `gs_adm`, borra `gs_q`, llama a `onAdmitted(lane)` y responde `{ admitted: true }`.
- Si no: 409 `{ error: 'queue' }`.

- [ ] **Paso 1:** pruebas de la barrera, con reloj falso y `config` falso:
  - «por debajo del tope entra y recibe su pase»;
  - «con el tope lleno responde 503 queue y apunta el puesto»;
  - «quien trae pase entra aunque el tope esté lleno, y aunque lo bajen a 1» (punto 2);
  - «un pase de otra cuenta no vale»;
  - «un admin entra con el tope lleno y cualquiera puede iniciar sesión» (punto 3);
  - «el 503 solo pregunta si es VIP la primera vez» (punto 4: `isVip` llamado una vez en dos 503 seguidos);
  - «el health con pase cuenta como señal» (punto 5: el health con pase mantiene a la cuenta en `inside()` pasados
    3 min de reloj falso);
  - «el pase se renueva cuando le quedan menos de 15 min»;
  - «apagada, entra todo el mundo»;
  - «durante el calentamiento, nadie de la cola recibe turno y solo se entra directo hasta la mitad del tope».
- [ ] **Paso 2:** pruebas del socket y del turno, con `injectWS`:
  - «el socket de la cola da el puesto al conectar»;
  - «cuando hay sitio llega admit y el turno da el pase»;
  - «reclamar sin turno da 409»;
  - «sin puesto el socket se cierra con 4409».
- [ ] **Paso 3:** prueba de integración `isVip`:
  - una compra `paid` da `true`;
  - `refunded`, `partially_refunded`, `pending` o ninguna compra dan `false`.

  Va en una transacción que se deshace, como `cli-config.test.ts`, y aun así no se ejecuta en local.
- [ ] **Paso 4:** `pnpm -C games/galaxy exec vitest run --project unit apps/server/test/unit/admission-gate.test.ts`.
  Esperado: FALLA.
- [ ] **Paso 5:** escribir `service.ts`, `gate.ts`, `routes.ts`, `vip.ts`, los tipos de `shared` y el cableado en
  `app.ts`. La clave es `admissionKey(deps.env.GALAXY_TOTP_KEY)`.
- [ ] **Paso 6:** la misma orden más `pnpm -C games/galaxy exec vitest run --project unit apps/server/test/unit/host.test.ts`.
  Esperado: PASAN. Después, `pnpm -C games/galaxy typecheck`: sin errores.
- [ ] **Paso 7:** commit `feat(galaxy): la sala de espera deja esperar su turno cuando el juego está lleno`.

### Tarea 5: métricas, alerta, tablero y panel de admin

**Archivos:**
- Modificar:
  - `games/galaxy/apps/server/src/metrics.ts` y `app.ts`;
  - `games/galaxy/apps/server/src/admin/load.ts`;
  - `games/galaxy/packages/shared/src/api/admin-load.ts`;
  - `games/galaxy/apps/web/src/admin/ServerLoad.tsx`;
  - `deploy/preprod/monitoring/rules.yml`, `rules.test.yml` y el tablero de `grafana/dashboards/`.
- Probar: `apps/server/test/unit/metrics.test.ts`, `load-monitor.test.ts`, la prueba web de `ServerLoad` y
  `deploy-config.test.ts`.

**Interfaces:**
- Consume: `Admission.counts()` (Tarea 4).
- Produce:
  - `MetricsSources.admission: () => { inside; cap; queued: { vip; normal } }`;
  - `GalaxyMetrics.countAdmitted(lane: Lane): void`;
  - `AdminLoadSample.admission: { inside: number; cap: number; queued: { vip: number; normal: number }; perMinute: number }`;
  - `LoadSources.admission`.

- [ ] **Paso 1:** pruebas:
  - `metrics.test.ts`, «las cifras de la sala de espera»: `galaxy_admission_inside`, `galaxy_admission_cap`,
    `galaxy_admission_queued{lane="vip"|"normal"}` y `galaxy_admission_admitted_total{lane}` tras `countAdmitted`;
  - `load-monitor.test.ts`: la muestra lleva `admission`, y una fuente que lanza da ceros;
  - la prueba web de `ServerLoad`: enseña «Dentro», el tope, la cola normal, la VIP y las entradas por minuto;
  - `rules.test.yml`: «SalaDeEsperaActiva» salta con `galaxy_admission_queued` mayor que 0 durante 2 min, y no con
    la cola vacía.
- [ ] **Paso 2:** ejecutarlas.
  - Las de unit y web, con sus rutas.
  - Las reglas, con `promtool` en Docker como hace `monitoring-check.yml`, o en CI si Docker no está.
  - Esperado: FALLAN.
- [ ] **Paso 3:** implementar.
  - **El tablero:** un panel «Sala de espera», con dentro contra tope y la cola por fila. Su `expr` usa solo métricas
    registradas, que `deploy-config.test.ts` ya comprueba.
  - **La alerta:** severidad `aviso`, descripción «Hay {{ $value }} jugadores esperando su turno para entrar».
  - **En `ServerLoad`:** una fila «Sala de espera» con iconos, nunca flechas de texto, y números con `fmt`.
- [ ] **Paso 4:** la misma lista más `pnpm -C games/galaxy exec vitest run --project unit apps/server/test/unit/deploy-config.test.ts`
  y `pnpm exec vitest run tests/unit/deploy` en la raíz. Esperado: PASAN.
- [ ] **Paso 5:** commit `feat(galaxy): cifras y alerta de la sala de espera, y su sitio en la carga del servidor`.

## Decisiones

- **La clave sale de `GALAXY_TOTP_KEY` con HKDF** (información `galaxy-admission-v1`), y no de un `ADMISSION_SECRET`
  nuevo como decía el spec.
  - Así el propietario no tiene que crear un secreto a mano, y los dos colores del paso 4b comparten clave sin más.
  - Coste si me equivoco: cambiar la clave TOTP también invalida los pases, que se renuevan solos en la siguiente
    petición mientras haya sitio.
- **Durante el calentamiento se entra directo hasta la mitad del tope,** en vez de mandar a todos a la cola.
  - Con poca gente, un despliegue no se nota.
  - Coste si me equivoco: en el peor caso, justo después de un despliegue con el juego lleno, hasta 1,5 veces el
    tope durante unos minutos.
- **Solo `paid` cuenta como VIP.** Una compra devuelta del todo o en parte no cuenta («las devoluciones no cuentan»).
- **Sin sesión, la barrera no actúa.** La cola necesita saber quién es cada uno para el VIP y el orden, y quien no
  ha entrado solo puede registrarse o iniciar sesión.
