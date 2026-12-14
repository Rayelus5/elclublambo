# Prueba de carga

Cuántos jugadores a la vez aguanta un proceso del juego como el de PRE, qué se acaba primero y qué tope debe poner la
sala de espera. Medido el 2026-12-14 con el generador de `apps/server/load/`. Su `README.md` explica cómo repetirlo.

## Lo que sale

- **Lo que se acaba primero es el núcleo del proceso del juego.** El servidor es un solo hilo de Node, así que usa
  un núcleo como mucho, por muchos que tenga la máquina.
  - Las partidas en grupo son lo que más pesa. Cada árbitro gasta un 6–10 % de un núcleo de PRE con el campo lleno.
  - Los jugadores en los menús y en solitario apenas pesan: 1.300 a la vez ocupan menos de un tercio del núcleo.
- **Con las 10 salas de hoy llenas, PRE va bien hasta unos 700 jugadores.**
  - Hacia 870 empieza a ir lento.
  - Hacia 1.000 se cae: todo tarda segundos y los inicios de sesión fallan.
- **Sin partidas en grupo, pasa de 1.000 con margen.** No se ha buscado su límite.
- **El tope que propongo para la sala de espera es de 500 jugadores**, con `coop.maxRooms` en 10 como ahora. El
  margen hasta 700 cubre lo que esta prueba no mide (ver abajo).
- **Con los árbitros en hilos aparte** (el paso siguiente del plan), el hilo principal solo cargaría con los menús.
  - El tope podría subir a 1.000 y las salas a 20.
  - Se repite esta prueba antes de cambiarlo.

## Las cifras

Las medidas son de un ordenador de casa con el juego limitado a 1 núcleo y la base de datos a 2. Para pasarlas a PRE se
dividen entre 1,2. Esa es la proporción que dio `bench-referee` con 4 sondas y 3.600 pasos:

| Máquina | Media por paso | Una partida |
|---|---|---|
| El ordenador de la prueba | 0,82 ms | 4,9 % de un núcleo |
| PRE | 0,98 ms | 5,9 % de un núcleo |

**Columnas de las tablas:**

| Columna | Qué es |
|---|---|
| Jugadores | Los que están en los menús o en solitario, más o menos la mitad de cada |
| Pet/s | Peticiones por segundo |
| p95 | El de los bots y el del servidor, en ms, sin las rutas de admin |
| Núcleo | Lo que usa el proceso del juego (1 es todo) |
| Retraso | El p99 del retraso del bucle de eventos, en ms |
| Cola | Lo más que esperaron las consultas por una conexión libre de las 10 de la base de datos |

**Sin partidas en grupo:**

| Jugadores | Pet/s | p95 bots | p95 servidor | Núcleo | Retraso | Cola | Memoria |
|---|---|---|---|---|---|---|---|
| 50 | 5 | 30 | 19 | 0,02 | 11 | 0 | 184 MB |
| 200 | 23 | 25 | 20 | 0,06 | 11 | 0 | 187 MB |
| 400 | 45 | 26 | 21 | 0,11 | 11 | 0 | 189 MB |
| 800 | 86 | 24 | 21 | 0,19 | 11 | 0 | 194 MB |
| 1.000 | 110 | 25 | 22 | 0,24 | 11 | 0 | 197 MB |
| 1.300 | 138 | 25 | 22 | 0,30 | 11 | 0 | 203 MB |

**Con 10 salas de 4 jugando con el campo lleno** (40 jugadores más):

| Jugadores | Pet/s | p95 bots | p95 servidor | Núcleo | Árbitros | Retraso | Cola | Memoria |
|---|---|---|---|---|---|---|---|---|
| 100 | 11 | 62 | 48 | 0,74 | 0,64 | 40 | 0 | 207 MB |
| 300 | 32 | 64 | 49 | 0,77 | 0,61 | 68 | 0 | 217 MB |
| 600 | 67 | 38 | 32 | 0,64 | 0,44 | 28 | 0 | 235 MB |
| 800 | 85 | 82 | 62 | 0,75 | 0,59 | 60 | 0 | 284 MB |
| 1.000 | 108 | 226 | 192 | 0,89 | 0,56 | 62 | 21 | 292 MB |
| 1.200 | 89 | 6.019 | 5.000 o más | 1,00 | 0,67 | 128 | 331 | 436 MB |

