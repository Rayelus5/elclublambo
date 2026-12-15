# Galaxy Survivor · Puesta en PRE

Cómo dejar el juego en `https://pre.elclub.party/galaxy` sobre el homelab de PRE (contenedor CT 103, `root@192.168.1.103`, Supabase autoalojado en `/opt/supabase/docker`, proyecto compose `elclub-pre`). El pipeline `.github/workflows/preproduction.yml` hace el resto en cada push a `develop`: build → migrar → reiniciar → smoke.

## Antes del primer despliegue (una sola vez)

Hay que hacerlo **antes de fusionar** el PR que trae el juego: el compose exige `/opt/elclub/pre/galaxy.env` (sin él falla todo el despliegue, también el de la web) y el smoke del juego necesita que `galaxy_api` pueda entrar en Postgres.

### 1. El rol `galaxy_api` con contraseña

La migración `20261106150001_galaxy_foundation.sql` crea el rol sin contraseña y sin `login`, y lo respeta si ya existe. Por eso se puede crear ahora, antes de que llegue la migración:

```bash
ssh root@192.168.1.103
GALAXY_DB_PASS="$(openssl rand -hex 24)"
export PGPASSWORD="$(grep '^POSTGRES_PASSWORD=' /opt/supabase/docker/.env | cut -d= -f2-)"
# Heredoc SIN comillas: bash expande $GALAXY_DB_PASS dentro de la entrada estándar de psql, nunca en sus argumentos.
docker exec -i -e PGPASSWORD supabase-db psql -U postgres -h 127.0.0.1 -d postgres -v ON_ERROR_STOP=1 <<SQL
do \$\$ begin
  if not exists (select 1 from pg_roles where rolname = 'galaxy_api') then create role galaxy_api nologin; end if;
end \$\$;
alter role galaxy_api login password '$GALAXY_DB_PASS';
SQL
printf 'Contraseña de galaxy_api (cópiala en el paso 2): %s\n' "$GALAXY_DB_PASS"   # printf es interno de bash: no sale en ps
unset PGPASSWORD GALAXY_DB_PASS
```

La contraseña solo viaja por variables de entorno (`-e PGPASSWORD` pasa el nombre, no el valor) y por la entrada estándar: nunca aparece en los argumentos de un proceso (`ps`) ni en el historial. Es hexadecimal, así que no necesita escaparse en SQL ni en la URL.

### 2. El archivo de entorno

```bash
git -C /opt/elclub/src pull --ff-only   # la copia del repo de la guía del homelab (§7.2), con la rama que trae el juego
install -m 600 -o gh-runner -g gh-runner /opt/elclub/src/deploy/preprod/galaxy.env.example /opt/elclub/pre/galaxy.env
nano /opt/elclub/pre/galaxy.env
```

| Clave | Valor en PRE |
|---|---|
| `DATABASE_URL` | `postgresql://galaxy_api:<contraseña del paso 1>@db:5432/postgres?sslmode=disable` |
| `GALAXY_PUBLIC_ORIGINS` | `https://pre.elclub.party` |
| `GALAXY_TOTP_KEY` | la salida de `openssl rand -base64 32` (guárdala también en tu gestor de contraseñas) |
| `NODE_ENV` | `production` |
| `STRIPE_SECRET_KEY` | vacía hasta abrir la tienda; después, la clave restringida `rk_live_…` (ver «Tienda de recursos») |
| `STRIPE_WEBHOOK_SECRET` | vacía hasta abrir la tienda; después, el `whsec_…` del webhook |
| `STRIPE_PUBLISHABLE_KEY` | vacía hasta abrir la tienda; después, la clave publicable `pk_live_…` |

Las tres de Stripe son opcionales. Si están vacías, o no son las tres del mismo modo, la tienda queda cerrada y el log de arranque dice `stripe_off` o `stripe_env_incomplete`; el resto del juego no cambia. Con las tres bien puestas, dice `stripe_ready` con su modo.

### 3. Comprobar que la API de Supabase no ve el esquema

```bash
grep -E '^PGRST_DB_SCHEMAS=' /opt/supabase/docker/.env
```

`galaxy` **no** debe aparecer. El esquema es solo del contenedor del juego.

## Después de fusionar

1. El pipeline construye la imagen del commit, aplica las migraciones, la despliega en un color (ver «Despliegues sin cortes») y comprueba `http://127.0.0.1:8080/galaxy/api/health` → `{"ok":true,"db":"up","color":…}`.
2. Comprueba desde fuera:
   - `curl https://pre.elclub.party/galaxy/api/health` → `{"ok":true,"db":"up"}`;
   - `https://pre.elclub.party/galaxy/` muestra «Vuelve a tu estación» con la CSP propia del juego;
   - `https://pre.elclub.party/` sigue siendo ElClub como antes.
3. **Crea tu cuenta de superadmin en tu propia sesión SSH** (la contraseña y el secreto TOTP solo se imprimen en tu terminal, una vez):

   ```bash
   docker exec -it "$(/opt/elclub/pre/bin/galaxy-activo)" node dist/cli.js create-admin rayelus --role superadmin
   ```

   (`/opt/elclub/pre/bin/galaxy-activo` da el contenedor del color activo, `elclub-pre-galaxy-blue-1` o `elclub-pre-galaxy-green-1`; ver «Despliegues sin cortes». Hasta el 2026-12-14 era el contenedor antiguo `elclub-pre-galaxy-1`.)

   Añade el secreto (o la URI `otpauth://`) a tu app de autenticación y entra en `/galaxy/entrar`: después de la contraseña te pedirá el código.
4. **Desde M2b (economía y escáner):** la migración `20261106201600_galaxy_economy_gacha` crea monedero, libro de movimientos, operaciones idempotentes, suerte del escáner y galaxias. Comprueba con una cuenta de prueba que la portada enseña el saldo con las 10 señales de bienvenida, que `/galaxy/escaner` escanea y revela, y que `/galaxy/coleccion` muestra las cartas. El interruptor `features.gacha` de la configuración viva apaga el escáner sin desplegar (503 `gacha_disabled`).
5. **Desde M3a (incursiones):** la migración `20261107020626_galaxy_runs` crea hangar, equipo de reliquias, partidas, entradas grabadas y tiempo diario de juego. Comprueba con una cuenta de prueba:
   - **Jugar** lleva a `/galaxy/incursion`, con el sector, la sonda Lumen, 2 ranuras y el premio del día.
   - Una galaxia se equipa y la incursión arranca: la arena dibuja y el HUD corre.
   - Al abandonar desde la pausa, los resultados cobran la mitad del botín y el saldo sube.
   - No hay violaciones de CSP en la consola: PixiJS llega en su propio fragmento con `pixi.js/unsafe-eval`.

   Las claves `content` (el catálogo de la incursión) y `runs` (la economía) de la configuración viva se ajustan sin desplegar, y `features.runs` apaga las incursiones (503 `runs_disabled`). Las partidas sospechosas quedan en `galaxy.runs` con `suspicious = true` y sus banderas. Hasta que el servidor reproduzca las partidas (M5), un final se recorta a lo que cabe en su tiempo real antes de pagar, una bandera de trampa cobra solo la parte de morir y ninguna partida cobra más de `runs.caps.runCoins` / `runs.caps.runDust` (20 000 / 10 000 de partida; las que llegan al techo quedan marcadas `payout_cap`).

6. **Desde M3b-1 (arsenal):** sin migraciones. El contenido de la incursión trae 16 armas, 20 pasivas, una evolución por arma, 11 reacciones entre elementos y 9 conjuntos de reliquias (`SIM_VERSION` 1.1.0). Comprueba con una cuenta de prueba:
   - el Hangar enseña el panel «Conjuntos» bajo las reliquias;
   - en la incursión salen armas y pasivas nuevas en las mejoras, y al subir un arma a su nivel máximo con su pasiva aparece su carta de evolución, dorada y primera;
   - con dos galaxias de elementos distintos equipadas, las reacciones escriben su nombre sobre los enemigos;
   - sin violaciones de CSP.

   Si alguien hubiera guardado la clave `content` en la configuración viva con el esquema de M3a, dejaría de validar (faltan los campos nuevos): hay que volver a publicarla desde el valor por defecto.

7. **Desde M3b-2 (sondas):** la migración `20261107063639_galaxy_probes` crea `galaxy.probe_tests`: un test por cuenta, que no se puede cambiar. Llegan además:
   - ocho sondas, cada una con su peculiaridad (`SIM_VERSION` 1.2.0);
   - la clave `probes` de la configuración viva, que se ajusta sin desplegar. Trae «3 incursiones» para las otras dos iniciales, la condición de cada una de las cinco restantes y `minRunSeconds` (60): las partidas más cortas no cuentan, para que abandonar al instante no desbloquee nada. Las tres iniciales del test no son un ajuste: las preguntas y los perfiles están escritos para ellas.

   Comprueba con una cuenta de prueba nueva:
   - al crear la cuenta se abre el test de la sonda: cinco preguntas, desempate si hace falta, confirmar y el revelado. «Saltar el test» también da una sonda tras confirmarlo;
   - el Hangar enseña la sonda del test elegida, y las otras siete bloqueadas con lo que las gana y su barra;
   - la incursión sale con la sonda elegida y su peculiaridad funciona (Lumen atrae los fragmentos cada minuto);
   - sin violaciones de CSP.

   Las cuentas de PRE de antes de M3b-2 no tienen test: al entrar en el Hangar van primero al test, y hasta hacerlo no pueden lanzar incursiones (409 `probe_test_required`). Sus partidas ya terminadas cuentan para los desbloqueos.

   Si alguien hubiera guardado la clave `content` en la configuración viva con el esquema de M3b-1, dejaría de validar porque falta `quirk` en las sondas. Hay que volver a publicarla desde el valor por defecto.

8. **Desde M3b-3 (sectores):** la migración `20261107102627_galaxy_sectors` añade `galaxy.hangars.sector`, el sector elegido (por defecto, `outer-nebula`). Llegan además:
   - cuatro sectores nuevos: Anillos de Escarcha, Arrecife Hueco, Forja Rota y la Fisura de la Señal (temporada 1). Traen 19 especies, 5 Núcleos y el Núcleo profundo cada 4 capas en los sectores normales (`SIM_VERSION` 1.3.0);
   - la clave `sectors` de la configuración viva, que se ajusta sin desplegar. Trae qué abre cada sector (por defecto, vencer al Núcleo del anterior una vez) y `season`, el sector de temporada abierto ahora (`signal-rift`; `null` lo cierra).

   Comprueba con una cuenta de prueba:
   - el Hangar enseña los 5 sectores: la Nebulosa elegida, la Escarcha, el Arrecife y la Forja cerrados con «Derrota a…», y la Fisura abierta con su insignia «Temporada»;
   - una incursión en la Fisura dibuja su bioma violeta, su fauna y sus avisos (marcas de salto, minas, líneas);
   - sin violaciones de CSP.

   Si se cierra la temporada (`season: null`), quien la tuviera elegida vuelve a la Nebulosa, y empezar en la Fisura da 409 `sector_locked`.

   Si alguien hubiera guardado la clave `content` con el esquema de M3b-2, sigue validando: los campos nuevos de los sectores tienen valor por defecto. Pero no traería los sectores nuevos; hay que volver a publicarla desde el valor por defecto.

9. **Desde M4a (la estación):** la migración `20261107134328_galaxy_station` crea `galaxy.station_rooms`, `galaxy.refinery` y `galaxy.antenna`, y deja apuntar `material` y `components` en el libro de movimientos. Llegan además:
   - el Hogar de la portada abre la estación: diez salas en dos cubiertas, pintadas en Aseprite (los fuentes editables están en `art/station`);
   - las incursiones pagan material en bruto: 6 por capa, 10 por Núcleo y 2 por cada 100 bajas, con un tope de 500 por partida (la clave `runs.material` y `caps.runMaterial` de la configuración viva);
   - la Refinería convierte material en componentes con el tiempo (nivel 1: 20 por hora y 100 en cola) y la Antena, rota al empezar, capta señales hasta llenarse en 8 h. Ambas se reparan y mejoran con componentes y monedas. Sus ritmos y costes son la clave `station` de la configuración viva, que se ajusta sin desplegar.

   Comprueba con una cuenta de prueba nueva:
   - el Hogar lleva a `/galaxy/estacion`. Funcionan el Escáner, el Planetario, el Hangar, el Colisionador y la Refinería; la Antena está rota y las otras cuatro dicen «En reparación»;
   - con `grant <usuario> material 60 --reason "probar la estación"`, la Refinería carga 60 y la barra «En cola» lo enseña;
   - con `grant <usuario> components 30 --reason "probar la estación"`, la Antena se repara y dice «Una señal cada 8 h»;
   - una incursión terminada enseña el material en los resultados;
   - sin violaciones de CSP.

   La Refinería y la Antena avanzan solas en el tiempo del servidor (se calculan al pedir la vista), así que no hay nada que programar.

10. **Desde M4b-1 (niveles de sonda y variantes):** la migración `20261107151557_galaxy_probe_levels` crea `galaxy.probe_levels`, con el nivel y el arma inicial elegida de cada sonda de cada cuenta, y `galaxy.runs.upgrades`, con la foto de bonos y variante con la que sale cada incursión. Llegan además:
   - cada sonda sube del nivel 1 al 10 en el Hangar con componentes y monedas (20 y 300 para el nivel 2, … 400 y 8000 para el 10). Cada nivel da +3 % de vida y +2 % de daño, con rendimiento decreciente y topes;
   - en los niveles 4 y 8 se abren dos variantes de su arma inicial (doble, amplia, en cadena, rápida o con elemento), con su escena pintada en Aseprite en el Hangar y su icono en la incursión (`SIM_VERSION` 1.4.0);
   - la clave `probes.levels` de la configuración viva (`perLevel` y `costs`), que se ajusta sin desplegar.

   Comprueba con una cuenta de prueba nueva:
   - el Hangar enseña «Nivel 1 de 10», «Subir a nivel 2» con su coste y los componentes en el saldo;
   - con `grant <usuario> components 115 --reason "probar niveles"` y `grant <usuario> coins 1900 --reason "probar niveles"` sube al 4, y «Arma inicial» deja elegir la variante del nivel 4 (la del 8 dice «Se abre en el nivel 8»);
   - la incursión sale con esa arma;
   - sin violaciones de CSP.

   Las cuentas de antes no tienen filas: salen en el nivel 1 con su arma base.

   Si alguien hubiera guardado la clave `content` con el esquema de M4a, sigue validando (`variant` es opcional), pero no traería las 16 variantes: los niveles 4 y 8 no abrirían nada y no saldría ningún aviso. Mira si `galaxy.game_config_active` tiene una versión de `content` y, si la tiene, vuelve a publicarla desde el valor por defecto.

11. **Desde M4b-2 (el laboratorio):** la migración `20261107165822_galaxy_lab` crea `galaxy.lab_nodes`, con el nivel de cada nodo comprado por cada cuenta. Llegan además:
   - el Laboratorio de la estación empieza roto y se repara con 50 componentes y 500 monedas (`station.lab`). Arreglado, abre `/galaxy/laboratorio`;
   - el árbol, que es la clave viva `lab` y se ajusta sin desplegar. Tiene cuatro ramas de cuatro nodos de hasta 5 niveles, pagados con polvo y componentes (de 40 de polvo y 15 componentes en adelante, ×1,6 por nivel):
     - **Sonda:** vida, velocidad, daño y recarga;
     - **Reliquias:** potencia elemental, suerte, polvo al desintegrar y fusión más barata;
     - **Estación:** ritmo y cola de la refinería, ritmo de la antena y material de las incursiones;
     - **Extracción:** recogida, monedas y polvo de las incursiones, y experiencia;
   - cada incursión guarda los bonos del laboratorio con los del nivel de la sonda y el empuje a lo cobrado, que se aplica antes de los topes.

   Comprueba con una cuenta de prueba nueva:
   - la estación enseña el Laboratorio roto. Con `grant <usuario> components 65`, `grant <usuario> coins 500` y `grant <usuario> dust 40` (cada uno con `--reason "probar el laboratorio"`), «Reparar» lo arregla y su sala lleva a `/galaxy/laboratorio`;
   - el laboratorio enseña las cuatro ramas con sus iconos. «Mejorar a nivel 1» en Blindaje reforzado lo compra y abre Propulsores;
   - una incursión sale con +2 % de vida;
   - sin violaciones de CSP.

   Si alguien hubiera guardado la clave `station` con el esquema de M4a, sigue validando (`lab` tiene valor por defecto). Pero si se guardó con `lab` ya dentro y luego se publica una versión de M4a, el Laboratorio se quedaría sin su reparación. Revisa `galaxy.game_config_active` para `station` y `lab`, y vuelve a publicarlas desde el valor por defecto si hiciera falta.

12. **Desde M4c-1 (niveles y ranuras de las reliquias):** la migración `20261107183527_galaxy_relic_levels` añade `galaxy.galaxies.level_dust`, el polvo invertido en los niveles de cada galaxia. Llegan además:
   - la clave viva `relics`, que se ajusta sin desplegar:
     - `levels`: lo que cuesta cada nivel, del 2 al 10 (20, 35, 55, 80, 110, 150, 200, 260 y 330 de polvo);
     - `refund`: la parte que devuelve al desintegrarla o fusionarla (0,5);
     - `slots`: lo que abre las ranuras 3 a 6 (5 incursiones y 100 de polvo, 3 Núcleos y 300, capa 4 y 600, 10 extracciones y 1000);
   - el detalle de cada galaxia enseña su nivel y «Subir a nivel N» con su coste, y el Hangar enseña la siguiente ranura con su hito y su barra;
   - desde la tercera reliquia de la misma familia, cada una rinde la mitad que la anterior (`SIM_VERSION` 1.5.0).

   Comprueba con una cuenta de prueba nueva:
   - con `grant <usuario> dust 55 --reason "probar las reliquias"`, una galaxia de su colección sube a nivel 3 desde su detalle, que dice «Al desintegrarla o fusionarla devuelve 27 de polvo de sus niveles». Al desintegrarla cobra ese polvo además del suyo;
   - el Hangar enseña «Ranura 3» con «Juega 5 incursiones» y su barra, sin botón;
   - sin violaciones de CSP.

   Abrir la ranura necesita cinco incursiones de un minuto o más: se prueba en integración y en el e2e.

13. **Desde M4c-2 (el planetario):** la migración `20261107222320_galaxy_planetarium` crea dos tablas:
   - `galaxy.exhibits`: la galaxia de cada pedestal de cada cuenta;
   - `galaxy.planetarium_visits`: una fila por visitante, dueño y día UTC, nunca la propia.

   Llegan además:
   - la clave viva `planetarium`, que se ajusta sin desplegar:
     - `slots`: los pedestales, 6 como mucho, los que tiene la cúpula;
     - `points`: el prestigio de cada rareza, de común a legendaria (1, 2, 4, 7 y 12), y 1 más si el acabado no es normal;
     - `xpPerPoint`: la experiencia por punto (0,001);
     - `cap`: el tope del bonus, 0,05 como mucho;
     - `featured`: cuántos destacados se ven (8);
   - la sala Planetario de la estación lleva ahora a `/galaxy/planetario`, y una visita a `/galaxy/planetario/<nombre>`;
   - una galaxia expuesta no se desintegra ni se fusiona (`409 galaxy_exhibited`);
   - cada incursión guarda el bonus de experiencia de lo expuesto al empezar.

   Comprueba con dos cuentas de prueba nuevas:
   - la primera escanea con su señal de bienvenida y expone dos galaxias desde los pedestales. Ve su prestigio y «+N % de experiencia en las incursiones». En su colección las dos llevan «Expuesta» y su Desintegrar está desactivado;
   - la segunda la visita por su nombre desde «Visitar un planetario». Ve las dos cartas, sin botones, y «1 visita». Al volver a entrar sigue en 1;
   - un nombre que no existe dice «No hay ningún planetario con ese nombre»;
   - sin violaciones de CSP.

14. **Desde M5a (perfiles, nivel de cuenta y clasificación):** las migraciones `20261107233125_galaxy_progress` y `20261108001508_galaxy_progress_min_run` crean:
   - `galaxy.account_xp`, la experiencia de cada cuenta, rellenada con las incursiones ya terminadas y no sospechosas con la fórmula por defecto: 10 por minuto entero, 15 por capa, 40 por Núcleo y 30 por extraer. Una incursión cuenta desde un minuto, y nunca da más de 30 por minuto jugado;
   - la función `galaxy.run_xp`, con esa fórmula;
   - el índice `runs_season`.

   Llegan además:
   - la clave viva `account`: la experiencia por incursión (`xp`, con su tope por minuto `capPerMinute`), el mínimo para contar (`minRunSeconds`, 60) y los umbrales de nivel del 2 al 30 (`levels`);
   - la clave viva `season`:
     - `id`, `name`, `startsAt` y `endsAt`; la temporada 1 va del 1 de noviembre al 13 de diciembre de 2026;
     - `points`: 10 por capa, 50 por Núcleo y 25 por extraer;
     - `tiers`: los tramos Bronce, Plata, Oro, Platino y Estelar, desde 500, 2000, 6000, 15 000 y 30 000;
     - `top`: las filas de la clasificación, 100;
     - `capPerMinute`: los puntos que una incursión puede dar como mucho por minuto jugado, 20. Empezar y morir, o una incursión corta inventada, no puntúan más que una de verdad;

     Cambiar los puntos o las fechas recalcula la clasificación sin migrar nada, porque se lee de las incursiones;
   - el inicio enseña la temporada en la columna derecha, el mosaico «Ranking» lleva a `/galaxy/clasificacion` y el avatar a tu perfil con tu nivel;
   - `/galaxy/perfil/<nombre>` y `/galaxy/perfil/<nombre>/coleccion` son públicos para cualquiera con sesión;
   - cada incursión no sospechosa da experiencia y puntos, y los resultados lo dicen.

   Comprueba con dos cuentas de prueba nuevas:
   - el inicio enseña la temporada con los días que quedan y «Ver clasificación completa». El avatar dice «Nivel 1» y lleva al perfil;
   - una incursión de un minuto (morir en la capa 1) da «+25 de experiencia» y «+10 puntos de temporada». Después, la cuenta sale en la clasificación con su fila marcada. Una de menos de un minuto no da nada;
   - la segunda cuenta abre `/galaxy/perfil/<nombre>` de la primera y ve su nivel, su temporada, «Ver su colección» y «Visitar su planetario»;
   - sin violaciones de CSP.

   Si PRE ya tiene cuentas con incursiones, el relleno les da su nivel al desplegar. Compara `select count(*) from galaxy.account_xp` con las cuentas que tienen incursiones terminadas y no sospechosas.

15. **Desde M5b-1 (los clanes):** la migración `20261108004913_galaxy_clans` crea tres tablas:
   - `galaxy.clans`: el nombre es único sin distinguir mayúsculas y la etiqueta, única y en mayúsculas;
   - `galaxy.clan_members`: una cuenta está en un clan como mucho, y un clan tiene un solo líder;
   - `galaxy.clan_requests`.

   Llegan además:
   - la clave viva `clans`: `maxMembers` (30), `createCost.coins` (2000) y `minLevel` para crear (5);
   - el mosaico «Clan» del inicio lleva a `/galaxy/clanes`, y cada clan tiene su página en `/galaxy/clanes/<etiqueta>`;
   - la clasificación estrena la pestaña Clanes: los puntos de temporada de sus miembros actuales;
   - el perfil enseña el clan.

   Comprueba con dos cuentas de prueba nuevas:
   - la primera, con nivel 5 o más y 2000 monedas (`grant <usuario> coins 2000 --reason "probar los clanes"`; el nivel se gana jugando o, en una cuenta de prueba, con experiencia en `galaxy.account_xp`), crea un clan cerrado desde «Crear clan». El coste se descuenta y la página del clan la tiene de líder;
   - la segunda pide entrar («Solicitud enviada»). La primera la acepta desde «Solicitudes» y la asciende a oficial;
   - la segunda sale confirmándolo;
   - la pestaña Clanes de la clasificación lista los clanes con puntos;
   - sin violaciones de CSP.

16. **Desde M5b-2 (los chats):** la migración `20261108015244_galaxy_chat` crea tres tablas:
   - `galaxy.chat_messages`, con el canal `global` o `clan:<id>`. Los mensajes se ocultan, nunca se borran: `hidden_reason` dice si fue un moderador o las denuncias;
   - `galaxy.chat_reports`, una denuncia por cuenta y mensaje;
   - `galaxy.chat_mutes`, un silencio por cuenta, con su fin, su motivo y quién lo puso.

   Llegan además:
   - la clave viva `chat`:
     - `minLevel`, el nivel para escribir (5);
     - `perMinute`, los mensajes por minuto (6);
     - `maxLength`, los caracteres por mensaje (280);
     - `history`, los mensajes que trae cada canal (50);
     - `hideAfter`, las denuncias de cuentas distintas que ocultan un mensaje (3);
     - `words`, el filtro, que tapa esas palabras enteras con asteriscos sin distinguir tildes ni mayúsculas. Empieza vacío y admite 500 palabras;
   - el botón «Comunidad» de la barra de arriba abre el chat, y «Chat del clan» en la página de tu clan lo abre en su canal;
   - el socket `wss://pre.elclub.party/galaxy/api/chat/ws` solo empuja los mensajes. Se escribe y se lee por HTTP, y el socket se cierra sin sesión (4401) o desde otro origen (4403);
   - los moderadores (rol `moderator`, `admin` o `superadmin`, entrando con TOTP) ven «Ocultar» y «Silenciar 1 hora» en cada mensaje.

   **El WebSocket por el túnel:** `cloudflared` reenvía la cabecera `Upgrade` al portero (`galaxy-proxy:8080`, que también la pasa al color) sin configurar nada, y la CSP `connect-src 'self'` ya cubre el `wss:` del mismo origen. Si el chat se queda en «Reconectando», mira en el panel de Cloudflare (Network) que WebSockets esté activado para `elclub.party`.

   Comprueba con dos cuentas de prueba nuevas, de nivel 5 (experiencia en `galaxy.account_xp`):
   - las dos abren «Comunidad»; la primera escribe y la segunda lo ve llegar sin recargar (eso prueba el socket a través del túnel);
   - la segunda denuncia el mensaje y queda «Denunciado»;
   - una tercera cuenta, de nivel 1, ve el campo desactivado con «Necesitas nivel 5 para escribir»;
   - sin violaciones de CSP, tampoco del socket.

17. **Desde M5c-1 (el mercado):** la migración `20261108025826_galaxy_market` crea:
   - `galaxy.market_listings`: una galaxia en venta, en depósito mientras está activa, y una sola venta activa por galaxia. Los anuncios no se borran: quedan vendidos, retirados o caducados;
   - el trigger `market_min_price`: ningún precio baja del mínimo de su rareza. Lo lee de la clave viva `market` o, si no se ha publicado, de los valores del GDD;
   - `galaxy.trade_alerts`: los avisos para el admin, que enseñará el panel de M6.
   - y la migración `20261108033607_galaxy_account_ips` crea `galaxy.account_ips`: las IPs desde las que entra cada cuenta, que no se borran al salir. Se rellena con las sesiones vivas, y los avisos de IP compartida la leen.

   Llegan además:
   - la clave viva `market`:
     - `minPrice`, el mínimo por rareza: Común 50, Poco común 120, Rara 400, Épica 1500 y Legendaria 6000;
     - `maxPrice`, el precio máximo (10 000 000);
     - `commission`, la comisión (0,07): se queda en el mercado, como sumidero, y es al menos 1 moneda;
     - `days`, los días que dura un anuncio (7);
     - `perDay`, los anuncios y compras por día de Madrid (10 y 10);
     - `minLevel` (10) y `minAccountDays` (3), lo que hace falta para comerciar;
     - `alertMultiple` (20) y `sharedIpDays` (30), cuándo avisar: un precio de 20 veces el mínimo o más, o una IP que comprador y vendedor compartieron en los últimos 30 días. La venta sigue igualmente;
   - el botón «Mercado» de la barra de arriba lleva a `/galaxy/mercado`, con las pestañas Comprar, Vender y Mis anuncios;
   - «Vender» en el detalle de una galaxia lleva a venderla;
   - una galaxia en venta no se equipa, expone, fusiona, desintegra ni mejora.

   Comprueba con dos cuentas de prueba nuevas:
   - **Sin requisitos:** una cuenta nueva (nivel 1) abre «Mercado» y ve el aviso «Necesitas nivel 10 y 3 días de cuenta para comerciar»; los botones de comprar están desactivados.
   - **Con requisitos:** para vender y comprar hacen falta cuentas de nivel 10 y 3 días. El nivel se gana jugando o, en una cuenta de prueba, con experiencia en `galaxy.account_xp`; los días, con `created_at` en `galaxy.accounts`. Monedas: `grant <usuario> coins 2000 --reason "probar el mercado"`.
     - La primera vende una galaxia desde el detalle de su colección.
     - La segunda la compra desde Comprar.
     - La primera ve la venta en Mis anuncios, con lo cobrado.
   - **Sin violaciones de CSP.**

