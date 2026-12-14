# PRE en la SSD (parte B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un script de host probado (`deploy/preprod/host/pre-ssd.sh`) que comprueba, ensaya, muda PRE (CT 103) a la SSD con vuelta atrás automática y deja montadas sus copias, más el volcado de la base de datos cada hora.

**Architecture:**
- El script es bash para el host de Proxmox, con una fase por orden.
- Todo lo de Proxmox pasa por `pct`, `pvesm`, `pvesh`, `zfs` y `smartctl`, que en los tests son falsos y van en el PATH: apuntan lo que se les pide y contestan desde archivos.
- `elclub-pre-backup` pasa del heredoc de la guía al repo, con un modo `hora`.

**Tech Stack:** bash, Proxmox VE 9.1 (`pct`, `pvesm`, `pvesh`, `vzdump`), ZFS, Vitest (tests de la raíz, `tests/unit/deploy`), shellcheck en CI.

**Spec:** `docs/superpowers/specs/2026-12-15-galaxy-pre-ssd-y-menores-design.md` (parte B y "Tras la revisión del diseño").

## Global Constraints

- Variables con valor por defecto, para que los tests apunten a carpetas temporales:

  | Variable | Por defecto |
  |---|---|
  | `PRE_CT` | `103` |
  | `PRE_CLON` | `9103` |
  | `PRE_DESTINO` | `local` |
  | `PRE_ORIGEN` | `data-pool` |
  | `PRE_ESTADO` | `/root/pre-ssd` |
  | `PRE_CONF_DIR` | `/etc/pve/lxc` |
  | `PRE_SSD_DEV` | `/dev/nvme0n1` |
  | `PRE_PUBLICO` | `https://galaxysurvivor.es` |
  | `PRE_CRON_DIR` | `/etc/cron.d` |
  | `PRE_COPIAS_DIR` | `/data-pool/copias-ct` |

- **Discos por nombre:** cada disco se busca por su volid exacto, nunca por su hueco (`unused0`).
- **Lo que solo se borra con su nombre comprobado:**
  - el clon, solo si su `hostname` es `ensayo-ssd`;
  - la instantánea, solo si se llama `ensayo-ssd`;
  - el disco viejo, solo si su volid coincide con el anotado en `$PRE_ESTADO/migrado`.
- **Nunca se imprime el webhook de Discord.**
- **Mensajes en español** con el prefijo `pre-ssd:`. Errores a stderr y salida 1.
- Los comentarios del código en inglés.
- Commits y PR en español. La nota de versión no cambia: el jugador no ve nada nuevo.
- **Nunca `zfs rollback` ni `zfs destroy` directos:** solo `pct delsnapshot`, `pct destroy <clon>` y `pvesm free <volid anotado>`.

## Review Focus

- Una caída de SSH a mitad de la mudanza: `migrar` corre en `systemd-run` y su vuelta atrás no depende de la terminal.
- Un `pct move-volume` que falla a medias deja la configuración intacta: se arranca otra vez en el disco viejo, sin vuelta atrás de configuración.
- Prometheus no contesta al mirar los jugadores: se para, sin apagar nada.
- `limpiar --auto` antes de 7 días, o con PRE caído: no borra nada y no quita su cron.
- `copias` ejecutado dos veces no duplica el almacenamiento, el trabajo, el destino de avisos ni la regla.

---

### Task 1: `pre-ssd.sh` base, `estado` y `comprobar`

**Files:**
- Create: `deploy/preprod/host/pre-ssd.sh`
- Create: `tests/unit/deploy/pre-ssd.test.ts`
- Modify: `.github/workflows/monitoring-check.yml` (shellcheck también de `deploy/preprod/host/*.sh` y `deploy/preprod/backup/elclub-pre-backup`)

