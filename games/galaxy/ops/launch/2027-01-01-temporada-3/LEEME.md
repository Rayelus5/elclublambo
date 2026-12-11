# Temporada 3 «El Gran Frío»

Lote 1.1, PR7. La Temporada 2 acaba el 1/1 a las 00:00 de Madrid (se alargó para el Torneo Navideño) y la Temporada 3 empieza justo entonces. Dura 59 días: del 1/1/2027 00:00 al 1/3/2027 00:00 (el último día de juego es el 28/2). Trae la anomalía Escarcha, las 8 skins Escarcha en la tienda de temporada y dos eventos, uno por mes.

**Estado: publicada en PRE el 8/12/2026 y programada** (ver «Publicado» al final).

Todo parte de lo vivo de PRE leído el 8/12/2026 (`show-config`, solo lectura), no de los valores del código.

## Qué trae

| Archivo | Qué es |
|---|---|
| `temporada.json` | La ficha `season-3`, «El Gran Frío»: reglas, ruta con su tienda y su cierre, 12 misiones y el núcleo de temporada del laboratorio |
| `cosmetics.json` | Las 80 skins vivas más las 8 Escarcha (`skin-<sonda>-escarcha`), épicas, animadas, «Tienda de temporada» |
| `content.json` | Solo `anomalies`: las 4 vivas más `frost-trail`, «Escarcha» |
| `achievements.json` | Los 18 logros vivos más 3 de oro |
| `events.json` | La lista completa: los 4 vivos sin tocar más Fuegos de Año Nuevo y Corazones gemelos |
| `gacha.json` | Los escáneres vivos sin tocar más uno por cada evento nuevo |

**Con el código, en este mismo PR:**
- **La nota de versión `27.01`,** «El Gran Frío», con fecha 1/1/2027. Llega con el despliegue, pero los jugadores no la ven hasta el 1/1 a las 00:00 de Madrid (notas programadas, CONTENIDO B7). En el panel sale «Programada». No hace falta escribirla en Administración.
- **El capítulo «El Gran Frío» de la Crónica** del Códice, con la etiqueta «Temporada 3». Se abre solo al empezar `season-3`.
- **`check-config` comprueba la ficha sobre lo que deja el lote:** con `content` en la carpeta, la anomalía `frost-trail` vale aunque todavía no esté publicada.

### `temporada.json`

**Reglas:** las de la Temporada 2 salvo la anomalía.

| | |
|---|---|
| Fechas | `2026-12-31T23:00:00.000Z` → `2027-02-28T23:00:00.000Z` |
| Anomalía | `frost-trail` (Escarcha) |
| Acabado exclusivo | `rift`, con probabilidad 0,02 |
| Puntos | capa 20, Núcleo 100, extracción 50; tope 20 por minuto |
| Tramos | 2.000, 8.000, 22.000, 55.000 y 135.000 |
| Clasificación | los 100 primeros |
| Moneda | Esquirlas, 0,25 por punto; las que sobran pasan a polvo a 2 cada una al acabar |
| Sector de temporada | la Fisura de la Señal, sin cambios (`sectors.season` no se toca) |

**Ruta:** los 32 pasos de la Temporada 2, con sus monedas, polvo, señales, esquirlas y marco Nebulosa. Las skins de la ruta de antes (las Aurora) se cambian por galaxias, porque las skins Escarcha van a la tienda. La paleta `andromeda_blue` es la del hielo.

| Puntos | Galaxia | Además |
|---|---|---|
| 2.000 | rara | |
| 6.000 | rara holo | |
| 8.000 | | título «Caminante del hielo» |
| 12.000 | épica | |
| 19.000 | rara holo, paleta azul andrómeda | |
| 22.000 | | título «Corazón de hielo» |
| 28.000 | épica holo | |
| 38.000 | épica, paleta azul andrómeda | |
| 49.000 | épica holo, paleta azul andrómeda | |
| 55.000 | **legendaria**, paleta azul andrómeda | 5 señales y título «Leyenda de la Temporada 3» |

