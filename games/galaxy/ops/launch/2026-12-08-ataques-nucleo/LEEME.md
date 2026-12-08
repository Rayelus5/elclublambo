# Cuatro ataques nuevos de los Núcleos y combos

Lote 1.1 (PR9): los Núcleos aprenden cuatro ataques (pulso gravitatorio, réplicas, cruz de rayos y lluvia dirigida) y en sus fases finales encadenan dos ataques seguidos. Va en la nota de versión 1.1.

**Necesita el código de este PR desplegado (SIM 1.23.0).** Los tipos `gravity`, `shadows`, `cross` y `rain` y el campo `combo` de una fase no existen en el esquema anterior: publicarlo antes daría `config_invalid`. Hasta que se publique, PRE sigue con los ataques de siempre aunque el código nuevo esté desplegado, porque en `content` manda lo publicado.

**`content.json`:** solo `bosses`, armado con lo que hay en PRE (leído el 2026-12-08, `content` v18) y las fases nuevas de `DEFAULT_CONTENT`. El resto de `content` no cambia.

- **Se conservan los retoques del propietario.** En PRE la vida de los Núcleos es más alta que en el código: Colmena 5200 (el código dice 3200), Madre Glaciar 6200 (5200), Anémona 7200 (6200), Yunque 9300 (7300), Eco 13500 (3500) y Señal 25300 (10300), con sus tres formas. Se quedan como están. Todo lo demás de cada Núcleo (nombre, arte, daño, escalado) también.
- **Solo cambian las `phases`** de 17 de los 18 Núcleos. La Colmena Rota (`hive`), el primero de la Nebulosa, no cambia. Las fases que hay en PRE eran iguales a las de `develop` antes de este PR, así que no se pisa ningún otro retoque.

| Núcleo (formas) | Fase 2 | Fase 3 | Combos |
|---|---|---|---|
| Colmena (`hive-swarm`, `hive-queen`) | lluvia o réplicas | lluvia o réplicas | Solo en la fase 3, cada 3 ataques |
| Madre Glaciar (las tres) | cruz de rayos o réplicas | cruz o réplicas (la Madre, las dos) | Fase 2 cada 3, fase 3 cada 2 |
| Anémona (las tres) | pulso gravitatorio | pulso | Fase 2 cada 3, fase 3 cada 2 |
| Yunque (las tres) | pulso seguido de su embestida | pulso seguido de su embestida | Fase 2 cada 3, fase 3 cada 2 |
| Eco Profundo (las tres) | lluvia, réplicas o cruz | una mezcla de dos | Fase 2 cada 3, fase 3 cada 2 |
| Señal (las tres) | lluvia, cruz o pulso | una mezcla de dos | Fase 2 cada 3, fase 3 cada 2 |

Un combo une dos ataques de la lista: el que toca y el siguiente salen con 0,7 s entre uno y otro, cada uno con su aviso. Todo se ajusta en Admin › Contenido › Núcleos (fase › Combo y cada ataque con sus números).

**`antes/content.json`:** `bosses` tal como está ahora (v18), para volver atrás.

**Calibración:** en `docs/DEPLOY_PRE.md`, en «Cuatro ataques nuevos de los Núcleos y combos (SIM 1.23.0)». Se midió con la vida del código, no con la de PRE: en PRE los combates duran más porque los Núcleos tienen más vida.

Se publica con la skill galaxy-publicar-config, solo con el OK del propietario y con el código ya desplegado. Antes, `check-config` contra lo vivo. Afecta a las partidas que empiecen después; las que están en marcha siguen con su versión del contenido.

## Publicado

El 8/12/2026, hacia las 18:30 de Madrid, con el OK del propietario («Publicar ahora») y el código de SIM 1.23.0 ya desplegado.

| Paso | Resultado |
|---|---|
| `check-config` | «Se sostiene: content». Cambian las fases de 17 Núcleos; `hive` queda igual |
| Lo vivo antes | Igual que `antes/content.json` (v18), comprobado justo antes de publicar |
| `content` | v18 → **v19**. De las 24 claves de `content` solo cambia `bosses`, y `bosses` es exactamente el de esta carpeta |

Después: salud `{"ok":true,"db":"up"}` y ningún error en el log del contenedor. Los tipos de ataque vivos incluyen ya `gravity`, `shadows`, `cross` y `rain`.