18. **Desde M5c-2 (el trueque):** la migración `20261108035643_galaxy_trades` crea `galaxy.trades`, los trueques de galaxia por galaxia entre dos cuentas:
   - lo que ofrece cada parte queda en depósito: una galaxia ofrecida no se equipa, expone, vende, fusiona, desintegra ni mejora;
   - lo que solo se pide no queda bloqueado;
   - cada cambio crea una versión nueva, y el intercambio ocurre cuando las dos partes confirman la misma.

   Además añade `trade_id` a `galaxy.trade_alerts`.

   La migración `20261108042617_galaxy_trades_pair` permite un solo trueque abierto por pareja de cuentas. Si ya hubiera parejas con varios abiertos, se queda el más reciente y los demás se cancelan.

   Llegan además:
   - en la clave viva `market`:
     - `perDay.trades`: los trueques propuestos al día (10);
     - `tradeDays`: los días que sigue abierto un trueque (3);
     - `openTrades`: los abiertos por cuenta (5), contados aparte los propuestos y los recibidos;
     - `tradeAlertTierGap`: la diferencia de rareza que avisa al admin (3; por ejemplo, Común por Legendaria);
   - «Proponer trueque» en el perfil de otro jugador, y la pestaña «Trueques» del mercado (`/galaxy/mercado?pestana=trueques`);
   - para el trueque hacen falta los mismos requisitos que para el mercado: nivel 10 y 3 días de cuenta.

   Comprueba:
   - una cuenta nueva (nivel 1) ve la pestaña Trueques con el aviso de los requisitos;
   - con dos cuentas de nivel 10 y 3 días (ver el paso 17), la primera propone desde el perfil de la segunda;
   - la segunda ve «… ha confirmado. Te toca» y confirma;
   - las dos ven «Recibiste …» en los cerrados, y cada galaxia aparece en la colección de su nueva dueña;
   - sin violaciones de CSP.

19. **Desde M6a (el panel de admin: jugadores y auditoría):** la migración `20261108045518_galaxy_leaderboard_excluded` añade `galaxy.accounts.leaderboard_excluded`. La clasificación, también la pestaña Clanes, deja fuera esas cuentas.

   Llegan además:
   - el panel `/galaxy/admin`, solo para admins y superadmins que entraron con TOTP; se abre con el escudo de la barra de arriba;
   - **Jugadores:**
     - buscar por nombre, IP o etiqueta de clan;
     - la ficha con estado, monedas, acciones y el historial (galaxias, movimientos, tiradas, partidas, comercio, chat, sesiones e IPs);
   - **Acciones** (cada una pide un motivo y queda en `galaxy.admin_audit_log`):
     - dar o quitar moneda (como asientos compensatorios);
     - conceder o retirar galaxias;
     - experiencia y nombre;
     - código de recuperación, que se enseña una vez;
     - cerrar sesiones;
     - banear o levantar el baneo: banear cierra las sesiones y cancela sus anuncios y trueques;
     - sacar o volver a meter en la clasificación;
   - **Lo destructivo** (quitar moneda, retirar galaxia, experiencia, nombre, código y baneo) pide además la contraseña del admin. Diez contraseñas equivocadas en diez minutos lo bloquean un rato;
   - **Auditoría:** filtros, el antes y el después de cada cambio, y exportar a CSV.

   Comprueba, cuando exista tu cuenta `rayelus` (la creas tú por SSH, como dice «Operación»):
   - entras con tu código TOTP y el escudo lleva a `/galaxy/admin/jugadores`;
   - buscas una cuenta de prueba `e2e_pre_…`, le das 100 monedas con un motivo y ves «Hecho. Queda en la auditoría»;
   - en Auditoría aparece `player.wallet` con tu nombre;
   - una cuenta sin rol que abra `/galaxy/admin` vuelve al inicio;
   - sin violaciones de CSP.

20. **Desde M6b (configuración viva):** sin migraciones. La clave `features` gana tres interruptores, `market`, `trades` y `chat`, encendidos por defecto: sin publicar nada, todo sigue igual.

   Llegan además:
   - **`/galaxy/admin/configuracion`:**
     - los interruptores (Registro, Mantenimiento, Gachapón, Incursiones, Mercado, Trueque y Chat), cada uno con su estado en palabras;
     - cada clave con su versión y quién la cambió por última vez;
   - **Apagar el mercado, el trueque o el chat** cierra lo nuevo al momento (como mucho, en los 10 s de la caché de configuración):
     - anunciar y comprar, proponer y confirmar trueques, y escribir en el chat responden 503;
     - cancelar anuncios y trueques, leer y reportar siguen abiertos;
   - **El editor de cada clave:**
     - un borrador en JSON con sus problemas por ruta, en español;
     - lo que cambia respecto a lo publicado;
     - el historial, con «Cargar la versión N en el editor»;
   - **Publicar** pide motivo y la contraseña del admin (la misma regla de bloqueo que M6a) y cada versión queda en la auditoría como `config.published`;
   - **en `gacha`, el simulador:** tira el borrador en el navegador sin publicarlo, 1000, 10.000 o 100.000 veces, y lo compara con lo esperado.

   Comprueba, cuando exista tu cuenta `rayelus`:
   - Configuración lista las claves y los siete interruptores encendidos, salvo Mantenimiento;
   - apagas Mercado con un motivo y tu contraseña, y una cuenta `e2e_pre_…` que intente anunciar ve que el mercado está cerrado; lo vuelves a encender;
   - en `chat`, un `maxLength` de 5 enseña el problema en `maxLength` y no deja publicar;
   - en `gacha`, «Tirar 100.000 veces» da una legendaria cada unas 10 tiradas;
   - sin violaciones de CSP.

21. **Desde M6c-1 (moderación de chats y clanes):** una migración, `*_galaxy_chat_report_reviews`. Guarda la última revisión de cada mensaje denunciado: solo las denuncias posteriores a ella vuelven a la cola y cuentan para ocultarlo.

   Llegan además:
   - **El rol moderador entra al panel** (con su TOTP), pero solo a **Moderación**. Jugadores, Auditoría, Configuración y Clanes siguen siendo de admins;
   - **`/galaxy/admin/moderacion`:**
     - **Denuncias:** la cola, con lo denunciado más recientemente primero y de 50 en 50, cuántos mensajes esperan, y en cada uno el mensaje, quién y dónde, cuántas denuncias y lo que dijeron. Se resuelve ocultando o dejándolo visible (si las denuncias lo habían ocultado, vuelve);
     - **Chat en vivo:** el global y el de cada clan con mensajes en los últimos 30 días, ocultos incluidos, actualizado cada 5 s y con pausa. Cada mensaje se oculta o se restaura;
     - **Silencios:** los que siguen en curso, silenciar por nombre con su duración y levantarlos;
     - **Clanes** (solo admins): buscar, ver sus miembros, renombrar (nombre y etiqueta), borrar la descripción, expulsar, hacer líder y disolver, esto último con la contraseña del admin;
   - **Todo pide motivo y queda en la auditoría:** `chat.hide`, `chat.restore`, `chat.review`, `chat.mute`, `chat.unmute`, `clan.edit`, `clan.kick`, `clan.leader` y `clan.dissolve`. Ocultar y silenciar desde el propio chat del juego también se auditan;
   - **Nadie silencia ni expulsa a quien no puede tocar:** ni a un superadmin, ni a otro miembro del equipo si no es superadmin. Además, nadie se silencia a sí mismo (expulsarse de un clan desde el panel sí se puede).

   Comprueba, cuando exista tu cuenta `rayelus`:
   - crea un moderador por SSH, `docker exec -it "$(/opt/elclub/pre/bin/galaxy-activo)" node dist/cli.js create-admin <nombre> --role moderator`, y entra con su TOTP: el escudo lleva a Moderación y no ve Jugadores;
   - una cuenta `e2e_pre_…` de nivel 5 escribe en Comunidad y otra la denuncia: el mensaje aparece en Denuncias y «Dejar visible» lo saca de la cola;
   - en Chat en vivo, ocultas un mensaje y la otra cuenta deja de verlo; lo restauras;
   - silencias a la cuenta 10 minutos, no puede escribir, y levantas el silencio;
   - con `rayelus`, en Clanes, buscas un clan de prueba y lo renombras; aparece `clan.edit` en Auditoría;
   - sin violaciones de CSP.

22. **Desde M6c-2 (moderación del comercio):** una migración, `*_galaxy_market_moderation`:
   - `deal_reversals`: una reversión como mucho por venta o por trueque. La venta sigue «vendida» y el trueque «cerrado», porque la historia no se reescribe;
   - `trade_alerts` gana la revisión de cada alerta: cuándo, quién y por qué.

   Llegan además, solo para admins, dos apartados de Moderación:
   - **Comercio:**
     - el historial de anuncios o de trueques, filtrado por cuenta y estado (los filtros van en la dirección);
     - **«Retirar»** un anuncio activo y **«Anular»** un trueque abierto, con motivo;
     - **«Revertir»** una venta o un trueque cerrado. Antes enseña a dónde vuelve cada galaxia, o por qué no puede: la revendieron o la cambiaron, se fusionó o ya no existe. En ese caso el botón queda apagado y la corrección se hace a mano desde la ficha de cada jugador. Revertir pide la contraseña;
     - **revertir una venta** devuelve la galaxia (soltándola de donde la tuviera el comprador), todo el precio al comprador y lo cobrado por el vendedor hasta donde le lleguen las monedas. Lo que falte queda apuntado; ningún saldo baja de 0;
   - **Alertas:** las de comercio sospechoso (IP compartida, venta o trueque desequilibrados), pendientes y revisadas. Cada una enlaza a su trato en Comercio y se marca revisada con un motivo;
   - **todo queda en la auditoría:** `market.cancel`, `trade.cancel`, `market.revert`, `trade.revert` y `alert.review`; los movimientos de monedas, con el motivo `market_revert`.

   Comprueba con `rayelus`:
   - dos cuentas `e2e_pre_…` con nivel de comercio hacen un trueque; en Comercio, «Revertir» dice a dónde vuelve cada galaxia y, con tu contraseña, el trueque sale como «Revertido» y cada galaxia vuelve a su dueño;
   - una de ellas anuncia una galaxia y tú la retiras desde Comercio;
   - en Alertas, si aparece alguna, la marcas revisada con un motivo;
   - sin violaciones de CSP.

23. **Desde M6d-1 (comunicación):** una migración, `*_galaxy_mailbox`:
   - `mailbox_messages`: título, texto, regalos, audiencia y caducidad. Se retiran, nunca se editan ni se borran;
   - `mailbox_receipts`: leído y recogido, uno por mensaje y cuenta;
   - `title_notices`: los avisos de la pantalla de título, con su tono y sus fechas.

   Llegan además:
   - **El buzón** de la barra de arriba deja de estar «En desarrollo»:
     - su nombre dice cuántos hay sin leer y una insignia Solar los cuenta;
     - abre una bandeja con los mensajes y la carta abierta;
     - un regalo se recoge una vez y suma al monedero (asientos `mail_gift`);
   - **Los avisos** en curso salen sobre el logo de la pantalla de título, como mucho 3, y cada jugador los cierra en su navegador;
   - **`/galaxy/admin/comunicacion`** (solo admins):
     - enviar un mensaje a todas las cuentas, a una lista de nombres o a un segmento por nivel y fecha de alta, viendo a cuántas cuentas llega antes de enviarlo;
     - **los regalos** (monedas, polvo y señales) piden tu contraseña;
     - un mensaje solo llega a las cuentas que ya existían al enviarse;
     - la lista de enviados dice a cuántas llega, cuántas lo leyeron y cuántas recogieron, y se retira con motivo;
     - los avisos se publican con sus fechas y se terminan antes con motivo;
     - todo queda en la auditoría: `mail.send`, `mail.withdraw`, `notice.create` y `notice.end`.

   Comprueba con `rayelus`:
   - envías a una cuenta `e2e_pre_…` (por su nombre) un mensaje con 100 monedas; en esa cuenta el buzón dice «1 sin leer», la carta se abre y «Recoger» suma las 100 monedas;
   - publicas un aviso de prueba de una hora, lo ves en la pantalla de título de esa cuenta y lo terminas;
   - sin violaciones de CSP.

24. **Desde M6d-2 (estadísticas):** una migración, `*_galaxy_stats_indexes`, con índices por fecha para que las estadísticas no recorran las tablas enteras. Llega **`/galaxy/admin/estadisticas`** (solo admins). Solo lee, así que no deja nada en la auditoría. Las cifras son las de las últimas 24 horas (por horas) o de 7 o 30 días (por días UTC), y se leen otra vez cada 30 segundos:
   - **arriba:** conectados ahora (cuentas con una sesión vista en los últimos 10 minutos; debajo, las conexiones abiertas al chat), cuentas nuevas y activas, partidas, tiradas, monedas en ventas y lo pendiente de revisar (alertas y denuncias);
   - **partidas:** en barras por tramo, cada una con su número, y cómo terminaron (las que no terminaron, «en curso» mientras aún pueden acabar y «sin terminar» después);
   - **monedas:** lo que entra y sale de cada moneda, con su desglose por motivo del libro de movimientos;
   - **rarezas:** las de las tiradas, reales frente a las esperadas por la configuración del gachapón (la suerte de bienvenida de las cuentas nuevas sube las legendarias por encima de lo esperado, y la tabla lo dice);
   - **mercado y trueques:** anuncios, ventas, monedas movidas, comisión y trueques;
   - **«Exportar CSV»** en cada sección, con el periodo elegido.

   Comprueba con `rayelus`:
   - Estadísticas dice «Conectados ahora» 1 o más (tu propia sesión);
   - las partidas tienen 24 barras y, con «Últimos 7 días», 7;
   - «Exportar CSV» descarga `estadisticas-runs-7d-<fecha>.csv`;
   - sin violaciones de CSP.

25. **Desde M6d-3 (reproductor de partidas):** dos migraciones. `*_galaxy_run_marks` deja que una partida terminada cambie solo `suspicious` y `flags`; el resto sigue sin poder reescribirse. `*_galaxy_run_claims` guarda, al terminar, lo que envió la partida (ticks, capa, bajas, jefes y nivel) junto a lo que se quedó el servidor tras recortarlo al tiempo real. Llega **`/galaxy/admin/partidas`** (solo admins):
   - **la lista:** todas las partidas, de la más nueva a la más vieja, por jugador (nombre exacto) y «Solo sospechosas». Cada una se abre con «Ver», también desde la pestaña «Partidas» de la ficha del jugador;
   - **la repetición:** la arena de la partida con su semilla, su contenido y sus entradas grabadas. Se reproduce de 1x a 8x y se mueve por la línea de tiempo. Espacio reproduce o pausa y las flechas mueven 5 segundos. Nunca empieza sola ni suena;
   - **«Comprobar»:** repite la partida aparte hasta el último tick que envió y compara con lo que envió al terminarla: huella del estado, ticks, bajas, capa y nivel. Una partida que no coincide se jugó con trampas o con otra versión de la simulación. La página avisa si la versión de la simulación es otra, si la versión del contenido ya no está y si es una partida de antes de M6d-3 que el servidor recortó (de esas no se guardó lo original y pueden no coincidir aunque se jugaran limpias);
   - **«Marcar como sospechosa»** o **«Quitar la marca»**, con motivo y en la auditoría (`run.mark`, `run.unmark`):
     - una partida marcada deja de contar para la temporada, los desbloqueos de sectores y sondas, y el perfil;
     - la experiencia y la paga que ya dio no cambian. Para corregirlas están la cartera y la experiencia de la ficha del jugador.

   Comprueba con `rayelus` y una cuenta de prueba que juegue unos segundos y abandone:
   - en Partidas, filtrando por esa cuenta, sale su partida «Abandonada»;
   - «Ver» la reproduce, y «Comprobar» dice «Coincide con lo guardado»;
   - marcarla con un motivo la deja «Sospechosa», y sale en la auditoría;
   - sin violaciones de CSP.

26. **Desde M6d-4 (ficha completa):** dos migraciones. `*_galaxy_admin_progress` crea dos tablas:
   - `probe_grants`: las sondas que un admin desbloquea a una cuenta;
   - `season_adjustments`: los puntos de temporada que un admin suma o quita, en filas que nunca se borran ni se editan.

   `*_galaxy_lab_nodes_delete` deja borrar un nodo del laboratorio que un admin devuelve a 0.

   La ficha del jugador estrena la pestaña **«Progreso»**. Cada cambio pide motivo y queda en la auditoría:
   - **suerte del gachapón**, por grupo: tiradas desde la última legendaria y desde la última destacada, y la suerte de bienvenida. Nunca pide contraseña;
   - **sondas:** su nivel y su arma inicial (solo las variantes que ese nivel abre), y «Desbloquear» o «Bloquear». Una sonda bloqueada que estaba elegida devuelve el hangar a la sonda del test;
   - **máquinas de la estación** (laboratorio, refinería y antena): su nivel. Antes se guarda lo que la refinería llevaba refinado a su ritmo de antes;
   - **laboratorio:** el nivel de cada nodo, y a 0 desaparece;
   - **temporada:** puntos que se suman en la clasificación General de la temporada abierta y solo en esa;
   - **«Conceder galaxia»** deja elegir también el tipo.

   **Pide tu contraseña** lo que quita algo: bajar un nivel, bloquear una sonda o quitar puntos.

   Comprueba con `rayelus` y una cuenta de prueba:
   - en su «Progreso», «Desbloquear» una sonda que no tenga: sale «Desbloqueada por un admin» y la cuenta la puede elegir en el hangar;
   - «Ajustar puntos de temporada» con 100: la cuenta sale en la clasificación General con esos puntos;
   - bajar un nivel pide tu contraseña;
   - sin violaciones de CSP.

27. **Desde M6d-5 (economía viva):** sin migraciones. Además llegan dos peticiones del dueño sobre la vista 3D.

   **Multiplicadores globales temporales.** La configuración tiene una clave nueva, **`boosts`**, que se edita en Configuración como las demás. Cada multiplicador lleva:
   - `id` y `name`;
   - `currency`: `coins`, `dust`, `material` o `signal`;
   - `factor`, de 1 a 5;
   - `startsAt` y `endsAt`, con una ventana de 14 días como mucho.

   Una partida que termina dentro de la ventana cobra multiplicado: monedas, polvo y material antes de los topes por partida, y la probabilidad de señal por Núcleo. El resultado de la partida dice qué multiplicador pagó. Varios sobre la misma moneda se multiplican, hasta 5. Los jugadores ven los que están en marcha en la pantalla de título y en el hangar.

   Ejemplo, «doble polvo el fin de semana»:
   ```json
   { "list": [{ "id": "polvo-finde", "name": "Doble polvo", "currency": "dust", "factor": 2, "startsAt": "2026-11-14T00:00:00.000Z", "endsAt": "2026-11-16T00:00:00.000Z" }] }
   ```

   **Simulador de la economía.** En Configuración, bajo `runs` y `boosts`, juega tres partidas con el bot en el sector y la duración elegidos. Después compara lo publicado con el borrador, por partida y en un día de juego. Es una estimación y no publica nada.

   **Inspector 3D.**
   - Si el equipo no puede generar la vista 3D pro, sale la vista 3D clásica (la de antes de M6d-1) con un aviso y el motivo. Sin WebGL2, la carta plana, también con el motivo.
   - Las cartas del planetario de otro jugador se abren en 3D al hacer clic en ellas.

   Comprueba con `rayelus`:
   - en `boosts`, un multiplicador de polvo que empiece ahora: sale en la pantalla de título;
   - el simulador de `runs` da su tabla;
   - una carta de un planetario visitado se abre en 3D;
   - sin violaciones de CSP.

28. **Desde M7a (misiones y logros):** una migración, `*_galaxy_missions`. Crea:
   - `mission_progress`, `achievement_progress` y `cosmetics`;
   - las columnas `accounts.title` y `accounts.frame`;
   - `season_adjustments.source`.

   Dos claves nuevas de configuración se editan en Configuración y ya traen sus valores por defecto:
   - **`missions`:** 3 diarias de un fondo de 7, 3 semanales de un fondo de 6, y 4 de temporada. Las del día y las de la semana son las mismas para todos.
   - **`achievements`:** 10 logros que dan señales, títulos, marcos y puntos de temporada.

   Cuentan las partidas que no son sospechosas (incursiones, minutos, bajas, Núcleos, extracciones y capa), las tiradas y las legendarias, las fusiones, las desintegraciones y los componentes recogidos.

   El jugador lo ve así:
   - un botón con trofeo en la barra de arriba, con el número de recompensas por recoger;
   - **`/galaxy/misiones`**, con las pestañas Diarias, Semanales, Temporada y Logros;
   - «Recoger» paga en el libro de movimientos y suma sus puntos a la clasificación General;
   - en Logros elige su título y su marco, que se ven en su perfil.

   Comprueba con una cuenta de prueba:
   - juega una incursión;
   - el logro «Primer despegue» se recoge y da el título «Cadete»;
   - con ese título elegido, sale en el perfil;
   - sin violaciones de CSP.

29. **Desde M7b (Catálogo ECN):** una migración, `*_galaxy_catalog` (`catalog_claims`), y una clave nueva de configuración, **`catalog`**, con los premios por porcentaje.
   - **El álbum:** 32 entradas (8 tipos, 11 paletas, 8 fenómenos y 5 acabados). Se descubre con las galaxias que tienes y con las que sacaste en el escáner, aunque ya no las tengas.
   - **Los premios por defecto:**
     - al 10 %, 300 de polvo;
     - al 25 %, 2 señales;
     - al 50 %, 5 señales y el título «Cartógrafo»;
     - al 75 %, 1.500 de polvo y el título «Archivista»;
     - al 100 %, 10 señales, el título «Guardián del cielo» y el marco Oro.
     
     Cada premio se recoge una vez.
   - **Dónde:** `/galaxy/catalogo`, desde «Catálogo ECN» en la colección.

   Comprueba con una cuenta de prueba que haga sus 10 tiradas de bienvenida:
   - el catálogo marca lo descubierto;
   - el premio del 10 % se recoge si llega al 10 %;
   - sin violaciones de CSP.

30. **Desde M7b-2 (Códice):** sin migraciones. La sala **Archivo** de la estación deja de estar «en reparación» y abre **`/galaxy/codice`**. El Códice son los registros del ECN, con el lore aprobado como provisional (`docs/LORE.md`), y se descifran jugando:
   - **Crónica:** se abre con el nivel de cuenta. El capítulo de la Temporada 1 se abre al purgar el Núcleo de la Fisura.
   - **Sectores:** al jugar en cada uno.
   - **Núcleos:** al purgarlos. El Eco Profundo, al llegar a la capa 4.
   - **Bestiario:** al aguantar en un sector hasta el minuto en que aparece cada especie. Cada entrada dice cómo combatirla.
   - **Fragmentos de transmisión:** tras 3, 10, 25, 50 y 100 Núcleos purgados.

   Lo que aún no se ha descifrado dice cómo se abre. Cuentan solo las partidas que no son sospechosas.

31. **Desde M7c (primeros pasos y Guía):** sin migraciones.
   - **Primeros pasos:** el inicio enseña cinco pasos que se tachan solos (`GET /galaxy/api/onboarding`): el test de la sonda, la primera incursión, las tiradas de bienvenida, la primera sala reparada y la primera reliquia equipada. Cada uno lleva a donde se hace. Se pueden ocultar y desaparecen al acabarlos.
   - **Guía:** **`/galaxy/guia`**, desde el pie del menú. Tiene seis capítulos cortos, cada uno con un ejemplo animado que queda quieto con movimiento reducido.
   - **PERKINS:** la primera subida de nivel explica cómo elegir una mejora, una sola vez.
   - **Menú:** Misiones de hoy (con su avance), Logros, Sondas y Códice llevan a su sitio. Solo Eventos y Ajustes siguen «En desarrollo».

   Comprueba con una cuenta nueva que el inicio enseñe 1 de 5 tras el test de la sonda, y que no haya violaciones de CSP.

32. **Desde M7d-1 y M7d-2 (ruta, tienda y cierre de temporada):** la migración `20261108203624_galaxy_season_route.sql`:
   - deja que la moneda de temporada viva en su propio saldo, `season:<id>`, para que cada temporada empiece de cero;
   - crea `galaxy.season_route_claims` (escalones recogidos) y `galaxy.season_purchases` (compras por artículo).

   Clave de configuración nueva, **`seasonRoute`**:
   - **Moneda:** «Esquirlas». Cada incursión que cuenta paga la mitad de sus puntos de temporada. Al cerrar la temporada, cada esquirla que sobra vale 2 de polvo.
   - **Ruta:** 20 escalones hasta los 30 000 puntos, con monedas, polvo, señales, esquirlas, tres títulos y el marco Nebulosa.
   - **Tienda:** señales, polvo, monedas, un título y el marco Abismo, cada uno con su límite.

   **Dónde:** **`/galaxy/temporada`**, desde «Ruta y tienda de temporada» en la columna de la temporada del inicio. El resultado de una incursión enseña la moneda ganada. La puntuación es la de la clasificación General.

   **Cierre de temporada (M7d-2):** la migración `20261108204602_galaxy_season_close.sql` crea `galaxy.season_archive` (el salón de la fama) y `galaxy.season_results` (puesto, puntos, tramo y premios de cada jugador).
   - **Cuándo:** la primera lectura tras `season.endsAt` archiva la temporada con la clasificación General final. Esa lectura es `/season` o `/hall-of-fame`.
   - **Premios:** cada tramo paga lo suyo (`seasonRoute.closing.tiers`, de Bronce a Estelar). Los 3 primeros reciben además el premio del podio: el título «Podio de temporada», el marco nuevo **Corona** y su trofeo. Se recogen una vez desde `/galaxy/temporada`, y se guardan al cerrar, así que cambiar la configuración después no los cambia.
   - **Trofeos:** la sala de la estación deja de estar «en reparación» y abre **`/galaxy/trofeos`**, con tus temporadas y el salón de la fama.
   - **Perfil:** enseña el historial de temporadas (`GET /galaxy/api/profiles/:usuario/seasons`).
   - **Clasificación:** tiene un enlace al salón de la fama.

   **Antes de abrir otra temporada** (cambiar `season.id`), deja que la anterior se archive: abre `/galaxy/temporada` una vez pasado su `endsAt`. M7d-3 lo hará solo desde el panel.

   Comprueba con una cuenta de prueba:
   - `GET /galaxy/api/season` y `GET /galaxy/api/hall-of-fame` responden 401 sin sesión y su vista con sesión;
   - `/temporada` y `/trofeos` (desde la sala Trofeos) cargan sin violaciones de CSP.