En total la ruta da 13.600 monedas, 13.200 de polvo, 25 señales, 400 esquirlas y 8 galaxias.

**Tienda** (en Esquirlas):

| Artículo | Precio | Límite |
|---|---|---|
| Las 8 skins Escarcha (Lumen, Bastión, Chispa, Vigía, Áncora, Prisma, Cometa y Eco), una a una | 900 | 1 cada una |
| Señal de galaxia | 40 | 30 |
| Saco de polvo estelar | 80 | 10 |
| Bolsa de monedas | 80 | 10 |
| Título «Rompehielos» | 600 | 1 |
| Marco Abismo | 900 | 1 |

Todo junto cuesta 11.500 esquirlas, que son 46.000 puntos.

**Cierre:** el de la Temporada 2 con «Temporada 3» en los títulos.

| Tramo | Monedas | Polvo | Señales | Título |
|---|---|---|---|---|
| 1 | 1.000 | 300 | 2 | |
| 2 | 2.500 | 800 | 4 | |
| 3 | 5.000 | 1.500 | 7 | Oro de la Temporada 3 |
| 4 | 8.000 | 2.500 | 10 | Platino de la Temporada 3 |
| 5 | 12.000 | 4.000 | 15 | Estelar de la Temporada 3 |
| Podio (3) | | 5.000 | 20 | Podio de la Temporada 3, marco Corona |

**Misiones:** 12, con ids nuevos `s3-*`. Las metas de la Temporada 2 en su base de 28 días (antes de alargarla a 38) por 59/28, redondeadas; los premios, los mismos.

| Misión | Premio |
|---|---|
| Juega 105 incursiones | 2 señales, 200 puntos |
| Juega 315 incursiones | 6 señales, 500 puntos |
| Purga 85 Núcleos | 4 señales, 300 puntos |
| Purga 250 Núcleos | 8 señales, 700 puntos |
| Llega a la capa 5 | 2 señales, 200 puntos |
| Llega a la capa 6 | 5 señales, 400 puntos |
| Extrae 65 veces | 3 señales, 300 puntos |
| Extrae 170 veces | 6 señales, 500 puntos |
| Juega 85 partidas en grupo | 5 señales, 400 puntos |
| Reanima a 85 compañeros | 3 señales, 300 puntos |
| Consigue 10 legendarias | 800 de polvo, 200 puntos |
| Elimina 210.000 enemigos | 5 señales, 400 puntos |

**Laboratorio:** el núcleo de temporada de la Temporada 2 (36 nodos) con ids `t3-*`. Sus niveles se guardan por temporada, así que empieza vacío. Costes por unos 1,4: polvo 85, 125, 180 y 250; componentes 7, 11, 15 y 21. Cabe en el presupuesto con el árbol permanente vivo (lo comprueba el test).

### `content.json`

La anomalía Escarcha, como la trae el PR #316 (SIM 1.22.0): algunos enemigos dejan un rastro de hielo que frena a las sondas hasta que se derrite. No cambia la vida, el daño ni la velocidad de los enemigos.

| `frost` | Valor |
|---|---|
| Probabilidad de que un enemigo deje rastro | 0,2 |
| Cada | 0,5 s |
| Radio | 12 |
| Dura | 4 s |
| Frena | al 0,8 de la velocidad |
| Charcos a la vez, como mucho | 800 |

Las otras 4 anomalías vivas van igual, con `frost: null`.

### `achievements.json`

| Logro | Meta | Premio |
|---|---|---|
| Calor humano | Reanima a 100 compañeros | 8 señales, 150 puntos y el título «Calor humano» |
| Turno de noche | Juega 3.000 minutos | 8 señales, 150 puntos y el título «Turno de noche» |
| Oído fino | Haz 500 escaneos | 8 señales, 150 puntos y el título «Radioastrónomo» |

### `events.json`

