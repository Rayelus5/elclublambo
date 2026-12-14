# PRE en la SSD y los detalles pendientes del escalado

Fecha: 2026-12-15. Sigue al plan de escalado (`2026-12-14-galaxy-escalado-design.md`), ya terminado en PRE (#378–#388).

## Por qué

El propietario, el 2026-12-15:

- "necesito que creemos el plan necesario para que dejes completados todos los detalles menores pendientes de lo
  anterior, y que podamos migrar al SSD de forma correcta y sin errores"
- Antes: "no hagas nada, primero quiero que sigamos investigando para saber si es viable".

**El problema de fondo.** PRE (el CT 103) vive entero en `data-pool`, un raidz1 de 4 discos mecánicos de 1 TB que
comparte con los servicios del propietario (CT 101 y otros). Esos discos dan unas 200 lecturas pequeñas por segundo.

**Lo que lo destapó.** El despliegue de #387 tardó unos 30 minutos en vez de 1. Había que reconstruir la imagen de
la web, y leer sus dependencias de disco saturó el pool: iowait del 45 % y presión de E/S del 60 %. En esa hora,
el 1 % más lento de las peticiones del juego pasó de 2 s (en el día, menos de 0,15 s).

**Las dos partes del plan:**
- **Parte A:** cerrar los detalles menores que quedaron aplazados en los pasos 2, 3 y 4 del escalado.
- **Parte B:** mudar PRE a la SSD del servidor, con ensayo, vuelta atrás y copias pensadas para un solo disco.

## Lo medido (15/12/2026, solo lectura)

### La SSD (`local`)

| Dato | Valor |
|---|---|
| Modelo | NVMe WD PC SN730 de 512 GB, también el disco del sistema de Proxmox (LVM `pve-root`, 467 GB) |
| Libre en `local` | 372 GB (de 481); ya guarda 40 GB de discos de VM, 29 GB de plantillas e ISOs y 9,5 GB de copias manuales |
| Salud | 4 % de vida usada, 100 % de reserva, 0 errores de integridad, 42 °C |
| Uso anterior | 25,4 TB escritos y 24.266 horas encendida (unos 2,8 años): llegó usada, porque el servidor tiene menos de un año. Con el ritmo de PRE no importa |

### PRE

| Dato | Valor |
|---|---|
| Disco raíz | 80 GB con 27 GB ocupados, unos 1,08 millones de archivos, sin privilegios (uid 0 = 100000 en el host) |
| `/srv/backups` | `mp0`, 40 GB en `data-pool`: se queda en los discos duros a propósito |
| Docker | 7,2 GB de imágenes y 11,7 GB de caché de construcción, de la que se pueden liberar 9,4 GB |
| Base de datos | 85 MB; casi todo cabe en RAM, pero cada guardado espera al disco |
| Escrituras | unos 1,8 GB al día (casi todo construcciones de Docker): menos del 0,3 % de la vida de la SSD al año |
| Actividad | en 14 días, ninguna partida entre las 3:00 y las 8:00 (hora de Madrid); de 8:00 a 11:00, 3 partidas |
| Copias | cada noche a las 3:30, volcado de la base de datos y de storage a `/srv/backups`, y copia cifrada a la Storage Box de Hetzner; prueba de recuperación cada domingo. Proxmox no tiene ningún trabajo de copia del CT 103 |

### El host

16 GB de RAM: 8,5 GB disponibles y 3,3 GB de swap en uso.

## Objetivos

- PRE entero (raíz, Docker, Postgres, Prometheus y Grafana) en la SSD, con la copia ensayada antes y una vuelta atrás
  que no dependa de memoria ni de prisa.
- Que perder la SSD no cueste más de una hora de partidas, y que reconstruir PRE sea restaurar, no montar a mano.
- Cada detalle aplazado del escalado queda arreglado con su test, o resuelto con un motivo escrito.

## Fuera del plan

- Los detalles aplazados de otros planes (gacha, buzón, Códice…): siguen en sus propias notas.
- Tocar los demás CT o VM del servidor, y cambiar `data-pool`.
- Comprar o alquilar nada.

## Lo que lo haría fracasar aunque "funcione"

- Una mudanza que deje PRE apagado más de lo ensayado, o sin forma de volver.
- Llenar el disco raíz de Proxmox: `local` es el mismo sistema de archivos que el sistema del host.
- Copias de seguridad que acaben en el mismo disco que lo que copian.
- Que el propietario tenga que escribir a mano órdenes largas en el host.

## Parte A: los detalles pendientes del escalado

Cada fila se arregla con su test (TDD) salvo las marcadas.

### Despliegues sin cortes (paso 4b)

| Detalle | Qué se hace |
|---|---|
| M3: el chat de sala que se envía durante un relevo no llega en vivo | El color que drena, después de mover sus sockets, reenvía cada aviso en vivo por Postgres (`NOTIFY galaxy_live`), y el color activo lo entrega a sus sockets. Vale para el chat y para cualquier aviso en vivo del color viejo |
| M4: la comprobación de la portada puede fallar con EPIPE si crece de 64 KB | Se descarga a un archivo y se busca en él |
| M5: ninguna alerta si el color activo cae mientras el viejo drena, ni si un color se queda corriendo | `ct-stats` lee `/opt/elclub/pre/galaxy/activo` (montado de solo lectura) y publica qué color es el activo. Alertas nuevas: el color activo no responde durante 1 minuto (crítica), y los dos colores llevan corriendo más de 50 minutos (aviso) |
| M8: sin el archivo `activo` y con un color corriendo, el despliegue lo trataría como viejo | `desplegar.sh` deduce el activo de `rutas.caddy` (lo que sirve el portero); si no puede, para sin tocar nada |
| M10: un color viejo atascado más de 30 s podría ver una partida viva pagada como interrumpida | Cada servidor late en una tabla nueva, `galaxy.servers`, y cada partida en grupo apunta quién la juega (columna nueva con null en `coop_runs`). `recover()` solo paga las partidas cuyo dueño lleva 60 s sin latir; las de antes, sin dueño, siguen la regla de hoy. Migración compatible con el color viejo |
| M11: el panel solo ve las salas del color activo durante un relevo | "Salas en vivo" añade las partidas en curso de la base de datos que no están en este color, marcadas como del servidor anterior. Para verlas en directo, el portero lleva `?color=` al color que la juega (sigue pidiendo sesión de staff) |

### Árbitros en hilos (paso 4a)

| Detalle | Qué se hace |
|---|---|
| `postMessage` sin proteger | Un error al enviar deja caer solo esa partida, con su log |
| En modo sin hilos, `ending()` va fuera del `try` del reloj | Entra en el `try` |
| La muerte de un hilo no pasa su error y deja un log por partida | Pasa el error, y un solo log por hilo |
| `hasLeft` y `ended` llegan tarde del hilo: un abandono puede contarse mal | Al acabar, manda lo que dice el hilo sobre quién se fue |
| Al apagar, el hilo sigue jugando después de su foto | Se para al hacer la foto |
| Si `coop.close()` falla, el grupo de hilos no se cierra | `finally` |
| Las cifras ordenan hasta 3.600 tiempos por partida y segundo, y el reloj de 16 ms corre también para las partidas en hilos | Cubetas fijas en vez de ordenar, y el reloj principal solo para las partidas sin hilo |
| Sin tests de servicio para la caída, la desincronización y los espectadores | Se añaden |
| `class Proxy` tapa el `Proxy` global | Pasa a llamarse `ProxySocket` |
| Un mensaje que no se puede copiar entre hilos (hoy todo es plano) | Lo cubre la primera fila |

### Sala de espera, servidor (paso 3)

| Detalle | Qué se hace |
|---|---|
| `hasRoom` recorre la cola en cada 503 | Basta con mirar si está vacía |
| `position(id)` ordena toda la cola en cada conexión | El orden se guarda y solo se rehace al cambiar la cola |
| Los errores del reloj se tragan sin log | Log de error |
| Sin tope de sockets de cola por cuenta | 3 por cuenta; el cuarto se cierra con su código |
| Un socket que cierra después de recrearse su sitio descuenta del sitio nuevo | Cada sitio lleva su generación |
| La sala salió activada a 500 antes de tener pantalla | Ya resuelto: la pantalla está en #384 y el tope es 1.200 |
| Los 503 de la cola cuentan como errores 5xx en el panel | Se cuentan aparte (motivo `queue`) |
| Los números de `queueHint` no pasan por `fmt` | Pasan por `fmt` |
| Cerrar sesión con pase guarda el sitio 2 minutos y deja `gs_adm` y `gs_q` | Cerrar sesión libera el sitio y borra las dos cookies |
| `gate.ts` y `maintenance.ts` llevan dos listas de rutas abiertas a mano | Una sola lista compartida |

### Sala de espera, pantalla (paso 3)

| Detalle | Qué se hace |
|---|---|
| `navigate` en las dependencias corta el socket con Atrás o Adelante, y puede repetir el sonido del turno | Ref estable |
| "Salir de la cola" deja el sitio 60 s en el servidor y `gs_q` 3 minutos | Una petición para salir de la cola que libera el sitio y borra la cookie |
| `HEAD /galaxy/api/health` no está en la lista abierta del mantenimiento | Entra con la lista compartida |
| Sin tests del cambio de pantalla en la App, de admitir más el latido de 60 s con un solo sonido, ni de salir con una petición en vuelo, y un espía de `visibilityState` que no se deshace | Se añaden, y se deshace el espía |
| El puesto no se anuncia a lectores de pantalla y la decoración del radar no está oculta | Región `aria-live` educada que anuncia el puesto al cambiar (como mucho cada 30 s) y decoración con `aria-hidden` |

### Métricas y prueba de carga (pasos 2 y 3)

| Detalle | Qué se hace |
|---|---|
| `prom-client` está obsoleto: npm dice "replaced by `@prometheus-io/client`" | Se cambia a `@prometheus-io/client` y pasan los tests de métricas. Si su API cambia más que el nombre, se decide en la ejecución (decisión escrita) |
| Alertmanager abre su puerto de cluster (`:9094`) sin usarlo | `--cluster.listen-address=` vacío |
| Grafana escribe dos errores al arrancar por carpetas de provisión que faltan | Se crean vacías |
| La prueba de carga cuenta peticiones fuera de la ventana de medida | Solo dentro |
| No maneja reinicios de contadores ni lecturas fallidas, y `counterDelta`, los reinicios y `[::1]` no tienen tests | Se manejan y se prueban |
| Su README: archivos en la raíz, una lista de cuentas vieja que rompe el login, `127.0.0.1` frente a `localhost`, `--accounts` y `--out` sin documentar, y la imagen nunca se borra | Se arregla cada uno |
| `@types/ws` pasó a rango con `^` | Versión fija, como estaba |
| El plan todavía dice `tools/load` | Se corrige |
| Movimientos a unos 10 Hz en vez de 60 y entradas escasas del bot | **No se cambia** (decisión): las medidas de PRUEBA_DE_CARGA.md ya cuentan con ello y no hay otra prueba prevista; queda escrito como límite conocido |

### Encontrado hoy

| Detalle | Qué se hace |
|---|---|
| Cambiar un archivo de la raíz que la web no usa (`.gitattributes` en #387) reconstruye la imagen de la web desde cero | `.dockerignore` deja fuera `.gitattributes`, `.gitignore`, `AGENTS.md`, `CLAUDE.md`, `INSTRUCCIONES_PROYECTO.md` y `README.md`, con un test que lo vigila |

## Parte B: PRE a la SSD

### Enfoques

1. **Mudar el disco entero con la orden de Proxmox `pct move-volume`** (elegido).
   - Con el CT apagado, Proxmox copia su disco a `local` como imagen `raw` con ext4, y se arranca desde ahí.
   - El disco viejo queda intacto como "disco no usado", así que volver es instantáneo.
   - Coste: PRE está apagado mientras dura la copia. Con un millón de archivos en discos mecánicos se estiman entre
     15 y 45 minutos, y el ensayo lo mide antes.
2. **Copia en dos pasadas con `rsync` a mano:** copiar con PRE encendido y apagarlo solo para lo que cambió (unos
   minutos de corte).
   - Descartado: replica a mano lo que hace Proxmox (formato, dueño de la raíz sin privilegios, ACL, atributos) y
     cualquier fallo ahí sale al arrancar.
   - Con cero partidas de 3:00 a 9:00, ahorrar 30 minutos no compensa el riesgo. Si el ensayo pasara de 60 minutos,
     se vuelve a mirar.
3. **Solo Docker a la SSD** (un segundo disco montado en `/var/lib/docker`).
   - Descartado: Postgres vive en `/opt/supabase/docker/volumes/db`, en la raíz, y seguiría en los discos lentos.

### El script del host: `deploy/preprod/host/pre-ssd.sh`

**Por qué un script.** Para que el propietario no escriba órdenes largas en Proxmox. Lo ejecuta él, una fase cada
vez, y me pega lo que sale.

- **Cómo llega al host.** El despliegue de PRE lo copia en `/opt/elclub/pre/host/`, y en el host se trae con
  `pct pull 103 /opt/elclub/pre/host/pre-ssd.sh /root/pre-ssd.sh`.
- **Tests.** Se prueba como `desplegar.sh`, con `pct`, `pvesm`, `zfs`, `smartctl`, `curl` y `systemd-run` falsos,
  y pasa shellcheck en CI.

**Fases:**

1. **`comprobar`** (solo lee). Para con un motivo claro si algo no está bien.
   - CT 103 corriendo, sin bloqueo, con la raíz en `data-pool`.
   - `local` admite contenedores; si no, dice la orden exacta.
   - El tamaño lógico del disco (`logicalused`, sin la compresión de ZFS) cabe en sus 80 GB.
   - Tras la mudanza quedarían al menos 100 GB libres en `local`: el disco del CT puede llegar a ocupar sus 80 GB, y
     el disco de la VM macOS puede crecer.
   - SMART bien: menos del 50 % de vida usada y 0 errores.
   - Si `fstrim.timer` está activo; solo lo dice.
2. **`ensayo`** (sin apagar nada).
   - Mide cuánto se tarda en leer todo el disco de PRE: `tar` del disco montado hacia `wc -c`, sin escribir nada.
     Ralentiza los discos mientras dura, así que va a una hora sin jugadores.
   - Da el corte estimado: lo medido más 5 minutos de apagar y arrancar.
3. **`migrar`.**
   - Se lanza con `systemd-run`, así que cerrar la ventana o perder la conexión no la para. Va escribiendo en
     `/root/pre-ssd/migrar.log`.
   - Por orden:
     1. Para si hay alguien conectado o una partida en grupo (`galaxy_online_players` y `galaxy_coop_runs`, leídos
        con `pct exec`).
     2. Copia de la base de datos al momento: local y fuera de casa.
     3. Borra la caché de construcción que no se usa (`docker builder prune -af`): unos 9 GB y muchos archivos menos
        que copiar.
     4. Guarda la configuración del CT en `/root/pre-ssd/103.conf.antes`.
     5. `pct shutdown 103`, con hasta 5 minutos de margen.
     6. `pct move-volume 103 rootfs local`, guardando el disco viejo.
     7. `pct start 103` y espera hasta 6 minutos a que respondan el juego (por el portero), la web y la portada,
        dentro del CT y desde internet.
   - **Si algo falla después de apagar,** vuelve solo: apaga, restaura la configuración guardada, que apunta al disco
     viejo y sin tocar, deja la imagen nueva como "no usada", arranca y comprueba.
4. **`volver`.**
   - **Por defecto,** la vuelta instantánea al disco viejo. Pierde lo que se jugó desde la mudanza, así que pide
     confirmarlo, y solo tiene sentido en las primeras horas.
   - **Con `--copiando`,** copia el disco de la SSD de vuelta a `data-pool` (otro `move-volume`) sin perder nada, con un
     corte como el de la mudanza.
5. **`limpiar`** (pasados al menos 7 días).
   - Borra el disco viejo de `data-pool` y comprueba que ya no está.
   - Se niega si el CT no corre desde la SSD.
6. **`copias`.** Prepara las copias del CT (siguiente apartado).

### Las copias después de la mudanza

**Hoy, si se rompe la SSD se pierde a la vez el sistema de Proxmox y PRE.** Lo que hay que recuperar entonces vive en
los discos duros y fuera de casa:

| Copia | Qué | Dónde | Frecuencia | Cambio |
|---|---|---|---|---|
| Volcado de la base de datos | El juego y la web | `/srv/backups` (discos duros) | Cada hora, guardando 48 | Nuevo. `elclub-pre-backup` pasa al repo con un modo `hora` |
| Volcado y storage | Lo de hoy | `/srv/backups` y Storage Box | Cada noche | Igual que ahora |
| El CT entero | Sistema, Docker y configuración | `data-pool/copias-ct` (discos duros), guardando 4 | Domingos a las 5:30 | Nuevo, con `vzdump` en modo `stop`: unos 3–5 minutos apagado, a una hora sin partidas |

**`pre-ssd.sh copias` prepara la copia semanal del CT:**
1. Crea el dataset `data-pool/copias-ct`.
2. Lo da de alta como almacenamiento de copias (`pvesm add dir … --content backup --is_mountpoint 1`).
3. Crea el trabajo semanal (`pvesh create /cluster/backup`).

**Si se rompe la SSD,** la recuperación queda escrita en `docs/deploy/preproduccion-homelab.md`:
1. Instalar Proxmox en un disco nuevo e importar `data-pool`.
2. `pct restore` de la última copia del CT.
3. Recuperar el volcado de la última hora.

Se pierde como mucho una hora de partidas.

### La ventana

1. **Ensayo, un día antes y a una hora sin jugadores.**
   - Un `pct reboot 103` comprueba que todo arranca solo: es el primer reinicio con portero y colores. Corte de unos
     2 minutos.
   - Después, `pre-ssd.sh ensayo`, que no corta.
2. **Mudanza.** Un día entre semana que elija el propietario, entre las 3:00 y las 9:00 (cero partidas en 14 días).
   - Sin aviso en el juego: no hay nadie a esas horas, y el script no apaga si hay alguien conectado.
   - Nunca el 31/12, último día del Torneo Navideño, ni el 1/1, que empieza la temporada 3.
3. **Después de la mudanza, yo compruebo desde PRE, solo leyendo:**
   - el disco (ext4 sobre loop);
   - los contenedores, el portero y Prometheus;
   - las latencias.
   Y en el siguiente despliegue, cuánto tarda.

## Tras la revisión del diseño (2026-12-15)

Un revisor leyó el diseño sin la conversación. Sus seis preguntas las decido yo así:

1. **Estado real del host (leído en Proxmox):**
   - Sin instantáneas, sin discos `unusedN` y sin `bwlimit`.
   - `rootfs` lleva `size=80G`, y `mp0` no tiene `backup=1`, así que la copia semanal no se lleva `/srv/backups`.
   - `local` ya admite contenedores, y `fstrim.timer` está activo en el host.
   - El disco ocupa 37,6 GB sin comprimir (26,6 GB en ZFS, a 1,66x).
   - El script **encuentra cada disco por su nombre, nunca por su número de hueco**, y se niega a seguir si hay
     instantáneas.
2. **El script nunca sale del CT.** Se copia al host desde el commit integrado en `develop`, comprobando su SHA-256,
   a `/root/pre-ssd/`. Desaparece la instalación en `/opt/elclub/pre/host/`: así, quien pueda escribir dentro de
   PRE no tiene cómo ejecutar nada como root en el host.
3. **Avisos del host.** `copias` crea en Proxmox un destino de avisos (webhook al mismo Discord que Alertmanager,
   leído de PRE sin imprimirlo) y una regla para los errores de las copias. `onboot: 1` ya está puesto en el CT 103.
4. **El ensayo es una copia de verdad, hecha por Proxmox.** Instantánea `ensayo-ssd` del CT 103 y
   `pct clone --full` a `local` en el CT 9103, que nunca se arranca: sin red y con `onboot` a 0 en cuanto existe.
   Después se cuentan sus archivos frente a la instantánea, y se borran el clon (solo si su nombre es `ensayo-ssd`)
   y la instantánea. Mide el tiempo con el mismo código que la mudanza.
5. **Si se rompe la SSD.**
   - La copia semanal guarda también en `data-pool/copias-ct/host/` la red, `storage.cfg`, `jobs.cfg` y la
     configuración del CT 103.
   - La guía explica cómo volver a dar de alta `data-pool`, `pct restore`, cómo devolver `mp0` al volumen de copias
     que sobrevive y cómo recuperar el volcado de la última hora.
   - Después hay que volver a desplegar `develop`.
6. **Recorte del disco.** Un cron semanal del host ejecuta `pct fstrim 103` (domingos a las 6:30, después de la
   copia), para que la imagen no crezca con las construcciones de Docker.

**Además:**
- `limpiar` se programa sola: un cron diario del host la ejecuta con `--auto`. No hace nada antes de 7 días; después
  borra el disco viejo, que encuentra por su nombre exacto, solo si PRE corre desde la SSD y responde, y luego se
  borra a sí misma.
- B1 y B2 van en un solo PR (`chore/pre-ssd`), porque se usan juntas esta noche.

## Lo que decide el propietario

Decidido el 2026-12-15:
- Me da acceso a Proxmox para hacerlo todo yo: "la mudanza puedes hacerla cuando quieras, no hay jugadores activos".
- La copia semanal, sí: "con tal de que no se acumulen archivos y lo montemos todo bien por mi perfecto".
- "Hay que tomar siempre las decisiones más seguras y con mayor sentido común teniendo en cuenta nuestra situación y
  recursos".

## Orden

| Paso | Rama | Contenido |
|---|---|---|
| B1 | `chore/pre-ssd` | El script con sus tests, su instalación en `/opt/elclub/pre/host/`, la sección "El disco" en DEPLOY_PRE y "Si se rompe la SSD" en la guía del homelab |
| B2 | `chore/pre-copias-cada-hora` | `elclub-pre-backup` al repo con el modo `hora`, su cron y su prueba |
| A1 | `fix/galaxy-despliegue-menores` | M4, M5, M8, Alertmanager, Grafana y `.dockerignore` |
| A2 | `fix/galaxy-relevo-servidores` | M3, M10 y M11, con su migración |
| A3 | `fix/galaxy-arbitros-menores` | Los nueve del paso 4a |
| A4 | `fix/galaxy-sala-de-espera-menores` | Los quince de la sala de espera |
| A5 | `chore/galaxy-metricas-y-carga` | `@prometheus-io/client` y la prueba de carga |

- **B1 y B2 van primero:** el propietario los necesita para el ensayo, y la parte A sigue mientras tanto.
- **Pasos a mano.** Los del propietario van a `C:\Users\rayel\Downloads\Galaxy Survivor - pasos a mano (SSD).txt`:
  instalar las copias de cada hora, `comprobar`, el ensayo, la mudanza, `copias` y `limpiar`.
- **Cada PR:**
  - va a `develop`, con merge solo con todo en verde;
  - después se vigila el despliegue `preproduction`;
  - no sube `SIM_VERSION`, porque el torneo corre hasta el 31/12;
  - lleva nota de versión solo si el jugador nota algo: el anuncio del puesto para lectores de pantalla y el chat de
    sala durante un relevo (una nota por día).

## Decisiones mías

| Decisión | Por qué | Coste si me equivoco |
|---|---|---|
| Mudanza con `pct move-volume` en una pasada | Es la orden de Proxmox, con vuelta instantánea | Un corte de 15–45 minutos a una hora sin partidas |
| El volcado de cada hora va a los discos duros, no a la SSD | Una copia nunca vive en el disco que copia | Ninguno |
| Copia semanal del CT en modo `stop`, no `suspend` | Es la más consistente, y además ensaya cada semana que PRE arranca solo | 3–5 minutos de corte los domingos a las 5:30, si el propietario la quiere |
| Sin aviso en el juego antes de la mudanza | A esa hora no hay nadie y el script se niega si hay alguien | Un jugador madrugador ve el juego caído un rato |
| La IP de casa que ya está en DEPLOY_PRE.md se queda como está | Es una IP privada (192.168.x) que no sirve desde fuera, y ya está en el historial | Ninguno práctico |
| Movimientos a 10 Hz de la prueba de carga sin cambiar | Ya está medido y no hay otra prueba prevista | Si se repite la prueba, mide algo menos de lo real en red |