33. **Desde M7d-3 (anomalía de temporada):** sin migraciones. La simulación pasa a **SIM_VERSION 1.6.0**: un cliente con la web vieja en caché tiene que recargar.
   - **Anomalías:** el contenido trae cuatro en `content.anomalies`: Corrosión contagiosa, Enjambre, Estática férrea y Marea veloz. Multiplican la vida, el daño, la velocidad, la aparición y las élites de los enemigos, y los datos que sueltan. La primera hace además que un enemigo corroído que cae corroa a los que tiene cerca.
   - **La temporada elige una:** `season.anomaly`, por defecto `contagion`; `null` para ninguna. Mientras la temporada está abierta, cada incursión empieza con ella y la guarda en `upgrades.anomaly`, así que la repetición del panel la juega igual.
   - **Inicio y hangar:** la enseñan en un chip junto a los multiplicadores (`GET /galaxy/api/boosts` trae `anomaly`).
   - **Abrir otra temporada desde el panel:** al publicar `season` con otro `id`, la temporada que sustituye se archiva sola con su clasificación final, haya terminado o no.

   Comprueba con una cuenta de prueba que el inicio enseñe el chip de la anomalía y que una incursión arranque sin errores.

34. **Desde M7e-1 (eventos):** la migración `20261108210841_galaxy_events.sql`:
   - deja que las misiones usen también el periodo `e:<evento>`;
   - crea `galaxy.clan_event_progress` (lo que suma cada clan en sus metas).

   Clave nueva, **`events`**, vacía por defecto. Cada evento tiene nombre, descripción y fechas (hasta 31 días), y hasta 12 metas.
   - **Metas personales:** se cuentan como misiones.
   - **Metas de clan:** suman lo que hacen sus miembros mientras lo son, y cada miembro recoge el premio una vez.
   - **Premios:** pueden incluir `eventSignals`, las señales propias del evento (`signal:<id del evento>`).

   **Escáner de evento:** ya se publica. Se añade en `gacha.banners` con `kind: "event"`, su destacada, `currency: "signal:<id del evento>"` y las mismas fechas. El escáner lo paga con esas señales.

   **Dónde se ve:** el inicio enseña el evento en marcha y lleva a su pestaña en `/misiones`.

   Ejemplo para probarlo desde el panel (cambia las fechas):
   ```json
   { "list": [{ "id": "cometas", "name": "Lluvia de cometas", "description": "Escanea el cielo mientras pasan los cometas",
     "startsAt": "2026-11-10T00:00:00.000Z", "endsAt": "2026-11-17T00:00:00.000Z",
     "goals": [
       { "id": "scan", "name": "Haz 20 tiradas", "stat": "pulls", "target": 20, "reward": { "eventSignals": 5 } },
       { "id": "purge", "name": "Purga 3 Núcleos", "stat": "bossKills", "target": 3, "reward": { "coins": 1500, "eventSignals": 5 } },
       { "id": "clan-runs", "name": "Entre todo el clan, 50 incursiones", "stat": "runs", "target": 50, "scope": "clan", "reward": { "signal": 3 } } ] }] }
   ```

35. **Desde M7e-2 (prestigio «Corrimiento al rojo»):** la migración `20261108211407_galaxy_redshift.sql` crea `galaxy.redshift` (el rango de cada cuenta). Clave nueva, **`redshift`**:
   - **Requisitos:** nivel de cuenta 25 y niveles de Laboratorio comprados en total: 10, 15, 20, 25 y 30 para cada rango.
   - **Rangos:** como mucho 5.
   - **Bonus:** cada rango suma +3 % de experiencia y +2 % de suerte en cada incursión (dentro de los topes).
   - **Títulos:** uno por rango, «Corrimiento I» a «Corrimiento V».
   - **Qué reinicia:** los nodos del Laboratorio y su sala, que hay que reparar otra vez. Nunca la colección, ni las monedas, el polvo, las sondas o el resto de la estación.

   **Dónde:** al pie de **`/galaxy/laboratorio`**, a partir del nivel en que se abre. Pide confirmación diciendo qué vuelve a cero.

   Comprueba que `GET /galaxy/api/redshift` responde 401 sin sesión y su vista con sesión.

36. **Desde M8a (audio y Ajustes):** sin migraciones ni claves.
   - **Música adaptativa:** synthwave en La menor a 104 bpm, sintetizada con WebAudio y un planificador anticipado. Empieza con el primer clic o tecla y nunca suena en el panel de admin.
   - **Capas:** el pad siempre; el bajo, el arpegio y la batería entran según la intensidad. En la incursión la intensidad sube con la capa o la baliza, y es máxima con un jefe o con poca vida.
   - **Mezclador:** los efectos del escáner y del combate pasan por un solo mezclador con dos buses.
   - **Ajustes (`/galaxy/ajustes`):** el botón del pie del menú, que deja de estar «En desarrollo», lleva a la música, los efectos, silenciar todo, apuntar con el ratón, volver a oír a PERKINS y enseñar otra vez los primeros pasos. Se guarda en el navegador. El silencio de antes del escáner se respeta.

   Comprueba que suena tras el primer clic, que el volumen de la música la baja y que «Silenciar todo» lo calla todo.

37. **Desde M8b (retención):** la migración `20261108212600_galaxy_retention.sql` crea `galaxy.prune_retention()`, la única vía para borrar lo caducado. El servidor la ejecuta un minuto después de arrancar y luego cada hora; el log dice `retention pruned` cuando borra algo.
   - **Entradas grabadas:** las de partidas normales se van a los 30 días. Las de partidas sospechosas, las que purgaron un Núcleo y las que llegaron a la capa 3 se quedan siempre.
   - **Chat:** los mensajes se van a los 90 días, salvo los denunciados.
   - `run_inputs` sigue siendo de solo añadir para todo lo demás.

38. **Desde M8c (acabado exclusivo de temporada):** la migración `20261108213407_galaxy_season_finish.sql` admite el acabado nuevo **Fisura** (`rift`) en `galaxy.galaxies`.
   - **Cómo sale:** `season.finish` (por defecto `rift`) y `season.finishChance` (por defecto 2 %, como mucho 20 %). Mientras la temporada está abierta, cada tirada tiene esa probabilidad de llevarlo, con su propio flujo de azar. Las probabilidades del escáner (`gacha.finishes`, cinco pesos) no cambian.
   - **Sello de origen:** cada galaxia de una tirada en la temporada guarda su `season`.
   - **Catálogo:** la Fisura queda fuera, para que el 100 % siga siendo alcanzable.
   - **Al desintegrarla:** rinde como Corrupto.
   - **Cómo se ve:** en la carta, estática violeta con esquirlas de cristal; en el inspector 3D, su luz propia.

39. **Pulido, fase 1 (interfaz):** sin migraciones.
   - **Inicio:**
     - «Misiones de hoy» tiene clase propia (`hub-missions`), contador e insignia «Recoger»; se acaba el choque con `.missions` de las pantallas de lista;
     - las seis fichas del menú tienen la misma forma, con subtítulos de una línea;
     - «Tienda de temporada» va centrado y sin icono.
   - **Anomalía:** pasa a una etiqueta con «Más información», que abre una ventana con lo que hace. Está en la columna de la temporada y en el Hangar.
   - **Comunicaciones:** deja de estar «en reparación». Abre un panel con Mercado, Trueques, Buzón (con sus no leídos), Comunidad y Clanes.
   - **Refinería y Antena:**
     - el panel tiene el arte de la sala, datos con icono y barra (con el tiempo hasta acabar la cola, o hasta llenarse);
     - se carga con un deslizador y atajos ¼, ½ y Todo;
     - la mejora compara ahora con el siguiente nivel;
     - una máquina con algo que recoger dice «Listo» en su placa.
   - **Laboratorio:** cada rama tiene su progreso, y cada nodo su coste con iconos y su estado más claro.

40. **Pulido, fase 2 (sonidos y test de la sonda):** sin migraciones.
   - **Sonidos:** todo lo interactivo suena al pulsar con un sonido corto y suave, sintetizado por el bus de efectos.
     - Cada tipo de control tiene el suyo: toque, pestaña, interruptor, confirmar en las acciones principales y volver.
     - Los botones grandes del menú dan un roce muy bajo al pasar el ratón.
     - Hay una casilla nueva en Ajustes, «Sonidos de la interfaz». Usa el volumen de Efectos y respeta «Silenciar todo».
   - **Test de la sonda:** preguntas cotidianas de personalidad, sin términos del juego, con la intro y los perfiles en lenguaje llano. Cada respuesta sigue dando la misma sonda que antes.

   Comprueba de oído que los sonidos no cansan y que la casilla los apaga.

41. **Pulido, fase 3 (tutorial guiado):** migración `20261108232335_galaxy_tutorial.sql`, que se aplica sola al desplegar.
   - **Tabla nueva `galaxy.tutorial`:** guarda el capítulo de cada cuenta. Las cuentas que ya habían terminado alguna incursión quedan con el tutorial hecho, así que solo lo hacen las nuevas.
   - **Recorrido:** tras su sonda, un jugador nuevo hace el tour de PERKINS por el inicio, el Escáner (sus 10 tiradas de bienvenida), el Hangar (equipa una reliquia), la primera incursión, el botín y la estación.
     - Cada paso es una tarjeta con un hueco alrededor de lo que importa, un anillo y una flecha.
     - Con un panel abierto, la tarjeta se acopla en una esquina.
     - Si el jugador se va a otra pantalla, una píldora le devuelve al tour.
   - **Primera incursión:** espera tras una tarjeta de controles con «Despegar», y PERKINS da consejos por radio en el momento justo.
   - **Regalo:** al llegar a la estación, el tour regala una vez los componentes que cuesta reparar la antena (motivo `tutorial` en el libro de movimientos). Así el jugador la repara en el último paso.
   - **Saltar y repetir:**
     - se puede saltar en cualquier momento, con «Saltar tutorial» o Escape;
     - se repite desde Ajustes, con «Repetir el tutorial»;
     - los admins creados con `create-admin` empiezan con el tutorial saltado.

   Comprueba el tour completo con una cuenta nueva.

42. **Pulido, fase 4 (admin sin código):** sin migraciones.
   - **Configuración:** la portada agrupa las claves por categorías con su nombre y para qué sirven.
     - Cada clave se edita con un formulario: números con su unidad y rango, porcentajes de 0 a 100, opciones con nombres, fechas en tu hora con su UTC, y listas de tarjetas.
     - Cada campo dice su problema, y «Qué cambia» habla con los nombres del formulario.
     - Avanzado avisa y conserva la pestaña JSON; el contenido de las incursiones solo se edita en JSON.
   - **Eventos:** sección nueva del panel, con los eventos en marcha, próximos y terminados.
     - Un asistente de cinco pasos crea o edita un evento: datos, metas, premios, escáner opcional y revisar, con la vista del jugador.
     - El evento y su escáner se publican juntos, todo o nada, con `POST /galaxy/api/admin/config/batch`, que solo admite eventos, escáner, multiplicadores y misiones.
     - Avisa sin bloquear de señales de evento sin escáner y de escáneres sin evento o con otras fechas.
     - Desde la lista se puede terminar un evento ahora o quitarlo.

   Lo comprueba el propietario con su admin. Las cuentas de admin se crean por SSH.

43. **Multijugador, fase 1 (objetos de la incursión, SIM 1.7.0):** sin migraciones.
   - **Objetos rompibles:** las rocas, el hielo, el coral, la escoria y los cristales del sector se rompen con las armas. Llevan barra de vida roja y sueltan componentes y polvo.
   - **HUD y pagos:** el HUD cuenta los componentes, y el resultado los paga, a la mitad sin extraer.
   - **Topes:** van en `runs.caps` (`runComponents`, `componentsPerMinute`, `propDustPerMinute`). Lo que sueltan los objetos se ajusta en `content.props` y la probabilidad del imán en `content.sectors[].drops.magnet` y `eliteMagnet`.
   - **Imán:** atrae todos los datos del suelo a quien lo recoge, y el cofre del Núcleo siempre trae uno.
   - **Datos:** se ven en verde.
   - **Catálogo ECN:** con premios por recoger, el botón se vuelve dorado y la ficha Colección del inicio lleva «Premio».
   - **Partidas de la versión anterior:** las repeticiones del panel de partidas jugadas con SIM 1.6.0 avisan de la versión, como siempre.

44. **Multijugador, fase 2 (fusión automática y candado):** migración `20261109120000_galaxy_galaxy_lock.sql`, que se aplica sola al desplegar.
   - **Candado:** se pone desde el detalle de una galaxia. Una galaxia con candado no se fusiona ni se desintegra, y la colección filtra «Con candado».
   - **Fusión automática:** abre su diálogo desde la colección, partiendo de los filtros.
     - Enseña la cadena, el polvo y lo que se queda, y luego revela lo que hizo.
     - Como mucho hace 100 fusiones por vez.
     - En el libro de movimientos quedan como `fusion` con `ref.auto`.

45. **Multijugador, fase 3 (amigos, presencia e invitaciones):** migración `20261109121000_galaxy_friends.sql`, que se aplica sola al desplegar. Crea `friendships`, `blocks` y `social_prefs`.
   - **El botón Amigos** de la barra superior abre una hoja con cuatro pestañas:
     - Amigos: los conectados primero, con lo que hacen (en la estación, en el hangar o en una incursión con su capa);
     - Solicitudes;
     - Bloqueados;
     - Privacidad: quién puede invitarte y si se ve tu estado.
   - **Socket vivo** en `/galaxy/api/live/ws`: pasa por el túnel como el del chat. Si se queda sin conectar, revisa que Cloudflare tenga los WebSockets activos.
     - Una solicitud llega al momento como aviso, que se puede aceptar ahí mismo.
     - Al cerrar sesión, banear o cerrar sesiones, sus sockets se cierran.
   - **Bloqueos:** un bloqueo vale en las dos direcciones y no se revela: para el bloqueado, la cuenta parece no existir.
   - **El perfil** gana «Añadir amigo», «Aceptar», «Quitar amigo» y «Bloquear».
   - **Admin:**
     - clave nueva `social` (`maxFriends`, `requestsPerHour`) y el interruptor `features.friends` en Configuración;
     - pestaña Social en la ficha del jugador, con amigos, solicitudes y bloqueos en los dos sentidos;
     - las estadísticas cuentan los sockets de los dos tipos.

46. **Multijugador, fase 5 (salas y la nueva /incursion):** sin migraciones. Las salas viven en la memoria del servidor: un reinicio las cierra.
   - **El hangar** gana arriba tres tarjetas:
     - Partida rápida: despega ya con lo de abajo;
     - Solitario: la página de siempre;
     - En grupo: lleva a las salas, o a la tuya si ya estás en una.

     No salen durante el tutorial guiado.
   - **`/incursion/grupo`:**
     - Entrar rápido: la sala pública más llena con hueco, o una nueva;
     - crear sala: pública, solo amigos o privada, en un sector que tengas abierto;
     - unirse con código;
     - la lista de salas públicas;
     - los amigos conectados, con «Unirse» si están en una sala.
   - **`/incursion/sala`:**
     - cuatro huecos con sonda, nivel, listo y conexión;
     - el líder cambia el sector (y nadie queda listo) y el tipo, expulsa y cede el liderazgo;
     - invitar a amigos conectados: les llega un aviso con «Unirse».
   - **Despegar** aún responde «Las partidas en grupo llegan muy pronto», hasta la fase 6.
   - **Acceso:** jugar en grupo pide acabar o saltar el tutorial y el nivel `coop.minLevel`. Se apaga con `features.coop`.
   - **Admin:**
     - clave nueva `coop` en Configuración › En grupo, con nivel mínimo, salas, invitaciones y las reglas de la partida por número de jugadores (las usa la fase 6);
     - Moderación › Salas en vivo: lista cada 5 segundos y cierra una sala con motivo (queda en la auditoría como `room.close`, y a sus jugadores se les avisa).

47. **Multijugador, fase 6 (partidas en grupo):** migración `20261109122000_galaxy_coop.sql`, que se aplica sola al desplegar. Crea `coop_runs` y `coop_run_inputs`, y añade a `runs` `coop_run_id`, `slot`, `party_size` y `points_factor`.
   - **Despegar** ya lanza la partida. Todos los de la sala pasan a la arena y juegan la misma incursión en tiempo real:
     - el servidor cierra los ticks a 60 Hz y reparte las entradas por `/galaxy/api/coop/play/ws`, que pasa por el túnel como los otros sockets;
     - las cartas no paran el mundo (1, 2 o 3, con 15 s);
     - los caídos se reaniman quedándose encima;
     - Escape abre un menú sin pausa con «Abandonar», que también saca de la sala.
   - **Cobro:** cada jugador cobra al acabar, en su propia fila:
     - botín del grupo × `coop.loot` por capa;
     - puntos de temporada × `coop.points`;
     - quien se fue cobra como abandono.

     La sala vuelve a esperar, con nadie listo.
   - **Desconexiones:** sin socket 10 s, la sonda queda ausente (intangible) y vuelve al reconectar. Si no queda nadie conectado en 120 s, la partida termina.
   - **Despliegues a mitad de partida:** las partidas en curso se guardan cada 5 s. Al arrancar, el servidor paga las que quedaron a medias como extracción de lo que llevaban (`coop_runs.state = interrupted`).
   - **Clasificación:** General suma los puntos de grupo con su factor. Profundidad y Purgas solo cuentan partidas en solitario, porque los récords de grupo tendrán su propia clasificación (fase 7).
   - **Pendiente (fase 6c):**
     - avisos rápidos;
     - chat de sala;
     - comparar los hashes de los clientes con el árbitro;
     - cámara de espectador;
     - desglose por jugador en los resultados.

48. **Taller de sondas (`/taller`):** sin migraciones.
   - **Entrada:** la ficha «Sondas» del inicio lleva aquí, y en el lobby de `/incursion` se llega pulsando la sonda.
   - **Dentro:** se ven las 8 sondas; las bloqueadas dicen qué las gana. La seleccionada aparece en la bahía del taller, pintada en Aseprite (`art/workshop/paint-workshop.lua`).
   - **Acciones:**
     - elegir una para verla no la equipa: se equipa con «Equipar»;
     - se sube de nivel, con chispas, destello, el nuevo nivel y sonido;
     - se elige el arma inicial.
   - **Enlace directo:** `/taller?sonda=<id>` abre esa sonda.
49. **Lobby de `/incursion` (estilo «Escenario»):** sin migraciones.
   - **Fondo:** el arte propio del sector elegido, pintado en Aseprite (`art/lobby/paint-<bioma>.lua`, desde el 28/11): su cielo, su hito animado (su Núcleo), su capa delantera, flotas de sondas y una galaxia real al fondo. La plataforma sale de `art/lobby/paint-lobby.lua`.
   - **Pasos en orden:** 1 ¿Con quién? (Solo o En grupo, sobre el escenario); 2 ¿Dónde? (el sector a la derecha, o la sala); 3 ¿Con qué? (la sonda en su plataforma y las reliquias abajo); y el botón de lanzar.
   - **La sonda:** pulsarla abre `/taller?sonda=<id>`; las flechas cambian la sonda equipada entre las que se tienen.
   - **Grupo dentro del lobby:** «En grupo» deja `?modo=grupo`; desde ahí se crea sala, se entra con código, con un amigo o en una pública, y «Entrar rápido» es el botón grande. En una sala, los compañeros salen en sus plataformas, el líder despega y los demás marcan «Estoy listo». `/incursion/grupo` y `/incursion/sala` llevan al lobby.
   - **Comprobar:** a 1280, 1600 y 2560 px nada se tapa ni se desborda; la barra de arriba y el raíl de zonas (Taller, Colección, Estación, Temporada, Clasificación, Clan) llevan a su sitio.
50. **Colección más limpia, favoritas y celebraciones:** sin migraciones.
   - **Lista:** una barra con los filtros (rarezas; tipo, paleta, acabado, favoritas y orden) y, juntos a la derecha, «Fusionar» y «Fusión automática». La rejilla ocupa todo el ancho.
   - **Favoritas:** «Poner candado» pasa a ser «Añadir a favoritas», con estrella en la carta y el filtro «Favoritas» (`?favoritas=1`; `?candado=1` sigue valiendo). Protegen igual que el candado: no se fusionan ni se desintegran. Una galaxia que cambia de dueño (mercado, trueque o reversión del admin) deja de ser favorita.
   - **Detalle:** la carta grande se gira para ver el dorso; la estrella y el nivel van arriba, los datos en dos columnas y Vender y Desintegrar al final.
   - **Celebraciones:** subir de nivel una galaxia lanza chispas del color de su rareza, un destello, el nuevo nivel y un sonido. Fusionar a mano muestra las cartas girando hacia un núcleo antes de la revelación («Saltar» la adelanta). La fusión automática hace aparecer las nuevas una a una, con sonido.

51. **Avisos rápidos en las partidas en grupo (fase 6c):** sin migraciones.
   - **Uso:** en partida, un toque de Q avisa «Aquí» donde apunta el ratón. Si se mantiene Q, sale una rueda con Aquí a la izquierda, Ayuda arriba, A la baliza a la derecha y Cuidado abajo; se elige soltando Q hacia una opción.
   - **Lo que ven todos:** el aviso aparece en la pantalla de todo el grupo unos segundos, con el color y el nombre de quien lo puso («Tú» para el propio), y suena. Si queda fuera de la vista, se pega al borde con una flecha.
   - **Servidor:** reenvía el aviso por el socket de juego, fuera del registro sellado, así que la partida y las repeticiones no cambian. Como mucho admite un aviso cada 0,7 s por jugador, y quien ha abandonado ya no avisa.
   - **Comprobar** con dos cuentas en una sala: los dos ven los dos avisos.

52. **Chat de sala (fase 6c):** migración `20261109190000_galaxy_room_chat.sql`, que se aplica sola al desplegar. Amplía el CHECK de `chat_messages.channel` con `room:<id>`.
   - **Uso:** en una sala, el panel tiene «Chat de la sala» y el chat muestra una pestaña «Sala» mientras se está en ella.
   - **Quién lo usa:** solo leen y escriben quienes están en la sala; al salir deja de llegar y su historial ya no se lee. Las reglas son las de siempre: nivel, silencios, límite por minuto, filtro y denuncias.
   - **Moderación:** en «Chat en vivo» salen las salas con mensajes de los últimos 7 días.
   - **Comprobar** con dos cuentas con nivel de chat en una sala: lo que escribe una lo lee la otra en «Sala».

53. **Resultados por jugador en las partidas en grupo (fase 6c):** sin migraciones.
   - **Qué se ve:** al acabar, bajo las cifras de la partida, la tabla «Tu equipo» con una fila por jugador: su sonda, el nivel que alcanzó, eliminaciones, reanimaciones, caídas y cómo acabó (en pie, fuera, se fue…). Se nombra a quien más eliminó y a quien más reanimó, solo si es uno y tiene alguna.
   - **De dónde sale:** de la simulación que corre igual en cada cliente, sin nada nuevo del servidor.
   - **Comprobar:** terminar una partida en grupo con dos cuentas y ver la tabla en las dos.

54. **Resultados para quien abandona una partida en grupo (fase 6c):** sin migraciones.
   - **Cómo llega:** quien sale de una partida en grupo (o pierde la conexión) recibe su resultado cuando la partida acaba. Le llega por el socket en vivo, como el aviso «Tu partida en grupo ha terminado», que dura 30 s y tiene «Ver resultados».
   - **Qué abre:** «Ver resultados» abre una ventana con lo que cobró. Quien sigue en la partida lo recibe como siempre, al final de la arena.
   - **Comprobar:** con dos cuentas en una partida, una abandona y la otra después; la primera ve el aviso y sus resultados.
55. **Repetir en el admin una partida en grupo:** sin migraciones.
   - **Qué se ve:** en Admin › Partidas, una partida en grupo ya no dice «no guardó sus entradas». Se repite entera con todas sus sondas, a partir de las entradas compartidas de la partida (`coop_run_inputs`) y del arranque del grupo.
   - **Cámara:** empieza en el jugador de la fila y se puede cambiar a cualquier otro.
   - **«Comprobar»:** compara la huella, los ticks y la capa del grupo, y las bajas y el nivel del jugador si llegó al final.
   - **Comprobar:** jugar una partida en grupo, abrir la de un jugador en el admin y pulsar «Comprobar»; debe decir «Coincide con lo guardado».
56. **Cámara de espectador en las partidas en grupo (fase 6c):** sin migraciones.
   - **Qué se ve:** quien queda fuera hasta la siguiente capa ya no mira su sonda parada. La cámara sigue a un compañero que sigue en juego (primero uno en pie) y aparece «Viendo a <nombre>» con su color.
   - **Cambiar:** con más de un compañero en juego, las flechas ‹ › cambian de compañero. Si al que se mira cae del todo o se va, la cámara pasa a otro.
   - **Volver:** al empezar la siguiente capa, la cámara vuelve a la sonda propia. El marcador y las cartas siguen siendo los propios.
   - **Comprobar:** en una partida de dos, dejar que una sonda caiga y no reanimarla; al quedar fuera, su pantalla dice «Viendo a <compañero>» y sigue a esa sonda.
57. **Huellas de los clientes contra el árbitro (fase 6c):** sin migraciones.
   - **Cómo va:** cada 5 s (300 ticks) cada navegador manda la huella de su mundo y el servidor la compara con la de su árbitro (guarda las últimas 8, 40 s).
   - **Si no coincide:** el servidor avisa a ese jugador y su navegador rehace el mundo desde el principio con todo el registro sellado («Poniéndote al día»). Como mucho 2 veces por jugador y partida, para no entrar en bucle.
   - **Rastro:** cada diferencia queda en el log como `coop_desync` (partida, hueco y tick). Indica un fallo de determinismo que hay que mirar.
   - **Comprobar:** tras una partida en grupo, `docker logs "$(/opt/elclub/pre/bin/galaxy-activo)" 2>&1 | grep coop_desync` no debe devolver nada.
58. **Marca `coop_idle` (fase 6c):** sin migraciones.
   - **Qué marca:** quien pasa al menos 60 s en pie en una partida en grupo sin moverse durante el 80 % de ese tiempo. Su fila queda con la marca «Inactivo en grupo» en Admin › Partidas.
   - **Efecto:** es una partida sospechosa. Cobra el botín igual que los demás, pero, como toda partida sospechosa, no da experiencia, puntos de temporada ni progreso de misiones.
   - **Comprobar:** en una partida de dos, una cuenta no se mueve durante más de un minuto. Su fila sale con la marca y la del compañero no.
59. **Espera para quien abandona a menudo (fase 6c):** migración `20261109200000_galaxy_coop_left.sql`, que se aplica sola. Añade `runs.left_at` y un índice parcial.
   - **Qué se apunta:** quien deja una partida en grupo a propósito («Abandonar», o salir de la sala mientras se juega) deja anotada la hora en su fila. Perder la conexión o que cierren la sala para todos no cuenta.
   - **La espera:** con `coop.abandonLimit` abandonos (3) dentro de `coop.abandonWindowMinutes` (60), no puede crear, unirse ni usar «Entrar rápido» hasta `coop.abandonWaitMinutes` (15) después del último. El error es `coop_wait`, con la hora.
   - **Qué se ve:** el lobby dice hasta qué hora espera.
   - **Ajustes:** los tres valores están en Admin › Configuración › Partidas en grupo; con el límite a 0 no hay espera.
   - **Comprobar:** abandonar tres partidas en grupo seguidas; la cuarta vez el lobby dice «Podrás volver a jugar en grupo a las HH:MM».
60. **Clasificación «En grupo» (plan multijugador, fase 7):** sin migraciones.
   - **Qué se ve:** en Clasificación hay una pestaña nueva, `?pestana=grupo`. Cada grupo aparece una vez, con su mejor partida en grupo de la temporada: la capa más honda, luego más Núcleos, luego la más rápida.
   - **Qué muestra cada fila:** los jugadores con su sonda y enlace a su perfil, la capa, los Núcleos y el tiempo. Tu mejor grupo sale marcado, o fijado abajo si no entra en el top.
   - **Qué no cuenta:** las partidas más cortas que `account.minRunSeconds` y los grupos con alguien baneado o excluido de la clasificación. Los récords en grupo siguen sin contar en Profundidad ni en Purgas.
   - **Comprobar:** tras una partida en grupo, el grupo aparece en «En grupo» con su capa y su tiempo.