**Interfaces:**
- **Produces:**
  - Las órdenes: `pre-ssd.sh estado|comprobar|ensayo|migrar|volver|limpiar|copias`.
  - Las funciones internas, que el resto de tareas usan:

    | Función | Qué devuelve |
    |---|---|
    | `conf_valor <clave>` | El valor de esa clave en `pct config $PRE_CT` |
    | `volid_de <linea>` | El volid, la parte antes de la primera coma |
    | `salud` | 0 si el juego (portero `:8080/galaxy/api/health` con `"ok":true`), la web (`:3000/`) y la portada (`:8080/`) responden dentro del CT con `pct exec`, y la salud pública también |
    | `jugadores` | Imprime `online coop` desde Prometheus, con `pct exec … docker exec elclub-pre-prometheus-1 wget -qO-` |

  - **Con los falsos de los tests:**
    - `pct config ID` lee `$PRE_CONF_DIR/ID.conf`;
    - `pct exec` contesta según `$FAKE`;
    - todo queda apuntado en `$FAKE/log`.

- [ ] **Step 1:** Escribir los tests de `comprobar`. Con `103.conf` en `data-pool`, sin instantáneas, con `local` con 372 GB libres y SMART bien, cada uno comprueba lo suyo:

  | Test | Qué comprueba |
  |---|---|
  | 'comprobar da todo listo con el CT en los discos duros y sitio en la SSD' | Sale 0 e imprime `pre-ssd: todo listo` |
  | 'comprobar se niega si el CT tiene instantáneas' | Sale 1 y nombra la instantánea |
  | 'comprobar se niega si el CT está bloqueado' | Con `lock: backup` en la configuración, sale 1 |
  | 'comprobar se niega si no quedarían 100 GB libres en la SSD' | Con `local` a 150 GB libres, sale 1 |
  | 'comprobar se niega si la SSD no está sana' | Con `Percentage Used: 60%`, o con errores de integridad mayores que 0, sale 1 |
  | 'comprobar dice que ya está hecho si el CT ya vive en la SSD' | Con `rootfs: local:103/vm-103-disk-0.raw,size=80G`, sale 0 con `ya está en la SSD` |
  | 'comprobar se niega si el disco sin comprimir no cabe' | Con `logicalreferenced` por encima del 90 % de `size=80G`, sale 1 |

- [ ] **Step 2:** Ejecutar `pnpm exec vitest run tests/unit/deploy/pre-ssd.test.ts`. Esperado: FALLA, porque el script no existe.
- [ ] **Step 3:** Implementar el script con `set -euo pipefail`, las funciones de Interfaces, `estado` (imprime `pct status`, la configuración y las últimas 20 líneas de cada registro en `$PRE_ESTADO`) y `comprobar`. Leer el espacio libre con `pvesm status --storage $PRE_DESTINO` (KiB disponibles, columna 6) y la salud con `smartctl -H` y `smartctl -A`.
- [ ] **Step 4:** Volver a ejecutar el test. Esperado: PASA. Pasar también `shellcheck -S warning` si hay shellcheck (si no, lo hace CI).
- [ ] **Step 5:** Commit `chore(deploy): pre-ssd.sh comprueba si PRE se puede mudar a la SSD`.

### Task 2: `ensayo`

**Files:** el script y el test de la tarea 1.

**Interfaces:**
- **Consumes:** `comprobar` y `conf_valor` (tarea 1).
- **Produces:** `$PRE_ESTADO/ensayo.txt` con `segundos=<n>`, `archivos_origen=<n>` y `archivos_copia=<n>`.