**Cómo leerlo:**
- Hasta 800, los árbitros se llevan unos dos tercios del núcleo y el resto va holgado.
- Con 10 salas, el retraso del bucle pasa de 11 a 30–70 ms con poca gente. Cada paso de los árbitros hace esperar a
  las peticiones, y por eso el p95 del servidor sube de 21 a 48 ms aunque sobre núcleo.
- A 1.000 el núcleo está al 90 %. Las respuestas tardan más, así que cada consulta tiene ocupada su conexión más
  tiempo, y empieza la cola de la base de datos.
- A 1.200 el núcleo está al 100 %: el servidor atiende menos peticiones de las que llegan (89 por segundo contra las
  108 de antes).
- Al pasar de ahí, las consultas esperan más de 5 s por una conexión y los inicios de sesión responden 500. Eso fue lo
  que cortó la primera serie, al subir a 1.500.
- La base de datos no se queda sin aire por sí misma. Su cola solo crece cuando el núcleo del juego ya está saturado,
  y darle más conexiones no lo arreglaría.

**El coste de cada partida en grupo**, según el registro `coop_cpu` del servidor:
- 10 partidas de 19 minutos con 4 sondas y el campo lleno.
- Entre el 5,2 % y el 8 % de un núcleo del ordenador de la prueba, que en PRE es un 6–10 %.

## Cómo se ha medido

**Los bots** juegan como jugadores. Ver `apps/server/load/README.md`.

**El ritmo de los menús** sale de cada cuánto pide el cliente cada cosa (los `refetchInterval` de la web), porque PRE
tiene muy poco tráfico para sacarlo de ahí.
- De media, un jugador hace 0,11 peticiones por segundo.
- Cada uno tiene abierto su socket en vivo.

**Las partidas en solitario** duran 3, 6, 10 y 15 minutos, por la mediana (6,4) y la media (10,9) de PRE en las últimas
dos semanas.
- Mandan un trozo cada 2 s por el socket de la partida.
- Se cierran como las de verdad.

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

Son las razones del margen entre 500 y 700:

- **PRE no está solo.** El contenedor reparte sus 4 núcleos entre el juego, Postgres, los servicios de Supabase, la web
  de elclub.party y la monitorización. En la prueba, la base de datos tenía 2 núcleos para ella sola.
- **Registros e inicios de sesión en masa.** Las contraseñas se comprueban con argon2, que gasta CPU fuera del hilo
  principal. Una avalancha de altas a la vez, como en un lanzamiento, pesa más que lo medido.
- **Escrituras.** El escáner, el mercado, el chat, la tienda y la estación casi no aparecen: los bots sobre todo leen.
- **El ritmo real de los menús** es una estimación. Si los jugadores de verdad piden el doble, el núcleo se llena antes.
- **Archivos de la web.** Los sirve el mismo proceso, pero el navegador y Cloudflare los guardan, y no están en la
  prueba.

## Qué hacer con esto

1. **Sala de espera** con `admission.maxOnline` en 500 y `coop.maxRooms` en 10. Se ajusta desde el panel mirando
   Grafana (el p95, el núcleo y el retraso del bucle).
2. **Árbitros en hilos aparte.** Es lo que más capacidad da:
   - el retraso del bucle vuelve a 11 ms;
   - el hilo principal solo carga con unos 0,25 núcleos por cada 1.000 jugadores;
   - las salas pasan a repartirse entre los otros núcleos.

   Con 20 salas llenas serían 1,2–2 núcleos en el peor caso.
3. **Repetir esta prueba** con los árbitros en hilos y entonces subir el tope (unos 1.000) y las salas (20, y 25 si
   Grafana lo permite).