61. **Misiones y logros en grupo (fase 7):** sin migraciones.
   - **Estadísticas nuevas:** las misiones, los eventos y los logros pueden contar «Partidas en grupo» (`coopRuns`) y «Compañeros reanimados» (`revives`). Las dos se eligen en los formularios del admin.
   - **Valores por defecto nuevos:**
     - la semanal «Juega 3 partidas en grupo» (700 monedas, 1 señal y 50 puntos);
     - el logro «Escuadrón»: 10 partidas en grupo, bronce, título «Compañero»;
     - el logro «Ángel de la guarda»: 25 reanimaciones, plata, con el título del mismo nombre.
   - **Cuándo se aplican:** solo donde la configuración de misiones y logros no esté guardada desde el admin. Si lo está, se añaden desde allí.
   - **Comprobar:** tras una partida en grupo, en Misiones › Logros, «Escuadrón» marca 1/10.
62. **Admin: partidas en grupo (fase 7):** sin migraciones.
   - **Estadísticas:** Admin › Estadísticas tiene una sección nueva, «Partidas en grupo», con su CSV (`section=groups`). Muestra para el periodo:
     - las partidas en grupo y los jugadores por partida;
     - las extracciones y las derrotas;
     - la capa media;
     - los abandonos a propósito (`left_at`) y los marcados `coop_idle`.
   - **Partidas:** Admin › Partidas tiene el filtro «Solo en grupo» (`?grupo=1`, API `group=true`). Cada partida en grupo lleva la etiqueta «Grupo de N»; su repetición es la del grupo entero (paso 55).
   - **Comprobar:** tras una partida en grupo, la sección suma 1 y la partida sale con «Solo en grupo».
63. **Ver en directo una partida en grupo (fase 7):** sin migraciones.
   - **Dónde:** en Moderación › Salas en vivo, una sala que juega tiene «Ver en directo», que lleva a `/admin/moderacion/directo/<partida>`.
   - **Cómo va:** el socket `/galaxy/api/admin/coop/watch/ws` solo acepta personal con sesión TOTP; queda en el log como `coop_watch`.
   - **Qué ve el personal:** la partida tal cual la ven los jugadores, con un selector de cámara (a quién sigue) y «Dejar de mirar». No manda nada a la partida, no cuenta como conectado y al final ve la tabla del equipo.
   - **Proxy:** en producción, el socket necesita el mismo paso de WebSockets que el de juego.
   - **Comprobar:** con una partida en grupo en marcha, un moderador la abre desde Salas en vivo y cambia de cámara.
64. **Denuncias de jugadores en las partidas en grupo (fase 7):** migración `20261109213000_galaxy_player_reports.sql`, que se aplica sola. Añade la tabla `player_reports`.
   - **Quién denuncia:** en los resultados de una partida en grupo, cada compañero tiene «Denunciar». Hay que elegir un motivo (no jugaba, jugaba en contra, trampas, insultos u otro) y se puede añadir una nota.
   - **Límites:** una denuncia por compañero y partida, y como mucho 20 por hora. Solo se puede denunciar a alguien que jugó la misma partida, y nunca a uno mismo.
   - **Dónde se revisan:** Moderación › Jugadores muestra las pendientes, cada una con un enlace a la partida del denunciado.
   - **Revisión:** «Descartar» o «Tomar medidas», siempre con motivo; queda en la auditoría como `player_report.review`. Las sanciones siguen en Silencios y en la ficha del jugador.
   - **Comprobar:** tras una partida en grupo, denunciar a un compañero y revisarlo desde Moderación › Jugadores.

## Lanzamiento de la beta abierta (2026-11-10)

La beta abierta se juega en PRE. Se empieza de cero: se borran todos los datos de jugadores, también las cuentas de admin y moderador. Se conserva toda la configuración viva y su historia, la auditoría, los avisos y los nombres reservados. Después se publica la configuración de la Temporada 1 desde `ops/launch/2026-11-10/` con la CLI, porque ya no queda ningún admin para hacerlo desde el panel.

Todo se hace por SSH a `root@192.168.1.103`. La contraseña de `postgres` se lee en el servidor y nunca se imprime.

1. **Copia de seguridad completa** de la base:
   ```bash
   mkdir -p /root/backups
   export PGPASSWORD="$(grep '^POSTGRES_PASSWORD=' /opt/supabase/docker/.env | cut -d= -f2-)"
   docker exec -e PGPASSWORD supabase-db pg_dump -U postgres -h 127.0.0.1 -d postgres --no-owner | gzip > /root/backups/galaxy-beta-cerrada-20261110.sql.gz
   ls -lh /root/backups/galaxy-beta-cerrada-20261110.sql.gz && gunzip -t /root/backups/galaxy-beta-cerrada-20261110.sql.gz
   ```
2. **Parar la aplicación** para que no entre nada durante el borrado:
   ```bash
   docker stop elclub-pre-galaxy-1   # el contenedor antiguo; hoy, el del color activo (galaxy-activo)
   ```
3. **Copiar el script de borrado y ensayarlo.** Con `ROLLBACK;` no se borra nada; comprueba que «despues» muestra 0 cuentas y que la configuración, la auditoría y los avisos siguen igual.
   ```bash
   docker cp <repo>/games/galaxy/ops/reset-beta.sql supabase-db:/tmp/reset-beta.sql
   docker exec -e PGPASSWORD supabase-db sh -c "{ cat /tmp/reset-beta.sql; echo 'ROLLBACK;'; } | psql -U postgres -h 127.0.0.1 -d postgres -v ON_ERROR_STOP=1"
   ```
4. **Borrar de verdad**, la misma orden con `COMMIT;`:
   ```bash
   docker exec -e PGPASSWORD supabase-db sh -c "{ cat /tmp/reset-beta.sql; echo 'COMMIT;'; } | psql -U postgres -h 127.0.0.1 -d postgres -v ON_ERROR_STOP=1"
   unset PGPASSWORD
   ```
5. **Arrancar la aplicación:**
   ```bash
   docker start elclub-pre-galaxy-1  # el contenedor antiguo; hoy, el del color activo (galaxy-activo)
   ```
6. **Publicar la configuración de la Temporada 1.** Se pasa por la entrada estándar (`-`), una clave cada vez y en este orden:
   ```bash
   cd <repo>/games/galaxy/ops/launch/2026-11-10
   for k in content season seasonRoute missions achievements boosts events gacha; do
     /opt/elclub/pre/bin/galaxy-cli publish-config "$k" - --reason "Lanzamiento de la beta abierta" < "$k.json" || break
   done
   /opt/elclub/pre/bin/galaxy-cli notice "Arranca la Beta Abierta y la Temporada 1. Eventos activos hasta el 24 de noviembre" --tone info --days 14 --reason "Lanzamiento de la beta abierta"
   ```
7. **Comprobar sin crear cuentas.** La beta abierta ya tiene jugadores de verdad; aquí no se crean cuentas de prueba nunca.
   - `curl -fsS https://pre.elclub.party/galaxy/api/health`
   - Que no haya ninguna cuenta y que las versiones nuevas estén publicadas: `select count(*) from galaxy.accounts` y `select key, version from galaxy.game_config_active`.
   - El log del contenedor, sin errores.
8. **El propietario crea su admin.** La orden imprime una sola vez la contraseña y el secreto TOTP:
   ```bash
   ssh root@192.168.1.103
   docker exec -it "$(/opt/elclub/pre/bin/galaxy-activo)" node dist/cli.js create-admin <usuario> --role superadmin
   ```
   - **Para cambiar la contraseña:**
     1. `/opt/elclub/pre/bin/galaxy-cli issue-reset-code <usuario>` da un código de un solo uso, válido 24 h.
     2. En https://pre.elclub.party/galaxy/recuperar se pone la contraseña nueva.
   - **Si se pierde la app de autenticación:** `reset-totp <usuario>`.

**Qué trae la Temporada 1.** Las cifras están en los JSON y se pueden cambiar después desde el panel.
- **La temporada:** 4 semanas, del 10 de noviembre al 8 de diciembre de 2026 (00:00 de Madrid). Los tramos y la ruta están escalados a esa duración.
- **Eventos:**
  - «Primer contacto», del 10 al 24 de noviembre, con su escáner de supernovas destacadas;
  - «Escuadrón estelar», del 17 de noviembre al 8 de diciembre, con metas en grupo y de clan.
- **Potenciador de lanzamiento:** monedas y polvo ×1,5 la primera semana.
- **Misiones:** 4 diarias y 4 semanales, más duras y mejor pagadas, y 4 de temporada nuevas.
- **Logros nuevos:** «Imparable» y «Leyenda del escuadrón».
- **Dureza por sector (SIM 1.8.0):** del ×1,05 de vida en la Nebulosa Exterior al ×1,30 de vida y ×1,12 de daño en la Falla de la Señal. Se mantiene el «Bosses Buff» publicado en PRE.

**Para volver atrás** (solo si algo sale muy mal): restaurar la copia del paso 1 con la aplicación parada.

## Mejoras de noviembre: combate (SIM 1.9.0)

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.9.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca.

**El código ya trae (vale para todas las partidas desde el despliegue):**
- el daño de los Núcleos aplica el del grupo (`coop.enemyDamage`, de ×1 a ×1,2 según cuántos jugáis) y el de la anomalía;
- su vida aplica la de la anomalía (con «Estática férrea», ×1,25);
- su daño propio del sector, `coreDamage`, vale 1 hasta publicar `content`, así que hasta entonces pegan como hoy;
- los enemigos sujetos por el arpón o lanzados por la honda ya no hacen daño de contacto.

**El contenido nuevo solo llega a PRE al publicar `content`.** Hay que publicarlo partiendo de lo vivo:
- **Armas:** 5 nuevas (Arpón magnético, Honda gravitatoria, Señuelo holográfico, Faro de fotones y Mortero de racimo), con sus evoluciones.
- **Pasivas:** 5 nuevas (Fase cuántica, Cazanúcleos, Protocolo de purga, Repulsor e Inercia), con sus topes en `caps`.
- **Núcleos:** 12 formas nuevas.
- **Sectores:** el ciclo de formas de cada uno (`bossCycle` y `deepBoss.cycle`) y la curva de dificultad calibrada (`enemyHp`, `enemyDamage`, `coreDamage`, `scaling` y `density`).
- **Se conserva** el «Bosses Buff» de la vida de los Núcleos y las gotas de la Nebulosa retocadas desde el panel.

**Cuánto cambia al publicar** (frente a `ops/launch/2026-11-10/content.json`; el daño de la fauna sube mucho al empezar y crece más despacio que la vida):

| Sector | Daño de la fauna | Crece por minuto (daño) | Vida de la fauna | Crece por minuto (vida) | Daño de los Núcleos |
|---|---|---|---|---|---|
| Nebulosa | ×1 → ×1,65 | 6,5 % → 10 % | ×1,05 | 6 % → 9 % | ×1 → ×1,6 |
| Anillos | ×1,03 → ×2,4 | 9 % → 10 % | ×1,1 | 7,5 % | ×1 → ×1,7 |
| Arrecife | ×1,06 → ×1,15 | 6,5 % → 18 % | ×1,15 | 6 % → 14 % | ×1 → ×1,8 |
| Forja | ×1,09 → ×1,6 | 6,5 % → 14 % | ×1,2 | 6 % → 10 % | ×1 → ×1,9 |
| Fisura (temporada) | ×1,12 → ×2,4 | 9 % → 14 % | ×1,3 | 7,5 % → 12 % | ×1 → ×2,1 |

Además, salen más enemigos por minuto (`density.perMinute` 0,18 → 0,24 y tope 3,5 → 4,5; en la Fisura, 0,3 y 4,5).

**Curva calibrada con el bot** (`packages/sim/test/difficulty.test.ts`, `GALAXY_CALIBRATE=1`):
- En la Nebulosa, quien empieza dura unos 5 minutos, un jugador medio unos 13–15 y un veterano unos 30.
- Cada sector siguiente es más corto para el medio y el veterano, y el de temporada es el más duro.

## Tienda de recursos: puesta en marcha

La tienda (GDD §11.5) cobra con Stripe **en modo real**. Desde la primera compra, PRE es producción para los pagos: `ops/reset-beta.sql` se niega a borrar y una cuenta con compras no se puede borrar. Los secretos nunca pasan por el repo ni por el chat: solo los pegas tú en el servidor. Pasos, en orden:

### 1. En Stripe (Dashboard, modo real)

1. **Descriptor del cargo** (Configuración › Datos públicos de la empresa): lo que el jugador verá en su banco, por ejemplo `GALAXY SURVIVOR`.
2. **Recibos por correo:** Configuración › Correos electrónicos de clientes › «Pagos correctos», activado.
3. **Métodos de pago:** Configuración › Métodos de pago. Tarjeta, Apple Pay y Google Pay activados; el resto, apagados. El código ya solo pide tarjeta, que incluye Apple Pay y Google Pay.
4. **Dominios de métodos de pago:** Configuración › Métodos de pago › Dominios. Añade `pre.elclub.party`. Si Stripe pide un archivo de verificación de Apple Pay, dímelo y lo servimos.
5. **Radar** (Pagos › Fraude): bloquear si falla el CVC y si falla el código postal.
6. **Avisos de disputas:** Configuración › Notificaciones › «Disputas», a tu correo.

### 2. La clave restringida

Desarrolladores › Claves de API › «Crear clave restringida», con el nombre `galaxy-pre` y estos permisos:

| Recurso | Permiso |
|---|---|
| Checkout Sessions | Escritura |
| Prices | Escritura (para «Crear en Stripe los que faltan»; Lectura si prefieres crearlos tú) |
| Products | Escritura (igual que Prices) |
| PaymentIntents, Charges, Disputes | Lectura |
| Todo lo demás | Ninguno |

Copia la clave `rk_live_…`. Sale una sola vez: guárdala en tu gestor de contraseñas. Copia también la **clave publicable** `pk_live_…`.

### 3. El webhook

Desarrolladores › Webhooks › «Añadir destino»:
- **URL:** `https://pre.elclub.party/galaxy/api/shop/webhook`
- **Versión de la API:** `2026-10-28.endive`, la del SDK del servidor (`STRIPE_API_VERSION` en `apps/server/src/shop/stripe-gateway.ts`).
- **Eventos:**
  - `checkout.session.completed`
  - `checkout.session.async_payment_succeeded`
  - `checkout.session.async_payment_failed`
  - `checkout.session.expired`
  - `charge.refunded`
  - `charge.dispute.created`
  - `charge.dispute.closed`

Copia el **secreto de firma** `whsec_…`.

### 4. Cloudflare

Que ni el WAF ni Bot Fight Mode desafíen el `POST /galaxy/api/shop/webhook`: Stripe no resuelve desafíos. Si tienes reglas, añade una que salte esa ruta. Después de la primera compra, comprueba en Stripe › Webhooks › tu destino › Entregas que respondió `200`.

### 5. Copia de seguridad

Antes de abrir, programa una copia nocturna de la base de datos de PRE (`pg_dump` del esquema `galaxy` como mínimo) y que se copie fuera de la máquina. Una base de datos con dinero real no puede depender de un solo disco.

### 6. En el servidor (por SSH, en el CT 103)

```bash
nano /opt/elclub/pre/galaxy.env
```

Rellena las tres líneas que ya están vacías al final:

```
STRIPE_SECRET_KEY=rk_live_…
STRIPE_WEBHOOK_SECRET=whsec_…
STRIPE_PUBLISHABLE_KEY=pk_live_…
```

Guarda y vuelve a desplegar (ver «Despliegues sin cortes», «Aplicar un cambio de `galaxy.env`»): el juego lee el archivo al arrancar, así que reiniciar no basta. Después, comprueba:

```bash
docker logs "$(/opt/elclub/pre/bin/galaxy-activo)" 2>&1 | grep -m1 stripe_
```

Debe salir `stripe_ready` con `"mode":"live"`. Si sale `stripe_env_incomplete`, falta una clave o no son las tres del mismo modo; si sale `stripe_off`, el archivo no tiene ninguna.

### 7. En el panel (Admin › Tienda y Admin › Configuración › Tienda)

1. **Precios de Stripe:** en Admin › Tienda › Precios, «Crear en Stripe los que faltan». Necesita tu contraseña y crea un precio en euros de pago único por producto. Pon cada `price_…` en su producto en Configuración › Tienda (o créalos tú en Stripe con el mismo importe) y después pulsa «Comprobar con Stripe»: todos deben salir «Correcto».
2. **Datos legales:** en Configuración › Tienda › `legal`, tu nombre o razón social como vendedor y un contacto.
3. **El producto de prueba:** añade uno de 0,50 € con `staffOnly: true` y su precio de Stripe.
4. **Abrir solo para el staff:** `enabled: true` y `audience: staff`. Publica.

### 8. La compra de prueba (tú, con tu cuenta de admin entrada con TOTP)

1. Compra el producto de 0,50 €. Debe pasar todo esto:
   - la celebración;
   - una línea `shop` en tu libro de movimientos;
   - la compra «Pagada» en Admin › Tienda › Compras;
   - la entrega del webhook con `200` en Stripe;
   - el recibo en tu correo.
2. Prueba también Apple Pay en Safari y Google Pay en Chrome.
3. La consola del navegador no debe tener errores de CSP.
4. **La devolución:** devuélvela desde Stripe (Pagos › el pago › Reembolsar). Deben pasar estas cuatro cosas:
   - se quita lo que te dio;
   - tu tienda queda bloqueada;
   - salta un aviso en Admin › Tienda › Avisos;
   - te llega un mensaje al buzón.

   Revisa el aviso y desbloquéate en Bloqueos.

### 9. Abrir a todos

Con tu OK, se prepara `shop` con `audience: everyone` (y el producto de prueba desactivado) en una carpeta de `ops/launch/`, se publica con la skill `galaxy-publicar-config` y se avisa en Noticias.

### 10. En local

Sin claves, la tienda sale cerrada («La tienda está cerrada ahora mismo») y todo lo demás funciona igual. No hay modo de pruebas: la interfaz del pago se prueba con Stripe simulado en los tests (`apps/web/test/shop.test.tsx`).

## Dominio propio

El juego también responde en `galaxysurvivor.es`, siempre bajo `/galaxy`: `https://galaxysurvivor.es/galaxy/`, con la API en `/galaxy/api`. La cookie, las rutas y la CSP no cambian. Lo deciden dos variables públicas, sin secretos, en `x-galaxy-env` de `deploy/preprod/docker-compose.yml`, el `environment:` común de los dos colores (no en `galaxy.env`), para que cada cambio se revise y se revierta con un PR:

| Variable | Valor | Qué hace |
|---|---|---|
| `GALAXY_CANONICAL_ORIGIN` | `https://galaxysurvivor.es` | El origen propio del juego. Se suma a `GALAXY_PUBLIC_ORIGINS`, que no se toca, así que la guarda CSRF y los sockets lo aceptan. Su `www` redirige a él. Si no es un origen limpio (`https://host`, sin barra ni ruta), se ignora con el aviso `canonical_origin_invalid` y el contenedor arranca igual |
| `GALAXY_LEGACY_REDIRECT_FROM` | vacía | El interruptor de la mudanza: hosts antiguos separados por comas (`pre.elclub.party`) cuyas páginas pasan al dominio nuevo. Vacía, no redirige nada. Lo que no es un host (`https://…`, con puerto o el propio dominio nuevo) se ignora con `legacy_host_invalid` |

**Las redirecciones** (`apps/server/src/security/host.ts`, justo después del plugin de WebSocket y antes que los estáticos, la guarda CSRF y la API):
- **`www` → dominio sin `www`**, siempre, con la misma ruta y query: 301 en GET y HEAD, 308 en el resto. Un intento de WebSocket a `www` recibe la redirección con `Connection: close` y su conexión se cierra.
- **Host antiguo → dominio nuevo**, solo con el interruptor puesto y si se cumple todo esto:
  - GET o HEAD;
  - la ruta es `/galaxy` o `/galaxy/…`, pero no `/galaxy/api/…` ni `/galaxy/assets/…`;
  - es una ruta de la web y no un archivo: el último trozo no tiene extensión, así que `/galaxy/fonts/bungee-latin.woff2` y `/galaxy/favicon.svg` se quedan;
  - `Sec-Fetch-Dest` falta o es `document`: una página, no un script, una fuente o un worker.

  Así las pestañas abiertas siguen cargando sus trozos y sus fuentes y usando su API y sus sockets en el host antiguo, y la URL antigua del webhook de Stripe sigue cobrando.
- Llevan `Cache-Control: private, max-age=86400`. `private` impide que el borde de Cloudflare las guarde (cachea un 301 de un archivo estático solo por su URL), y el día hace que una vuelta atrás llegue a los navegadores pronto.
- El destino siempre se monta sobre el origen canónico. Una ruta que intentase salir de él (`//otro.com`) acaba en `https://galaxysurvivor.es/galaxy/`.

**La vuelta de Stripe.** Cada pago vuelve al host donde empezó, el `Origin` de la petición ya validado; sin él, al origen canónico. Un pago abierto en un host y retomado desde el otro se cierra en Stripe y se abre otro.

**Comprobar tras desplegar:**

```bash
docker logs "$(/opt/elclub/pre/bin/galaxy-activo)" 2>&1 | grep -m1 '"msg":"domain"'
```

Debe salir `"canonical":"https://galaxysurvivor.es"` y `"legacy":[]`. Los avisos `canonical_origin_invalid`, `legacy_host_invalid` o `legacy_redirect_without_canonical` dicen qué valor se ignoró.

**Antes de abrir el dominio (tú, en Cloudflare y Stripe):**
- **Los registros DNS, solo con la portada desplegada.** Hasta que llegue la portada (`feature/galaxy-portada`), `https://galaxysurvivor.es/` responde un 404 en JSON. Cuando esté en PRE, crea `CNAME @` y `CNAME www` a `<UUID>.cfargotunnel.com`, los dos con proxy.
- **«Always Use HTTPS»** activado en la zona `galaxysurvivor.es` (SSL/TLS › Edge Certificates).
- **Nunca una regla de Cloudflare «dominio → www»** (Redirect Rules, Page Rules ni Bulk Redirects). El servidor ya manda `www` al dominio sin `www`, así que las dos juntas harían un bucle.
- **Stripe** (modo real): Configuración › Métodos de pago › Dominios, añade `galaxysurvivor.es`. Sin él, Apple Pay y Google Pay no salen en el dominio nuevo.

Con los registros puestos:

```bash
curl -sI 'https://www.galaxysurvivor.es/galaxy/entrar?ref=x'   # 301 a https://galaxysurvivor.es/galaxy/entrar?ref=x
curl -s https://galaxysurvivor.es/galaxy/api/health             # {"ok":true,"db":"up"}
```

**La mudanza (hecha el 2026-11-17).** `GALAXY_LEGACY_REDIRECT_FROM: pre.elclub.party` en compose.

- **El navegador** que abre una página de `pre.elclub.party/galaxy` (`Sec-Fetch-Dest: document`) ve el aviso «Galaxy Survivor se ha mudado», con el botón «Ir a galaxysurvivor.es» a la misma ruta y query. Lo decidió el propietario: solo el aviso, sin salto automático.
  - Lo genera `apps/landing` (`render/moved.ts`, sin JS, con su hoja en `/galaxy/mudanza.css` y las fuentes de `/galaxy/fonts`, que existen en el host antiguo).
  - Se sirve con un 200, `no-store` y `noindex`.
- **Los rastreadores y las herramientas** (sin `Sec-Fetch-Dest`) reciben el 301, para que los buscadores pasen las direcciones al dominio nuevo.
- **Las pestañas abiertas** terminan lo que juegan: la API, los sockets y los archivos del host antiguo siguen respondiendo.

Comprobación:

```bash
curl -s -H 'Sec-Fetch-Dest: document' 'https://pre.elclub.party/galaxy/entrar?ref=abc' | grep -o 'href="https://galaxysurvivor.es[^"]*"'   # el aviso, con su botón
curl -sI 'https://pre.elclub.party/galaxy/entrar?ref=abc'          # 301 a https://galaxysurvivor.es/galaxy/entrar?ref=abc
curl -sI https://pre.elclub.party/galaxy/fonts/bungee-latin.woff2   # 200: los archivos se quedan
curl -s https://pre.elclub.party/galaxy/api/health                  # sigue respondiendo JSON
```

**Volver atrás.**
1. Se revierte ese PR y el interruptor vuelve a quedar vacío. El host antiguo vuelve entero, porque su API nunca se apagó.
2. En Cloudflare, en la zona `elclub.party`: Caching › Configuration › Purge Cache › Custom Purge, por prefijo `pre.elclub.party/galaxy/` (si no deja, «Purge Everything»). Las redirecciones son `private` y el borde no debería tenerlas, pero así no queda ninguna.
3. Los 301 que guardaron los navegadores caducan en un día.

Para quitar el dominio del todo se revierte también el PR que lo trajo: `GALAXY_CANONICAL_ORIGIN` y las dos reglas del túnel.

### Cabecera del juego y app instalable

**La cabecera** (`apps/server/src/static.ts`, `renderShell`). El servidor escribe la cabecera de cada página del juego: el título de la pantalla (`@galaxy/shared`, `titleFor`), la descripción, los iconos y las tarjetas OG y Twitter con URL absolutas en `GALAXY_CANONICAL_ORIGIN`, para que los enlaces de invitación se vean bien. Todas llevan `noindex` (meta y `X-Robots-Tag`): solo se indexan la portada y las legales.

**La app instalable.** En Chrome y Edge el juego se instala como una app de Windows.
- El `<link rel="manifest">` solo sale en el host canónico (o sin canónico, en dev y e2e). Así `pre.elclub.party` nunca ofrece instalar ni registra el worker.
- El worker (`/galaxy/sw.js`, `apps/server/src/pwa.ts`) solo atiende las cargas de página del juego: la red primero y, sin red, una página `offline.html`. Nunca toca la API, los assets, los sockets ni Stripe, y no guarda el shell, así que las actualizaciones llegan solas.
- `GALAXY_PWA` (en `galaxy.env`, `on` por defecto) es su interruptor de apagado. Con `GALAXY_PWA=off` y el contenedor recreado, no sale el manifest y `/galaxy/sw.js` es un worker que borra sus cachés, se desregistra y recarga las pestañas que controlaba, en la siguiente carga de página de cada jugador. Para volver, se quita la línea (o `on`) y se recrea el contenedor.

```bash
curl -sI https://galaxysurvivor.es/galaxy/sw.js                 # 200, text/javascript, cache-control: no-cache
curl -sI https://galaxysurvivor.es/galaxy/manifest.webmanifest  # 200, application/manifest+json
```

### App de Windows

Plan «Galaxy Survivor para Windows», 2026-12-13. Es un programa de Tauri en `apps/desktop`: una ventana que abre `https://galaxysurvivor.es/galaxy` en WebView2, el navegador que ya trae Windows. El juego llega siempre de la web, así que se actualiza solo; el programa solo cambia cuando cambia su propio comportamiento.

**Va sin firma digital.** La primera vez que se abre, Windows enseña «Windows protegió su PC»: se pasa con «Más información» y luego «Ejecutar de todas formas». La portada lo explica al descargar. Con Smart App Control activado (Windows 11, poco común), Windows no deja abrirla; ese jugador juega en el navegador.

**Qué hace:**
- **Instalador NSIS** por usuario, sin permisos de administrador, con accesos en el escritorio y en Inicio. Si a Windows le falta WebView2, lo descarga al instalar.
- **Pantalla de carga «Salto»** (desde la 1.0.2, plan «Pantalla de carga de la app de Windows»). Un solo script, `start/scene.js`, la pinta en dos sitios:
  - **La página de inicio local** (`start/`):
    - pregunta por la salud del servidor (`/galaxy/api/health`, que deja leer a `http://tauri.localhost`);
    - si no contesta, prueba el favicon sin CORS para distinguir «La estación no responde» (hay red) de «Sin conexión» (no la hay), y lo reintenta sola cada 8 s;
    - después pregunta si hay una versión nueva del programa y, si la hay, la instala antes de abrir el juego. Así nunca corta una incursión;
    - pasa al juego en `/galaxy/` con `?arranque=<ms>`, la hora a la que empezó la pantalla. Con la barra final, porque el servidor manda `/galaxy` a `/galaxy/` con un 308 que pierde la consulta.
  - **El juego:** el puente quita `arranque` de la dirección y pinta la misma pantalla encima del juego, con la barra donde iba. Se funde cuando el juego avisa con `galaxy-ready` (su primera pantalla ya pintada) y han pasado 5 s desde el arranque. Si lo cargado no es el juego (la página de error de Cloudflare), sale «La estación no responde» y vuelve a la página de inicio. Con una conexión lenta espera hasta 2 min a que llegue el código del juego. Ya cargado, si el juego no avisa en 20 s pero está pintado, se funde igual, y si avisa durante la cuenta atrás, entra.
  - **Si Cloudflare pide un desafío** (modo «Under Attack» o una regla de desafío), la app no puede resolverlo y dice «La estación no responde». Deja fuera de los desafíos `/galaxy/api/health` y `/galaxy/`.
