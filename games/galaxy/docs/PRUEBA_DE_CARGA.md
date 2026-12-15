# Prueba de carga

Cuántos jugadores a la vez aguanta un proceso del juego como el de PRE, qué se acaba primero y qué topes deben poner la
sala de espera y las salas en grupo. Medido el 2026-12-14 con el generador de `apps/server/load/`, primero con el juego
en 1 núcleo y después antes y después de los árbitros en hilos (paso 4a del escalado), con los 4 núcleos de PRE. Su
`README.md` explica cómo repetirlo.

## Lo que sale

- **Con los árbitros en hilos, las salas en grupo ya no frenan al resto del servidor.** Con 25 salas llenas en PRE el
  servidor contesta en 19 ms y el bucle no espera nada. Antes, con 10 tardaba 191 ms y con 20 se caía.
- **Una sala llena gasta un 6,3 % de un núcleo de la prueba** en su hilo de árbitros, un 7,6 % en PRE. Los dos hilos de
  PRE dan para unas 26 salas llenas.
- **Con 20 salas llenas, el juego aguanta unos 2.080 jugadores** contestando en 37 ms. Con 2.500, lo que se acaba son las 10
  conexiones a la base de datos (238 consultas esperando), no el juego.
- **En PRE, lo que se acaba antes son los 4 núcleos del contenedor,** que comparten el juego, Postgres, Supabase, la web y
  la monitorización. Postgres usó 0,2 núcleos con 1.000 jugadores y 0,4 con 1.670.
- **Los topes que propongo** (publicarlos necesita el OK del propietario; hasta entonces siguen en 10 y 500):
  - `coop.maxRooms` en 20: los hilos de árbitros van al 76 % en el peor caso;
  - `admission.maxOnline` en 1.200: con las 20 salas llenas, el juego y Postgres usan unos 2,6 núcleos de PRE de 4.

  Con margen en Grafana, `admission.maxOnline` puede subir a 1.500 desde el panel.

## Cómo se pasa a PRE

Las medidas son de un ordenador de casa con la base de datos limitada a 2 núcleos. PRE es 1,2 veces más lento, según
`bench-referee` con 4 sondas y 3.600 pasos:

| Máquina | Media por paso | Una partida |
|---|---|---|
| El ordenador de la prueba | 0,82 ms | 4,9 % de un núcleo |
| PRE | 0,98 ms | 5,9 % de un núcleo |

Cada fila se pasa a PRE dividiendo **los jugadores y las salas** entre 1,2: esa carga cuesta en PRE lo mismo que costó
la del ordenador, así que las columnas medidas valen tal cual. La proporción sale de los árbitros, así que para lo demás
es una aproximación.

## Antes y después de los árbitros en hilos

Las mismas condiciones para los dos: el mismo generador, la misma base de datos de usar y tirar y el juego en 4 núcleos.
El juego de antes lleva el arreglo del aviso a los amigos (ver abajo), para que la diferencia sea solo por los hilos.
"Árbitros" es la parte de núcleo que se llevan los hilos de árbitros; "Retraso", el p99 del retraso del bucle del hilo
principal (11 ms es no esperar nada).

**Serie H, 400 jugadores y cada vez más salas llenas:**

| Salas en PRE | En la prueba | p95 servidor antes | p95 servidor después | Retraso antes | Retraso después | Núcleos antes | Núcleos después | Árbitros después |
|---|---|---|---|---|---|---|---|---|
| 5 | 6 | 24 ms | 19 ms | 22 ms | 11 ms | 0,54 | 0,55 | 0,36 |
| 10 | 12 | 191 ms | 19 ms | 81 ms | 11 ms | 0,95 | 0,94 | 0,74 |
| 15 | 18 | 206 ms | 19 ms | 106 ms | 11 ms | 0,99 | 1,30 | 1,05 |
| 20 | 24 | se cae | 19 ms | 800 ms | 12 ms | - | 1,76 | 1,47 |
| 25 | 30 | no se probó | 19 ms | - | 12 ms | - | 2,24 | 1,90 |