La lista completa. Se quedan tal cual están vivos `primer-torneo`, `primer-contacto`, `rumbo-profundo` y `escuadron-estelar` (que acaba el 31/12 a las 00:00).

**Fuegos de Año Nuevo** (`fuegos-ano-nuevo`), del 1/1 al 1/2 a las 00:00. «Doce campanadas para estrenar el año». Metas personales:

| Meta | Señales de evento | Además | Puntos |
|---|---|---|---|
| Juega 12 incursiones | 3 | 400 monedas | 50 |
| Haz 12 escaneos | 3 | 300 de polvo | 50 |
| Juega 27 incursiones | 4 | 600 monedas | 100 |
| Haz 27 escaneos | 4 | 400 de polvo | 100 |
| Purga 12 Núcleos | 4 | 400 de polvo | 100 |
| Extrae 12 veces | 5 | 800 monedas | 100 |
| Juega 12 partidas en grupo | 5 | 800 monedas | 100 |
| Fusiona 12 veces | 5 | 500 de polvo | 100 |
| Purga 27 Núcleos | 7 | 800 de polvo | 150 |
| Extrae 27 veces | 10 | 1.200 monedas | 200 |
| **Total** | **50** | 3.800 monedas y 2.400 de polvo | 1.050 |

**Corazones gemelos** (`corazones-gemelos`), del 1/2 al 1/3 a las 00:00. «Dos galaxias que se funden en una». Metas en grupo, reanimando y de clan:

| Meta | Señales de evento | Además | Puntos |
|---|---|---|---|
| Juega 14 partidas en grupo | 5 | 800 monedas | 100 |
| Reanima a 14 compañeros | 5 | 500 de polvo | 100 |
| Juega 28 partidas en grupo | 6 | 1.200 monedas | 150 |
| Reanima a 28 compañeros | 6 | 800 de polvo | 150 |
| Clan: 140 partidas en grupo | 5 | 1.500 de polvo | 150 |
| Clan: 140 reanimaciones | 5 | 1.500 monedas | 150 |
| Clan: 280 Núcleos | 5 | 2.000 monedas | 200 |
| Clan: 560 incursiones | 5 | 2.000 de polvo | 200 |
| Juega 56 partidas en grupo | 8 | 1.500 de polvo | 250 |
| **Total** | **50** | 5.500 monedas y 6.300 de polvo | 1.450 |

Las de clan solo cuentan si el jugador está en un clan.

### `gacha.json`

Se quedan tal cual están vivos el Escáner profundo (`deep-scan`) y los de `primer-contacto` y `rumbo-profundo`, ya cerrados. Entran dos escáneres de evento, cada uno con las fechas exactas de su evento y pagado con sus señales:

| Escáner | Destacada | Fechas |
|---|---|---|
| Escáner de Fuegos de Año Nuevo | fenómeno cometa (`phenomenon` = `comet`) | 1/1 → 1/2 |
| Escáner de Corazones gemelos | galaxia en fusión (`galaxy_type` = `merger`) | 1/2 → 1/3 |

## Economía de un vistazo

- **Quien lo completa todo** gana unas 98 señales de galaxia en 59 días: 25 de la ruta, 49 de las misiones y 24 de los logros nuevos (una sola vez). Además, de 2 a 15 al cierre y hasta 30 en la tienda. Los eventos pagan señales de su propio escáner (50 cada uno), no de galaxia.
- **Las skins Escarcha:** 900 esquirlas cada una son 3.600 puntos.
  - Quien juega poco (unos 8.000 puntos) se lleva unas 2.
  - Quien juega media hora al día (unos 34.000 puntos) puede comprar las 8.
  - Quien juega en serio se lleva toda la tienda y le sobran esquirlas para polvo.
- **Sin potenciadores.**

## Antes de publicar

