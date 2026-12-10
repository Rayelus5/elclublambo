# Recompensas al máximo de nivel

El 10/12/2026 el propietario pidió que, al tenerlo todo al máximo, cada nivel deje elegir recursos además de la Reparación. Aprobó el plan con estas decisiones:
- **Tarjetas:** la Reparación y dos recursos distintos.
- **Señal:** un 5 % por subida, como mucho una por partida (y una por grupo).
- **Pago:** como el botín de la capa, sin el recorte de monedas de las partidas largas.
- **Cantidades:** monedas 5–10, polvo 10–15 y componentes 1–5.

El código llega con SIM 1.28.0, y con él estos valores por defecto: en cuanto se despliega, el contenido vivo, que aún no tiene `capRewards`, los lee al cargarse. Esta carpeta los publica de forma explícita, para que ninguna versión guardada del contenido dependa de lo que traiga el código.

## Qué publica

`content.json`: `capRewards`, la única clave nueva, sin tocar nada más del contenido vivo.

| Campo | Valor | En el panel (Contenido › Reglas › «Recompensas al máximo de nivel») |
|---|---|---|
| `heal` | 0,3 | Cura de la Reparación: 30 % |
| `cards` | 2 | Tarjetas de recursos |
| `coins` | 5–10, peso 1 | Monedas |
| `dust` | 10–15, peso 1 | Polvo |
| `components` | 1–5, peso 1 | Componentes |
| `signal` | 5 %, 1 por partida | Señal |

## Orden (con el OK del propietario, que dio al aprobar el plan)

1. Comprobar que SIM 1.28.0 está desplegada.
2. `node scripts/ops-bundle.mjs ops/launch/2026-12-10-recompensas-nivel | ssh root@192.168.1.103 "docker exec -i elclub-pre-galaxy-1 node dist/cli.js check-config -"`.
3. Guardar en `antes/content.json` lo vivo de `capRewards`, que serán los valores por defecto del código.
4. `publish-config content - --reason 'Recompensas al máximo de nivel'` < `content.json`.
5. Comprobar con `show-config content --data`, la salud y el log.

## Volver atrás

Para quitar las tarjetas de recursos, se publica `capRewards` con `cards` a 0: solo queda la Reparación, como antes. Para quitar solo la señal, `signal.max` a 0. Las dos cosas se pueden hacer también desde el panel.

## Publicado

El 10/12/2026 a las 12:13, con SIM 1.28.0 desplegada (#351):
- `check-config` dijo «Sin cambios en content (v25)»: el contenido vivo ya leía `capRewards` con los valores por defecto del código, que son estos;
- `publish-config content` con el motivo «Recompensas al maximo de nivel (SIM 1.28.0)» dejó **content v26**, que guarda la clave de forma explícita;
- `show-config content --data` da los valores de la tabla, la salud está bien y el log no tiene errores;
- `antes/content.json` es el contenido vivo de la v25 tal como se leía, ya con los valores por defecto.
