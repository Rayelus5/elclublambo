# Núcleos según tu nivel de cuenta, más duros en cada sector

Lote beta 1.2, PR S2 (SIM 1.25.0). El 9/12/2026 el propietario pidió más vida y más daño en los Núcleos según el nivel del jugador. Quería ser estricto: cuanto más difícil el sector, más suben. Aprobó esta propuesta:

> Simulación 1.25 con un peso por sector para la vida y el daño del Núcleo. La despliego y publico esos valores en cuanto esté, y las partidas anteriores del torneo se aceptan en bloque

**Necesita SIM 1.25.0 desplegado** (#341). `sectors[].coreAccount` no existe en el esquema anterior, y `content.json` daría `config_invalid`.

Se armó con lo que hay en PRE, leído el 9/12/2026 (`content` v20). Solo se añade `coreAccount` a cada sector; el resto de cada sector queda idéntico a lo vivo.

## Lo que cambia

Desde el nivel de cuenta 5 (`accountScaling.from`), cada nivel sube la vida y el daño del Núcleo de ese sector, cada uno hasta su tope. Los cinco sectores llegan al tope en el nivel 30. En grupo cuenta la media de los que siguen en la partida. Los valores se leen cuando aparece el Núcleo y se quedan para todo el combate.

| Sector | Vida por nivel | Vida máxima | Daño por nivel | Daño máximo |
|---|---|---|---|---|
| Nebulosa exterior | +1 % | +25 % | 0 | 0 |
| Anillos de escarcha | +1,5 % | +37,5 % | +0,5 % | +12,5 % |
| Arrecife hueco | +2 % | +50 % | +1 % | +25 % |
| Forja rota | +2,5 % | +62,5 % | +1,5 % | +37,5 % |
| Fisura de la señal | +3 % | +75 % | +2 % | +50 % |

- **Vida:** con `coreAccount`, la vida del Núcleo deja de seguir la regla general (`accountScaling`, +2 % por nivel hasta +50 %) y sigue la del sector. La Nebulosa queda más suave que hoy, y la Fisura, más dura.
- **Daño:** entra todo lo que hace daño el Núcleo, de contacto, balas, explosiones, rayos y embestidas, también el del Núcleo profundo. Lo que invoca es fauna y sigue la regla general.
- **Calibración de referencia** (16 semillas, perfil avanzado con el laboratorio de antes de la 1.2): en la Fisura a nivel 30, 7 de cada 16 mueren en el primer Núcleo, hacia el minuto 6–8; antes de este cambio era 1 de cada 16. Si es demasiado, la palanca es bajar `damagePerLevel` y `damageMax` de la Fisura en el panel (Contenido, Sectores).

`check-config` avisa si un sector crece menos que el anterior (`sector_core_account_order`).

**Ficheros:**
- `content.json`: `sectors` entero, los cinco sectores vivos con su `coreAccount`.
- `antes/content.json`: `sectors` tal como estaba antes de publicar.

## Orden de publicación (con el OK del propietario, ya desplegado SIM 1.25.0)

1. `check-config` de la carpeta.
2. Comprueba que lo vivo sigue igual que `antes/content.json`.
3. `publish-config content - --reason 'Núcleos 1.2: vida y daño por nivel de cuenta en cada sector'` < `content.json`.

## Volver atrás

Con el OK del propietario, se publica `antes/content.json`: los sectores sin `coreAccount`. Los Núcleos vuelven a la regla general de vida y sin daño extra por nivel.

## Publicado

El 9/12/2026 a las 17:51 (Madrid), con el OK del propietario en la conversación, nada más desplegarse SIM 1.25.0 (#341). Lo vivo era idéntico a `antes/content.json` (comparado justo antes), y `check-config` dio «Cambiaría content v20 → v21: sectors (~outer-nebula ~frost-rings ~hollow-reef ~broken-forge ~signal-rift)» y «Se sostiene: content».

| Paso | Resultado |
|---|---|
| `publish-config content` | `content` v20 → v21 |

Motivo: «Núcleos 1.2: vida y daño por nivel de cuenta en cada sector». Comprobado después con `show-config`: los sectores vivos son los de esta carpeta (el servidor solo cambia el orden de las claves), la salud responde y el log no tiene errores.
