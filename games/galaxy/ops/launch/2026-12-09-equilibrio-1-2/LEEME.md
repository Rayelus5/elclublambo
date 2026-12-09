# Equilibrio de la 1.2: laboratorio más fuerte, sectores escalonados y Núcleos

Lote beta 1.2, PR B1. El propietario pidió, el 9/12/2026:
- que el primer sector siga siendo el fácil y el último, el verdadero reto;
- que el cambio de sector se note;
- que las mejoras del laboratorio sean más notorias y justas.

El propietario lo valida jugando partidas reales; los bots solo sirven de red de seguridad. Todo lo de esta carpeta se puede retocar después desde el panel (Contenido › Sectores y Núcleos, y Laboratorio).

**Necesita SIM 1.24.0 desplegado** (PR S1): `accountScaling` y `lootDecay` no existen en el esquema anterior, y `content.json` daría `config_invalid`. `lab.json` y las dos temporadas no lo necesitan, pero se publica todo junto para que el propietario pruebe el equilibrio entero de una vez.

Todo se armó con lo que hay en PRE, leído el 9/12/2026: `lab` v1, `content` v19 y las fichas `season-2` v3 y `season-3` v2. Nunca con lo del código.

## El laboratorio: mismo árbol y mismos costes, cada nivel da más

Solo cambia el `per` de los nodos de estadística (`effect.kind = stat`). Los nodos de pago, refinería, antena, desintegrar y fusión no cambian.

| Estadística | Factor | Permanente entero | Temporada entera |
|---|---|---|---|
| Daño | ×3 | +15,2 % → +45,7 % | +5,4 % → +16,2 % |
| Vida máxima | ×2 | +20,7 % → +41,3 % | +9 % → +18 % |
| Daño crítico | ×2,5 | +19,3 % → +48,3 % | +8,1 % → +20,2 % |
| Área | ×2,5 | +8,5 % → +21,2 % | +5,4 % → +13,5 % |
| Enfriamiento | ×2 | 9,7 % → 19,3 % | 2,7 % → 5,4 % |
| Crítico | ×2 | 6,3 % → 12,6 % | 1,5 % → 3 % |
| Duración | ×2 | 14,8 % → 29,6 % | 3 % → 6 % |
| Velocidad de proyectil | ×2 | 10,9 % → 21,9 % | 3,6 % → 7,2 % |
| Robo de vida | ×2 | 0,8 % → 1,6 % | 0,6 % → 1,2 % |
| Velocidad | ×1,75 | 9,5 % → 16,7 % | 1,8 % → 3,1 % |
| Recogida | ×1,75 | 39,4 % → 68,9 % | 8,1 % → 14,2 % |
| Blindaje | ×1,5 | 8,9 % → 13,3 % | 5,7 % → 8,6 % |
| Elemental | ×1,5 | 29,4 % → 44,2 % | 3 % → 4,5 % |
| Experiencia | ×1,5 | 24,4 % → 36,7 % | 5,4 % → 8,1 % |
| Barrera | ×1,25 | 7,3 % → 9,1 % | 3,3 % → 4,1 % |
| Suerte | ×1,25 | 29,4 % → 36,8 % | 5,4 % → 6,8 % |

Los dos árboles juntos quedan dentro del tope de cada estadística (`LAB_STAT_BUDGET` = 1); el que más se acerca es la recogida, con 0,83.

En la partida, el laboratorio se suma a las pasivas y reliquias con rendimientos decrecientes (`diminish`). A plena inversión el daño de salida pasa de ×1,15 a ×1,46. Con Amplificador al 5, la mejora queda en +11 %.

**Ficheros:**
- `lab.json`: solo `nodes`, los 107 nodos con el `per` nuevo en 59 de ellos.
- `temporada.json`: la ficha entera de la Temporada 2, la que está en curso, con su laboratorio reforzado. Se corrige con `season-patch`.
- La Temporada 3 se corrige en su propia carpeta (`2027-01-01-temporada-3/temporada.json`), con el mismo cambio: el laboratorio `t3-*` reforzado y el resto idéntico a lo vivo.

Los niveles que ya tiene cada jugador se quedan; desde la publicación dan el efecto nuevo.

## Los sectores, escalonados

Cada palanca va de menos a más, y la amenaza efectiva sube entre ×1,2 y ×1,35 de un sector al siguiente. Entre paréntesis, lo que hay hoy.

