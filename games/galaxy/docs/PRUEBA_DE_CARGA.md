# Prueba de carga

Cuántos jugadores a la vez aguanta un proceso del juego como el de PRE, qué se acaba primero y qué topes deben poner la
sala de espera y las salas en grupo. Medido el 2026-12-14 con el generador de `apps/server/load/`. Su `README.md`
explica cómo repetirlo.

## Lo que sale

- **Lo que se acaba primero es el núcleo del proceso del juego.** El servidor es un solo hilo de Node, así que usa
  un núcleo como mucho, por muchos que tenga la máquina.
- **Las partidas en grupo son lo que más pesa.** Con el campo lleno, cada sala gasta un 7–10 % de un núcleo de PRE.
  - Los jugadores en los menús y en solitario apenas pesan: 1.080 a la vez ocupan menos de un tercio del núcleo.
- **Con las 10 salas que permite hoy PRE llenas a la vez, el núcleo se llena por sí solo.** Con solo 200 jugadores, el
  p95 del servidor pasa de 380 ms y el bucle de eventos va con 180 ms de retraso. Es el peor caso, porque las salas de
  la prueba siempre tienen el campo lleno, pero puede pasar.
- **Con 6 salas, PRE va bien hasta unos 800 jugadores.** A 1.000 empieza a ir lento, aunque sin errores.
- **Sin partidas en grupo, pasa de 1.000 con margen.** No se ha buscado su límite.
- **Lo que propongo hasta tener los árbitros en hilos aparte:**
  - `admission.maxOnline` en 500;
  - `coop.maxRooms` en 6, en lugar de 10.

  El margen hasta 800 cubre lo que esta prueba no mide (ver abajo).
- **Con los árbitros en hilos aparte** (el paso siguiente del plan), las salas dejan el hilo principal. Se repite esta
  prueba antes y después, en las mismas condiciones, y de ahí salen los topes nuevos.

## Cómo se pasa a PRE

Las medidas son de un ordenador de casa con el juego limitado a 1 núcleo y la base de datos a 2. PRE es 1,2 veces más
lento, según `bench-referee` con 4 sondas y 3.600 pasos:

| Máquina | Media por paso | Una partida |
|---|---|---|
| El ordenador de la prueba | 0,82 ms | 4,9 % de un núcleo |
| PRE | 0,98 ms | 5,9 % de un núcleo |

Cada fila se pasa a PRE dividiendo **los jugadores y las salas** entre 1,2: esa carga cuesta en PRE lo mismo que costó
la del ordenador, así que las columnas medidas valen tal cual. Por eso las 12 salas del ordenador son las 10 de PRE y
las 7 son 6. La proporción sale de los árbitros, así que para lo demás es una aproximación.

## Las cifras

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

**Las salas** juegan sin parar durante toda la prueba, con cuatro bots moviéndose cada 50–150 ms.

**El peor caso a propósito:**
- Cada sector arranca con el tope de 400 enemigos.
- Las sondas casi no caen, porque un bot que se mueve al azar muere en unos 30 s.
- Las partidas en grupo de verdad casi nunca están todo el rato así, de modo que el coste de las salas es un máximo.

**El entorno:**
- La imagen del juego compilada, como la de PRE.
- Una base de datos de usar y tirar con todas las migraciones, aparte de la de siempre.
- Nada de esto se ha lanzado contra PRE.

## Lo que la prueba no mide

Son las razones del margen entre 500 y 800:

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

1. **Sala de espera** con `admission.maxOnline` en 500. Se ajusta desde el panel mirando Grafana: el p95, el núcleo y
   el retraso del bucle.
2. **`coop.maxRooms` en 6** hasta tener los árbitros en hilos aparte. Hoy está en 10, y 10 salas llenas a la vez
   bastan para llenar el núcleo.
3. **Árbitros en hilos aparte.** Es lo que más capacidad da:
   - el retraso del bucle vuelve a 11 ms;
   - el hilo principal solo carga con unos 0,3 núcleos por cada 1.000 jugadores;
   - las salas pasan a repartirse entre los otros núcleos.
4. **Repetir esta prueba antes y después de los árbitros en hilos,** con el mismo generador, la misma base de datos de
   usar y tirar y los 4 núcleos que tiene PRE. De ahí salen los topes nuevos de `admission.maxOnline` y
   `coop.maxRooms`.