1. **El código desplegado en PRE:**
   - **El PR #316** (Núcleo que cae y anomalía Escarcha, SIM 1.22.0). Sin él, `content` no vale: el esquema no conoce `frost` y la simulación no sabe hacer el rastro. **Sube `SIM_VERSION` mientras corre el Torneo Navideño, que acaba el 31/12:** hay que avisar al propietario antes del merge (las partidas anteriores del torneo quedan sin comprobar y se deciden en bloque en la revisión).
   - **El PR #312** (las 8 skins Escarcha). Ya está en `develop`.
   - **Este PR** (nota `27.01`, capítulo de la Crónica y `check-config` sobre el lote).
2. **Que la Temporada 2 siga acabando el 1/1 a las 00:00:** `season-list` tiene que enseñar `season-2` hasta `31/12/2026 23:00Z`. Si se movió, hay que mover también el inicio de esta ficha.
3. **Que lo vivo no haya cambiado desde el 8/12:** compara `show-config` de `cosmetics`, `content`, `achievements`, `events` y `gacha` con estos archivos. Si el panel tocó algo, copia lo vivo aquí y añade lo nuevo encima.

## Pasos en PRE (cada uno con el OK del propietario)

Git Bash, desde la raíz del repo. Para no repetir la máquina:

```sh
PRE=root@192.168.1.103
DIR=games/galaxy/ops/launch/2027-01-01-temporada-3
CLI="docker exec -i elclub-pre-galaxy-1 node dist/cli.js"
```

Se para en el primer fallo.

**0. Comprobar contra lo vivo** (solo lectura). Tiene que decir «Se sostiene: content, achievements, events, gacha, cosmetics, temporada», y la ficha «Temporada season-3: El Gran Frío, del 2026-12-31T23:00:00.000Z al 2027-02-28T23:00:00.000Z»:

```sh
node games/galaxy/scripts/ops-bundle.mjs $DIR | ssh -o BatchMode=yes $PRE "$CLI check-config -"
```

**1. Guardar lo vivo en `antes/`**, para volver atrás:

```sh
mkdir -p $DIR/antes
for k in cosmetics content achievements events gacha; do
  ssh -o BatchMode=yes $PRE "$CLI show-config $k --data" > $DIR/antes/$k.json
done
```

**2. Las skins:**

```sh
ssh -o BatchMode=yes $PRE "$CLI publish-config cosmetics - --reason 'Las 8 skins Escarcha para la tienda de la Temporada 3'" < $DIR/cosmetics.json
```

**3. La anomalía:**

```sh
ssh -o BatchMode=yes $PRE "$CLI publish-config content - --reason 'Anomalía Escarcha para la Temporada 3'" < $DIR/content.json
```

**4. La ficha,** importada como borrador y programada. Empieza sola el 1/1 a las 00:00, y en ese instante se cierra la Temporada 2 con sus premios:

```sh
node games/galaxy/scripts/ops-bundle.mjs $DIR | ssh -o BatchMode=yes $PRE "$CLI season-import - --reason 'Temporada 3 El Gran Frío del 1/1 al 1/3, por orden del propietario'"
ssh -o BatchMode=yes $PRE "$CLI season-schedule season-3 --reason 'Temporada 3 El Gran Frío del 1/1 al 1/3, por orden del propietario'"
```

**5. Los logros:**

```sh
ssh -o BatchMode=yes $PRE "$CLI publish-config achievements - --reason 'Tres logros de oro para la Temporada 3'" < $DIR/achievements.json
```

**6. Los eventos:**

```sh
ssh -o BatchMode=yes $PRE "$CLI publish-config events - --reason 'Fuegos de Año Nuevo y Corazones gemelos en la Temporada 3'" < $DIR/events.json
```

**7. Los escáneres:**

```sh
ssh -o BatchMode=yes $PRE "$CLI publish-config gacha - --reason 'Escáneres de Fuegos de Año Nuevo y Corazones gemelos'" < $DIR/gacha.json
```

**8. El aviso de la pantalla de título**, programado para el 1/1 a las 00:00, durante 7 días:

```sh
ssh -o BatchMode=yes $PRE "$CLI notice 'Empieza la Temporada 3, El Gran Frío: anomalía Escarcha, las skins Escarcha en la tienda de temporada y el evento Fuegos de Año Nuevo con su escáner' --tone info --days 7 --from 2026-12-31T23:00:00.000Z --reason 'Aviso de la Temporada 3'"
```

Opcional, el 1/2 a las 00:00 para Corazones gemelos:

```sh
ssh -o BatchMode=yes $PRE "$CLI notice 'Llega Corazones gemelos: metas en grupo, reanimando y con tu clan, y un escáner con galaxias en fusión destacadas' --tone info --days 7 --from 2027-01-31T23:00:00.000Z --reason 'Aviso de Corazones gemelos'"
```

**9. Comprobar:**
- `season-list`: `season-3` programada, del 1/1/2027 00:00 al 1/3/2027 00:00;
- `show-config <clave>` de cada clave (la versión sube en una);
- `curl -fsS https://galaxysurvivor.es/galaxy/api/health` → `{"ok":true,"db":"up"}`;
- los errores del contenedor: `ssh $PRE "docker logs --since 10m elclub-pre-galaxy-1 2>&1 | grep -i -E 'error|invalid' | tail -20"`.

**10. El 1/1 después de las 00:00:**
- `season-list` marca `season-3` como abierta y la Temporada 2 queda archivada con sus premios en cuanto alguien abre la temporada o el salón de la fama;
- la nota `27.01` sale sola en Notas de versión y en el «Nuevo» del menú. La portada (galaxysurvivor.es) es HTML compilado: la enseña desde el primer despliegue a partir del 1/1.

## Si algo falla

