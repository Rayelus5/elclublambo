# Galaxy Survivor: ruta a producción y pruebas de carga

Este documento recoge lo que falta para llevar la beta a producción (GDD §18 y M8). También dice qué tienes que decidir tú antes de tocar `main`. Nada de esto se ha hecho todavía: `main` y producción siguen sin el juego.

## Lo que hay que decidir

1. **Dónde vive el servidor del juego.** Vercel no puede alojar Fastify con WebSocket (el chat), así que el juego necesita un servidor aparte. El rewrite de `/galaxy/:path*` en Vercel apuntará a él.

   | Opción | A favor | En contra |
   |---|---|---|
   | **Proxmox de casa con un túnel de Cloudflare de producción** (como PRE, con otro nombre) | Coste cero. El mismo despliegue que PRE, ya probado. | Depende de la luz y la conexión de casa. El bloqueo de LaLiga a las IP de Cloudflare deja el juego sin acceso durante los partidos, igual que PRE. |
   | **VPS pequeño** (2 vCPU, 4 GB) | Disponible siempre, sin cortes por el fútbol. Mismo `docker-compose`. | Unos 5–10 € al mes y otro sitio que mantener. |

   Recomendación: un **VPS** para la beta con amigos, porque los cortes de LaLiga en PRE han sido frecuentes. PRE puede seguir en casa.

2. **Los datos de la beta.**
   - **Conservarlos:** las cuentas, colecciones y temporadas de PRE pasan a producción.
   - **Empezar de cero.**

   Todo se ha construido como datos de producción (libro de movimientos, migraciones serias, versiones de configuración), así que las dos opciones están abiertas.

3. **Cuándo fusionar `develop` en `main`.** Al fusionar, el esquema `galaxy` se crea vacío en el Supabase de producción (aceptado en el GDD). Hasta que el servidor esté en marcha, el rewrite de Vercel no debe publicarse.

## Pasos cuando lo decidas

1. Fusionar `develop` → `main`, con tu visto bueno.
2. En el Supabase de producción:
   - aplicar las migraciones;
   - crear el rol `galaxy_api` con su contraseña, como el paso 1 de `DEPLOY_PRE.md`.

   Límites del plan Free:
   - **Conexiones:** el servidor usa un pool pequeño.
   - **500 MB:** la retención diaria de M8b borra las entradas grabadas a los 30 días y el chat a los 90.
3. En el servidor elegido:
   - `docker compose` con la imagen del juego y `galaxy.env` (base de datos, `GALAXY_TOTP_KEY` nueva, `GALAXY_PUBLIC_ORIGINS=https://www.elclub.party`);
   - el túnel o el proxy con HTTPS.
4. En Vercel: el rewrite de `/galaxy/:path*` al servidor del juego.
5. Crear los admins por SSH (`node dist/cli.js create-admin`), nunca desde aquí.
6. Pasar la prueba de carga en una máquina igual a la de producción, con su propio contenedor del juego y la base de
   datos de usar y tirar del `README.md` del generador. Nunca con el `DATABASE_URL` ni la configuración de producción:
   la prueba crea cientos de cuentas y publica configuración de prueba.

## Pruebas de carga

El generador de `apps/server/load/` pone bots que juegan como jugadores: en los menús, en solitario y en salas de 4.
Sube en escalones de cada vez más gente y mide la latencia, los errores y lo que gasta el servidor. Solo se lanza contra
`localhost`. Su `README.md` explica cómo montar el entorno.

La medida del 2026-12-14 está en `docs/PRUEBA_DE_CARGA.md`:
- Lo que se acaba primero es el núcleo del proceso, y las partidas en grupo son lo que más pesa.
- En PRE, 10 salas llenas a la vez bastan para llenarlo. Con 6, aguanta unos 800 jugadores.
- Hasta tener los árbitros en hilos aparte: `admission.maxOnline` en 500 y `coop.maxRooms` en 6.
