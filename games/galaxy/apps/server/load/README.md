# Prueba de carga

Bots que juegan como jugadores contra el juego corriendo en tu ordenador, en escalones de cada vez más gente. Sirve
para saber cuántos jugadores a la vez aguanta un proceso del juego. El último informe está en
`games/galaxy/docs/PRUEBA_DE_CARGA.md`.

**Nunca contra PRE.** El generador se niega a cualquier dirección que no sea `localhost`, `127.0.0.1` o `[::1]`.

## Qué hace cada bot

Cada bot es una cuenta con su socket en vivo. Al crearla pasa el test de sonda y se salta el tutorial. Después hace de
una de estas tres cosas:

- **Menús.** Las lecturas del cliente, cada una con su ritmo (`MENU_MIX` en `lib.ts`).
- **Solitario.**
  1. `POST /runs`.
  2. Un trozo de la partida cada 2 s por `runs/stream/ws`.
  3. `end` y `POST /runs/:id/finish`.

  Las partidas salen de plantillas jugadas por el bot de la simulación (`--solo-minutes`). Entre partida y partida
  pasa por los menús.
- **Grupo de 4.**
  1. El líder crea una sala privada en `outer-nebula` y los otros se unen y se ponen listos.
  2. El líder la empieza, y los cuatro se mueven por `coop/play/ws` cada 50–150 ms.
  3. Al terminar la partida, otra en la misma sala.

Cada escalón añade jugadores durante `--ramp` s y mide durante `--hold` s:

- **En los bots:** p50, p95 y p99, y los errores.
- **En el servidor**, con su `/metrics`:
  - el p95 sin las rutas de admin;
  - la CPU del proceso y el retraso del bucle;
  - las partidas en grupo y lo que gastan sus árbitros;
  - la memoria y la cola de la base de datos.

La prueba para en el primer escalón que pasa de `--max-p95` (300 ms) o del 1 % de errores.

Solo cuentan las peticiones que empiezan y acaban mientras el escalón mide. Si una lectura de `/metrics` falla, el
escalón lo dice y sus cifras del servidor salen con un guion en vez de un número falso. Si el servidor se reinicia a
mitad, los contadores cuentan desde cero, como en Prometheus.

**Límite conocido:** los bots de las salas se mueven cada 50–150 ms (unos 10 por segundo, no 60) y mandan pocas
entradas. Las medidas de `PRUEBA_DE_CARGA.md` ya cuentan con ello: en red, la prueba mide algo menos de lo real.

## El entorno

Los comandos son de Git Bash, desde la raíz del repo, con Docker Desktop abierto. Todo lo que la prueba escribe
(la configuración, las cuentas y los resultados) va a `$W`, fuera del repo.

Usa siempre `localhost`, también en `--base`: el juego solo acepta el origen que le das en `GALAXY_PUBLIC_ORIGINS`, y
con `127.0.0.1` sus escrituras dan 403.

**1. Una base de datos de usar y tirar.** Es una copia de `supabase/` con otro nombre de proyecto y todos los puertos
+1000. Así nunca toca la base local de siempre, que está en el 54322.

```bash
W="$TEMP/galaxy-carga"; mkdir -p "$W/supabase" && cp -r supabase/migrations "$W/supabase/"
# Another project name, every 543xx port as 553xx, and no seed data.
sed -E -e 's/^project_id = .*/project_id = "galaxy-carga"/' \
    -e 's/^(\s*(port|shadow_port) = )54([0-9]{3})/\155\3/' \
    -e '/^\[db\.seed\]/,/^\[/ s/^enabled = true/enabled = false/' supabase/config.toml > "$W/supabase/config.toml"
pnpm exec supabase db start --workdir "$W"            # Postgres on 55322 with every migration
DATABASE_ADMIN_URL=postgresql://postgres:postgres@127.0.0.1:55322/postgres node games/galaxy/scripts/dev-db-role.mjs
docker update --cpus 2 supabase_db_galaxy-carga       # about the database's share of PRE
```

**2. El juego compilado, con un núcleo**, igual que la imagen de PRE:

```bash
docker build -t galaxy-carga:local games/galaxy
docker run -d --name galaxy-carga --cpus 1 -p 127.0.0.1:8090:8080 -p 127.0.0.1:9464:9464 \
  -e DATABASE_URL=postgresql://galaxy_api:galaxy_dev@host.docker.internal:55322/postgres \
  -e GALAXY_PUBLIC_ORIGINS=http://localhost:8090 -e METRICS_PORT=9464 \
  -e GALAXY_TOTP_KEY="$(node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")" \
  galaxy-carga:local
```

**3. La configuración de la prueba**, solo en esa base:

- Hasta 50 salas, y sin espera por abandonos:

  ```bash
  echo '{"maxRooms":50,"abandonLimit":0}' | docker exec -i galaxy-carga node dist/cli.js publish-config coop - --reason carga
  ```

- **El campo lleno**, como `bench-referee`, para medir el peor caso. Las sondas casi no caen (`hp` 50000, `regen`
  50), porque un bot que se mueve al azar muere en unos 30 s. Además, cada sector arranca con el tope de enemigos
  (`density` base y máximo 60, `cap` 400, sin `swarm`):

  ```bash
  docker exec galaxy-carga node dist/cli.js show-config content --data > "$W/content.json"
  node -e '
    const t = require("fs").readFileSync(process.argv[1], "utf8"); const j = JSON.parse(t.slice(t.indexOf("{")));
    const c = j.data ?? j;
    for (const p of c.probes) Object.assign(p, { hp: 50000, regen: Math.max(p.regen, 50) });
    for (const s of c.sectors) {
      s.density = { ...s.density, base: 60, max: 60, perMinute: 0, cap: c.limits.enemies, perLayer: 0 };
      s.swarm = { cap: 0, fadeFrom: 120, fadePerMinute: 0, fadeFloor: 1 };
    }
    console.log(JSON.stringify({ probes: c.probes, sectors: c.sectors }));' "$W/content.json" > "$W/campo-lleno.json"
  docker exec -i galaxy-carga node dist/cli.js publish-config content - --reason carga < "$W/campo-lleno.json"
  ```

**4. Los bots.** Corren con prioridad baja. Las cuentas se guardan en `--accounts` y se reutilizan, pero solo valen
para la base en la que se crearon: si rehaces la base, borra ese archivo antes, o los bots no podrán entrar.

```bash
pnpm -C games/galaxy/apps/server load:build
node games/galaxy/apps/server/load/dist/players.js --stages 50,100,200,300,400,600,800 --rooms 0 \
  --hold 90 --ramp 30 --solo 0.5 --solo-minutes 3,6,10,15 --accounts "$W/cuentas.json" --out "$W/serie.json"
```

| Opción | Qué es | Por defecto |
|---|---|---|
| `--base` | El juego | `http://localhost:8090/galaxy` |
| `--metrics` | Su `/metrics` | `http://localhost:9464/metrics` |
| `--stages` | Los jugadores de cada escalón, sin contar los de grupo | `50,100,200` |
| `--rooms` | Las salas de 4 que juegan durante toda la prueba | `0` |
| `--hold`, `--ramp` | Los segundos de medida y de llegada de cada escalón | `90`, `30` |
| `--solo` | La parte de los jugadores que está en solitario; el resto, en los menús | `0.5` |
| `--solo-minutes` | Lo que duran las partidas de plantilla | `2,3,4,5` |
| `--max-p95` | El p95 en ms a partir del que para | `300` |
| `--accounts` | El archivo donde se guardan y se reutilizan las cuentas de los bots | `load-accounts.json`, en la carpeta desde la que lo lanzas |
| `--out` | El archivo con los resultados de cada escalón, en JSON | ninguno |

**5. La proporción con PRE.** Compara la media por paso de `bench-referee` aquí y en PRE. En PRE solo gasta CPU unos
segundos:

```bash
docker exec galaxy-carga node dist/cli.js bench-referee --ticks 3600 --players 4
# on PRE, from the runner's checkout: $C exec -T galaxy node dist/cli.js bench-referee --ticks 3600 --players 4
```

**6. Recoger.**

```bash
docker rm -f galaxy-carga
docker rmi galaxy-carga:local
pnpm exec supabase stop --no-backup --workdir "$W"
rm -rf "$W"
```

Si Docker Desktop estaba cerrado antes de empezar, ciérralo.