- [ ] **Step 1:** Escribir los tests:

  | Test | Qué comprueba |
  |---|---|
  | 'el ensayo copia con Proxmox a un clon que nunca arranca y lo borra' | Orden exacto en el registro: `pct snapshot 103 ensayo-ssd`, después `pct clone 103 9103 --snapname ensayo-ssd --full 1 --storage local --hostname ensayo-ssd`, después `pct set 9103 --onboot 0 --delete net0`, `pct mount 9103`, `pct unmount 9103`, `pct destroy 9103` y `pct delsnapshot 103 ensayo-ssd`. Nunca aparece `pct start 9103`. `ensayo.txt` tiene los segundos y las dos cuentas |
  | 'el ensayo falla si la copia no tiene los mismos archivos' | Con cuentas distintas sale 1 y aun así limpia el clon y la instantánea |
  | 'si el clon falla, el ensayo borra la instantánea y sale con error' | |
  | 'el ensayo no toca un 9103 que ya existe' | Sin `snapshot`, sin `destroy` y sale 1 |
  | 'el ensayo no borra un clon que no se llame ensayo-ssd' | Si el `hostname` del clon es otro, no hay `pct destroy 9103` |

- [ ] **Step 2:** Ejecutar el test. Esperado: FALLA, porque `ensayo` no existe.
- [ ] **Step 3:** Implementar `ensayo`. La limpieza va en un `trap` EXIT con las comprobaciones de nombre. Las cuentas son `find <raíz> -xdev | wc -l`, sobre `/var/lib/lxc/9103/rootfs` y sobre `<mountpoint del dataset de rootfs>/.zfs/snapshot/ensayo-ssd`. El tiempo sale de `date +%s` antes y después del `clone`.
- [ ] **Step 4:** Volver a ejecutar el test. Esperado: PASA.
- [ ] **Step 5:** Commit `chore(deploy): pre-ssd.sh ensaya la copia con un clon que nunca arranca`.

### Task 3: `migrar` y `volver`

**Files:** el script y el test de la tarea 1.

**Interfaces:**
- **Consumes:** `comprobar`, `salud`, `jugadores` y `volid_de` (tarea 1).
- **Produces:** `$PRE_ESTADO/migrado` con las líneas:

  ```
  fecha=<epoch>
  viejo=<volid>
  nuevo=<volid>
  ```

  y `$PRE_ESTADO/103.conf.antes`.

- [ ] **Step 1:** Escribir los tests:

  | Test | Qué comprueba |
  |---|---|
  | 'migrar se desata con systemd-run para que cerrar la terminal no lo pare' | Sin `PRE_SSD_DESATADO` llama a `systemd-run --unit=pre-ssd-migrar --collect --setenv=PRE_SSD_DESATADO=1 …` y no hay ningún `pct shutdown` |
  | 'migrar no apaga nada si hay alguien jugando' | Con `online 1`, ni `shutdown` ni `move-volume` |
  | 'migrar no apaga nada si Prometheus no contesta' | |
  | 'migrar no apaga nada si la copia de antes falla' | `elclub-pre-backup` falla dentro del CT |
  | 'migrar copia, apaga, mueve el disco a la SSD y arranca' | Orden: `elclub-pre-backup`, después `elclub-pre-offsite backup`, `docker builder prune -af`, `pct shutdown 103 --timeout 300`, `pct move-volume 103 rootfs local` (sin `--delete`) y `pct start 103`. `migrado` tiene `viejo=data-pool:subvol-103-disk-0` y el volid nuevo |
  | 'si mover el disco falla, PRE arranca otra vez en el disco de antes' | Configuración sin cambios, `pct start 103`, sale 1 |
  | 'si PRE no responde en la SSD, vuelve solo al disco de antes y deja el nuevo sin usar' | Se reescribe `103.conf` con lo de `103.conf.antes` más `unusedN: <nuevo>` (el primer N libre), `pct start 103`, sale 1 |
  | 'si PRE no se apaga, migrar para sin forzar nada' | `shutdown` falla y el CT sigue corriendo: no hay `move-volume` ni `stop` |
  | 'volver sin confirmar no hace nada' | |
  | 'volver con --perdiendo-lo-jugado pone el disco de antes y guarda el nuevo' | |
  | 'volver --copiando mueve el disco de vuelta sin perder nada' | `pct move-volume 103 rootfs data-pool` |