| Sector | Vida (`enemyHp`) | Vida por minuto | Daño (`enemyDamage`) | Daño por minuto | Daño del Núcleo (`coreDamage`) | Vida del Núcleo |
|---|---|---|---|---|---|---|
| Nebulosa exterior | 0,90 | 0,06 | 1,65 | 0,09 (0,10) | 1,5 (1,6) | 5200 |
| Anillos de escarcha | 0,95 (1,0) | 0,075 | 1,75 (2,4) | 0,10 | 1,7 | 6800 (6200) |
| Arrecife hueco | 1,05 (1,08) | 0,09 (0,14) | 2,5 (1,15) | 0,11 (0,18) | 1,9 (1,8) | 8400 (7200) |
| Forja rota | 1,10 (1,15) | 0,10 | 2,5 (1,6) | 0,12 (0,14) | 2,15 (1,9) | 11000 (9300) |
| Fisura de la señal | 1,55 (1,25) | 0,12 | 2,5 (2,4) | 0,14 | 2,4 (2,1) | 13000 (25300) |

- **Vida por nivel de la partida** (`scaling.hpPerLevel`): Escarcha 0,09 → 0,11 y Arrecife 0,17 → 0,12. Eran compensaciones de cuando sus otras palancas estaban descolocadas.
- **La vida del Núcleo** cambia en sus tres formas de cada sector.
  - La Señal baja de base, pero su sector la multiplica por 1,55 y el nivel de cuenta la sube hasta +50 %. Así, quien empieza puede terminarla y un grupo de nivel 30 se encuentra unos 30.000 de vida, como hoy (25.300 × 1,25).
  - El Eco Profundo (13.500) no cambia: escala con el sector en que aparece.
- **Nada más de los sectores cambia:** oleadas, botín, élites, tregua y biomas.

## Las dos claves nuevas de SIM 1.24.0, publicadas explícitamente

- `accountScaling`: `{ from: 5, hpPerLevel: 0.02, hpMax: 1, fauna: 1, core: 1 }`. A partir del nivel de cuenta 5, cada nivel da +2 % de vida a la fauna y a los Núcleos, hasta +50 % en el nivel 30. En grupo cuenta la media de los que siguen en la partida.
- `lootDecay`: `{ coins: [{ minute: 30, keep: 0.5 }, { minute: 45, keep: 0.1 }], dust: [] }`. Desde el minuto 30 de partida, los enemigos sueltan la mitad de monedas, y desde el 45, una de cada diez. El cofre del Núcleo y los sucesos pagan entero.

Son los valores por defecto del código, pero se publican para que las versiones guardadas de `content` no dependan del código (las repeticiones de partidas usan la versión con la que se jugaron).

## Orden de publicación (con el OK del propietario, ya desplegado SIM 1.24.0)

Para en el primer fallo.

1. `check-config` de la carpeta, y aparte de `2027-01-01-temporada-3`.
2. Guarda en `antes/` lo vivo de ese momento: `lab`, `content` (sectores y Núcleos) y las dos fichas. Las copias de hoy ya están; se sustituyen justo antes de publicar.
3. `season-patch season-2 temporada.json --reason 'Equilibrio 1.2: laboratorio de temporada más fuerte'`.
4. `season-patch season-3 ../2027-01-01-temporada-3/temporada.json --reason 'Equilibrio 1.2: laboratorio de temporada más fuerte'`.
5. `publish-config lab - --reason 'Equilibrio 1.2: el laboratorio se nota'` < `lab.json`.
6. `publish-config content - --reason 'Equilibrio 1.2: sectores escalonados, Núcleos y nivel de cuenta'` < `content.json`.

**Por qué este orden:** primero las temporadas y después el permanente. El tope por estadística se comprueba contra cada temporada que queda por jugar, y así cada paso intermedio también cabe.

## Publicado

El 9/12/2026 a las 14:07 (Madrid), con el OK del propietario en la conversación, nada más desplegarse SIM 1.24.0 (#332). `check-config` dio «Se sostiene: content, lab, temporada» y la carpeta de la Temporada 3, «Se sostiene» sin cambios en sus claves. Lo vivo era idéntico a las copias de `antes/` (comparado justo antes).

| Paso | Resultado |
|---|---|
| `season-patch season-2` | Ficha v3 → v4 |
| `season-patch season-3` | Ficha v2 → v3 |
| `publish-config lab` | `lab` v1 → v2 |
| `publish-config content` | `content` v19 → v20 |

Motivos: «Equilibrio 1.2: laboratorio de temporada más fuerte» (las dos fichas), «Equilibrio 1.2: el laboratorio se nota» (`lab`) y «Equilibrio 1.2: sectores escalonados, Núcleos y nivel de cuenta» (`content`). Comprobado después con `show-config` y `season-show`: los datos vivos son los de esta carpeta, la salud responde y el log no tiene errores.

## Volver atrás

Con el OK del propietario, se publica `antes/lab.json`, `antes/content.json` (solo `sectors` y `bosses`; las dos claves nuevas se quedan) y las fichas de `antes/` con `season-patch`. Los niveles del laboratorio de cada jugador no cambian nunca: solo lo que da cada nivel.