- Antes, con 20 salas, tras 10 minutos solo habían entrado 155 de 496 jugadores; el bucle iba con 800 ms de retraso y la
  base de datos tenía las 10 conexiones ocupadas y 17 consultas esperando. En un primer intento con 15 salas el proceso
  se paró del todo (el primer fallo de abajo).
- Después, el p95 no se mueve de 19 ms. El trabajo se reparte: con 25 salas, 1,9 núcleos en los hilos de árbitros y unos
  0,34 en el principal.
- Las partidas siguen a su ritmo: con 25 salas, cada una jugó tantos pasos por segundo como con 5.

**Serie J, salas fijas y cada vez más jugadores** (6 salas antes, su tope de la primera prueba, y 20 después):

| Jugadores en PRE | En la prueba | p95 servidor antes (6 salas) | p95 servidor después (20 salas) | Retraso antes | Retraso después | Núcleos antes | Núcleos después | Cola de la base de datos después |
|---|---|---|---|---|---|---|---|---|
| 330 | 400 | 25 ms | 19 ms | 29 ms | 12 ms | 0,63 | 1,77 | 0 |
| 670 | 800 | 36 ms | 20 ms | 34 ms | 11 ms | 0,68 | 1,87 | 0 |
| 1.000 | 1.200 | 35 ms | 23 ms | 20 ms | 12 ms | 0,68 | 1,63 | 0 |
| 1.330 | 1.600 | 82 ms | 24 ms | 29 ms | 14 ms | 0,86 | 2,08 | 0 |
| 1.670 | 2.000 | 1.648 ms | 29 ms | 56 ms | 16 ms | 1,04 | 2,50 | 0 |
| 2.080 | 2.500 | - | 37 ms | - | 18 ms | - | 2,72 | 0 |
| 2.500 | 3.000 | - | 851 ms | - | 31 ms | - | 2,64 | 238 |

- Antes, con solo 6 salas, aguantó hasta unos 1.330 jugadores y con 1.670 se cayó con su núcleo lleno.
- Después, con 20 salas, llegó a 2.080 con 37 ms. Con 2.500 la cola estaba en las conexiones a la base de datos, con el
  bucle del juego casi libre.

## Lo que encontró la prueba

Tres fallos que ya estaban antes del paso 4a, arreglados en la misma rama:

- **Un fallo de la base de datos al avisar a los amigos tumbaba el servidor.** `LiveHub.announce` corría sin nadie que
  recogiera su error; con la base de datos sin conexiones libres, el rechazo paraba el proceso. Ahora se apunta como
  `presence_failed`, y cualquier rechazo que quede sin recoger se apunta como `unhandled_rejection` en vez de parar.
- **Pagar una partida en grupo perdida congelaba el servidor.** `recover()` repetía el registro entero en el hilo
  principal: segundos por partida, en cada reinicio o despliegue con partidas en marcha. Ahora se repite en el hilo de
  repeticiones (`referee/replay-thread.ts`), una partida detrás de otra.
- **Un hilo de árbitros colgado, uno que no arranca y una partida que no puede empezar** (de la revisión del código): ver
  "Árbitros en hilos" en `DEPLOY_PRE.md`.

## La primera prueba, con un núcleo

Antes de los árbitros en hilos, con el juego limitado a 1 núcleo. Se queda como referencia: con 4 núcleos el juego de antes
salió algo mejor (ver arriba), porque la recogida de basura y argon2 usan otros núcleos.

**Columnas:**

| Columna | Qué es |
|---|---|
| Jugadores | Los que están en los menús o en solitario, más o menos la mitad de cada. Las salas van aparte |
| Solitario | Las partidas en solitario abiertas en el servidor, de media. Coincide con los bots en solitario |
| Pet/s | Peticiones por segundo |
| p95 | El de los bots y el del servidor, en ms, sin las rutas de admin |
| Núcleo | Lo que usa el proceso del juego (1 es todo) |
| Árbitros | La parte del núcleo que se llevan las partidas en grupo |
| Retraso | El p99 del retraso del bucle de eventos, en ms. 11 es lo mínimo que mide: no hay retraso |
| Cola | El máximo de consultas esperando a la vez una conexión libre de las 10 de la base de datos. No es un tiempo |

