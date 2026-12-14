# Escalado del juego: métricas, sala de espera, árbitros en hilos y despliegues sin cortes

Fecha: 2026-12-14. Son los pasos 2, 3 y 4 del plan de escalado. El paso 1, la copia cifrada fuera de casa, ya está hecho
en #378.

## Por qué

El propietario quiere que el juego aguante si se hace viral, pero quiere ir poco a poco y no gastar hasta que haga falta.
Su presupuesto máximo es de 100 a 150 € al mes, y el servidor dedicado AX42 queda para más adelante.

Hoy todo corre en un solo proceso de Node, en el contenedor de PRE (CT 103). El contenedor tiene 4 núcleos y 8 GB, que
comparte con la base de datos y la web. Eso trae cuatro problemas:

- **El árbitro se come el núcleo.** El árbitro de cada partida en grupo gasta un 6–7,5 % de un núcleo con la pantalla
  llena. Con las 10 salas de hoy llenas, se come casi todo el núcleo, que es el mismo que atiende los menús y el chat.
- **Cada despliegue corta.** Al reiniciar el proceso se cortan todos los sockets, se cierran las salas y las partidas
  en grupo se pagan como interrumpidas.
- **No hay métricas ni alertas.** No hay forma de saber cuánta gente cabe ni cuándo se llena.
- **No hay válvula.** Si llega una avalancha, entran todos y el juego va mal para todos.

Habremos acertado cuando:

- el propietario vea en unas gráficas cuánta gente hay y cuánto aguanta la máquina;
- le llegue un aviso al móvil si algo va mal;
- el juego deje entrar solo a quien cabe, y antes a quien apoya el juego;
- las versiones nuevas lleguen sin cortar las partidas en grupo.

## Objetivos

1. Métricas del juego y del contenedor, gráficas en Grafana y alertas a un canal privado de Discord.
2. Una prueba de carga con bots que dé el número real de jugadores que aguanta a la vez un proceso.
3. Una sala de espera con fila VIP. Solo actúa cuando se llega al tope, y el tope se cambia desde el panel.
4. Los árbitros de las partidas en grupo, en hilos de trabajo repartidos por los núcleos.
5. Despliegues que no cortan: la versión nueva arranca al lado de la vieja, y la vieja se apaga cuando terminan sus
   partidas en grupo.

## Fuera de alcance

- **Varios servidores, balanceador, Valkey o réplica de la base de datos.** No se construyen. El diseño sí deja
  preparadas las piezas que tendrían que cambiar: la sala de espera guarda su estado detrás de una interfaz.
- **Cambiar la simulación.** Nada de esto toca `SIM_VERSION`, porque hay un torneo con premio hasta el 31/12.
- **Alertas o métricas de la web de elclub.party.**

## Lo que nunca puede pasar

- Echar a alguien que ya está jugando para hacer sitio, o mandarle a la sala de espera tras un despliegue.
- Que las métricas o Grafana se vean desde internet.
- **Que un despliegue pierda o duplique dinero o recompensas.**
  - Una partida en grupo que no llega a terminar se paga como hoy: interrumpida, desde `recover()`.
  - Cada plaza se paga una sola vez, gracias a la clave de idempotencia `coop:<partida>:<plaza>` de `settle.ts`.
- Que la sala de espera deje fuera a los admins o impida iniciar sesión.

## Restricciones

- **El repo es público.** No entran IPs de casa, secretos ni datos de jugadores.
  - Los secretos viven en el contenedor: en `/opt/elclub/pre/*.env` los del despliegue, y en `/root/.config/elclub`
    lo que pega el propietario.
- **Reglas de interfaz y textos:**
  - CSP sin estilos en línea;
  - textos de tú;
  - sin flechas de texto;
  - títulos sin punto final;
  - una nota de versión al día si el cambio se ve.
- **Pruebas:**
  - TDD, con la prueba en rojo primero;
  - las pruebas de navegador, de una en una con `--maxWorkers=1`;
  - la prueba de carga nunca va contra PRE.