- **Para desprogramarla antes del 1/1:** `season-unschedule season-3 --reason '<motivo>'`. Si no va a haber Temporada 3 el 1/1, **oculta la nota `27.01`** en Administración › Notas de versión, porque sale sola ese día.
- **Si `content` no se puede publicar** (el #316 sin desplegar): con el OK del propietario, cambia `rules.anomaly` a `iron-static` en `temporada.json` para importar y programar la ficha. Cuando la Escarcha esté publicada, vuelve a `frost-trail` con `season-patch`. La nota `27.01` habla de la Escarcha: corrígela en el panel mientras tanto.
- **Para corregirla ya empezada** (un precio, un premio o una misión): corrige `temporada.json` y

  ```sh
  node games/galaxy/scripts/ops-bundle.mjs $DIR | ssh -o BatchMode=yes $PRE "$CLI season-patch season-3 - --reason '<motivo>'"
  ```

  El id y el inicio no cambian una vez empezada. El final se mueve con `season-extend`.
- **Para volver atrás una clave:** se publica `antes/<clave>.json` con el motivo «Vuelta atrás: …» (skill `galaxy-publicar-config`).

**El panel y los regalos grandes:** la galaxia legendaria del paso 55.000 es un regalo grande (`mailLimits`). La CLI no pregunta, pero en el panel solo un superadmin puede programar o editar la ficha.

## Lo que no se puede deshacer

- **El archivo de la Temporada 2:** al acabar se cierra con su clasificación y sus premios de cierre, y no se reabre.
- **Las esquirlas de la Temporada 2:** las que sobren pasan a polvo en la siguiente visita de cada jugador. Pasa al acabar la temporada, se publique esto o no.
- **Lo cobrado:** la ruta, la tienda, las misiones, los logros y las metas quedan en el libro de movimientos, que es de solo añadir.
- **Las señales de evento:** si se quitara un evento y su escáner antes de tiempo, las señales que tenga cada jugador pasarían a polvo.
- **El núcleo de temporada:** lo gastado en él no vuelve.

## Comprobado el 8/12/2026

- `launch-config.test.ts` pasa con el #316 unido (rama temporal, 92 de 92): la carpeta vale sobre lo anterior y, a las 00:00 del 1/1, todo se sostiene (eventos dentro de la temporada, escáneres con las fechas de su evento, cometa y fusión posibles, ids de misión únicos, anomalía existente, laboratorio en el presupuesto) y las fechas caen a medianoche de Madrid. Sin el #316 falla, porque `content` no conoce `frost`.
- `check-config` contra PRE no se ha ejecutado: lo hace el orquestador.

## Decisiones

**Del propietario:** id `season-3`, nombre «El Gran Frío», fechas, la Fisura como sector de temporada, reglas y tramos de la Temporada 2, anomalía Escarcha, acabado `rift` a 0,02, la ruta sin skins, las 8 skins Escarcha en la tienda, cierre como la Temporada 2, 12 misiones, laboratorio `t3-*` por unos 1,4 y los dos eventos con sus escáneres y destacadas.

**Propuestas en este PR:**
- Las skins a 900 esquirlas, el precio del único artículo épico de la Temporada 2 (el Marco Abismo).
- Las 4 skins de la ruta cambiadas por galaxias, con más rareza cuanto más lejos y la paleta azul andrómeda en las últimas.
- Los títulos «Caminante del hielo», «Corazón de hielo» y «Rompehielos», que sustituye a «Transcriptor».
- Las metas de las misiones por 59/28 sobre la base de 28 días y los costes del laboratorio redondeados.
- Tres logros de oro.
- Un aviso el 1/1 y otro opcional el 1/2.

## Publicado

El 8/12/2026, hacia las 14:00 de Madrid, con el OK del propietario en la conversación («La temporada 3 la puedes publicar, tienes mi OK»). Lo vivo de antes está en `antes/`.

| Paso | Resultado |
|---|---|
| 0. `check-config` | «Se sostiene: content, achievements, events, gacha, cosmetics, temporada». Solo entradas nuevas, ninguna sale |
| 1. `antes/` | `cosmetics`, `content`, `achievements`, `events` y `gacha` guardados |
| 2. `cosmetics` | **No se publicó:** `check-config` dijo «Sin cambios en cosmetics (v0)». La clave nunca se ha publicado y lo vivo es el catálogo del código, que ya trae las 8 skins Escarcha desde el #312 |
| 3. `content` | v17 → **v18** (`+frost-trail`) |
| 4. `season-import` y `season-schedule` | `season-3` borrador v1, después **programada v2**, del 01/01/2027 00:00 al 01/03/2027 00:00 (Madrid) |
| 5. `achievements` | v7 → **v8** (`+a-revive100 +a-minutes3000 +a-pulls500`) |
| 6. `events` | v7 → **v8** (`+fuegos-ano-nuevo +corazones-gemelos`) |
| 7. `gacha` | v7 → **v8** (`+fuegos-ano-nuevo +corazones-gemelos`) |
| 8. Avisos | El del 1/1 (`cea84433…`, desde 2026-12-31T23:00Z, 7 días) y el de Corazones gemelos (`386c27ac…`, desde 2027-01-31T23:00Z, 7 días) |

Después: `season-list` con `season-3` programada, salud `{"ok":true,"db":"up"}` y ningún error en el log del contenedor.

## Laboratorio reforzado (equilibrio 1.2)

El 9/12/2026 el propietario pidió que el laboratorio se notara más (carpeta `2026-12-09-equilibrio-1-2`). El `temporada.json` de esta carpeta lleva el laboratorio `t3-*` con el `per` de cada nodo de estadística multiplicado como en el permanente:
- daño ×3;
- vida máxima ×2;
- daño crítico y área ×2,5;
- enfriamiento, crítico, duración, velocidad de proyectil y robo de vida ×2;
- velocidad y recogida ×1,75;
- blindaje, elemental y experiencia ×1,5;
- barrera y suerte ×1,25.

Los nodos de pago no cambian, y el resto de la ficha es idéntico a lo programado (v2).

Se aplica con `season-patch season-3`, en el orden del `LEEME.md` de esa carpeta y con el OK del propietario.