**Serie A, sin partidas en grupo:**

| Jugadores en el ordenador | Equivale en PRE | Solitario | Pet/s | p95 bots | p95 servidor | Núcleo | Retraso | Cola | Memoria |
|---|---|---|---|---|---|---|---|---|---|
| 200 | 170 | 108 | 19 | 29 | 20 | 0,06 | 11 | 0 | 224 MB |
| 400 | 330 | 210 | 38 | 27 | 20 | 0,10 | 11 | 0 | 228 MB |
| 800 | 670 | 401 | 81 | 25 | 20 | 0,17 | 11 | 0 | 233 MB |
| 1.300 | 1.080 | 638 | 135 | 26 | 22 | 0,29 | 13 | 0 | 240 MB |

**Serie C, con 7 salas de 4 en el ordenador (6 en PRE),** con el campo lleno y 28 bots más. Las 7 salas siguieron en
marcha en todos los escalones:

| Jugadores en el ordenador | Equivale en PRE | Solitario | Pet/s | p95 bots | p95 servidor | Núcleo | Árbitros | Retraso | Cola | Memoria |
|---|---|---|---|---|---|---|---|---|---|---|
| 240 | 200 | 125 | 23 | 40 | 35 | 0,64 | 0,55 | 28 | 0 | 256 MB |
| 480 | 400 | 248 | 47 | 37 | 32 | 0,63 | 0,52 | 55 | 0 | 260 MB |
| 720 | 600 | 364 | 73 | 39 | 31 | 0,62 | 0,40 | 48 | 3 | 270 MB |
| 960 | 800 | 472 | 99 | 69 | 48 | 0,73 | 0,46 | 49 | 0 | 264 MB |
| 1.200 | 1.000 | 582 | 127 | 93 | 76 | 0,78 | 0,45 | 48 | 11 | 274 MB |

**Serie B, con 12 salas de 4 en el ordenador (10 en PRE).** Paró en su primer escalón, porque el p95 pasó del límite
de 300 ms del spec:

| Jugadores en el ordenador | Equivale en PRE | Solitario | Pet/s | p95 bots | p95 servidor | Núcleo | Árbitros | Retraso | Cola | Memoria |
|---|---|---|---|---|---|---|---|---|---|---|
| 240 | 200 | 113 | 25 | 419 | 382 | 0,98 | 0,85 | 179 | 6 | 260 MB |

Las rutas más lentas de ese escalón fueron terminar una partida (p95 de 2,2 s) y empezarla (1,5 s).

**Cómo leerlo:**
- Las salas se comen el núcleo casi sin depender de la gente. Con 6 salas de PRE, los árbitros se llevan cerca de la
  mitad del núcleo. Con 10, el 85 %, y lo que queda no da para atender ni a 200 jugadores.
- Mientras haya salas, el retraso del bucle pasa de 11 a 30–55 ms. Cada paso de los árbitros hace esperar a las
  peticiones, y por eso el p95 del servidor sube de 20 a 31–35 ms aunque sobre núcleo.
- Con 6 salas y 1.000 jugadores el núcleo está al 78 %. El p99 sube a 215 ms y empieza la cola de la base de datos:
  las respuestas tardan más, así que cada consulta tiene ocupada su conexión más tiempo.
- La base de datos no se queda sin aire por sí misma. Su cola solo crece cuando el núcleo del juego ya va justo, y darle
  más conexiones no lo arreglaría.
- Cada sala llena cuesta entre el 6 y el 8 % de un núcleo del ordenador, que en PRE es un 7–10 %. Sale de las dos
  series con salas y del registro `coop_cpu` del servidor.

## Cómo se ha medido

**Los bots** juegan como jugadores. Ver `apps/server/load/README.md`.