- [ ] **Step 2:** Ejecutar el test. Esperado: FALLA.
- [ ] **Step 3:** Implementar `migrar` y `volver`. Detalles:
  - La salida de `migrar` desatado va a `$PRE_ESTADO/migrar.log`.
  - La espera de salud es como mucho de 6 minutos, preguntando cada 10 s; `sleep` es falso en los tests.
  - La vuelta atrás escribe la configuración con `cat > $PRE_CONF_DIR/103.conf`, nunca con `sed -i`, porque pmxcfs no lo admite.
- [ ] **Step 4:** Volver a ejecutar el test. Esperado: PASA.
- [ ] **Step 5:** Commit `chore(deploy): pre-ssd.sh muda PRE a la SSD y vuelve solo si algo falla`.

### Task 4: `limpiar` y `copias`

**Files:** el script y el test de la tarea 1.

**Interfaces:**
- **Consumes:** `migrado` (tarea 3) y `salud` (tarea 1).
- **Produces:** en el host:
  - el almacenamiento `copias-ct`;
  - el trabajo `pre-semanal`;
  - el destino de avisos `discord-pre` y su regla `pre-copias`;
  - `$PRE_CRON_DIR/pre-ssd` (recorte del disco, copia de la configuración del host y `limpiar --auto` diario).

- [ ] **Step 1:** Escribir los tests:

  | Test | Qué comprueba |
  |---|---|
  | 'limpiar no borra nada antes de 7 días' | |
  | 'limpiar no borra nada si PRE no corre desde la SSD o no responde' | |
  | 'limpiar borra justo el disco viejo aunque esté en otro hueco' | El volid anotado está en `unused1` y en `unused0` hay otro: borra `unused1` y comprueba con `pvesm list` que el volumen ya no está |
  | 'limpiar --auto quita su cron después de limpiar, y no antes' | |
  | 'copias monta el almacenamiento, el trabajo semanal y los avisos' | Llamadas exactas: `zfs create data-pool/copias-ct`; `pvesm add dir copias-ct --path /data-pool/copias-ct --content backup --is_mountpoint yes`; `pvesh create /cluster/backup --id pre-semanal --vmid 103 --schedule 'sun 05:30' --storage copias-ct --mode stop --compress zstd --prune-backups keep-last=4 --enabled 1`; el destino webhook `discord-pre` con la URL en un secreto; la regla `pre-copias` para errores de `vzdump`; el archivo de cron con `pct fstrim 103` los domingos a las 6:30 |
  | 'copias dos veces no duplica nada' | Ningún `create` ni `add` la segunda vez |
  | 'copias nunca imprime el webhook' | La salida del script no contiene la URL falsa |

- [ ] **Step 2:** Ejecutar el test. Esperado: FALLA.
- [ ] **Step 3:** Implementar `limpiar` y `copias`. Detalles:
  - El webhook se lee con `pct exec 103 -- cat /opt/elclub/pre/alertmanager/discord-webhook`, va en base64 a `--secret name=url,value=…` y la URL del destino es `{{ secrets.url }}`.
  - El cuerpo es `{"content":"Copia semanal de PRE: {{ escape title }}"}`, con la cabecera `Content-Type: application/json`.
  - El cron diario de `limpiar --auto` a las 10:00 solo se crea si existe `migrado`.
- [ ] **Step 4:** Volver a ejecutar el test. Esperado: PASA.
- [ ] **Step 5:** Commit `chore(deploy): pre-ssd.sh monta las copias semanales de PRE y limpia el disco viejo`.

### Task 5: volcado cada hora y guías

**Files:**
- Create: `deploy/preprod/backup/elclub-pre-backup` (el heredoc de `docs/deploy/preproduccion-homelab.md` §11.4, más el modo `hora`)
- Modify: `deploy/preprod/backup/elclub-pre-backup.cron` (`17 * * * * root /usr/local/sbin/elclub-pre-backup hora >> /var/log/elclub-pre-backup.log 2>&1`)
- Modify: `docs/deploy/preproduccion-homelab.md` (§11.4 instala desde el repo, y una sección nueva "Si se rompe la SSD")
- Modify: `games/galaxy/docs/DEPLOY_PRE.md` (sección "El disco")
- Create: `tests/unit/deploy/backup-scripts.test.ts`

