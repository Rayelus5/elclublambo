# Topes de salas y de la sala de espera (2026-12-14)

Tras la prueba de carga de los árbitros en hilos (#385, desplegado en PRE el 14/12), `docs/PRUEBA_DE_CARGA.md` propone
subir los dos topes. El propietario dio el OK el 14/12.

| Clave | Campo | Antes | Después |
|---|---|---|---|
| `coop` | `maxRooms` | 10 | 20 |
| `admission` | `maxOnline` | 500 | 1.200 |

Solo cambian esos dos campos; el resto de cada clave es lo vivo, guardado en `antes/` para volver atrás.

**Orden:** `coop` y después `admission`. Son independientes.

**Motivo en la auditoría:** Prueba de carga con los árbitros en hilos (PRUEBA_DE_CARGA.md)

**Volver atrás:** publicar `antes/coop.json` y `antes/admission.json` tal cual.

**Vigilar en Grafana** las primeras semanas: el p95, el retraso del bucle, `galaxy_referee_core_share` y la CPU del
contenedor. `admission.maxOnline` puede subir a 1.500 si hay margen.

## Publicado

El 2026-12-14 a las 22:12, con el OK del propietario: `coop` v1 (`maxRooms` 20) y `admission` v1 (`maxOnline` 1.200).
`check-config` solo cambiaba esos dos campos. La salud respondió bien, el log quedó sin errores y Prometheus leyó
`galaxy_coop_rooms_max` 20 un minuto después.