- **Ventana:** se abre a pantalla completa la primera vez, y después como la dejó el jugador. F11 la cambia. Al salir de pantalla completa, al abrirse y al pasar a una pantalla con otra escala, si lo que se ve no cabe en la pantalla (un portátil al 125 o 150 %), se encoge al 90 % y se centra (`src/fit.rs`). Cuenta solo lo que se ve, sin el borde invisible de Windows, y no toca el tamaño que le da el jugador (Snap, un borde arrastrado). Una segunda apertura trae al frente la que ya está.
- **Enlaces:** los de otra pestaña (Discord, noticias, legales) se abren en el navegador del jugador. Los pagos de Stripe y el 3-D Secure del banco se quedan en la ventana, con la sesión (`src/nav.rs`).
- **El puente** (`src-tauri/bridge.js`) solo actúa en `galaxysurvivor.es` y en el marco principal. Deja `window.galaxyDesktop` para el juego (`apps/web/src/pwa/desktop.ts`):
  - la pantalla completa de la ventana;
  - el aviso de incursión en marcha: cerrar la app durante una pregunta «¿Salir del juego?», una sola vez aunque se pulse de nuevo, y con la ventana al frente (`src/close.rs`). El aviso se apaga en cada carga de página;
  - cerrar la app (desde la 1.0.3): Esc en la pantalla principal o en la de entrar pregunta «¿Salir del juego?» en el propio juego (`apps/web/src/pwa/ExitPrompt.tsx`), y «Salir» cierra la ventana como su X.
- **Permisos** (`src-tauri/capabilities`):
  - el juego solo puede pedir la pantalla completa, ese aviso y cerrar la ventana;
  - la página de inicio, solo la actualización;
  - cualquier otra web, nada.

**Descargas.** Las dos pasan por nuestro dominio (`apps/server/src/desktop.ts`), y las direcciones viven en `@galaxy/shared`, `links.ts`. Si el alojamiento cambia, solo cambian esas dos respuestas.
- `/descargar/windows` lleva al instalador de la última versión publicada en GitHub (`GalaxySurvivor-Windows.exe`).
- `/descargar/windows/latest.json` lleva al manifiesto que lee el actualizador de las apps instaladas.

**El actualizador** espera como mucho 120 s al manifiesto o a la descarga. La página de inicio no espera más de 4 s a saber si hay versión nueva: si tarda, abre el juego.

**Regla del repositorio:** cualquier otra release de este repositorio se publica con `make_latest: false` (`gh release create … --latest=false`). Si no, `/releases/latest` dejaría de ser la app.

**La clave del actualizador** firma cada versión. No tiene nada que ver con la firma de Windows.
- **La privada** está en los secretos del repositorio, `TAURI_SIGNING_PRIVATE_KEY` y `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, y en el gestor de contraseñas del propietario.
- **La pública** está en `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`).
- **Si se pierde la privada:** se genera otra, y cada jugador instala a mano una vez la versión que la trae.

**Publicar una versión:**
1. Sube la versión en `src-tauri/tauri.conf.json` y en `src-tauri/Cargo.toml` (y `Cargo.lock`), y fusiona.
2. Crea la etiqueta: `git tag desktop-vX.Y.Z && git push origin desktop-vX.Y.Z`. El workflow `galaxy-desktop.yml` comprueba que coincide con la versión.
3. El workflow compila y crea un **borrador** de release. Lleva el instalador, su copia `GalaxySurvivor-Windows.exe`, la firma y `latest.json`.
4. Instala el borrador en un Windows y pruébalo.
5. Publícalo como el último: `gh release edit desktop-vX.Y.Z --draft=false --latest`. Desde ese momento lo descarga la portada, y las apps instaladas se actualizan al abrirse.

**Si Defender lo marca como malware** (`Wacatac.B!ml` y similares, falsos positivos que a veces caen en instaladores sin firmar): envía el archivo como desarrollador en https://www.microsoft.com/wdsi/filesubmission, como «Software developer» y «Incorrectly detected as malware». Suele resolverse en unos días.

**En local:**
- Este ordenador no tiene Rust, así que Rust se compila y se prueba en CI. Cada PR deja el instalador como artefacto 7 días.
- La escena, el puente y la página de inicio se prueban con Vitest (`apps/desktop/test`, proyecto `web`).
- Para inspeccionar la app instalada, ábrela con `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333` y conéctate con Playwright (`connectOverCDP`) o con `edge://inspect`.

```bash
curl -sI https://galaxysurvivor.es/descargar/windows               # 302 al instalador de la última versión
curl -sI https://galaxysurvivor.es/descargar/windows/latest.json   # 302 a su manifiesto
```

## Operación

| Tarea | Cómo |
|---|---|
| Código de recuperación para un jugador | `/opt/elclub/pre/bin/galaxy-cli issue-reset-code <usuario>` (24 h, un uso; queda auditado). El panel de admin lo hará en M6 |
| Dar o quitar moneda a un jugador | `/opt/elclub/pre/bin/galaxy-cli grant <usuario> <coins\|dust\|signal\|material\|components> <cantidad> --reason "<motivo>"` (una cantidad negativa la quita, nunca por debajo de 0). Queda en el libro de movimientos y auditado como `wallet.grant` |
| Logs | `docker logs -f "$(/opt/elclub/pre/bin/galaxy-activo)"` (JSON de pino; nunca llevan contraseñas, cookies ni tokens) |
| Ver la carga del juego | Panel › Moderación › Salas en vivo, «Carga del servidor»: salas, partidas, conexiones, CPU del proceso y del árbitro, bucle de eventos y memoria, con la última hora (se reinicia con cada despliegue). La CPU es la del proceso Node, no la del CT |
| Reiniciar | Volver a desplegar el mismo commit («Despliegues sin cortes», «Aplicar un cambio de `galaxy.env`»). Nunca `up -d`, `restart` ni `stop` de un color: cortaría sus partidas en grupo |
| Un admin ha perdido su app de autenticación | `docker exec -it "$(/opt/elclub/pre/bin/galaxy-activo)" node dist/cli.js reset-totp <usuario>`: secreto nuevo, sesiones cerradas, queda auditado |
| Rotar `GALAXY_TOTP_KEY` | Invalida todos los TOTP: solo si la clave se ha filtrado; después, `reset-totp` para cada admin |
| Rotar la contraseña de `galaxy_api` | Paso 1 con otra contraseña, actualizar `galaxy.env` y volver a desplegar («Despliegues sin cortes») |
| Publicar una clave de configuración sin el panel | `/opt/elclub/pre/bin/galaxy-cli publish-config <clave> - --reason "<motivo>" < archivo.json` (validada como en el panel y auditada como `cli`; un id de temporada nuevo archiva la anterior) |
| Poner un aviso en la pantalla de título | `/opt/elclub/pre/bin/galaxy-cli notice "<texto>" --tone info --days 7 --reason "<motivo>"` |
| Ver lo publicado de una clave (solo lectura) | `/opt/elclub/pre/bin/galaxy-cli show-config <clave>` da `{ key, version, data }`; con `--data`, solo los datos, para partir de ellos en un borrador |
| Armar un borrador desde lo vivo (solo lectura) | `/opt/elclub/pre/bin/galaxy-cli draft-config <clave> <campo[,campo…]> [--ids id,id…]`: cada campo tal como está publicado, más lo que trae el código desplegado (en las listas con id, las entradas que faltan, o solo las de `--ids`) |
| Comprobar una carpeta de `ops/launch/` contra lo vivo | `node games/galaxy/scripts/ops-bundle.mjs <carpeta> \| ssh root@192.168.1.103 "/opt/elclub/pre/bin/galaxy-cli check-config -"` (desde el repo, en Git Bash): cada clave como `--dry-run` y, después, todo junto (eventos y escáneres, temporada, destacadas, misiones, anomalía). No publica |
| Comprobar un borrador sin publicarlo | `/opt/elclub/pre/bin/galaxy-cli publish-config <clave> - --dry-run < archivo.json`: lo valida sobre lo vivo y dice qué campos cambiarían (y en las listas, qué ids entran `+`, salen `-` o cambian `~`). No publica ni deja auditoría |
| Tienda: compras pagadas sin entregar (el webhook no llegó) | `/opt/elclub/pre/bin/galaxy-cli shop-reconcile [--days 7]`: pregunta a Stripe por cada pago reciente sin entregar, entrega los pagados y caduca los vencidos. También hay «Sincronizar» por compra en Admin › Tienda |
| Tienda: desbloquear a un jugador | `/opt/elclub/pre/bin/galaxy-cli shop-unblock <usuario> --reason "<motivo>"` (auditado como `cli`), o desde Admin › Tienda › Bloqueos |
| Temporadas como fichas (21/11/2026) | `season-list` (todas, con la abierta marcada), `season-show <id>`, `season-import - --reason <motivo>` (la ficha `temporada.json` de una carpeta, por la entrada estándar con `ops-bundle`; queda como borrador), `season-schedule <id> --reason <motivo>` (empieza sola a su hora), `season-unschedule <id>` (solo antes de empezar) y `season-extend <id> <fin ISO> --reason <motivo> [--move-next]` (no mueve el final si las fechas nuevas rompen un premio de la ruta o dejan fuera un torneo programado o en curso). Siempre con el OK del propietario. `publish-config season` y `seasonRoute` ya no valen |
| Torneos (22/11/2026) | `tournament-list` (todos, con su estado, fechas e inscritos), `tournament-show <slug>` y `tournament-draft - --reason <motivo>` (el `torneo.json` de una carpeta, por la entrada estándar con `ops-bundle`; queda como **borrador**, nuevo o sustituyendo el borrador de su slug). Siempre con el OK del propietario. Programar, revisar, publicar y pagar se hace en Administración › Torneos (skill `galaxy-torneo`). La salida de emergencia de la revisión es `tournament-decide <slug> <id de la partida> accept\|discard --reason <motivo>`: decide una partida que no se pudo comprobar y que nadie puede decidir en el panel (la del único superadmin), auditada como «cli» |
| Publicar contenido, temporadas y eventos preparados en `ops/launch/` | Con las skills del repo (`.claude/skills/galaxy-*`, ver `games/galaxy/AGENTS.md`): siempre `show-config` y `--dry-run` antes, y solo con el OK del propietario |

## Árbitros en hilos

Desde el paso 4a del escalado (2026-12-14), el árbitro de cada partida en grupo corre en un hilo de trabajo, no en el que atiende a todos los jugadores. Cada partida nueva va al hilo con menos partidas.

- **Cuántos hilos.** `REFEREE_WORKERS` en el entorno del juego. Sin ponerla, son los núcleos que ve el contenedor menos dos, y al menos uno: en PRE, 2. El arranque lo dice en el log (`referee_threads`) y Grafana en `galaxy_referee_workers`.
- **El plan B.** `REFEREE_WORKERS=0` vuelve a poner los árbitros en el hilo principal, como antes.
- **Si un hilo muere,** sus partidas se cortan como en un reinicio: la sala vuelve a esperar, `recover()` las paga en el minuto siguiente con lo guardado, y el hilo se vuelve a crear (`referee_thread_died` en el log).
- **Si un hilo se cuelga** (un árbitro atrapado en un bucle) y pasa 10 s sin decir nada teniendo partidas, se para y se trata como uno que muere (`referee_thread_hung`).
- **Si un hilo no llega a arrancar** (un `dist/referee-worker.js` roto o que falta), se reintenta cada vez más despacio, de 1 s a 1 min, y mientras no haya ninguno listo las partidas nuevas se arbitran en el hilo principal, como con el plan B. Un `referee_thread_died` con `fails` que sube es esto.
- **Una partida que no puede empezar** (contenido que cambió bajo una sala) se corta sola, sin tocar las demás de su hilo.

## Monitorización

Desde el paso 2 del escalado (2026-12-14), PRE se vigila solo. Diseño en `docs/superpowers/specs/2026-12-14-galaxy-escalado-design.md`.

- **El juego publica sus números** en `METRICS_PORT` (9464), un puerto que solo existe dentro de la red de Docker: no se publica en el contenedor y el túnel no lo enruta. Vacío o sin poner (pruebas, desarrollo), no se sirve.
- **Prometheus** los lee cada 15 s, junto con los del CT 103, y guarda 30 días con un máximo de 2 GB. Los discos vienen de node-exporter. La memoria y la CPU vienen de `ct-stats`, un bucle pequeño (`deploy/preprod/monitoring/ct-stats.sh`) que las lee del cgroup del CT: lxcfs contesta `/proc` según el cgroup de quien pregunta, y node-exporter, en el suyo propio, solo vería sus 64 MB. La memoria no cuenta la caché de disco, que el sistema suelta cuando hace falta: en la SSD (ext4) esa caché es del CT, y en los discos duros (ZFS) era del host.
- **Alertmanager** manda las alertas al canal privado de Discord del propietario, en castellano. Las reglas están en `deploy/preprod/monitoring/rules.yml`, con su prueba en `rules.test.yml`. CI las comprueba con `monitoring-check.yml`.
- **Grafana** enseña el tablero «Galaxy Survivor» en el puerto 3030 del CT 103, solo desde la red de casa: escucha en la dirección de casa del CT, `GRAFANA_BIND_IP` en `/opt/elclub/pre/web.env` (sin ella, solo en 127.0.0.1). El usuario es `admin`. El tablero es un archivo del repo (`grafana/dashboards/galaxy.json`): lo que se cambie en Grafana no se guarda. Solo arranca el conector de Prometheus (`GF_PLUGINS_DISABLE_PLUGINS` apaga los demás, y CI comprueba que no arrancan) y tiene 768 MB de límite: con 512, el sistema lo cerró en los dos arranques del 15/12/2026, porque en ext4 los archivos que lee también cuentan.

Ninguno hace falta para jugar: si alguno falla, el juego sigue. El despliegue los levanta en su último paso, «Monitoring», con el juego ya desplegado y comprobado: si ese paso falla (un secreto que falta, un límite de descargas de Docker Hub), solo él sale en rojo.

### Los secretos (una sola vez, antes del primer despliegue)

Viven en el CT 103 y nunca en el repo:

| Archivo | Qué es | Dueño y permisos |
|---|---|---|
| `/root/.config/elclub/grafana-admin-password` | La contraseña de `admin` de Grafana, para el propietario | root, 600 |
| `/opt/elclub/pre/monitoring.env` | `GF_SECURITY_ADMIN_PASSWORD` con esa misma contraseña | gh-runner, 600 |
| `/opt/elclub/pre/alertmanager/discord-webhook` | Copia del webhook de `/root/.config/elclub/discord-webhook` | 65534 (el usuario de Alertmanager), 400 |

```sh
umask 077
# 710: el runner (gh-runner) puede comprobar que el webhook existe, pero no listar la carpeta ni leerlo
install -d -m 710 -o root -g gh-runner /opt/elclub/pre/alertmanager
[ -s /root/.config/elclub/grafana-admin-password ] || tr -dc 'A-Za-z0-9' </dev/urandom | head -c 32 > /root/.config/elclub/grafana-admin-password
printf 'GF_SECURITY_ADMIN_PASSWORD=%s\n' "$(cat /root/.config/elclub/grafana-admin-password)" > /opt/elclub/pre/monitoring.env
chown gh-runner:gh-runner /opt/elclub/pre/monitoring.env
install -m 400 -o 65534 -g 65534 /root/.config/elclub/discord-webhook /opt/elclub/pre/alertmanager/discord-webhook
runuser -u gh-runner -- test -s /opt/elclub/pre/alertmanager/discord-webhook && echo "el runner lo ve"
```

Sin ellos, el paso «Monitoring» del despliegue falla y no levanta nada; el juego no se entera. Añade también `GRAFANA_BIND_IP=<IP de casa del CT 103>` a `/opt/elclub/pre/web.env`. Grafana solo lee la contraseña la primera vez que arranca, y sin `monitoring.env` esa primera vez se queda con `admin`/`admin` para siempre: nunca lo arranques a mano antes de crear el archivo. Para cambiarla después: `docker compose … exec grafana grafana cli admin reset-admin-password '<nueva>'`, y guarda la nueva en los dos archivos.

### Comprobar que todo funciona

```sh
cd /home/gh-runner/actions-runner/_work/elclublambo/elclublambo   # la copia del repo del runner
C="docker compose --env-file /opt/elclub/pre/web.env -f deploy/preprod/docker-compose.yml"
$C ps prometheus alertmanager node-exporter ct-stats grafana
$C exec prometheus wget -qO- 'http://localhost:9090/api/v1/query?query=up'     # los 4 trabajos con valor 1
$C exec alertmanager amtool alert add PruebaDeAlertas --annotation=summary='Prueba de alertas' --annotation=description='Si ves esto, las alertas llegan' --alertmanager.url=http://localhost:9093
```

La alerta de prueba llega a Discord en unos 30 s y se resuelve sola a los 5 minutos.

### Apagarla

`$C stop prometheus alertmanager node-exporter ct-stats grafana`. El siguiente despliegue la vuelve a levantar.

## Despliegues sin cortes

Desde el paso 4b del escalado (2026-12-14), el juego corre en dos colores, `galaxy-blue` y `galaxy-green`, detrás de un portero Caddy, `galaxy-proxy`. El túnel lleva el juego al portero, y un despliegue ya no corta las partidas en grupo.

**Cada despliegue** (`deploy/preprod/galaxy/desplegar.sh`, en el paso Restart de `preproduction.yml`):
1. La imagen del commit (`elclub-galaxy:<sha>`) va al color libre, que arranca junto al activo.
2. Si en 2 minutos no responde como ese color, se para y el portero no cambia: el despliegue falla y el juego sigue como estaba.
3. El portero pasa al color nuevo con una recarga (`activar.sh`), que no corta los sockets abiertos.
4. El color viejo recibe SIGTERM y drena:
   - deja de abrir salas, y las que no han empezado se cierran con el aviso "El servidor se ha actualizado. Vuelve a crear la sala";
   - el directo y la sala de espera vuelven a conectar al momento, ya en el color nuevo;
   - sus partidas en grupo terminan, como mucho en 40 minutos.

   Después se apaga solo y no vuelve a arrancar.

   Solo el despliegue drena: manda él mismo el SIGTERM (`docker kill -s TERM`). Las paradas de Docker (`docker stop`, `compose stop` o `down`, una actualización de Docker, un reinicio del CT) mandan SIGINT (`stop_signal` del compose), que apaga al momento y guarda las partidas, como antes de los colores.
5. Si llega otro despliegue mientras ese color aún drena, lo espera 10 minutos. Después le mete prisa (las partidas que quedan se pagan como interrumpidas) y a los 2 minutos lo quita.

**La cookie de la sala.** Crear, unirse o despegar guarda `gs_srv=<color>`. El portero manda lo de la sala (`/galaxy/api/rooms*`, `/galaxy/api/coop/*` y el chat de la sala) a ese color mientras vive, y todo lo demás al activo.

**Mientras un color drena** (detalles del 15/12/2026):
- **Lo que avisa llega igual.** Sus jugadores ya tienen el directo en el color nuevo, así que lo que el viejo aún les cuenta (el chat de la sala, la sala) viaja por Postgres (`pg_notify` en el canal `galaxy_live`, `src/realtime/live-bridge.ts`) y el color activo lo entrega. Un aviso para muchas cuentas se parte en notificaciones de menos de 8.000 bytes. En el log, `live_bridge_*`.
- **Cada servidor late.** Cada proceso escribe su fila en `galaxy.servers` cada 15 segundos (`src/servers.ts`), y cada partida en grupo guarda el suyo en `coop_runs.server_id`. `recover()` solo paga una partida parada si su servidor lleva 60 segundos sin latir, o si no tiene servidor (las de antes de esto). Así un color que se atasca un momento no ve sus partidas pagadas por el otro. Al apagarse, el proceso borra su fila, y las de procesos callados desde hace un día se borran solas.
- **El panel las ve.** Moderación, Salas en vivo, enseña aparte las partidas que juega el servidor anterior. "Ver en directo" lleva `?color=` y el portero manda ese socket (`/galaxy/api/admin/coop/watch/ws?color=<color>`) a ese color mientras vive. Si su servidor ya no late, sale "Terminando": se pagará en el minuto siguiente.

**`GALAXY_COLOR`** (`blue` o `green`, en `docker-compose.yml`) dice a cada proceso su color: lo enseña en `/galaxy/api/health` y activa el drenaje. Sin ella, SIGTERM apaga al momento, como antes.

**El estado** vive en `/opt/elclub/pre/galaxy/`:
- `activo`, el color activo;
- `rutas.caddy`, las rutas del portero (`rutas.sh`);
- una copia del `Caddyfile`.

El portero lo monta en `/etc/caddy/estado` y lo lee al recargar.

**Puertos.** Todos en `127.0.0.1`: el portero en el 8080, azul en el 8081 y verde en el 8082. Las métricas del portero salen por el 9180, solo dentro de Docker.

**En el CT** (cada despliegue instala estas herramientas en `/opt/elclub/pre/bin/`):

| Para | Comando |
|---|---|
| La CLI del juego | `/opt/elclub/pre/bin/galaxy-cli <comando>`. Pasa la entrada estándar (`publish-config <clave> -`) |
| El contenedor del color activo | `/opt/elclub/pre/bin/galaxy-activo`, por ejemplo `docker logs --since 10m "$(/opt/elclub/pre/bin/galaxy-activo)"` |
| Qué color está activo | `cat /opt/elclub/pre/galaxy/activo` |
| Qué colores corren | `docker ps --filter name=elclub-pre-galaxy` (el que drena sale hasta que acaba) |

**Volver atrás.** Se revierte el PR en `develop`: el despliegue lleva el código anterior al color libre. Volver a un color que drena no sirve, porque ya no abre salas.

**Aplicar un cambio de `galaxy.env`** o del compose del juego. Cada color lee su entorno al arrancar, así que el cambio llega con un despliegue. Nunca se recrea un color en su sitio: cortaría sus partidas en grupo y el juego se quedaría sin servidor mientras arranca.
- Lo normal: en GitHub, Actions, `preproduction`, abre el último despliegue de `develop` en verde y pulsa "Re-run all jobs".
- A mano en el CT, desde la copia del repo que usa el despliegue (la de `/opt/elclub/src` es antigua):
  ```bash
  cd /home/gh-runner/actions-runner/_work/elclublambo/elclublambo
  docker tag "elclub-galaxy:$(cat /opt/elclub/pre/galaxy/activo)" elclub-galaxy:recarga
  bash deploy/preprod/galaxy/desplegar.sh recarga
  ```
  La imagen del color activo va al libre, que lee el entorno nuevo; el portero cambia y el viejo drena.

**El portero** se crea una vez, en el primer despliegue, y después solo se recarga. Un cambio de su servicio en el compose (la imagen de Caddy, la memoria) no se aplica solo: a una hora tranquila, con `galaxy_coop_runs` a 0, `docker compose --env-file /opt/elclub/pre/web.env -f deploy/preprod/docker-compose.yml up -d --no-build galaxy-proxy` lo recrea, y eso corta todos los sockets unos segundos. Tiene 512 MB: cada socket de cada jugador pasa por él (unos 64–80 KB) y guarda los viejos hasta 45 minutos tras una recarga.

**El túnel** también lleva todos los sockets, así que el despliegue solo lo recrea cuando cambia `deploy/preprod/cloudflared/config.yml` (su huella vive en `/opt/elclub/pre/cloudflared.sha256`). Ese despliegue corta unos segundos.

**Migraciones compatibles.** El color viejo sigue jugando hasta 40 minutos con el esquema nuevo.
- Una migración añade: columnas que admiten null o tienen valor por defecto, y ninguna restricción nueva que el código viejo rompa.
- Nunca quita ni renombra en el mismo despliegue. Lo que se quita va en un despliegue posterior, al menos 40 minutos después del que dejó de usarlo. Renombrar es añadir lo nuevo, copiar y quitar lo viejo más tarde.

**El primer despliegue** con colores retira el contenedor antiguo `elclub-pre-galaxy-1`, que tenía el puerto 8080. Es el único corte, de unos segundos, así que se fusiona a una hora tranquila, con `galaxy_coop_runs` a 0.

**Monitorización.** Prometheus lee los dos colores. El libre suele estar parado, así que "El juego no responde" solo salta si no responde ninguno, y "El portero del juego no responde" vigila al portero. El tablero suma los dos.

**Pruebas.** `deploy-scripts.test.ts` ejecuta los scripts con un `docker` falso. En CI, "Pruebas del despliegue" pasa `shellcheck` y prueba el portero de verdad con dos colores falsos (`proxy.test.sh`).

## El disco de PRE

**Desde el 15/12/2026, el CT 103 vive en la SSD del servidor**, no en los discos duros (spec
`2026-12-15-galaxy-pre-ssd-y-menores-design.md`).
- **Por qué:** cada guardado de la base de datos ya no espera a un disco mecánico, y los despliegues dejan de saturar
  los discos que comparte con los demás servicios del propietario.
- **`/srv/backups` sigue en los discos duros**, a propósito. Dentro:
  - el volcado de cada hora (los 48 últimos);
  - los de cada noche, que además van fuera de casa.
- **Cada domingo a las 5:30,** Proxmox copia el CT entero a los discos duros, con unos 3 minutos de corte (2 min 32 s
  medidos el 15/12/2026), y avisa en Discord si falla.
- **La mudanza** cortó PRE unos 19 minutos, el 15/12/2026 de 03:20 a 03:39 hora de España, sin nadie conectado.
- **El script y la recuperación** están en `docs/deploy/preproduccion-homelab.md` 11.5, con "Si se rompe la SSD", y
  en `deploy/preprod/host/pre-ssd.sh`.

## Un espacio vivo: satélites abandonados (SIM 1.10.0)

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.10.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca.

**El código ya trae (vale para todas las partidas desde el despliegue):**
- **Satélites abandonados.** Más o menos en una de cada tres partidas llega uno; a veces dos, y rara vez tres, uno por capa desde la primera. Llega entre los 40 y los 240 s de las oleadas de su capa y pasa a la deriva durante 45 s. Si una sonda lo rompe, suelta una **señal** del Escáner profundo.
- **Dónde está su ajuste.** Va en `content.satellites` y vale por defecto aunque el `content` publicado no lo traiga. El tope por partida es `runs.caps.satelliteSignals` (3).
- **El calendario sale de la semilla de la partida** (`worldSchedule`). Una partida en solitario no se vuelve a simular, así que el servidor solo paga los satélites que su semilla tenía hasta la capa a la que llegó, con el contenido con el que empezó.
- **En grupo** paga el árbitro: cada jugador recibe todas las señales de satélite que recogió el grupo, sin el reparto `coop.loot`.
- **Lo que ve el jugador:**
  - una flecha cian en el borde mientras el satélite está fuera de pantalla;
  - el aviso de PERKINS la primera vez;
  - las señales en el HUD;
  - «N de satélites» en Resultados.

## Sifón y «La Estática te alcanza» (SIM 1.16.0)

**Qué cambia.** Sin migraciones ni configuración que publicar: los mandos nuevos de `content` entran con sus valores por defecto también para el contenido publicado. La simulación pasa a **SIM_VERSION 1.16.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca.

**El código ya trae:**
- **`content.healing`:** la vida robada a enemigos (Sifón, Sanguijuela y Sangría) cura solo del daño real y como mucho vida máxima × (0,01 + 0,4 × robo de vida) por segundo: Sifón 1 ≈ 1,4 %/s, Sifón 5 = 3 %/s, sin Sifón 1 %/s.
- **`content.stillness`, «La Estática te alcanza»:**
  - a los 8 s en un círculo de 56 avisa;
  - desde los 12 s hace daño, del 2 %/s creciendo hasta el 15 %/s, y bloquea toda curación hasta salir (los kits esperan en el suelo);
  - no cuenta en la baliza, reanimando a un compañero ni eligiendo carta en grupo.