**Interfaces:**
- **Produces:** el modo `elclub-pre-backup hora`, que deja `/srv/backups/elclub-pre-hora/db-<AAAAMMDDTHHMMZ>.dump` y guarda los 48 más nuevos.
- **Variables para los tests:**

  | Variable | Por defecto |
  |---|---|
  | `ELCLUB_BACKUP_DEST` | `/srv/backups/elclub-pre` |
  | `ELCLUB_BACKUP_HORA` | `/srv/backups/elclub-pre-hora` |
  | `ELCLUB_SUPABASE_DIR` | `/opt/supabase/docker` |

- [ ] **Step 1:** Escribir los tests, con `docker`, `tar` y `flock` falsos:

  | Test | Qué comprueba |
  |---|---|
  | 'la copia de cada noche vuelca la base de datos y storage como antes' | |
  | 'la copia de cada hora solo vuelca la base de datos y guarda las 48 últimas' | Con 50 volcados viejos quedan 48 |
  | 'la contraseña nunca va en los argumentos' | El registro del docker falso no contiene la contraseña falsa |
  | 'la copia de cada hora no toca la carpeta de la noche' | Para que `elclub-pre-offsite` siga eligiendo el volcado de la noche |
  | En `preprod-wiring.test.ts` (o `guides.test.ts`): el cron tiene la línea de cada hora y la guía ya no lleva el heredoc del script | |

- [ ] **Step 2:** Ejecutar `pnpm exec vitest run tests/unit/deploy/backup-scripts.test.ts`. Esperado: FALLA.
- [ ] **Step 3:** Implementar el script en `sh`, con `flock -w 600 /run/elclub-pre-backup.lock` alrededor de cada modo, y escribir las guías:
  - **"Si se rompe la SSD":**
    1. Instalar Proxmox, `zpool import data-pool` y `pvesm add zfspool data-pool --pool data-pool --content rootdir,images`.
    2. `pvesm add dir copias-ct …` y `pct restore 103 <última copia> --storage local`.
    3. Devolver `mp0` a `data-pool:subvol-103-disk-1`.
    4. `pg_restore` del último volcado de `/srv/backups/elclub-pre-hora`.
    5. Volver a ejecutar el despliegue `preproduction`.
  - **"El disco":** dónde vive PRE, las copias y `pre-ssd.sh estado`.
- [ ] **Step 4:** Ejecutar `pnpm exec vitest run tests/unit/deploy`. Esperado: PASA entero.
- [ ] **Step 5:** Commit `chore(deploy): PRE guarda un volcado de la base de datos cada hora en los discos duros`.

### Después del merge, en el host (sin plan de tests: operación)

1. **Llevar el script al host.** Copiarlo desde el commit integrado con `scp` a `/root/pre-ssd/pre-ssd.sh`, y comparar su `sha256sum` con el del repo.
2. **Comprobar y ensayar.** `comprobar`, y después `ensayo` (sin corte). Apuntar los segundos.
3. **Ensayo de reinicio:**
   - Con 0 jugadores y 0 partidas en grupo, `pct reboot 103`.
   - Después, salud, `docker ps` y el color activo.
4. **Mudanza:** `migrar`, siguiendo `migrar.log` hasta `pre-ssd: hecho`. Después, desde PRE:
   - `findmnt /` muestra ext4 sobre loop;
   - salud;
   - objetivos de Prometheus.
5. **Copias:**
   - `copias`, y después la prueba del destino: `pvesh create /cluster/notifications/targets/discord-pre/test`.
   - En el CT: instalar `elclub-pre-backup` y el cron, y lanzar una vez `elclub-pre-backup hora`.
6. **Documentar.** Apuntar en la guía la fecha y el corte real.