- **Migraciones compatibles con la versión anterior.** Con el paso 4, la versión vieja y la nueva conviven hasta
  40 minutos contra la misma base de datos, así que las migraciones tienen que seguir funcionando con el código
  anterior.
- **El contenedor de PRE ve sus propios 4 núcleos y 8 GB** (lxcfs): `nproc` da 4 y `free` da 8192 MB. Los núcleos
  se leen con `os.availableParallelism()`.

## Lo que ya existe y se aprovecha

- **`admin/load.ts`** ya muestrea cada 15 s, y lo enseña en el panel de admin (`ServerLoad.tsx`). Las métricas
  nuevas salen de estas mismas fuentes:
  - la CPU y la memoria;
  - el retraso del bucle (`monitorEventLoopDelay`);
  - las salas;
  - las partidas en grupo, con `coop.liveStats()`: el núcleo que gastan y el p99 del paso;
  - los feeds en solitario;
  - los sockets.
- **`live-hub.ts`** cuenta sockets con `size()` y cuentas conectadas con `online()`. `onlineIds()` incluye además las
  que siguen en la gracia de 8 s.
- **La configuración en vivo** está en `game_config_versions`, con sus esquemas en `configSchemas`
  (`packages/shared/src/config/registry.ts`), y se edita en `/admin/configuracion/:key`.
  - Ya lleva `coop.maxRooms`.
  - El servicio guarda cada clave 10 s en caché.
  - Las salas refrescan su copia de `coop` cada 30 s.
- **`maintenance.ts`** es una barrera `preHandler` con una lista de rutas siempre abiertas y paso libre para admins.
  La sala de espera copia ese patrón.
- **`tournaments/replayer.ts`** ya usa `worker_threads`, con un worker empaquetado por tsup (`replay-worker`).
- **`CoopService.recover()`** ya paga cada minuto las partidas en grupo que llevan 30 s sin guardarse. Cada plaza se
  paga una sola vez por su clave de idempotencia.

## Paso 2. Métricas, alertas y prueba de carga

### 2a. Métricas del juego

Se usa `@prometheus-io/client` (antes `prom-client`, que cambió de nombre) en `apps/server`. El registro lleva:

- **Las métricas de proceso por defecto:** CPU, memoria, GC y retraso del bucle.
- **Las peticiones:** `galaxy_http_requests_total{route,method,status}` y el histograma
  `galaxy_http_request_duration_seconds`, desde un `onResponse` en el plugin de la API.
  - `route` es el patrón de Fastify (`routeOptions.url`), nunca la URL real. Lo que no casa con ninguna ruta va como
    `other`.
  - `status` va por clases: `2xx`, `4xx` y `5xx`.
- **Medidores que se leen al pedir las métricas:**
  - `galaxy_live_sockets`
  - `galaxy_online_players`
  - `galaxy_coop_rooms{state}`
  - `galaxy_coop_rooms_max`
  - `galaxy_coop_players`
  - `galaxy_coop_runs`
  - `galaxy_referee_core_share`
  - `galaxy_referee_step_p99_ms`
  - `galaxy_solo_feeds`
  - `galaxy_db_pool_connections{state="total|idle|waiting"}`. Para este, `createDb` devuelve también el pool.
- **Los de la sala de espera**, que llegan con el paso 3.

Las métricas se sirven en un servidor HTTP aparte, en `0.0.0.0:9464` dentro de la red de Docker.

- No pasa por Fastify, no se publica en el contenedor y el túnel no lo enruta.
- Se apaga si `METRICS_PORT` está vacío, como en las pruebas y en desarrollo.

### 2b. Monitorización en PRE

Todo va en `deploy/preprod/monitoring/` y en el compose de PRE, con límites de memoria.

- **Prometheus** (512 MB). Lee cada 15 s el juego, node-exporter y a sí mismo, y guarda 30 días.
- **node-exporter.** Mide CPU, memoria y disco del contenedor.
  - Monta el `/proc` del contenedor, que lxcfs ya ajusta a sus 4 núcleos y 8 GB.
  - El plan comprueba que las cifras coinciden con `free` y `df`.
