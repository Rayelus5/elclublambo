# Pozos de gravedad que tiran de verdad

Lote beta 1.2. El 9/12/2026 el propietario pidió que el pozo de gravedad del Núcleo y el suceso del pozo tuvieran «más poder (bastante) teniendo en cuenta que el jugador puede usar el dash». Aprobó esta propuesta: en el centro solo se sale con el impulso, y en el borde se sigue saliendo andando.

Se armó con lo que hay en PRE, leído el 9/12/2026: `content` v21 para `antes/` y v22 para `content.json`. Una sonda anda entre 76 y 112 u/s, más lo que dé el laboratorio, y el impulso la mueve unas 90 u.

## Lo que cambia

| | Antes | Ahora |
|---|---|---|
| Suceso «Pozo de gravedad» (`events.well`) | atracción 45, radio 220 | atracción 160, radio 260 |
| Pulso gravitatorio de los Núcleos, fase 2 | atracción 50, tope 0,8 × la sonda más lenta | atracción 150, `cap` 2 |
| Pulso gravitatorio de los Núcleos, fase 3 | atracción 60, tope 0,8 | atracción 180, `cap` 2 |

- La atracción es la del centro y baja hasta 0 en el borde.
  - **Suceso:** una sonda que anda 90 no sale andando a menos de unas 114 u del centro, y el centro que daña mide 48.
  - **Pulso del Núcleo:** con esa misma sonda, el radio sin salida andando es de unas 88 u en la fase 2 y de 120 en la fase 3.
- Los 15 pulsos gravitatorios publicados (todos los Núcleos que lo tienen, en las dos fases) llevan los mismos valores.
- Todo se retoca en el panel: Contenido › Sucesos, «Pozo de gravedad», y Contenido › Núcleos, «Fuerza de atracción» y «Tope de atracción».

**Ficheros:**
- `content.json`: `events` (lo vivo, con el pozo ya publicado) y `bosses` entero, con los pulsos nuevos.
- `antes/content.json`: `events` y `bosses` de `content` v21, antes de los dos pasos.

## Orden de publicación (con el OK del propietario)

1. **El suceso, sin esperar a la simulación nueva.** `publish-config content` con solo `events` (el pozo a 160 y 260).
2. **Los Núcleos, ya desplegado SIM 1.26.0** (`cap` no existe antes): `check-config` de la carpeta, comprobar que lo vivo sigue igual, y `publish-config content - --reason 'Gravedad 1.2: el pozo de los Núcleos tira mucho más'` < `content.json`. `events` va idéntico a lo vivo, así que solo cambian los `bosses`.

## Volver atrás

Con el OK del propietario, se publica `antes/content.json`: el pozo y los pulsos de antes, sin `cap`.

## Publicado

- **Paso 1:** el 9/12/2026 a las 18:24 (Madrid). `check-config` dio «Cambiaría content v21 → v22: events» y «Se sostiene: content». `content` v21 → v22, con el motivo «Gravedad 1.2: el suceso del pozo atrae mucho más». Comprobado después con `show-config`: el pozo vivo es el de esta carpeta, la salud responde y el log no tiene errores.
- **Paso 2:** el 9/12/2026 a las 19:17 (Madrid), nada más desplegarse SIM 1.26.0 (#345). Lo vivo era idéntico a esta carpeta en `events` y a v22 en `bosses` (comparado justo antes). `check-config` dio «Cambiaría content v22 → v23: bosses (~anemone ~anemone-spore ~anemone-maw ~anvil ~anvil-hammer ~anvil-furnace ~echo-core ~signal-carrier ~signal-answer)» y «Se sostiene: content». `content` v22 → v23, con el motivo «Gravedad 1.2: el pozo de los Núcleos tira mucho más». Comprobado después con `show-config`: los 15 pulsos vivos tiran 150 y 180 con `cap` 2, la salud responde y el log no tiene errores.