- **En pantalla:** el anillo de la zona y el aviso bajo la HUD.

**Partidas en grupo a medias al desplegar:** se vuelven a jugar con la simulación nueva y pueden acabar distinto.

## Pendientes de la simulación (SIM 1.15.0)

**Qué cambia.** Sin migraciones ni configuración que publicar. La simulación pasa a **SIM_VERSION 1.15.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca.

**El código ya trae:**
- **El sitio para el Núcleo con la piscina llena** sale de la fauna normal: nunca de un élite o un inestable con la mecha encendida (un élite solo si no hay otra cosa). En grupo, del enemigo más lejano de su sonda viva más cercana, no del centro del grupo.
- **`sectors[].scaling.hpLevelMax`** (nuevo, 1000 por defecto, sin efecto): el techo de la vida por nivel.
- **Partidas de referencia profundas** (`DEEP_RUNS`): capas de 30 s y piscina de 30, hasta las capas 5–6 en solitario y en grupo de 4, en Node y en el navegador.
- **Lo que cuesta el árbitro de grupo:**
  - cada partida en grupo deja al acabar una línea `coop_cpu` en el log, con la media, p50 y p99 en ms por paso y la parte de un núcleo que ocupa;
  - `node dist/cli.js bench-referee [--ticks N] [--players 1-4]` lo mide con la piscina de 400 llena, sin tocar la base de datos. **En el servidor de casa, solo con el OK del propietario y en una hora tranquila.**

**Partidas en grupo a medias al desplegar:** se vuelven a jugar con la simulación nueva y pueden acabar distinto.

## La Estática crece contigo (SIM 1.14.0)

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.14.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca.

**El código ya trae (vale para todas las partidas desde el despliegue):**
- **El Núcleo siempre aparece.** Con la piscina de enemigos llena cuando tocaba, no salía y la incursión se quedaba en su fase para siempre; ahora deja su sitio el enemigo más lejano.
- **Mientras hay Núcleo caben menos enemigos vivos:** el tope baja con `density.bossFactor`, como ya bajaba su aparición.
- **Ningún golpe mata de una vez:** `hitCap` (0,4 por defecto, también para el contenido publicado sin él) limita cada golpe al 40 % de la vida máxima; se sigue muriendo, de varios golpes.
- **Mandos nuevos en `sectors`, neutros si el contenido publicado no los trae** (0, y `levelFrom` 1), así que el resto juega igual hasta publicar:
  - `sectors[].scaling.hpPerLevel` y `levelFrom`: la vida de la fauna crece con el nivel más alto del equipo, de forma compuesta, a partir de `levelFrom`;
  - `sectors[].scaling.coreHpPerLevel`: lo mismo para los Núcleos, en línea recta;
  - `sectors[].scaling.coreRise`: cada Núcleo de la incursión con al menos ese tanto más de vida que el anterior;
  - `sectors[].density.perLayer`: más enemigos vivos y más aparición por capa, salvo con el Núcleo.

**Lo que hay que publicar después** (el propietario dio su OK el 2026-11-15): `content` con `enemies`, `bosses`, `sectors` y `hitCap` desde el código. La carpeta es `ops/launch/2026-11-15-vida-enemigos`; su `LEEME.md` lleva la tabla de calibración.

**Partidas en grupo a medias al desplegar:** como en cada subida de `SIM_VERSION`, se vuelven a jugar con la simulación nueva y pueden acabar distinto.

## La explosión de Inestable ya no mata (SIM 1.13.0)

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.13.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca.

**El código ya trae (vale para todas las partidas desde el despliegue):**
- **El tope:** la explosión del élite Inestable se lleva como mucho el 60 % de la vida que tenga la sonda (`explode.keep`, 0,4 por defecto). Vale aunque el `content` publicado no traiga `keep`.
- **Lo que se ve y se oye:** el estallido avisa a la pantalla (evento `blast`), con destello, onda, chispas y sonido, y su mecha pita. Las minas de los Núcleos usan el mismo estallido.

**Lo que hay que publicar después** (con el OK del propietario): `content` con `elites.volatile.explode.delay` a 1,2 (en PRE está a 0,6) y `keep` a 0,4. La carpeta es `ops/launch/2026-11-14-inestable`.

**Partidas en grupo a medias al desplegar:** como en cada subida de `SIM_VERSION`, se vuelven a jugar con la simulación nueva y pueden acabar distinto.

## El dash lo decide el jugador (SIM 1.12.0)

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.12.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca.

**El código ya trae (vale para todas las partidas desde el despliegue):**
- **Dash con SHIFT o Espacio** (A o RB en mando) para todas las sondas, con cargas, recarga y una pausa corta entre dos. Chispa ya no esquiva sola: tiene un dash con una carga más. El Cometa ya no embiste solo: suma una carga por reliquia (hasta dos) y hace que el dash dañe lo que atraviesa.
- **Dónde está su ajuste.** Va en `content.dash` y vale por defecto aunque el `content` publicado no lo traiga. La forma vieja de Chispa (`every`, `distance`) y del Cometa (`cooldown`, `distance`, `seconds`) sigue validando, pero ya no se usa: no hace falta volver a publicar `content`.
  - Si se quiere que Chispa diga «con el dash más ágil» en su descripción, hay que publicar `probes` (sale de `draft-config`).
  - Sus números nuevos (`charges`, `recharge`, `pause`) toman su valor por defecto si no están publicados.
- **Registro de entradas.** El dash es un evento más (tipo 4, con el ángulo del puntero), también en solitario: un registro con dashes sigue siendo de versión 1. En grupo, el árbitro sella `{t:'dash'}` como una carta, uno por tick.
- **Las partidas de referencia cambian:** el robot de calibración hace un dash cuando un golpe es inminente.
- **Partidas en grupo a medias al desplegar:** como en cada subida de `SIM_VERSION`, `recover()` y `settleFromLog` las vuelven a jugar con la simulación nueva. Sus registros no tienen dashes y el Cometa y Chispa ya no actúan solos, así que pueden acabar distinto. Antes de desplegar, comprueba que no hay salas en curso o acéptalo.
- **Lo que ve el jugador:**
  - el medidor junto a la vida (tecla, un rombo por carga, la siguiente llenándose);
  - una cuarta pista en el briefing de la primera incursión y una línea de PERKINS la primera vez;
  - la tabla «Controles» en Ajustes › Incursión;
  - los textos de Chispa y del Cometa.

## Singularidad, el poder de las míticas (SIM 1.11.0)

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.11.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca.

**El código ya trae (vale para todas las partidas desde el despliegue):**
- **Singularidad.** Una mítica equipada como reliquia abre cada 12 s un agujero negro en el grupo de fauna más denso, atrae a la fauna 2 s y colapsa con daño en área (× la magnitud de la reliquia), lanzando hacia fuera a lo que sobrevive. Nunca atrae al Núcleo ni al botín, nunca se abre encima de una sonda en pie y hay una sola por sonda.
- **Dónde está su ajuste.** Va en `content.relics.singularity` y vale por defecto aunque el `content` publicado (v7 en PRE) no lo traiga: no hace falta volver a publicar `content`. Si se publica `relics` de nuevo desde `draft-config`, el bloque sale del código.
- **Las partidas de referencia no cambian:** juegan sin reliquias.
- **Partidas en grupo a medias al desplegar:** al desplegar no existía ninguna mítica en PRE, así que ninguna partida en grupo de 1.10.0 a medias llevaba una. Pagarlas con la simulación nueva no puede divergir por la Singularidad.
- **Aviso para cualquier subida de `SIM_VERSION`:** `recover()` (las partidas en grupo huérfanas) y `settleFromLog` (`apps/server/src/coop/service.ts`) vuelven a jugar el registro de entradas con la simulación del servidor desplegado, no con la versión con la que empezó la partida. Si el cambio toca a una partida en grupo a medias durante el despliegue, puede acabar con otro estado y otro pago. Antes de desplegar un cambio así, comprueba que no hay salas en curso o acéptalo.
- **Lo que ve el jugador:**
  - en la arena, el agujero negro con su anillo iridiscente, motas que caen en espiral y un estallido al colapsar (con movimiento reducido, sin motas y quieto);
  - en el Hangar, «Singularidad» en el chip de poderes de la reliquia y en su ficha;
  - en el escáner, clásico y pro, el revelado de una mítica con su silencio, su destello iridiscente, más rayos, más sacudida, su acorde y una capa de música más; el ensayo del escáner deja elegir «Clásica» o «Pro».

## Eventos de la incursión (SIM 1.17.0)

**Qué cambia.** Sin migraciones ni configuración que publicar: `content.events` entra con sus valores por defecto también para el contenido publicado. La simulación pasa a **SIM_VERSION 1.17.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca.

**El código ya trae:**
- **Eventos que da la semilla**, unos 1,5 por capa (de 5 a 10 en una partida de 25–30 min con el satélite), separados entre sí y del satélite, y nunca durante el Núcleo:
  - **nave abandonada:** quedarse unos segundos dentro de su zona la saquea (y ahí la Estática no cuenta);
  - **cápsula de suministros:** aterriza tras un aviso y se abre al tocarla;
  - **cazarrecompensas:** un enemigo marcado que huye; si cae antes de escapar, suelta su botín;
  - **peligros, sin botín:** lluvia de meteoritos avisada con círculos, tormenta de la Estática que te sigue despacio, emboscada que cierra un anillo de fauna y pozo de gravedad que atrae (se puede salir). Cada sector los nombra a su manera (granizo, esporas, escoria…) y los prefiere a su modo.
- **Botín:** monedas, polvo y componentes que crecen con la capa. El servidor suma a sus topes lo más que pudieron soltar los eventos de la semilla en las capas y el tiempo jugados (`eventLootUpTo`): lo honrado no se recorta y lo inventado sigue dando `loot_cap`.
- **En pantalla:** cada evento con su dibujo (Aseprite: la nave y el meteorito con el aspecto de cada sector), su indicador en el borde con la distancia y el tiempo que le queda (el satélite también dice su distancia), sus avisos en el centro (llega, lo que suelta, se pierde), sus sonidos y una frase de PERKINS la primera vez.
- **Modo depuración:** el panel F2 trae cualquier evento al momento.
- **Simulador de la economía:** el bot juega sin eventos y se suma el botín de todos los de su semilla, como si los saqueara.
- **Revisión:**
  - la Estática ya cuenta en grupo con una carta abierta (se puede mover mientras elige; subir de nivel sin parar la tenía apagada);
  - el cazarrecompensas no hace daño al tocarlo;
  - el daño de la tormenta y del pozo no deja la ventana de invulnerabilidad de un golpe.

**Partidas en grupo a medias al desplegar:** se vuelven a jugar con la simulación nueva y pueden acabar distinto.

Comprueba con `rayelus` en una incursión de prueba: F2 → Eventos trae cada evento y cada peligro; completar cada uno da su aviso con lo que suelta; los resultados cobran ese botín sin `loot_cap`.

## Peligros más grandes (SIM 1.18.0)

**Qué cambia.** Sin migraciones ni configuración que publicar: cambian los valores por defecto de `content.events`, que el contenido publicado no fija. La simulación pasa a **SIM_VERSION 1.18.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca.

**El código ya trae**, a petición del propietario («las áreas de daño… deberían de ser mucho mayores»):
- cada meteorito: radio de 24 a 52, repartidos en 220;
- la tormenta: radio de 70 a 130, y sale a 300;
- el pozo: corazón que daña de 18 a 48, atracción de 150 a 220, y sale a 260;
- la tormenta pinta sus chispas según su tamaño.

**Partidas en grupo a medias al desplegar:** se vuelven a jugar con la simulación nueva y pueden acabar distinto.

Comprueba con `rayelus` en una incursión de prueba: F2 → Eventos trae la lluvia de meteoritos, la tormenta y el pozo con sus áreas grandes.

## Editor de contenido, P1: API de configuración ligera y contenido publicado en toda la web

**Qué cambia.** Sin migraciones, sin cambios en la simulación y sin configuración que publicar.

**El código ya trae:**
- `GET /galaxy/api/admin/config/keys` ya no manda el contenido de las incursiones (marcado `lazy`); su página lo pide con `GET /galaxy/api/admin/config/:key`.
- El historial de una clave llega sin los datos; cada versión se pide al cargarla (`GET …/:key/versions/:v`).
- Publicar, validar y publicar en lote aceptan hasta 1 MiB: el contenido entero cabe en una publicación.
- El Códice, la clasificación, el perfil (sondas), las listas de partidas y salas del admin y el simulador de la economía usan el contenido publicado.

Comprueba con `rayelus`: Configuración → «Contenido de las incursiones» abre, su historial carga una versión, y el Códice enseña los nombres de lo publicado.

## Editor de contenido, P2: borradores en el servidor

**Qué cambia.**
- **Migración** `20261116000200_galaxy_config_drafts.sql`: la tabla `galaxy.config_drafts`, con RLS y permisos solo para `galaxy_api`.
- Sin cambios en la simulación y sin configuración que publicar.

**El código ya trae:**
- **API** `/galaxy/api/admin/config-drafts` (admin con TOTP): listar, crear, leer, guardar un campo (con revisión; 409 `draft_conflict`), renombrar, comprobar, juntar con lo publicado (con resoluciones), publicar (motivo y contraseña, `publishMany`) y descartar. Auditoría `config.draft.*`.
- **Incursión de prueba con borrador:** `POST /runs` con `test: true` y `draft: <id>` juega el borrador sobre lo publicado; un sector o una sonda del borrador no necesitan estar abiertos ni ser propios.
- **Panel:** `/admin/configuracion/content` muestra los borradores abiertos, uno nuevo, el editor (JSON por ahora) con guardado automático, «Juntar con lo publicado», probar, publicar, descartar, y las versiones publicadas (cualquiera vuelve como borrador).
- **Hangar:** `?borrador=<id>` enseña el aviso con el título, el sector y la sonda del borrador, «Volver al borrador» y «Dejar de probar». El borrador de `sessionStorage` desaparece.
- **Retención:** los borradores publicados o descartados se borran a los 30 días (trabajo horario).

Comprueba con `rayelus`:
1. Configuración → Contenido de las incursiones: crea un borrador y cambia `hitCap` en el JSON (sale «Guardado»).
2. «Probar en incursión»: el hangar enseña el aviso con su sector y su sonda, y la incursión es de prueba.
3. Publica el borrador o descártalo.

## Editor de contenido, P3 y P4: motor de formularios y editor visual

**Qué cambia.** Solo la web: sin migraciones, sin cambios en la simulación y sin configuración que publicar.

**El código ya trae:**
- **Motor de formularios** (P3): tuplas (`[mínimo, máximo]`, parejas de elementos), uniones de valores fijos (4 u 8, una estadística o la visión) y de objetos (`{ passive }` o `{ element }`), descripciones por variante y controles que sustituyen a un campo. Los campos se agrupan por sección y los técnicos quedan bajo «Más ajustes», que se abre si tienen un problema.
- **Editor visual del contenido** (P4): las 10 zonas, la lista de cada colección (búsqueda sin tildes, dibujo, «Nueva» en lo añadido) y la ficha con sus 614 campos nombrados y explicados en español; los tipos (de arma, comportamiento, patrón, reacción…) salen con su nombre. Duplicar y añadir entradas; quitar solo lo no publicado. El JSON sigue en su pestaña.
- **«Qué cambia» y «Problemas»** dicen el campo con su nombre («Tope de daño por golpe pasa de 40 % a 35 %») y los errores propios del contenido, en español («Apunta a «xyz», que no existe»).

Comprueba con `rayelus`:
1. Abre un borrador: el editor sale por zonas; en Fauna busca «ácaro» y ábrelo.
2. Cambia su vida: sale «Guardado» y «Qué cambia» lo dice con su nombre.
3. Duplica una entrada y quítala; una publicada no deja quitarse.

## Editor de contenido, P5: galería de dibujos, selectores y «dónde se usa»

**Qué cambia.** Sin migraciones ni configuración que publicar. La simulación no cambia de comportamiento: el esquema comprueba las referencias desde una sola lista (`contentRefs`), con los mismos mensajes.

**El código ya trae:**
- **Catálogo de arte** (`ART`, generado de la arena): publicar `content` con un `sprite` o un `icon` que no existe se rechaza en el panel, el servidor y la CLI («El dibujo «x» no existe en el juego»). La arena, si aun así le llega uno, pinta otro conocido.
- **Galería de dibujos:** el dibujo de un enemigo, un Núcleo, una sonda o el icono de un arma o pasiva se elige de una galería por grupos, con búsqueda y el elegido animado.
- **Selectores con dibujo:** elegir un enemigo, un Núcleo o un arma enseña su dibujo; las formas de un Núcleo se ponen en orden por nombre, sin escribir ids.
- **Dónde se usa:** la ficha de un arma, pasiva, enemigo o Núcleo dice dónde se usa; lo nuevo que ya se usa no se quita hasta dejar de usarlo.

Comprueba con `rayelus`:
1. En un borrador, Fauna → un enemigo → «Cambiar dibujo»: elige otro y mira que cambia.
2. Sectores → un sector → «Formas del Núcleo»: añade, sube y quita formas.
3. Núcleos → La Colmena Rota: dice «Se usa en N sitios» y los nombra.

## Editor de contenido, P6: controles ricos

**Qué cambia.** Solo la web: ni migraciones, ni configuración que publicar, ni cambios en la simulación. Sí se añade `WEAPON_FIELDS`, un dato que la propia simulación comprueba.

**El código ya trae:**
- **Tabla de niveles de las armas:** una fila por nivel y una columna por número, cada una con una línea que enseña cómo crece. Las columnas que el tipo de arma no lee salen apagadas y al final.
  - El mapa `WEAPON_FIELDS` está probado en la simulación: cambiar un número que el tipo no lee no cambia nada en la incursión, y cambiar uno que lee sí cambia algo.
- **Tipos explicados:** cada tipo de arma, comportamiento, patrón, rasgo, reacción o fenómeno sale con lo que hace, en la lista y bajo lo elegido. «Otro: necesita programación» aparece pero no se puede elegir.
- **Gráficos sobre su editor:**
  - las fases de un Núcleo sobre su barra de vida, con sus ataques;
  - cuándo sale cada enemigo de un sector y cuándo llegan sus oleadas;
  - qué parte del total se lleva cada evento;
  - la tabla de reacciones entre elementos.

Comprueba con `rayelus`:
1. Arsenal → un arma: la tabla de niveles con lo que no usa apagado.
2. Fauna → un enemigo: el tipo de comportamiento explica lo que hace.
3. Núcleos, Sectores, Eventos y Elementos: sus gráficos.

## Editor de contenido, P7: avisos, dónde se notará y simulación rápida

**Qué cambia.** No hay migraciones ni configuración que publicar. La simulación gana dos funciones que no tocan las incursiones:
- `contentWarnings`, los avisos del contenido;
- `playBot`, una incursión jugada por el bot de la calibración.

**El código ya trae:**
- **Avisos.** No impiden publicar, pero hay que marcar «He leído los avisos» para hacerlo.
  - Un sector que no es más difícil que el anterior, o uno de temporada que no es el más duro.
  - Un sector con menos de 5 familias de enemigos.
  - Un arma base sin evolución.
  - Un enemigo o un Núcleo que no se usan en ningún sitio.
  - Pesos de evento para un sector que no existe.
  - Avisos entre claves (`companionWarnings`): un sector nuevo sin desbloqueo ni paga en `sectors`, una sonda nueva sin desbloqueo en `probes`, o un sector de temporada que no es el de la temporada viva.
- **Dónde se notará:** las incursiones, el hangar, el Códice o el taller, según lo que cambie. Las incursiones en marcha siguen con la versión con la que empezaron.
- **Simulación rápida.** En un worker propio, el bot juega 3 incursiones de hasta 8 minutos con lo publicado y otras 3 con el borrador, con las mismas semillas. Después compara los minutos, la capa, cuántas vencen al primer Núcleo y cuántas mueren.

Comprueba con `rayelus`:
1. En un borrador, duplica un enemigo: sale el aviso «No sale en ningún sector…», y publicar pide marcar que lo has leído.
2. «Comparar con el bot»: al cabo de un rato sale la tabla de lo publicado frente al borrador.

## Editor de contenido, P8: los textos en el contenido

**Qué cambia.** Hay campos opcionales nuevos en `content`; no hacen falta migraciones ni configuración que publicar.
- **Los campos:** `lore` en sectores, Núcleos y enemigos; `radio` en sectores y Núcleos; `hazardNames` en sectores.
- **La simulación no los lee,** así que `SIM_VERSION` no cambia y lo publicado antes sigue valiendo tal cual.
- **El orden importa:** primero se despliega el código y después se publica contenido que use estos campos. Un servidor antiguo los rechazaría, porque el esquema es estricto.

**El código ya trae:**
- **Lectura con respaldo:** el Códice, la radio de PERKINS y los nombres de los peligros leen primero el contenido; si está vacío, usan el texto de siempre, que ahora vive en `codex/texts.ts` y `es.ts`.
- **En el panel:** cada texto vacío enseña en gris el de siempre, y lo que se escriba lo sustituye.

Comprueba con `rayelus`:
1. En un borrador, Sectores → Anillos de Escarcha, sección Textos: las cajas enseñan en gris el texto de siempre.
2. Escribe un texto propio para el Códice y pruébalo en una incursión: el Códice del juego no cambia hasta publicar.

## Editor de contenido, P9a: asistentes «Crear…»

**Qué cambia.** Solo cambia la web: no hay migraciones ni configuración que publicar.

**El código ya trae** «Crear enemigo», «Crear pasiva», «Crear reacción», «Crear anomalía» y «Crear conjunto», encima de las zonas del editor. Cada asistente va por pasos:
1. **Nombre y base.** El identificador sale del nombre. «Basado en» copia una entrada parecida.
2. **Un paso por sección de sus campos.** Cada uno cuenta sus problemas, y los textos van al final.
3. **«Dónde sale», solo en los enemigos.** Si se basa en otro enemigo, sale de inicio en los mismos sectores. Un enemigo que no sale en ningún sitio no se puede añadir.
4. **Revisión.** Muestra los problemas y el botón «Añadir al borrador», que nunca publica.

Comprueba con `rayelus`:
1. En un borrador, «Crear enemigo», basado en el ácaro: al añadirlo se abre su ficha, y sale en la Nebulosa Exterior.
2. «Crear reacción» basada en otra: la revisión avisa de que esa pareja ya reacciona.

## Editor de contenido, P9b: asistentes con piezas enlazadas

**Qué cambia.** Solo cambia la web: no hay migraciones ni configuración que publicar.

**El código ya trae:**
- **Crear Núcleo:** en «Dónde sale» se eligen los sectores donde sale por turnos como una forma más de su Núcleo (`bossCycle`).
- **Crear sector:**
  - entra antes del de temporada, porque el orden de los sectores es su dificultad;
  - en «Desbloqueo» se elige tras qué sector se abre, qué hay que conseguir y su paga;
  - el desbloqueo y la paga se guardan en la clave `sectors` del mismo borrador.
- **Crear arma:**
  - no se añade sin su evolución, que se crea en «Evolución» con su nombre y la pasiva que pide;
  - si se basa en un arma que ya evoluciona, la evolución nueva copia la suya.
- **Crear sonda:** su condición de desbloqueo va a la clave `probes` del mismo borrador.

Comprueba con `rayelus`:
1. En un borrador, «Crear sector» basado en los Anillos: queda antes de la Fisura, y publicar avisa de lo que falte.
2. «Crear arma» basada en el Pulso: «Revisión» pide su evolución; con ella entran las dos.


## Editor de contenido: menores pendientes

**Qué cambia.** Solo cambia la web. La simulación sigue igual: `contentRefs` salta las partes rotas de un borrador, y en un contenido válido da lo mismo que antes. No hay migraciones ni configuración que publicar.

**El código ya trae:**
- **Publicar espera:** antes de publicar se guarda lo último que se cambió.
- **«Dónde se usa» con el borrador roto:** sigue contando aunque otra parte del borrador esté rota.
- **Tabla de niveles:** marca la celda que tiene un problema y dice cuál es.
- **Al cambiar de entrada:** la ficha empieza cerrada.
- **Asistentes:** sus pestañas se recorren con las flechas y tienen su panel accesible.
- **Vida por nivel del equipo:** sus tres campos (cuánto crece, desde qué nivel y el techo) ya no van en «Más ajustes». El techo dice que 1000 es «sin techo».

## Menos enjambre, Núcleos más despejados y un Amplificador que se nota (SIM 1.19.0)

**Por qué.** Los jugadores contaban que «se me siguen acumulando exageradas cantidades de enemigos pequeños y me cuesta muchas veces matar a los núcleos». Medido con el bot: una sonda que no despega llega al tope de 240 enemigos vivos, y entre el 60 % y el 90 % son del enjambre; un combate contra el Núcleo que se alarga acaba rodeado.

**Qué cambia:**
- **Enjambre a raya** (`sectors[].swarm`, campo nuevo con valor por defecto). Con 60 del enjambre vivos (Ácaro, Celulita, Esquirla, Pólipo y Ascua), sus grupos dejan de salir y salen los demás. Desde el minuto 8 de la incursión salen un 10 % menos por minuto, hasta quedarse en la mitad, y su hueco lo ocupan otros. La mitad, y no el 30 %, porque calibrado (16 semillas, Nebulosa) es la única variante en la que ni el bot avanzado ni el Sifón tienen incursiones eternas. Lo publicado antes toma estos valores al desplegar.
- **Contra el Núcleo:** aparece una cuarta parte de lo de siempre (`density.bossFactor` 0,25; antes, la mitad).
- **Amplificador:** +10, +20, +35, +60 y +100 % (antes +10, +20, +30, +40 y +50 %).
- **Curación del Sifón al 1,5 %** (`healing.base`, antes 1 %), por decisión del propietario. Calibrado, 2 de cada 16 incursiones del bot avanzado vuelven a ser eternas, y él lo acepta.

**Después de desplegar:** `bossFactor`, el Amplificador y la curación ya están publicados en PRE con sus valores antiguos, así que hay que publicarlos (`sectors`, `passives` y `healing`) partiendo de lo vivo. El enjambre no hay que publicarlo: entra con su valor por defecto.

## Buzón v2, P1: el motor de regalos

**Qué cambia.**
- **Migración** `20261116190000_galaxy_gift_grants.sql`: `season_adjustments.source` acepta también `mail`.
- **Sin interfaz todavía**, y sin cambios en la simulación ni configuración que publicar.

**El código ya trae:**
- **Regalos de todo tipo** (`packages/shared/src/gifts/`): recursos (también material, componentes, señales de un evento y la moneda de la temporada), cosméticos, galaxias (rareza, acabado y un rasgo opcional), sondas, experiencia y puntos de temporada.
- **Qué impide enviar un regalo:** que no exista o ya no se pueda dar (`giftIssues`).
- **Qué lo hace grande:** pasar los límites de `mailLimits` (`bigGiftReasons`), y entonces solo lo envía un superadmin.
- **`grantGifts`**, en el servidor, da cada regalo dentro de la transacción de quien lo llama.
  - Los recursos van al libro de cuentas, con la clave `<clave>:<moneda>`.
  - Las piezas, galaxias y sondas van a la auditoría.
  - Las galaxias salen de una semilla que depende de la clave, así que la misma recogida da siempre las mismas.
- **`galaxyValues`**: el escáner, la fusión y la concesión del admin escriben ahora las galaxias igual.

## Buzón v2, P2: el correo en el servidor

**Qué cambia.**
- **Migración** `20261116190100_galaxy_mail_v2.sql`:
  - cada mensaje tiene su tipo (`type`), y los que envió antes el juego quedan como `system`;
  - cada mensaje marca si llevaba un regalo grande (`big`);
  - cada recibo puede archivarse o borrarse (`archived_at`, `deleted_at`) y guarda lo que dio cada regalo (`granted`).