- **Grafana** (512 MB: con 256 MB se quedaba sin memoria al arrancar en PRE).
  - Solo se ve desde la red de casa, en el puerto **3030** del contenedor. El 3000 ya es de la web.
  - El usuario es `admin`, con la contraseña generada en `/root/.config/elclub/grafana-admin-password`.
  - Todo se carga desde archivos del repo: la fuente de datos, un tablero «Galaxy Survivor» y las alertas.

**Alertas.** Van al canal de Discord, con el webhook de `/root/.config/elclub/discord-webhook`, y escritas en
castellano:

| Alerta | Cuándo salta |
|---|---|
| El juego no responde | Prometheus no puede leerlo durante 2 minutos |
| El juego va justo de CPU | el proceso pasa del 80 % de un núcleo durante 10 minutos |
| El juego va a tirones | el p99 del retraso del bucle pasa de 100 ms durante 5 minutos |
| Las respuestas van lentas | el p95 de la API pasa de 1 s durante 10 minutos |
| Salas llenas | las salas abiertas están en el tope durante 15 minutos |
| La base de datos no da abasto | hay peticiones esperando conexión durante 5 minutos |
| Poca memoria | el contenedor pasa del 85 % durante 10 minutos |
| Disco casi lleno | algún disco del contenedor pasa del 85 % |
| Sala de espera activa | hay gente en la cola (llega con el paso 3) |

**El tablero enseña:**

- jugadores conectados y sockets;
- salas y partidas en grupo, frente al tope;
- el núcleo que gastan los árbitros;
- peticiones por segundo y p95 por ruta;
- el retraso del bucle;
- CPU y memoria del proceso y del contenedor;
- disco;
- conexiones a la base de datos;
- la sala de espera, cuando exista.

### 2c. Prueba de carga con bots

- **El generador.** `apps/server/load/` tiene un generador con partidas en grupo (sustituye a `tools/load/load.mjs`).
  - Unos bots crean y llenan salas, las empiezan y mandan entradas a 60 Hz por el socket de juego.
  - A la vez, otros bots navegan por los menús con la mezcla de peticiones de `load.mjs`.
- **Dónde corre.** En el ordenador del propietario, nunca contra PRE.
  - El juego va compilado y limitado a un núcleo (`--cpus 1`).
  - La base de datos es un Postgres de usar y tirar, con las migraciones y cuentas de bot, sin datos de jugadores.
  - Los bots corren con prioridad baja.
- **Cómo se traduce a PRE.** `bench-referee` en el ordenador y en PRE da la proporción de velocidad entre las dos
  máquinas.
- **Qué sale.** Un informe corto:
  - cuántos jugadores a la vez aguanta un proceso con el p95 por debajo de 300 ms, con 0 y con 10 salas en marcha;
  - qué se acaba antes: la CPU, la base de datos o la memoria.

  De ahí sale el tope de la sala de espera.

## Paso 3. Sala de espera con pase VIP

### Comportamiento

- **Quién está dentro.** Las cuentas con un pase de entrada válido que han dado señales en los últimos 2 minutos,
  por el socket en vivo o con peticiones.
  - El pase dura 30 minutos y se renueva mientras juegan, así que ni una recarga ni un despliegue las saca.
- **El tope.** Es una clave nueva de configuración en vivo, `admission`, con dos campos:
  - `enabled`: por defecto, sí;
  - `maxOnline`: por defecto, lo que diga la prueba de carga (la propuesta inicial es 300).

  Se cambia desde el panel, igual que `coop.maxRooms`.
- **Por debajo del tope no cambia nada.** Se entra al momento y no se ve ninguna sala.
- **En el tope.**
  - Quien llega entra en la cola por orden de llegada y ve su puesto y el tiempo estimado.
  - Cada segundo, si hay huecos, entran los primeros de la cola.
  - Los admins y moderadores no hacen cola.
- **La fila VIP.** Quien apoya el juego espera en una fila que pasa antes que la normal, y ve su pase VIP. Quién es
  VIP y qué hace exactamente el pase lo decide el propietario (ver abajo).
