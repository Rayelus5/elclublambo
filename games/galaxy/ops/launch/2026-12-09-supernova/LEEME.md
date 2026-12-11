# La supernova, mucho más contenida

Lote beta 1.2. El 9/12/2026 el propietario pidió «nerfear muchísimo» la supernova. Un jugador puede equiparse varias galaxias con ella, y hacía mucho daño, con un radio grande y poco tiempo entre estallidos. Aprobó la propuesta «Valores + reloj compartido».

Se armó con lo que hay en PRE, leído el 9/12/2026: `content` v23 para `antes/` y v24 para `content.json`.

## Lo que cambia

| | Antes | Ahora |
|---|---|---|
| Daño | 26 | 18 |
| Radio | 90 | 64, y nunca más de 140 (`maxRadius`) |
| Espera | 10 s | 16 s |
| Varias supernovas | Cada una con su reloj, a plena potencia | Un solo reloj: estalla la más fuerte y cada una de las demás le suma un 20 % (`extra`) |

Los números de base se multiplican, como siempre, por la potencia de la galaxia (rareza, tamaño, núcleo, nivel), la densidad y el daño, el área y la recarga de la sonda.

Con el laboratorio entero y una legendaria grande y densa al máximo, la estimación es:
- **Una supernova:** de unos 200 de daño en ~195 u cada ~7 s, a unos 135 en ~140 u cada ~11 s, más o menos un 55 % menos de daño por segundo.
- **Cuatro supernovas:** de una cada ~1,75 s a una cada ~11 s, reforzada ×1,6, más o menos un 80 % menos.

Todo se retoca en el panel: Contenido › Reliquias, «Supernova».

**Ficheros:**
- `content.json`: `relics` entero (lo vivo de v24), con `extra` y `maxRadius` en la supernova.
- `antes/content.json`: `relics` de v23, antes de los dos pasos.

## Orden de publicación (con el OK del propietario)

1. **Daño, radio y espera, sin esperar a la simulación nueva.** `publish-config content` con `relics` y la supernova a 18, 64 y 16 s.
2. **El reloj compartido y el radio máximo, ya desplegado SIM 1.27.0** (los dos campos no existen antes): `check-config` de la carpeta, comprobar que lo vivo sigue igual, y `publish-config content - --reason 'Supernova 1.2: un solo reloj y radio máximo'` < `content.json`.

## Volver atrás

Con el OK del propietario, se publica `antes/content.json`: la supernova a 26, 90 y 10 s, sin reloj compartido ni tope.

## Publicado

- **Paso 1:** el 9/12/2026 a las 21:31 (Madrid). `check-config` dio «Cambiaría content v23 → v24: relics» y «Se sostiene: content». `content` v23 → v24, con el motivo «Supernova 1.2: menos daño, menos radio y más espera». Comprobado después con `show-config`: las reliquias vivas son las publicadas, la salud responde y el log no tiene errores.
- **Paso 2:** el 9/12/2026 a las 21:51 (Madrid), con SIM 1.27.0 ya desplegada (#348). Antes se comprobó que lo vivo seguía siendo v24 y que la carpeta solo añade los dos campos. `check-config` dio «Cambiaría content v24 → v25: relics» y «Se sostiene: content». `content` v24 → v25, con el motivo «Supernova 1.2: un solo reloj y radio máximo». Comprobado después con `show-config`: las reliquias vivas son las publicadas (`extra` 0,2, `maxRadius` 140), la salud responde y el log no tiene errores.