- **Claves de configuración nuevas**, que entran con su valor por defecto y no hace falta publicar:
  - `mail`: la biblioteca de packs y plantillas (vacía) y los días de aviso de caducidad (3);
  - `mailLimits`: los límites de los regalos grandes. Solo la publica un superadmin.
- **Sin interfaz nueva todavía.** El panel sigue enviando monedas, polvo y señales, que el servidor lee en el formato nuevo.

**El código ya trae:**
- **Al enviar:**
  - los packs se copian de la biblioteca: lo enviado no cambia si después se edita el pack;
  - un regalo imposible no se envía (`gift_invalid`, con cuál y por qué);
  - un regalo grande solo lo envía un superadmin (`gift_needs_superadmin`, con los motivos);
  - un regalo de la temporada o de un evento hace que el mensaje caduque cuando cierran.
- **Al recoger:** cada regalo pasa por `grantGifts`, la carta guarda qué dio cada uno y la respuesta lo devuelve. Los mensajes de antes pagan con sus claves de siempre (`mail:<id>:<moneda>`).
- **En el buzón:** «Recoger todo» (`POST /mailbox/claim-all`, hasta 50 mensajes), archivar (`PATCH /mailbox/:id`), borrar (`DELETE /mailbox/:id`, nunca con un regalo sin recoger) y páginas por bandeja, archivo y tipo, con el cursor. Las webs de antes siguen viendo lo mismo.
- **Tipos automáticos:** la posventa de la tienda escribe `shop` y los referidos, `referral`.

## Buzón v2, P3: regalos visuales y el nuevo formulario de envío

**Qué cambia.** Solo la web del panel. No hay migraciones ni configuración que publicar.

**El código ya trae, en Comunicación:**
- **Tipo de mensaje:** una tarjeta por tipo, con su icono y su color (Anuncio, Regalo, Compensación, Evento, Recompensa y Personal).
- **Selector de regalos por pestañas:**
  - Recursos: todas las monedas, también las señales de los eventos abiertos y la moneda de la temporada;
  - Estilo: la galería de skins, marcos, avatares y títulos dibujados, filtrada por pieza, por origen y por nombre;
  - Galaxias: rareza, acabado, rasgo y cuántas, con una muestra a petición;
  - Sondas;
  - Progreso: experiencia y puntos de temporada;
  - Packs de la biblioteca.
- **La bandeja** reúne lo elegido, dice qué falla de cada regalo y deja quitarlo.
- **Así lo verá el jugador:** la carta con el sello de su tipo y los regalos dibujados.
- **Regalo grande:** se avisa al momento con sus motivos. Un admin no puede enviarlo; un superadmin sí.
- **La lista de enviados** dice el tipo, dibuja los regalos y marca los grandes.

**Para probarlo en PRE:** en Comunicación, envíate un mensaje de tipo Regalo con monedas, una skin y un pack. Una galaxia legendaria avisa de que es un regalo grande.

## Buzón v2, P4: la biblioteca de packs

**Qué cambia.** Solo la web del panel, más cinco dibujos de pack nuevos. No hay migraciones.

**El código ya trae:**
- **Biblioteca de packs:** es la página propia de la clave `mail` en Configuración (`/admin/configuracion/mail`). También se abre desde la pestaña Packs de Comunicación.
  - Cada pack se ve con su dibujo y lo que da.
  - Se crea y se cambia con el mismo selector de regalos que un mensaje, sin packs dentro.
  - Se apaga sin borrarlo.
  - Se publica la clave entera con su versión, un motivo y la contraseña. Si otro admin publicó antes, avisa con `config_conflict` y no pisa su versión.
- **Dibujos:** paquete, cofre, cápsula, estrella, caja de suministros y regalo. Los cinco nuevos los pinta `art/mail/paint-packs.lua` en Aseprite, con el estilo del paquete.

**Para probarlo en PRE:** Configuración → Buzón → Biblioteca del buzón. Crea un pack, publícalo y añádelo a un mensaje desde Comunicación.

## Buzón v2, P5: envío programado, plantillas y estadísticas de lo enviado

**Qué cambia.**
- **Migración** `20261116200000_galaxy_mail_schedule.sql`: los mensajes tienen `scheduled_at` (cuándo sale) y `sent_at` (cuándo salió). Los de antes quedan como enviados al crearlos.
- **Un trabajo nuevo en el servidor:** cada minuto envía los mensajes programados cuya hora ha llegado. Solo lo arranca la entrada de producción; las pruebas lo llaman directamente.
- No hay configuración que publicar.

**El código ya trae, en Comunicación:**
- **«Ahora» o «Programar»:** como mucho, 90 días después.
  - A quién llega se calcula al enviarlo, y lo envía una sola vez aunque coincidan dos servidores.
  - El regalo grande se vuelve a comprobar con el rol de quien lo escribió.
  - Uno pasado de caducidad no sale y queda en la auditoría.
  - Retirarlo antes de su hora lo cancela.
- **Plantillas de la biblioteca:**
  - «Empezar con una plantilla» rellena el tipo, el texto, los regalos y la caducidad;
  - «Guardar como plantilla» la publica en la clave `mail`, con versión, motivo y contraseña.
- **«Duplicar»** copia un mensaje enviado al formulario.
- **En la lista de enviados:**
  - barras de leídos y recogidos;
  - cuántos regalos ya tenían los jugadores y cuántos no se pudieron dar;
  - el estado Programado, con su hora.

**Para probarlo en PRE:** programa un mensaje para dentro de dos minutos. No sale en el buzón hasta su hora; después llega, con su aviso en directo.

## Buzón v2, P6: el buzón del jugador

**Qué cambia.** Sobre todo la web del jugador. El servidor solo añade datos a lo que ya respondía:
- lo recogido trae la semilla de cada galaxia, para dibujar su carta;
- el buzón trae los nombres de los eventos y de la moneda de temporada;
- el aviso en directo de un correo dice su tipo y si trae regalo.

No hay migraciones ni configuración que publicar.

**El código ya trae, en el buzón:**
- **Navegación:** Bandeja y Archivo, filtro por tipo con cuántos hay de cada uno y «Cargar más».
- **Cada mensaje** lleva el icono y el color de su tipo y las marcas «Nuevo», «Con regalo» y «Caduca pronto».
- **Acciones:**
  - «Recoger todo»;
  - «Archivar» y «Devolver a la bandeja»;
  - «Borrar», que no se puede con un regalo sin recoger.
- **Revelación de lo recogido:**
  - cada regalo aparece con su dibujo, uno tras otro;
  - lo que ya tenía el jugador lo dice;
  - las galaxias salen como su carta, con el camino a la colección;
  - con movimiento reducido, todo a la vez y quieto.
- **El aviso en directo** dice «Tienes un regalo en el buzón» cuando lo trae, con el icono de su tipo.

**Para probarlo en PRE:** envíate un regalo con una galaxia. En el buzón, «Recoger todo» enseña la revelación; «Ver en la colección» lleva a ella.

## Buzón v2, P7: documentación y lista de comprobación

**Qué cambia.**
- La documentación del buzón v2:
  - DESIGN_SYSTEM §8 vicies, con los tipos de mensaje, los regalos y los packs;
  - CONTENIDO B10, con las claves `mail` y `mailLimits`;
  - GDD §16.5;
  - las skills `galaxy-publicar-config` y `galaxy-evento`.
- Una biblioteca de ejemplo en `ops/plantillas/buzon/`.
- No hay código ni migraciones.

**Repaso de seguridad** (revisor independiente). No encontró nada crítico ni alto, y las cuatro cosas que encontró están arregladas aquí:
- Una galaxia que tarda demasiado en hacerse ya no se puede regalar: una mítica con rasgo costaba casi un segundo por galaxia al recogerla, en el servidor en vivo. Ahora una galaxia regalada sale en menos de 20.000 candidatos y, al recogerla, cada intento tiene su tope.
- Un mensaje programado no sale si quien lo escribió ya no es admin, está baneado o se borró su cuenta. Los programados pendientes salen siempre en la lista de enviados, aunque haya 50 envíos más nuevos.
- Validar un borrador de configuración cuenta para el límite de 60 acciones por minuto del admin.
- El buzón solo nombra los eventos que ya han empezado.

**Lista de comprobación en PRE** (la prueba el propietario; no se crean cuentas):
1. **Enviar un regalo de todo tipo:** en Comunicación, un mensaje de tipo Regalo para ti, con monedas, una skin, un pack y una galaxia épica. La carta de la derecha lo enseña igual que lo verá el jugador.
2. **Regalo grande:**
   - una galaxia legendaria avisa de que es grande;
   - con un admin que no sea superadmin, el botón no deja enviarlo;
   - un superadmin sí puede.
3. **Envío programado:** prográmalo a dos minutos. No sale en el buzón hasta su hora, y después llega con su aviso en directo.
4. **Recoger:** «Recoger todo» enseña la revelación, y la galaxia aparece en la colección.
5. **Archivar y borrar:** archívalo y bórralo. Un mensaje con su regalo sin recoger no se deja borrar.
6. **Biblioteca de packs:** Configuración → Buzón → Biblioteca del buzón. Crea un pack, publícalo y añádelo a un mensaje.
7. **Plantilla:** «Guardar como plantilla» y, después, «Empezar con una plantilla».

## La portada de galaxysurvivor.es (`apps/landing`)

La raíz de galaxysurvivor.es es una portada estática que sirve el mismo contenedor. El juego sigue en `/galaxy`. Plan «galaxysurvivor.es», PR 4, y la spec `docs/superpowers/specs/2026-11-17-galaxy-portada-design.md`.

**Qué es**
- Lo genera el paquete `games/galaxy/apps/landing` al compilar la imagen (`pnpm build`). Sale:
  - `/`;
  - `/aviso-legal`, `/privacidad`, `/cookies` y `/condiciones`;
  - un 404 de verdad, con noindex;
  - `robots.txt`, `sitemap.xml` y `/.well-known/security.txt`;
  - los iconos y la tarjeta para compartir (`/og/og-es-v1.jpg`).
- Va a `/app/landing-dist` (variable `LANDING_DIST` de la imagen). El servidor la sirve con `apps/server/src/landing.ts`.
- **Caché:**
  - los archivos con hash de `/static/` se guardan un año;
  - las páginas, `no-cache` con ETag.
- Las rutas que no existen fuera de `/galaxy` dan la página 404. Dentro de `/galaxy` todo sigue como antes.
- En `pre.elclub.party` no se ve: el túnel solo manda allí `/galaxy`.

**Datos del titular (aviso legal, privacidad y condiciones de compra)**
- El nombre comercial «GALAXY SURVIVOR» y `contacto@rayelus.com` ya están en las páginas.
- El nombre legal, el NIF y el domicilio **nunca van al repositorio**, que es público. Se ponen en `/opt/elclub/pre/galaxy.env`:
  - `GALAXY_LEGAL_HOLDER`: el nombre legal. Si GALAXY SURVIVOR no es una sociedad inscrita, el tuyo; GALAXY SURVIVOR queda como nombre comercial;
  - `GALAXY_LEGAL_NIF`;
  - `GALAXY_LEGAL_ADDRESS`.
- Cada uno vacío quita su línea de las páginas, y el registro avisa con `legal_identity_missing` al arrancar.
- Después de editarlo, vuelve a desplegar (ver «Despliegues sin cortes», «Aplicar un cambio de `galaxy.env`»), como con las claves de Stripe.

**El humo del despliegue**
- `preproduction.yml` comprueba además que `http://127.0.0.1:8080/` responde con un `<h1`.

**En local**
- `pnpm -C games/galaxy/apps/landing build` compila la portada.
- `node scripts/check.mjs`, desde la carpeta del paquete, la prueba en Chromium con la CSP del servidor:
  - en 1280, 1600, 1920, 2560 y móvil;
  - sin JS;
  - con movimiento reducido;
  - las legales y el 404.
  Las capturas quedan en `__shots__/`.
- **Recursos** (salidas comprometidas):
  - `python art/brand/brand.py`: los iconos;
  - `python scripts/assets.py <metraje del tráiler>`: los banners, los clips sin sonido y sus carátulas;
  - `node scripts/faces.mjs`: las caras de las galaxias del escáner;
  - `node scripts/og.mjs`: la tarjeta para compartir. Un diseño nuevo lleva una versión nueva en el nombre.

**Textos**
- `apps/landing/src/i18n/es.ts` y `i18n/legal/es.ts`. Las condiciones de compra repiten las de la tienda (`apps/web/src/copy/es.ts`, `shop.legal`): si cambian, cambian las dos y se sube `termsVersion`.
- **Otro idioma:** un diccionario nuevo con la misma forma y una entrada en `i18n/locales.ts`, con su prefijo (`/en`) y su hreflang. Las tarjetas de «Novedades» se pintan en `@galaxy/shared` (`landingNoteCards`, en español) para que el servidor las pinte igual: otro idioma necesita allí su etiqueta de versión.
- **«Novedades»:** son las tres primeras notas que leen los jugadores en ese momento (beta 1.2, L1):
  - la compilación deja el bloque entre `<!--notes-->` y `<!--/notes-->`;
  - el servidor lo rellena en cada petición con `releaseNotes` y guarda la página un minuto, con su ETag;
  - una nota con fecha futura, como la 27.01 del 1/1, sale a las 00:00 de su día en Madrid sin desplegar;
  - lo que se oculta o corrige en Administración, en Notas de versión, también llega a la portada en ese minuto;
  - si la base de datos no responde, se sirve el bloque de la compilación y el registro avisa con `landing_notes_failed`;
  - `scripts/finish.mjs` hace fallar la compilación si Vite perdiera las marcas.
  El `lastmod` del `sitemap.xml` sigue siendo el de la compilación.

## La vida da tregua del 8 al 30 (SIM 1.20.0)

**Por qué.** El propietario, el 18/11/2026: los enemigos «siguen apareciendo y acumulándose hasta un punto insostenible». Medido con el bot (SIM 1.19.0), su vida crecía más que cualquier build, sobre todo por el nivel del equipo (×1,12 por nivel desde el 22) y la capa. A partir del minuto 15–20 ya no morían a tiempo y el campo se llenaba hasta el tope: el Sifón tenía de media 348 enemigos vivos en el minuto 20, y 400 en el 40.

**Qué cambia.** Hay cuatro campos nuevos en `sectors[].scaling`, editables en Admin › Contenido › Sectores › Crecimiento de la dificultad.
- **`hpHoldFrom` (8):** desde este minuto, la vida de la fauna se queda en la que tenía entonces, aunque suban los minutos, la capa o el nivel.
- **`hpHoldUntil` (30):** desde este minuto deja de estar congelada.
- **`hpDoubleEvery` (5):** a partir de `hpHoldUntil`, la vida se dobla cada tantos minutos.
- **`hpHoldMax` (0):** tope fijo opcional para la vida congelada.

El sector, el grupo y la anomalía siguen multiplicando encima. Los Núcleos no cambian. Si `hpHoldUntil` es menor o igual que `hpHoldFrom`, no hay tregua.

**Después de desplegar no hay que publicar nada.** El contenido vivo no trae los campos y toma los valores por defecto. Para ajustarlos se publica `content` desde el editor.

**Medido (16 semillas por fila; minutos de incursión y enemigos vivos de media):**

| Sector | Perfil | Antes | Después | Vivos en el min 10 / 20 / 30 / 40, después | Llegan al límite de 50 min |
|---|---|---|---|---|---|
| Nebulosa | novato | 9,4 | 9,0 | 104 / – / – / – | 0 |
| Nebulosa | medio | 12,5 | 23,6 | 110 / 50 / 81 / 216 | 0 |
| Nebulosa | veterano | 14,3 | 38,4 | 59 / 61 / 61 / 166 | 0 |
| Nebulosa | avanzado | 17,2 | 42,7 | 44 / 53 / 78 / 119 | 1 |
| Nebulosa | Sifón | 17,3 | 42,7 | 47 / 60 / 77 / 113 | 1 |
| Fisura | medio | 9,3 | 10,5 | 80 / 73 / 58 / 142 | 0 |
| Fisura | veterano | 11,0 | 24,8 | 156 / 102 / 123 / 94 | 1 |
| Fisura | avanzado | 14,4 | 46,1 | 57 / 61 / 112 / 203 | 6 |
| Fisura | Sifón | 16,3 | 44,9 | 58 / 63 / 107 / 234 | 4 |

**Lectura de la tabla:**
- **Durante la tregua ya no se acumulan.** Hay entre 45 y 125 vivos donde antes llegaban a 236–400.
- **Quien sobrevive al minuto 8 llega lejos.** Un veterano pasa de 14 a 38 minutos.
- **Desde el 30 la vida doblada termina la incursión.** En la Nebulosa casi todos caen entre el 35 y el 50.
- **En la Fisura la tregua llega pronto:** a esa altura su vida es menor que la de la Nebulosa. Por eso el avanzado dura más en la Fisura y 6 de 16 llegan al límite. La palanca está en el editor, sin código: que se doble antes en ese sector (`hpDoubleEvery`) o que la tregua empiece más tarde (`hpHoldFrom`).

`difficulty.test.ts` (`GALAXY_CALIBRATE=1`) ya tiene estos objetivos. Además comprueba tres cosas:
- que ningún perfil pase de 45 minutos de media;
- que como mucho 2 de 16 lleguen al límite;
- que en la Nebulosa no haya más de 150 vivos de media en los minutos 20 y 30.

## Objetos en el suelo que caducan (SIM 1.21.0)

**Por qué.** El propietario, el 22/11/2026: en el mapa se acumulaban los objetos sueltos y nada desaparecía salvo al recogerlo. Con el tope lleno (`content.limits.pickups`, 1500, ×1,5 en grupo), lo nuevo se sumaba a la primera pieza igual, y lo que no tenía ninguna igual en el suelo (una moneda, un componente, una señal) se perdía.

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.21.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca.
- **`content.pickups`**, campo nuevo de la raíz, editable en Admin › Contenido › Reglas de la incursión › Objetos en el suelo:
  - los fragmentos de datos y los kits de reparación que nadie recoge desaparecen a los `lifeSeconds` (90) de caer;
  - en sus últimos `fadeSeconds` (5) parpadean, cada vez más deprisa, mientras se apagan; con movimiento reducido solo se apagan;
  - monedas, polvo, componentes, señales e imanes nunca caducan, ni lo que ya vuela hacia una sonda (por su radio de recogida o por un imán);
  - `lifeSeconds` 0 lo apaga, y `fadeSeconds` no puede pasar de `lifeSeconds` (`pickups_fade`).
- **Con el suelo lleno**, lo valioso (todo salvo la experiencia, también un kit) ocupa el hueco del fragmento más antiguo que no vuela. La experiencia se sigue sumando al primer fragmento, y esa fusión le renueva la vida. Si no hay fragmento que apartar, lo valioso se suma a uno igual o se pierde, como antes.
- **El tope por defecto pasa de 1500 a 3000** (4500 en grupo). En PRE manda lo publicado y `limits` está publicado con 1500 (`ops/launch/2026-11-16-enjambre/`), así que el tope no cambia hasta publicar `limits`.
- **Dibujo:** lo que queda fuera de la vista no tiene sprite, así que miles de piezas siguen siendo baratas. El panel de depuración (F2 › Información) dice cuántas hay en el suelo y cuántas caben.

**Partidas en grupo a medias al desplegar:** como en cada subida de `SIM_VERSION`, `recover()` y `settleFromLog` las vuelven a jugar con la simulación nueva y pueden acabar distinto. Antes de desplegar, comprueba que no hay salas en curso o acéptalo.

**Torneos:** las partidas jugadas con la 1.20.0 en un torneo en curso o en revisión dejan de poder comprobarse (`sim_version`). El panel lo avisa (`simChanged`) y se deciden en bloque. Antes de unir, mira `tournament-list` (solo lectura) y, si hay un torneo con premios en curso o en revisión, avisa al propietario y espera.

**Después de desplegar no hay que publicar nada todavía.** `pickups` no está publicado y entra con 90 y 5 en cuanto se despliega. El tope de 3000 llega con la carpeta de operación (`ops/launch/<día>-objetos-suelo/`, PR aparte, después del despliegue): `limits` tal como está vivo, con `pickups: 3000`. Se publica con `check-config` y el OK del propietario (skill `galaxy-publicar-config`). Publicar `pickups` antes del despliegue daría `config_invalid`.

**Medido** (`pickups-calibration.test.ts`, `GALAXY_CALIBRATE=1`; Nebulosa, el bot sin extraer, 8 semillas por perfil):

| Perfil | Suelo | Minutos (mediana) | En el suelo en el min 10 / 20 / 30 / 40 (incursiones vivas) | Media | Pico | Ticks con el tope lleno (media, peor) |
|---|---|---|---|---|---|---|
| novato | antes (1500, nada caduca) | 8,8 | – / – / – / – | 165 | 1292 | 0,0 % (0,0 %) |
| novato | ahora (3000, 90 s) | 8,4 | 458 (2) / 831 (1) / 1991 (1) / 2528 (1) | 269 | 3000 | 0,2 % (1,7 %) |
| medio | antes (1500, nada caduca) | 27,4 | 485 (8) / 693 (4) / 1345 (4) / 1500 (2) | 539 | 1500 | 9,5 % (25,6 %) |
| medio | ahora (3000, 90 s) | 40,5 | 300 (7) / 792 (5) / 1295 (5) / 2454 (4) | 672 | 3000 | 1,1 % (5,7 %) |
| veterano | antes (1500, nada caduca) | 39,7 | 322 (8) / 972 (8) / 1306 (7) / 1499 (4) | 792 | 1500 | 17,1 % (35,4 %) |
| veterano | ahora (3000, 90 s) | 43,2 | 341 (8) / 681 (8) / 1304 (8) / 2349 (7) | 954 | 3000 | 1,1 % (3,4 %) |
| avanzado | antes (1500, nada caduca) | 43,3 | 232 (8) / 698 (8) / 1276 (8) / 1500 (7) | 806 | 1500 | 20,2 % (26,9 %) |
| avanzado | ahora (3000, 90 s) | 44,7 | 193 (8) / 657 (8) / 1169 (8) / 1996 (7) | 915 | 3000 | 3,0 % (16,1 %) |

**Lectura de la tabla:**
- **Antes**, el medio, el veterano y el avanzado tenían el suelo de 1500 lleno entre el 9 % y el 20 % de la incursión de media (hasta el 35 % en la peor).
- **Ahora** queda lleno el 0,2–3 % de media, por debajo del 5 % en todos los perfiles. Solo una semilla del avanzado, que llega al límite de 50 minutos, pasa el 16 %. Y con el suelo lleno, lo valioso aparta un fragmento en vez de perderse.
- **La semilla del novato que llega a 45 minutos toca el tope** porque el bot nunca recoge polvo, que no caduca.
- **Las duraciones cambian porque cambia la partida** (el bot va a por la pieza más cercana). Esta tabla mide el suelo, no la dificultad: para eso está `difficulty.test.ts`.

Comprueba con `rayelus` en una incursión de prueba: F2 › Información dice «En el suelo», con el tope publicado; los fragmentos que no recoges parpadean y desaparecen al minuto y medio, y las monedas se quedan.

## Encuestas y avisos, A2: la base de datos y el panel en el servidor

**Qué cambia.**
- **Migración** `20261122115000_galaxy_popups.sql`, solo con tablas nuevas:
  - `popup_campaigns`: la ficha de cada campaña, borrador o publicada, con su versión y quién hizo qué. Publicada, la ficha ya no cambia. Solo se termina, una vez, o vuelve a borrador antes de que nadie la vea. Solo se borran los borradores;
  - `popup_views`: por cuenta, las veces que salió (3 como mucho), el día de Madrid de la última, los «Más tarde», cuándo quedó hecha y el «Ver más». Un índice único por cuenta y día garantiza un popup al día;
  - `popup_responses` y `popup_answers`: una respuesta por cuenta y campaña, y una fila por pregunta con una nota, unas opciones o un texto. Nunca cambian y solo se van con su campaña o su cuenta.
- **Rutas del panel** (`/galaxy/api/admin/popups`): lista, ficha, validar, guardar borradores, borrar, publicar (con contraseña, y un superadmin si el premio es grande), retirar antes del inicio y sin vistas, y terminar. Todo con motivo y en la auditoría (`popup.saved`, `popup.deleted`, `popup.published`, `popup.unpublished` y `popup.ended`).
- **Imágenes:** la imagen de una campaña cuenta como usada y no se puede borrar mientras tanto.
- **`ops/reset-beta.sql`** vacía también las cuatro tablas.
- **Sin interfaz ni rutas de jugador todavía.** Nadie ve nada hasta que llegue el panel y haya una campaña publicada.

**Después de desplegar:**
- en el registro del despliegue de `preproduction`, la migración aparece aplicada;
- con una sesión de admin, `GET /galaxy/api/admin/popups` devuelve `{ "popups": [], … }`.

## Encuestas y avisos, A3: las rutas del jugador y los resultados

**Qué cambia.** Sin migración: usa las tablas de A2.
- **Rutas del jugador** (`/galaxy/api/popups`, con sesión y 30 peticiones por minuto):
  - `GET /next` solo lee, así que recargar no gasta una vista;
  - `POST /:id/shown` cuenta la vista. Aquí se cumplen de verdad las reglas: 3 como mucho, nunca dos el mismo día de Madrid y un popup al día entre todas las campañas. La misma campaña otra vez el mismo día no cuenta dos veces;
  - `POST /:id/later` cuenta un «Más tarde» por vista;
  - `POST /:id/seen { clicked }` cierra una promoción;
  - `POST /:id/answer`, con `Idempotency-Key`, guarda las respuestas (los textos pasan el filtro de palabras del chat) y paga el premio con `grantGifts` y la clave `popup:<id>`. No lo cobran quien la publicó (`self`), el equipo (`staff`, la regla del buzón, que pasa a `gifts/guard.ts`) ni una cuenta creada después de publicarse (`newcomer`). Si se mostró antes del final, admite respuestas 15 minutos más.
- **Resultados en el panel:** `GET /admin/popups/:id/results` (totales y resumen de cada pregunta), `GET /:id/texts?question=&cursor=` (de 50 en 50, con el usuario) y `GET /:id/results.csv` (una fila por respuesta, 20 000 como mucho, con BOM y a salvo de fórmulas).
- **Todavía no se ve nada:** la web del jugador y el panel llegan en sus PR.

## La caída del Núcleo y la Escarcha (SIM 1.22.0)

**Por qué.** Lote 1.1 (PR5), con la demo «caída» que aprobó el propietario: derribar un Núcleo tiene que sentirse como un final, no como un enemigo más que suelta su botín.

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.22.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca. Despliega a una hora tranquila.
- **La caída:** el golpe final empieza la fase `fall`. Durante `coreFall.seconds` (7; `deepSeconds`, 9, en un Núcleo profundo) la pelea se para: no sale fauna, nadie hace ni recibe daño y se borran los disparos y las áreas. Una onda a `coreFall.wave` (360 u/s) deshace a los enemigos que quedan, sin botín ni bajas, y los que no alcanza se deshacen al estallar. Después el Núcleo estalla con el cofre, el imán y la baliza de siempre. Las cartas de mejora esperan al estallido. En grupo, la cuenta atrás de quien ha caído se para y su carta abierta conserva el plazo.
- **`content.coreFall`**, campo nuevo de la raíz, editable en Admin › Contenido › Núcleos. No está publicado en PRE, así que entra con 7, 9 y 360 en cuanto se despliega.
- **La anomalía `frost-trail` («Escarcha»)** va en `DEFAULT_CONTENT`: parte de la fauna deja placas de hielo que frenan a la sonda hasta que se derriten. Valores calibrados: `chance` 0,2, una placa cada `every` 0,5 s, `seconds` 4, `slow` 0,8 (un 20 % más lenta) y `radius` 12. **En PRE no existe todavía:** `anomalies` está publicado con `contagion`, `swarm`, `iron-static` y `rush` (leído el 2026-12-08). Llegará con la temporada que la use, publicando `anomalies` con la carpeta de esa temporada (skill `galaxy-publicar-config`, con el OK del propietario). Nadie la juega hasta entonces.
- **Web:** el espectáculo de la caída (DESIGN_SYSTEM §8 quater), la barra «Núcleo purgado» (§8 quinquies), sus sonidos, la música que baja a la mitad con sus dos remates y la línea de PERKINS al estallar. Nota de versión 1.1.