- **Nunca se echa a nadie.** Si el tope baja por debajo de los que ya están dentro, solo se deja de admitir.
- **El tiempo estimado.** Sale de cuántos han salido por minuto en los últimos 10 minutos. Se enseña como «menos de
  un minuto» o «unos N minutos». Si no hay datos, no se enseña tiempo.

### Cómo funciona por dentro

- **El pase de entrada** es una cookie `gs_adm`.
  - Es HttpOnly y va firmada con HMAC, con el secreto `ADMISSION_SECRET` de `galaxy.env`.
  - Lleva la cuenta y la caducidad (30 minutos), y solo vale junto a la sesión de esa misma cuenta.
  - Las respuestas de la API la renuevan cuando le queda menos de la mitad.
  - El socket en vivo la presenta al reconectar.
- **El puesto en la cola** es otra cookie firmada, `gs_q`, con la cuenta, la hora de llegada y la fila.
  - Si el proceso cambia (un despliegue), el nuevo rehace el orden con las horas de llegada a medida que los
    clientes reconectan. Nadie pierde su puesto.
  - Si el socket de la cola se cae, el puesto se guarda 60 s.
- **El calentamiento.** Un proceso recién arrancado no admite a nadie de la cola durante 90 s. Los que traen pase
  entran libremente.
  - Así cuenta primero a quien ya estaba dentro, y no se pasa del tope justo después de un despliegue.
- **La barrera** es un `preHandler` en el plugin de la API, como `maintenance.ts`. Sin pase válido y con el tope
  lleno, responde 503 `queue`.
  - Rutas siempre abiertas: inicio y cierre de sesión, `/auth/me`, la propia sala de espera, `health`, el webhook de
    la tienda y lo estático.
  - La portada de galaxysurvivor.es no tiene barrera.
- **La cola** es un socket, `/galaxy/api/admission/ws`.
  - La sesión se comprueba una sola vez, al conectar. Después, el servidor empuja el puesto cada 5 s sin tocar la
    base de datos.
  - Cuando toca entrar, el servidor avisa por el socket y el cliente pide el pase con
    `POST /galaxy/api/admission/claim`, porque una cookie no puede viajar por un socket.
- **El estado** vive en memoria, detrás de una interfaz `AdmissionStore`. Con varios servidores pasaría a Valkey sin
  tocar el resto.
- **Métricas:** `galaxy_admission_inside`, `galaxy_admission_cap`, `galaxy_admission_queued{lane}` y
  `galaxy_admission_admitted_total{lane}`. Con ellas funciona la alerta «Sala de espera activa».

### Pantalla

- `api/client.ts` reconoce el 503 `queue` y enseña la sala de espera, como ya hace con el mantenimiento.
- **La sala**, con el estilo del juego:
  - el puesto en grande y el tiempo estimado;
  - el pase VIP, para quien lo tenga;
  - el cielo animado y frases de la Guía mientras se espera.
- **Cuando toca entrar,** cambia el título de la pestaña y suena un aviso, para quien la tenga de fondo.
- **Respeta «reducir movimiento».**
- **Antes de construirla,** maquetas de alta fidelidad para que el propietario elija.
- **En el panel de admin,** «Carga del servidor» enseña cuántos hay dentro, el tope, la cola normal, la cola VIP y
  las entradas por minuto.
- **Nota de versión del día.**

### Decisiones del propietario

1. **Quién lleva el pase VIP.** Propuesta: quien tenga al menos una compra pagada en la tienda
   (`shop_purchases.status = 'paid'`; las devoluciones no cuentan). Hoy serían 5 cuentas, con 8 compras.
2. **Qué hace el pase.** Propuesta: una fila aparte que pasa antes que la normal. La otra opción es que el VIP no
   haga cola nunca y entre aunque se pase el tope.
3. **Tope inicial.** Propuesta: el que salga de la prueba de carga, que debería rondar 300.

## Paso 4. Árbitros repartidos y despliegues sin cortes

### 4a. Árbitros en hilos