**El ritmo de los menús** sale de cada cuánto pide el cliente cada cosa (los `refetchInterval` de la web), porque PRE
tiene muy poco tráfico para sacarlo de ahí.
- De media, un jugador hace 0,11 peticiones por segundo.
- Cada uno tiene abierto su socket en vivo.

**Las partidas en solitario** se graban antes de empezar, como partidas de plantilla.
- Se pidieron de 3, 6, 10 y 15 minutos, por la mediana (6,4) y la media (10,9) de PRE en las últimas dos semanas.
- Duran 3,0, 6,0, 9,1 y 4,7 minutos, porque con el contenido de siempre la sonda cae antes. Que sean más cortas que las
  de PRE hace que se empiecen y terminen más partidas por minuto, así que pesa algo más que la realidad.
- Mandan un trozo cada 2 s por el socket de la partida, desde el trozo que el servidor dice tener, y se cierran como
  las de verdad. En las tres series, el servidor tuvo abiertas tantas partidas como bots en solitario, sin un solo
  reenganche ni fallo.
- La primera serie de la mañana se descartó: sus trozos nunca llegaban a contar y las partidas en solitario no pesaban.

**Las salas** juegan sin parar durante toda la prueba, con cuatro bots moviéndose cada 50–150 ms. Es un límite conocido:
un jugador de verdad manda sus movimientos unas 60 veces por segundo y estos bots unas 10, con pocas entradas, así que
en red la prueba mide algo menos de lo real. No se cambia mientras no haya otra prueba prevista.

**El peor caso a propósito:**
- Cada sector arranca con el tope de 400 enemigos.
- Las sondas casi no caen, porque un bot que se mueve al azar muere en unos 30 s.
- Las partidas en grupo de verdad casi nunca están todo el rato así, de modo que el coste de las salas es un máximo.

**El entorno:**
- La imagen del juego compilada, como la de PRE, limitada a 4 núcleos (`--cpuset-cpus 0-3`) en la prueba de los hilos y a 1
  en la primera.
- Antes de cada escalón no quedaba ninguna partida en grupo por pagar: las repeticiones de `recover()` no se cuelan en la
  medida.
- Una base de datos de usar y tirar con todas las migraciones, aparte de la de siempre.
- Nada de esto se ha lanzado contra PRE.

## Lo que la prueba no mide

Son las razones del margen de los topes:

- **PRE no está solo.** El contenedor reparte sus 4 núcleos entre el juego, Postgres, los servicios de Supabase, la web
  de elclub.party y la monitorización. En la prueba, la base de datos tenía 2 núcleos para ella sola.
- **Registros e inicios de sesión en masa.** Las contraseñas se comprueban con argon2, que gasta CPU fuera del hilo
  principal. Una avalancha de altas a la vez, como en un lanzamiento, pesa más que lo medido.
- **Escrituras.** El escáner, el mercado, el chat, la tienda y la estación casi no aparecen: los bots sobre todo leen.
- **El ritmo real de los menús** es una estimación. Si los jugadores de verdad piden el doble, el núcleo se llena antes.
- **Los bots mueven las sondas** unas 10 veces por segundo, no 60 como el juego. Las salas de verdad mandan más
  mensajes, aunque el coste del árbitro es el mismo.
- **Archivos de la web.** Los sirve el mismo proceso, pero el navegador y Cloudflare los guardan, y no están en la
  prueba.

## Qué hacer con esto

1. **Publicar `coop.maxRooms` en 20 y `admission.maxOnline` en 1.200** con el OK del propietario, una vez desplegados los
   árbitros en hilos. Antes no: con el código de antes, 20 salas llenas tumban el servidor.
2. **Vigilar Grafana** las primeras semanas: el p95, el retraso del bucle, `galaxy_referee_core_share` y la CPU del
   contenedor. `admission.maxOnline` puede subir a 1.500 si hay margen.
3. **En una máquina propia,** los topes suben con los núcleos: `REFEREE_WORKERS` sigue a los núcleos que ve el
   contenedor. Lo siguiente que se acabaría son las 10 conexiones a la base de datos.