**Partidas en grupo a medias al desplegar:** como en cada subida de `SIM_VERSION`, `recover()` y `settleFromLog` las vuelven a jugar con la simulación nueva y pueden acabar distinto. Antes de desplegar, comprueba que no hay salas en curso o acéptalo.

**Torneos:** las partidas jugadas con la 1.21.0 en un torneo en curso o en revisión dejan de poder comprobarse (`sim_version`). El panel lo avisa (`simChanged`) y se deciden en bloque. El propietario dio el OK a esta subida con el torneo en marcha.

**Medido** (`difficulty.test.ts`, `GALAXY_CALIBRATE=1`, 16 semillas, prioridad baja y un hilo). La curva mide ahora el tiempo jugado, sin las caídas, que son espectáculo y no juego:
- **los combates contra los Núcleos** siguen en sus bandas (se miden hasta el golpe final, que la caída no cambia): novato 71,8 s el primero (≤ 90), medio 35,2 s (30–60) y avanzado 9–30 s por capa (≤ 90);
- **la Nebulosa:** novato 8,4 min (7–11), medio 24,8 (17,5–29,5) y avanzado 44,7 (37,5–47,5; en `develop`, sin la caída, también 44,7);
- **el único aviso:** 4 de 16 semillas del avanzado llegan al límite de 50 minutos, y el tope es 2. Sin la caída eran 2, justo en el tope: las dos que caían en el minuto 48,9 y 49,1 ahora llegan a 50, probablemente porque cada Núcleo limpia el campo. Si hiciera falta, la palanca es `scaling.hpDoubleEvery` (contenido, sin despliegue);
- **la Escarcha** (`GALAXY_ANOMALY=frost-trail`, con ella frente a sin ella):

| Perfil | Nebulosa | Escarcha | Arrecife | Forja | Fisura |
|---|---|---|---|---|---|
| novato | 0,95 | 0,95 | 0,95 | 0,89 | 1,10 |
| medio | 0,91 | 1,68 | 0,89 | 0,94 | 0,90 |

  Siete de diez llegan al 90 %. Las otras tres se quedan a 1,5 puntos como mucho, y la media es 1,01. El ruido del bot es de ±10–15 % por casilla: el 1,68 alarga la partida con el hielo en contra, y la Forja del novato dio 1,01 con un hielo más fuerte. Antes de publicarla con su temporada se puede suavizar desde el panel.

Comprueba con `rayelus` en una incursión de prueba: al derribar el primer Núcleo, la pelea se para, la barra dice «Núcleo purgado» y se vacía de luz, los enemigos se deshacen, el Núcleo estalla y su botín queda en el suelo con la baliza abierta.

## Cuatro ataques nuevos de los Núcleos y combos (SIM 1.23.0)

**Por qué.** Lote 1.1 (PR9): los Núcleos repetían los mismos once ataques. Ahora tienen cuatro más y en sus fases finales encadenan dos.

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.23.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca. Despliega a una hora tranquila.
- **Cuatro tipos de ataque nuevos** en `bosses[].phases[].patterns`, cada uno con su aviso, que se cancelan si el Núcleo queda aturdido:
  - **`gravity`, «Pulso gravitatorio»:** marca un pozo y atrae a las sondas de dentro durante `duration`. Acaba con un anillo de `count` balas. La atracción nunca pasa del 80 % de la velocidad de la sonda más lenta (con la Escarcha incluida), así que siempre se puede salir andando (`GRAVITY_CAP`, en el código). Desde SIM 1.26.0 el tope es el `cap` del patrón, si lo trae.
  - **`shadows`, «Réplicas»:** de 2 a 4 copias del Núcleo, repartidas alrededor de la sonda, que no reciben daño. Disparan sus abanicos de `shots` hacia ella a la vez que el Núcleo.
  - **`cross`, «Cruz de rayos»:** de 2 a 8 rayos que giran `turn` grados mientras queman. Usan la misma quemadura que el láser.
  - **`rain`, «Lluvia dirigida»:** `count` explosiones con aviso, una cada `step`, puestas donde estará la sonda dentro de `delay` si sigue en la misma dirección. Si te paras o cambias de rumbo al ver la marca, fallan.
- **`combo` de una fase** (`{ every, gap }` o `null`): cada `every` ataques, el siguiente sale a los `gap` segundos, con su aviso, en vez de a los `interval` de siempre. La barra del Núcleo enseña «¡Combo!» y suena un aviso propio. Un contenido publicado antes no lo lleva y juega como antes.
- **`DEFAULT_CONTENT`:**
  - La Madre Glaciar lleva cruz y réplicas.
  - La Anémona y el Yunque llevan el pulso. El Yunque lo encadena con su embestida.
  - El Eco y la Señal llevan una mezcla.
  - Las formas nuevas de la Colmena llevan lluvia o réplicas, y la Colmena Rota (`hive`), el primero de la Nebulosa, no cambia.
  - Los combos: la Nebulosa solo en la fase 3, cada 3. Los demás en la fase 2 cada 3 y en la fase 3 cada 2, todos con `gap` 0,7.
- **La caída del Núcleo** borra también las réplicas, los rayos y las explosiones de la lluvia.
- **Web:**
  - Los avisos y dibujos de los cuatro ataques en la arena, sus sonidos y las líneas de PERKINS.
  - El chip «¡Combo!».
  - En el Códice, el diagrama, el texto y los consejos de cada ataque, y la fila del combo en cada fase.
  - En Admin › Contenido › Núcleos, los campos nuevos.
  - Va en la nota de versión 1.1.

**Después de desplegar no cambia nada en PRE hasta publicar `bosses`:** en `content` manda lo publicado y lo publicado no tiene los ataques nuevos. La carpeta es `ops/launch/2026-12-08-ataques-nucleo/`. Su `content.json` lleva solo `bosses`, tal como está vivo (v18, con la vida que el propietario subió en el panel), con las fases nuevas. Se publica con `check-config` y el OK del propietario (skill `galaxy-publicar-config`). Publicarlo antes del despliegue daría `config_invalid`.

**Partidas en grupo a medias al desplegar:** como en cada subida de `SIM_VERSION`, `recover()` y `settleFromLog` las vuelven a jugar con la simulación nueva y pueden acabar distinto. Antes de desplegar, comprueba que no hay salas en curso o acéptalo.

**Torneos: hay uno con premios en curso.** El Torneo Navideño (`torneo-navideno`) va del 1/12 al 1/1 (leído en PRE con `tournament-list` el 2026-12-08). Las partidas jugadas con la 1.22.0 dejan de poder comprobarse (`sim_version`). El panel lo avisa (`simChanged`) y se deciden en bloque. **Avisa al propietario y espera su OK antes de unir.**

**Medido** (`difficulty.test.ts`, `GALAXY_CALIBRATE=1`, 16 semillas por perfil, sector a sector, prioridad baja y un hilo). Las bandas de la Nebulosa pasan:
- el novato vence al primer Núcleo en 72 s (≤ 90) en 13 de 16 partidas, con 8,4 min de incursión;
- el medio vence al primero en 35 s (30–60), con 24,5 min;
- el avanzado tarda 9–18 s por capa (≤ 90), con 44,3 min;
- ningún combate se atasca en ningún sector.

Minutos de incursión (mediana) y semillas que llegan al límite de 50 minutos, con las fases nuevas frente a las de `develop` (mismo código, `GALAXY_CURVE_TRY` con las fases de antes):

| Perfil | Nebulosa | Escarcha | Arrecife | Forja | Fisura |
|---|---|---|---|---|---|
| medio, ahora | 24,5 y 0 | 32,8 y 0 | 9,0 y 0 | 10,3 y 0 | 8,1 y 0 |
| medio, antes | 24,4 y 0 | 20,5 y 1 | 8,4 y 0 | 9,8 y 0 | 11,0 y 0 |
| veterano, ahora | 39,0 y 0 | 43,6 y 2 | 14,9 y 0 | 14,6 y 1 | 30,2 y 4 |
| veterano, antes | 40,3 y 1 | 44,1 y 2 | 17,7 y 1 | 13,6 y 0 | 24,6 y 1 |
| avanzado, ahora | 44,3 y 2 | 46,5 y 5 | 41,0 y 5 | 41,0 y 2 | 42,0 y 4 |
| avanzado, antes | 44,7 y 4 | 47,4 y 7 | 40,9 y 4 | 40,3 y 2 | 43,4 y 3 |

**Lectura de la tabla:**
- **Los avisos suaves ya estaban en `develop`.** Más de 2 semillas del avanzado en el límite en la Escarcha, el Arrecife y la Fisura, y la mediana de la Escarcha por encima del tope: con las fases de antes salen igual o peor (20 semillas en el límite frente a 18 ahora).
- **El veterano de la Fisura** pasa de 1 a 4 semillas en el límite. Es el único salto, y el avanzado del mismo sector solo pasa de 3 a 4.
- **El medio de la Escarcha** sube de 20,5 a 32,8 min, pero su reparto es de dos bloques, uno que cae hacia el minuto 10 y otro que llega al 40. La mediana salta de uno a otro con una o dos semillas, y ninguna llega al límite.
- **La palanca**, si hiciera falta, es `scaling.hpDoubleEvery` o la vida por capa (contenido, sin despliegue).

Comprueba con `rayelus` en una incursión de prueba, después de publicar `bosses`, en la Escarcha y en el Arrecife:
- en la fase 2 de la Madre Glaciar salen la cruz de rayos y las réplicas;
- en la fase 2 de la Anémona sale el pulso, que atrae sin atraparte;
- en la fase 3, la barra dice «¡Combo!» cuando encadena dos ataques.

## Más vida según el nivel de cuenta y botín que se reduce (SIM 1.24.0)

**Por qué.** Beta 1.2 (S1): un jugador de nivel alto barría los primeros sectores sin reto, y las partidas muy largas eran la mejor forma de juntar monedas. Además, los arreglos pendientes del lote 1.1 en la caída del Núcleo y en la Escarcha.

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.24.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca. Despliega a una hora tranquila.
- **`content.accountScaling`**, campo nuevo de la raíz, editable en Admin › Contenido › Reglas («Dificultad por nivel de cuenta»): la fauna y los Núcleos tienen × (1 + mín(`hpMax`, `hpPerLevel` × (nivel − `from`))) de vida, con el peso de cada uno. En grupo cuenta la media de quienes siguen en la partida. El servidor toma el nivel al empezar y lo guarda (`runs.upgrades.accountLevel`; en grupo, en cada jugador de `coop_runs.players`), y la repetición, «Comprobar», la vista en directo y la revisión de los torneos juegan con él. Las partidas de antes juegan como nivel 1.
- **`content.lootDecay`**, campo nuevo de la raíz, en la misma zona («Botín que se reduce con el tiempo»): desde el minuto de cada escalón los enemigos sueltan menos monedas (o polvo). El cofre del Núcleo, los eventos y los objetos rompibles no cambian. La primera vez, PERKINS lo dice por radio y el HUD enseña cuánto menos sueltan.
- **Los dos entran con sus valores en cuanto se despliega**, porque no están publicados en PRE: desde el nivel 5, +2 % de vida por nivel hasta +100 %; las monedas al 50 % desde el minuto 30 y al 10 % desde el 45; el polvo no cambia. Se retocan en el panel sin despliegue.
- **Qué mató a la sonda:** cada daño dice qué lo hizo (fauna, élite, Núcleo, disparo, explosión, peligro o Estática) y de quién, y el final de una partida en solitario lo envía (`death`, opcional) y en grupo lo dice la simulación del árbitro. Se guarda en `death_cause` y `death_source` de `galaxy.runs` (las columnas de «Equilibrio», E1) solo si la partida acabó en muerte, así que la columna de causas de Admin › Equilibrio deja de decir «Sin registrar» con las partidas jugadas con la 1.24.0. En una incursión de prueba con «Nivel de cuenta de prueba», la partida juega y se repite con ese nivel (`upgrades.accountLevel`) y `account_level` sigue guardando el de la cuenta.
- **Modo depuración:** en el aviso del borrador del hangar, «Nivel de cuenta de prueba» juega la incursión de prueba con otro nivel (vacío, el tuyo). Solo vale en una incursión de prueba de un admin con doble factor.
- **Arreglos (A1, A2, A4 del lote 1.1):** tras el golpe final nadie dispara ni usa reliquias en ese tick y lo creado después se borra; el pulso gravitatorio se limita con lo que la sonda anda de verdad ese tick sobre el hielo; la caída del Núcleo reinicia la cuenta de la Estática, quien cae sale del hielo y quien se levanta cuenta de cero.
- **Web:** la pastilla de monedas del HUD, la línea de PERKINS, los campos nuevos del editor y la nota de versión 1.2.

**Medido** (`difficulty.test.ts`, `GALAXY_CALIBRATE=1` con `GALAXY_ACCOUNT_LEVEL`, 16 semillas, prioridad baja y un hilo). Solo una comprobación de que nada se atasca, sin retocar valores. Los perfiles de calibración juegan con nivel 5 como mucho, así que sus bandas no cambian:

| Perfil, sector y nivel | Vida × | Mediana | Antes (nivel ≤ 5) | Combates con el Núcleo | Atascados |
| --- | --- | --- | --- | --- | --- |
| medio, Nebulosa, 30 | 1,5 | 11,7 min | 24,4 min | 49–61 s | 0 |
| avanzado, Nebulosa, 50 | 1,9 | 41,0 min | 44,7 min | 16–27 s | 0 |
| avanzado, Grieta de Señal, 55 | 2,0 | 35,1 min | 42–43 min | 54–158 s | 0 |

Ningún error y ningún combate atascado. El jugador medio de nivel alto que se queda en la Nebulosa dura la mitad, que es lo que se busca: que suba de sector. Al avanzado apenas le cambia. En la Grieta de Señal, 4 de 16 partidas llegan al límite de 50 minutos (la banda pide 2 como mucho), igual que antes de este cambio (3 o 4 de 16).

**Partidas en grupo a medias al desplegar:** como en cada subida de `SIM_VERSION`, `recover()` y `settleFromLog` las vuelven a jugar con la simulación nueva y pueden acabar distinto. Antes de desplegar, comprueba que no hay salas en curso o acéptalo.

**Torneos: hay uno con premios en curso.** El Torneo Navideño (`torneo-navideno`) va hasta el 31/12 a las 23:59. Las partidas jugadas con la 1.23.0 dejan de poder comprobarse (`sim_version`). El panel lo avisa (`simChanged`) y se deciden en bloque. **Avisa al propietario y espera su OK antes de unir.**

## Los Núcleos según el nivel de cuenta de cada sector (SIM 1.25.0)

**Por qué.** Beta 1.2 (S2): el propietario pidió el 9/12/2026 que la vida **y el daño** de los Núcleos dependan del nivel de cuenta, y que sea más estricto cuanto más difícil es el sector.

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.25.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca. Despliega a una hora tranquila.
- **`content.sectors[].coreAccount`**, campo nuevo y opcional de cada sector, editable en Admin › Contenido › Sectores › Dificultad («Núcleo según el nivel de cuenta»): `{ hpPerLevel, hpMax, damagePerLevel, damageMax }`. Los Núcleos de ese sector, también el profundo, tienen × (1 + mín(`hpMax`, `hpPerLevel` × (nivel − `accountScaling.from`))) de vida, en lugar de la de `accountScaling`, y × (1 + mín(`damageMax`, `damagePerLevel` × los mismos niveles)) de daño. El daño vale para todos sus golpes (choque, disparos, explosiones, rayos y embestidas); lo que invoca es fauna y sigue con `accountScaling`. El nivel es la media de quienes siguen en la partida, y los dos se leen al salir el Núcleo.
- **Sin publicar nada, el juego no cambia:** ningún sector lo trae, ni en `DEFAULT_CONTENT` ni en lo publicado, y sin el campo los Núcleos juegan como en la 1.24.0. Las partidas de referencia no se mueven.
- **Calculadora** (Admin › Equilibrio): columna «Daño del Núcleo», la del Núcleo de esa capa, con lo que sube respecto al sector de arriba.
- **Avisos del editor:** `sector_core_account_order` si un sector normal crece menos que el anterior en alguno de los cuatro valores (solo entre dos sectores que lo tienen), y `season_not_hardest` si el de temporada crece menos que alguno.
- **Nota de versión:** una línea más en la 1.2 «Cada sector, un reto».

**Los valores del propietario** (9/12/2026), que publica él después de desplegar. Por el panel, en cada sector (Dificultad, «Núcleo según el nivel de cuenta», «Añadir»; por nivel en %, los topes en tanto por uno), o con `publish-config content` partiendo de lo vivo, con la lista `sectors` entera (nunca desde `DEFAULT_CONTENT`). En cada sector va así:

```json
"coreAccount": { "hpPerLevel": 0.03, "hpMax": 0.75, "damagePerLevel": 0.02, "damageMax": 0.5 }
```

| Sector | `hpPerLevel` | `hpMax` | `damagePerLevel` | `damageMax` |
|---|---|---|---|---|
| `outer-nebula` | 0.01 | 0.25 | 0 | 0 |
| `frost-rings` | 0.015 | 0.375 | 0.005 | 0.125 |
| `hollow-reef` | 0.02 | 0.5 | 0.01 | 0.25 |
| `broken-forge` | 0.025 | 0.625 | 0.015 | 0.375 |
| `signal-rift` | 0.03 | 0.75 | 0.02 | 0.5 |

Con `from` 5, todos llegan a su tope en el nivel de cuenta 30. La Nebulosa da menos vida a sus Núcleos que la regla general de hoy (+25 % frente a +50 % en el nivel 30) y ningún daño de más.

**Medido** (9/12/2026, solo comprobar, sin retocar). `difficulty.test.ts` con `GALAXY_CALIBRATE`, `GALAXY_ACCOUNT_LEVEL` y `GALAXY_CURVE_TRY` con los sectores y Núcleos publicados en PRE (`ops/launch/2026-12-09-equilibrio-1-2/content.json`) más los valores de arriba; el resto, `DEFAULT_CONTENT`. 16 semillas por fila, un hilo, prioridad baja. Los combates son la mediana de cada Núcleo, en segundos.

| Perfil, sector, nivel | Mediana | Ven el 1.er Núcleo | Lo vencen | Combates c1 · c2 · c3 · c4 · c5 | Atascados | Al límite de 50 min |
|---|---|---|---|---|---|---|
| medio, `outer-nebula`, 30 | 20,0 min | 16/16 | 16/16 | 84 · 44 · 24 · 76 · 104 | 0 | 0 |
| avanzado, `signal-rift`, 30 | 24,5 min | 16/16 | 9/16 | 99 · 113 · 72 · 135 · 231 | 0 | 1 |
| avanzado, `signal-rift`, 50 | 21,0 min | 16/16 | 10/16 | 102 · 85 · 73 · 121 · 136 | 0 | 2 |
| avanzado, `signal-rift`, 30, **sin `coreAccount`** (1.24.0) | 38,7 min | 16/16 | 15/16 | 87 · 99 · 58 · 95 · 189 | 0 | 2 |

- Ningún combate atascado y ningún error. Las filas de la Fisura pasan sus bandas.
- **En la Fisura, el primer Núcleo pasa a decidir la partida:** con nivel 30, 7 de 16 avanzados mueren en él (hacia el minuto 6–8), frente a 1 de 16 sin `coreAccount`, y la mediana baja de 38,7 a 24,5 min. Es lo que pide «más estricto en los sectores difíciles». Si resulta demasiado, bastan `damagePerLevel` y `damageMax` de la Fisura.
- En la Nebulosa, el medio tarda 84 s con el primer Núcleo y la banda pide unos 45 (60 como mucho). No sale de este cambio: con estos valores su Núcleo tiene menos vida que con la regla general y ningún daño de más.
- El perfil avanzado lleva el laboratorio de antes de la 1.2, así que estos números son una referencia, no la medida final.

**Partidas en grupo a medias al desplegar:** como en cada subida de `SIM_VERSION`, `recover()` y `settleFromLog` las vuelven a jugar con la simulación nueva y pueden acabar distinto. Antes de desplegar, comprueba que no hay salas en curso o acéptalo.

**Torneos: hay uno con premios en curso.** El Torneo Navideño (`torneo-navideno`) va hasta el 31/12 a las 23:59. Las partidas jugadas con la 1.24.0 dejan de poder comprobarse (`sim_version`): el panel lo avisa (`simChanged`) y se deciden en bloque. El propietario dio su OK a esta subida durante el torneo.

## El pozo de gravedad de los Núcleos, con tope ajustable (SIM 1.26.0)

**Por qué.** Beta 1.2: el propietario pidió el 9/12/2026 que el pozo de gravedad del Núcleo y el suceso del pozo tengan «más poder (bastante) teniendo en cuenta que el jugador puede usar el dash». Hasta ahora el pulso del Núcleo nunca pasaba de 0,8 veces lo que anda la sonda más lenta (`GRAVITY_CAP`, en el código), así que siempre se salía andando.

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.26.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca. Despliega a una hora tranquila.
- **`cap`**, campo nuevo y opcional del patrón `gravity` (Admin › Contenido › Núcleos, «Tope de atracción»): lo más que tira el pozo, en veces lo que anda la sonda más lenta (de 0 a 5). Sin él, 0,8, como antes. Por encima de 1, cerca del centro ya no se sale andando: hay que usar el impulso.
- **Sin publicar nada, el juego no cambia:** ningún patrón lo trae, ni en `DEFAULT_CONTENT` ni en lo publicado. Las partidas de referencia no se mueven.
- **Textos:** el Códice, los consejos de PERKINS y el panel ya no prometen que siempre se sale andando; dicen que cerca del centro se sale con el impulso.

**Los valores del propietario** (9/12/2026), en `ops/launch/2026-12-09-gravedad/`: atracción 150 en la fase 2 y 180 en la fase 3, con `cap` 2, en todos los Núcleos. Se publican nada más desplegar. El suceso del pozo (`events.well`: atracción 160 y radio 260) no necesita esta versión y ya se publicó antes (content v22).

**Partidas en grupo a medias al desplegar:** como en cada subida de `SIM_VERSION`, `recover()` y `settleFromLog` las vuelven a jugar con la simulación nueva y pueden acabar distinto. Antes de desplegar, comprueba que no hay salas en curso o acéptalo.

**Torneos: hay uno con premios en curso.** El Torneo Navideño (`torneo-navideno`) va hasta el 31/12 a las 23:59. Las partidas jugadas con la 1.25.0 dejan de poder comprobarse (`sim_version`): el panel lo avisa (`simChanged`) y se deciden en bloque. El propietario dio su OK a esta subida durante el torneo.

## La supernova, con un solo reloj y radio máximo (SIM 1.27.0)

**Por qué.** Beta 1.2: el propietario pidió el 9/12/2026 «nerfear muchísimo» la supernova. Un jugador puede equiparse varias galaxias con supernova, cada una estallaba con su propio reloj a plena potencia (la penalización por repetir solo cuenta galaxias del mismo tipo) y su radio crecía con la potencia y el área sin tope.

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.27.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca. Despliega a una hora tranquila.
- **`relics.phenomena.supernova.extra`**, campo nuevo y opcional (de 0 a 1; Admin › Contenido › Reliquias, «Fuerza de cada supernova más»): con él, las supernovas de una sonda comparten un solo reloj. Estalla la más fuerte (la primera en orden de ranura si empatan), con su frecuencia y su elemento, y cada una de las demás le suma `extra` × su daño. Sin él, cada supernova estalla por su cuenta, como antes.
- **`relics.phenomena.supernova.maxRadius`**, campo nuevo y opcional («Radio máximo»): el radio del estallido, con la potencia y el área de la sonda incluidas, no pasa de ahí. Sin él, no tiene tope.
- **`DEFAULT_CONTENT`**: la supernova pasa a 18 de daño, 64 de radio, cada 16 s, `extra` 0,2 y `maxRadius` 140. Las partidas de referencia no llevan reliquias y no se mueven.
- **Textos:** la habilidad de la supernova en el Hangar y el Códice explica que con varias estalla la más fuerte reforzada por las demás. El Códice enseña los dos campos nuevos.

**Los valores del propietario** (9/12/2026), en `ops/launch/2026-12-09-supernova/`: el daño, el radio y la espera ya se publicaron antes (content v24, sin esta versión). `extra` 0,2 y `maxRadius` 140 se publican nada más desplegar.

**Partidas en grupo a medias al desplegar:** como en cada subida de `SIM_VERSION`, `recover()` y `settleFromLog` las vuelven a jugar con la simulación nueva y pueden acabar distinto. Antes de desplegar, comprueba que no hay salas en curso o acéptalo.

**Torneos: hay uno con premios en curso.** El Torneo Navideño (`torneo-navideno`) va hasta el 31/12 a las 23:59. Las partidas jugadas con la 1.26.0 dejan de poder comprobarse (`sim_version`): el panel lo avisa (`simChanged`) y se deciden en bloque. El propietario dio su OK a esta subida durante el torneo.

## Recompensas al máximo de nivel (SIM 1.28.0)

**Por qué.** El propietario pidió el 10/12/2026 que, cuando una sonda lo tiene todo al máximo (6 armas y 6 pasivas en su nivel tope, sin evoluciones pendientes), subir de nivel siga valiendo la pena. Hasta ahora solo salía una tarjeta, la Reparación, que curaba un 30 % fijo en el código.

**Qué cambia.** Sin migraciones. La simulación pasa a **SIM_VERSION 1.28.0**: un cliente con la web vieja en caché tiene que recargar, y una partida en grupo con versiones mezcladas no arranca. Despliega a una hora tranquila.
- **`content.capRewards`**, clave nueva en la raíz, con `.default()`. El contenido publicado antes la recibe con los valores por defecto en cuanto se despliega:
  - la Reparación cura `heal`;
  - `cards` recursos distintos salen a su lado, entre monedas, polvo y componentes, cada uno con su cantidad y su peso;
  - con `signal.chance`, el último es una señal, como mucho `signal.max` por partida (por grupo en cooperativo, y para todos).
- **Las tarjetas van al botín de la capa**, sin el recorte de `lootDecay`. Las cobran la parte de muerte, la profundidad, el rendimiento diario, el sector y los topes de siempre.
- **Servidor:** la partida en solitario lleva `capLoot` en su fin (opcional).
  - `checkRun` lo acota con `capLootUpTo`: una tarjeta por nivel pasado `capFloor`, como mucho una cada 20 s, cada recurso a su máximo. Además lo suma a los topes de botín. Lo que se pase se recorta y lleva la bandera `cap_loot` («Más recursos de los que dan los niveles»), que no castiga la partida.
  - Las señales de los niveles se pagan aparte de las de los satélites, en `payout.levels`.
  - En grupo, el árbitro da la cuenta.
  - Los resultados enseñan lo que dieron las tarjetas (`breakdown.capLoot`).
- **Admin:** Contenido › Reglas › «Recompensas al máximo de nivel». Con `cards` a 0 vuelve la tarjeta única de antes.
- **Nota de versión 1.3.** Las partidas de referencia no llegan al máximo y no se mueven.

**Valores** en `ops/launch/2026-12-10-recompensas-nivel/`: se publican de forma explícita nada más desplegar, con el OK que el propietario dio al aprobar el plan.

**Partidas en grupo a medias al desplegar:** como en cada subida de `SIM_VERSION`, `recover()` y `settleFromLog` las vuelven a jugar con la simulación nueva y pueden acabar distinto. Antes de desplegar, comprueba que no hay salas en curso o acéptalo.

**Torneos: hay uno con premios en curso.** El Torneo Navideño (`torneo-navideno`) va hasta el 31/12 a las 23:59. Las partidas jugadas con la 1.27.0 dejan de poder comprobarse (`sim_version`): el panel lo avisa (`simChanged`) y se deciden en bloque. El propietario dio su OK a esta subida durante el torneo.