- **El pool.** Un `RefereePool` con `REFEREE_WORKERS` hilos.
  - Por defecto, `os.availableParallelism()` menos 2, con un mínimo de 1. En el contenedor de PRE salen 2.
  - Con `0`, el árbitro sigue en el hilo principal como hoy. Sirve para las pruebas y como plan B.
- **El reparto.** Cada partida en grupo va al hilo que tiene menos partidas.
- **Lo que hace el hilo.** Todo lo que hoy hace `CoopRun.pump`:
  - el reloj de 16 ms;
  - `CoopFeed`, que sella cada entrada en el tick `closed+1`;
  - `step()`;
  - los hashes cada `COOP_SUM_EVERY` ticks;
  - el estado del árbitro.
- **Lo que hace el hilo principal.**
  - Pasa al hilo cada entrada que llega por el socket en cuanto llega, sin esperar al tick.
  - En cada vuelta recibe los lotes sellados `{to, ev}`, los hashes y el estado.
  - Reenvía los lotes a jugadores y espectadores, y los acumula para guardar el registro cada 5 s, como hoy.
  - Compara los hashes de los clientes (`sum()`) con los que manda el hilo.

  El salto entre hilos cuesta décimas de milisegundo, frente a los 16 ms de un tick.
- **Al terminar,** el hilo devuelve una `RefereeView`: los datos de la simulación que necesita el pago, como un
  objeto plano.
  - `settleCoop` pasa a recibir una `RefereeView` en lugar del `Sim`.
  - `refereeView(sim)` es una función pura, y `recover()` la usa también sobre la simulación repetida.
- **La prueba de paridad.** Se juega la misma partida guionizada, con entradas en ticks fijos, en el hilo principal y
  en un hilo. Tiene que dar los mismos hashes y la misma `RefereeView`.
- **Si un hilo muere,** sus partidas se dan por interrumpidas, `recover()` las paga como hoy y el hilo se vuelve a
  crear.
- **El tope de salas no cambia solo.** `coop.maxRooms` lo sube el propietario desde el panel tras la prueba de carga.
  La propuesta para el contenedor de PRE es 25.

### 4b. Despliegues sin cortes

**El portero.** Un contenedor Caddy, `galaxy-proxy`, se pone delante de dos servicios iguales, `galaxy-blue` y
`galaxy-green`.

- Cada uno sabe su color por `GALAXY_COLOR`. El túnel apunta al portero.
- El portero manda el tráfico al color activo, que se guarda en un archivo del contenedor.
- Al recargarse, mantiene abiertos los sockets que ya existían (`stream_close_delay`).

**Las salas se quedan en su color.** Cada proceso pone la cookie `gs_srv=<color>` (HttpOnly, SameSite=Strict,
Path=/galaxy/api) al crear una sala, unirse o empezar, y la borra al salir de la sala.

- El portero manda `/galaxy/api/rooms*` y `/galaxy/api/coop/*` con esa cookie a su color, y deja el color activo de
  reserva (`lb_policy first`, con comprobación de salud).
- Así, mientras el proceso viejo vive, sus salas y partidas siguen allí: también las reconexiones del socket de
  juego, las acciones de sala y la vuelta a la sala.
- Cuando el viejo se apaga, esas peticiones caen en el activo.
- Solo el socket en vivo (amigos, chat general, avisos) pasa al proceso nuevo. Un aviso en vivo que mande el viejo,
  como el toast `coopResult`, puede perderse. El resultado de la partida no se pierde: llega por el socket de juego.

**El despliegue** (`preproduction.yml`):

1. Compilar con una etiqueta por commit.
2. Migrar.
3. Arrancar el color libre con la versión nueva y esperar a que responda bien.
4. Probarlo directamente.
5. Pasar el portero a ese color.
6. Quitarle el reinicio automático al viejo y mandarle `SIGTERM`.

Si el color nuevo no arranca bien, el portero no cambia y el viejo sigue.

**El drenaje del proceso viejo,** al recibir `SIGTERM`:

- **Para todos los trabajos de fondo.** Con un registro único de trabajos que usan tanto el drenaje como el apagado
  normal, para que nada corra dos veces:
  - la retención;
  - el mercado;
  - los torneos;
  - el correo programado;
  - la apertura y el cierre de temporada;
  - la importación de temporada;
  - la limpieza de salas y la de feeds en solitario;
  - `recover()`.
- **Cierra los sockets en vivo** con un código «reconecta ya». El cliente vuelve a conectar al momento y llega al
  proceso nuevo.
- **Cierra las salas que aún no han empezado.** Avisa con «El servidor se ha actualizado. Vuelve a crear la sala» y
  borra la cookie de color.
- **Deja terminar las partidas en grupo en marcha.** Sale cuando no queda ninguna, con un máximo de 40 minutos.
- **Pasado el máximo,** hace lo mismo que hoy: guarda los registros y sale. El proceso nuevo paga esas partidas como
  interrumpidas.

**Si llega otro despliegue mientras un color aún drena,** el despliegue espera a que termine, hasta 10 minutos.
Pasado ese tiempo, le manda un segundo `SIGTERM`, que significa «date prisa»: guarda y sale como hoy.

- Así un despliegue nunca se queda bloqueado mucho tiempo.
- Solo corta partidas si se fusionan dos cambios seguidos con una partida en grupo larga en marcha. Antes de fusionar
  varias cosas seguidas, se mira `galaxy_coop_runs`.

**Pagar dos veces sigue siendo imposible.** Lo protege la clave por plaza de `settle.ts`. El plan añade una prueba:
dos servicios recuperan a la vez la misma partida huérfana, y cada plaza se paga una sola vez.

**El primer despliegue que instala esto aún corta una vez.** Se hace a una hora tranquila.

**La guía de despliegue de PRE** explica los colores, cómo volver atrás y la regla de las migraciones compatibles.

## Orden

Cada punto es una PR a `develop`. Se fusiona cuando todo está en verde, y luego se vigila el despliegue en PRE.

1. Métricas en el juego (2a).
2. Prometheus, Grafana y alertas en PRE (2b). En este punto el propietario entra en Grafana y guarda la contraseña.
3. Prueba de carga e informe (2c). De aquí salen el tope de la sala de espera y el de salas.
4. Sala de espera: servidor, configuración, métricas y panel.
5. Sala de espera: maquetas, pantalla y nota de versión.
6. Árbitros en hilos (4a).
7. Despliegues sin cortes (4b).

## Decisiones que tomo yo

- **Grafana solo se ve desde casa, en el puerto 3030.** Así no hay que tocar Cloudflare ni exponer nada.
  - Coste si me equivoco: fuera de casa no se ven las gráficas, pero las alertas llegan igual.
- **La cola va por socket y no por consultas repetidas.** 1.000 personas esperando costarían 100–200 peticiones por
  segundo con sus lecturas de sesión, justo cuando el juego está lleno.
  - Coste si me equivoco: un socket abierto más por cada persona en la cola, que es poco.
- **Las salas que no han empezado se cierran al desplegar.** No se mudan al proceso nuevo, para que el viejo no
  alargue su vida con partidas nuevas.
  - Coste si me equivoco: quien estaba en una sala esperando la vuelve a crear.
- **Dos colores, con espera de 10 minutos y luego prisa.** Tener un hueco por cada versión evitaría cualquier corte,
  pero complica el portero y las métricas.
  - Coste si me equivoco: en una racha de despliegues, una partida en grupo larga se paga como interrumpida, igual
    que hoy.

## Riesgos

- **El contenedor tiene 4 núcleos compartidos.** Prometheus, Grafana y los dos hilos de árbitro le quitan algo a la
  base de datos. Las métricas dirán si hay que darle más núcleos.
- **El hilo cambia dónde corre el árbitro.** Lo cubren la prueba de paridad y la prueba de carga.
- **Un portero mal configurado deja el juego sin servicio.** Lo cubren la prueba directa del color nuevo antes de
  cambiar y no cambiar si falla.
- **Una cookie de pase robada deja entrar sin cola.** Es lo único que da: caduca a los 30 minutos y solo vale con la
  sesión de su misma cuenta.
