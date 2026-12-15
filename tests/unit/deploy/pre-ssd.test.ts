// @vitest-environment node
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

// Moving PRE (CT 103) to the SSD (spec 2026-12-15-galaxy-pre-ssd-y-menores): deploy/preprod/host/pre-ssd.sh runs on the
// Proxmox host. Here it runs with fake `pct`, `pvesm`, `pvesh`, `zfs`, `smartctl`, `curl`, `systemd-run` and `sleep` on
// the PATH, which write down what they were asked and answer from files in a temp folder. Nothing touches Proxmox.
// Needs bash (CI's Ubuntu; Git Bash on Windows).

const script = join(process.cwd(), "deploy/preprod/host/pre-ssd.sh");
const hasBash = spawnSync("bash", ["-c", "exit 0"]).status === 0;
const WEBHOOK = "https://discord.example/api/webhooks/123/SECRETO-NO-SE-IMPRIME";

// The fake pct. Configs live in $PRE_CONF_DIR/<id>.conf; a container's state in $FAKE/status-<id> (running without it).
// `exec` answers the few commands the script runs inside the CT, from files in $FAKE.
const PCT = `#!/usr/bin/env bash
printf 'pct %s\\n' "$*" >> "$FAKE/log"
cmd=$1; shift
conf() { printf '%s/%s.conf' "$PRE_CONF_DIR" "$1"; }
case "$cmd" in
  status)
    [ -e "$(conf "$1")" ] || { echo "Configuration file 'nodes/homelab/lxc/$1.conf' does not exist" >&2; exit 2; }
    if [ -e "$FAKE/stops-in-$1" ]; then
      n=$(cat "$FAKE/stops-in-$1")
      if [ "$n" -gt 0 ]; then echo $((n - 1)) > "$FAKE/stops-in-$1"; else rm -f "$FAKE/stops-in-$1"; echo stopped > "$FAKE/status-$1"; fi
    fi
    echo "status: $(cat "$FAKE/status-$1" 2>/dev/null || echo running)" ;;
  config) [ -e "$(conf "$1")" ] || exit 2; cat "$(conf "$1")" ;;
  listsnapshot) cat "$FAKE/snapshots" 2>/dev/null; echo '\`-> current                                             You are here!' ;;
  exec)
    id=$1; shift; [ "$1" = -- ] && shift
    case "$*" in
      *galaxy_online_players*) [ -e "$FAKE/prom-fails" ] && exit 1
        printf '{"status":"success","data":{"resultType":"vector","result":[{"metric":{},"value":[1765000000,"%s"]}]}}\\n' "$(cat "$FAKE/online" 2>/dev/null || echo 0)" ;;
      *galaxy_coop_runs*) [ -e "$FAKE/prom-fails" ] && exit 1
        printf '{"status":"success","data":{"resultType":"vector","result":[{"metric":{},"value":[1765000000,"%s"]}]}}\\n' "$(cat "$FAKE/coop" 2>/dev/null || echo 0)" ;;
      *elclub-pre-backup*) [ -e "$FAKE/backup-fails" ] && exit 1; echo "backup ok" ;;
      *elclub-pre-offsite*) [ -e "$FAKE/offsite-fails" ] && exit 1; echo "offsite ok" ;;
      *"builder prune"*) echo "Total reclaimed space: 9.4GB" ;;
      *galaxy/api/health*) [ -e "$FAKE/down-$id" ] && exit 7; echo '{"ok":true,"db":"up","color":"blue"}' ;;
      *127.0.0.1:*) [ -e "$FAKE/down-$id" ] && exit 7; echo '<!doctype html>' ;;
      *findmnt*) cat "$FAKE/fstype" 2>/dev/null || echo ext4 ;;
      *discord-webhook*) printf '%s\\n' "$WEBHOOK" ;;
    esac ;;
  shutdown) [ -e "$FAKE/shutdown-fails" ] && { echo "shutdown timed out" >&2; exit 1; }
    # lxc-stop --nokill: after the timeout the CT's init keeps going and stops a little later.
    [ -e "$FAKE/shutdown-late" ] && { echo 2 > "$FAKE/stops-in-$1"; echo "shutdown timed out" >&2; exit 1; }
    echo stopped > "$FAKE/status-$1" ;;
  stop) echo stopped > "$FAKE/status-$1" ;;
  start) if [ -e "$FAKE/start-fails-ssd" ] && grep -q '^rootfs: local:' "$(conf "$1")"; then echo "startup for container '$1' failed" >&2; exit 1; fi
    echo running > "$FAKE/status-$1"
    if [ -e "$FAKE/down-after-start" ] && grep -q '^rootfs: local:' "$(conf "$1")"; then touch "$FAKE/down-$1"; else rm -f "$FAKE/down-$1"; fi ;;
  reboot) ;;
  move-volume)
    id=$1; st=$3; f=$(conf "$id")
    [ -e "$FAKE/move-fails" ] && { echo "rsync error" >&2; exit 1; }
    old=$(sed -nE 's/^rootfs: ([^,]+).*/\\1/p' "$f")
    if [ "$st" = local ]; then new="local:$id/vm-$id-disk-0.raw"; else new="$st:subvol-$id-disk-2"; fi
    n=0; while grep -q "^unused$n:" "$f"; do n=$((n + 1)); done
    sed -i -E "s#^rootfs: [^,]+#rootfs: $new#" "$f"
    echo "unused$n: $old" >> "$f"
    echo "$old" >> "$FAKE/volumes"; echo "$new" >> "$FAKE/volumes" ;;
  snapshot) [ -e "$FAKE/snapshot-fails" ] && exit 1; echo "$2" >> "$FAKE/snapshot-made" ;;
  delsnapshot) ;;
  clone)
    src=$1; dst=$2; shift 2; h=""
    while [ $# -gt 0 ]; do [ "$1" = --hostname ] && h=$2; shift; done
    [ -e "$FAKE/clone-fails" ] && { echo "clone failed" >&2; exit 1; }
    printf 'hostname: %s\\nonboot: 1\\nrootfs: local:%s/vm-%s-disk-0.raw,size=80G\\nnet0: name=eth0,bridge=vmbr0\\n' "$(cat "$FAKE/clone-hostname" 2>/dev/null || echo "$h")" "$dst" "$dst" > "$(conf "$dst")"
    echo stopped > "$FAKE/status-$dst" ;;
  set)
    id=$1; shift; f=$(conf "$id")
    while [ $# -gt 0 ]; do
      if [ "$1" = --delete ]; then
        for k in $(printf '%s' "$2" | tr ',' ' '); do sed -i "/^$k:/d" "$f"; done; shift
      fi
      shift
    done ;;
  mount|unmount|fstrim) ;;
  destroy) rm -f "$(conf "$1")" ;;
esac
exit 0
`;
// The fake pvesm: `local` has $FAKE/local-avail KiB free (372 GB without it); volumes are listed in $FAKE/volumes.
const PVESM = `#!/usr/bin/env bash
printf 'pvesm %s\\n' "$*" >> "$FAKE/log"
case "$1" in
  status)
    echo "Name             Type     Status     Total (KiB)      Used (KiB) Available (KiB)        %"
    case "$*" in
      *"--storage local"*) echo "local             dir     active       481400728        88273488       $(cat "$FAKE/local-avail" 2>/dev/null || echo 372517376)   18.34%" ;;
      *"--storage copias-ct"*) [ -e "$FAKE/storage-copias-ct" ] || exit 1; echo "copias-ct         dir     active      1205048581               0      1205048581    0.00%" ;;
      *"--content rootdir"*) echo "data-pool     zfspool     active      2787622559      1582573978      1205048581   56.77%"
        [ -e "$FAKE/local-no-rootdir" ] || echo "local             dir     active       481400728        88273488       372517376   18.34%" ;;
    esac ;;
  path) printf '%s/zfs/%s\\n' "$FAKE" "\${2#*:}" ;;
  list) echo "Volid Format Type Size VMID"; grep "^$2:" "$FAKE/volumes" 2>/dev/null | sed 's/$/ raw rootdir 1 103/' ;;
  free) grep -vx "$2" "$FAKE/volumes" > "$FAKE/volumes.new" || true; mv "$FAKE/volumes.new" "$FAKE/volumes" ;;
  add) touch "$FAKE/storage-$3" ;;
esac
exit 0
`;
const ZFS = `#!/usr/bin/env bash
printf 'zfs %s\\n' "$*" >> "$FAKE/log"
case "$1" in
  list) case "\${@: -1}" in
      */copias-ct) [ -e "$FAKE/dataset-copias" ] || exit 1; echo data-pool/copias-ct ;;
      *) echo "data-pool/\${@: -1##*/}" ;;
    esac ;;
  get) cat "$FAKE/logical" 2>/dev/null || echo 40372000000 ;;
  create) touch "$FAKE/dataset-copias" ;;
esac
exit 0
`;
const SMARTCTL = `#!/usr/bin/env bash
printf 'smartctl %s\\n' "$*" >> "$FAKE/log"
case "$1" in
  -H) echo "SMART overall-health self-assessment test result: $(cat "$FAKE/smart" 2>/dev/null || echo PASSED)" ;;
  -A) echo "Percentage Used:                    $(cat "$FAKE/wear" 2>/dev/null || echo 4)%"
      echo "Media and Data Integrity Errors:    $(cat "$FAKE/media" 2>/dev/null || echo 0)" ;;
esac
`;
// The fake pvesh: a path exists when $FAKE/pvesh/<path with / as _> exists; create makes path/<id or name>.
const PVESH = `#!/usr/bin/env bash
printf 'pvesh %s\\n' "$*" >> "$FAKE/log"
key() { printf '%s' "$1" | tr '/' '_'; }
case "$1" in
  get) [ -e "$FAKE/pvesh/$(key "$2")" ] || { echo "no such resource" >&2; exit 2; } ;;
  create)
    p=$2; shift 2; id=""
    while [ $# -gt 0 ]; do case "$1" in --id|--name) id=$2 ;; esac; shift; done
    mkdir -p "$FAKE/pvesh"; touch "$FAKE/pvesh/$(key "$p/$id")" ;;
esac
exit 0
`;
const CURL = `#!/usr/bin/env bash
printf 'curl %s\\n' "$*" >> "$FAKE/log"
[ -e "$FAKE/public-down" ] && exit 7
echo '{"ok":true,"db":"up","color":"blue"}'
`;
const LOGGER = (name: string) => `#!/usr/bin/env bash
printf '${name} %s\\n' "$*" >> "$FAKE/log"
`;

let dir: string;
let fake: string;
let confDir: string;
let estado: string;
let cron: string;
const CONF_103 = [
  "arch: amd64",
  "cores: 4",
  "features: nesting=1,keyctl=1",
  "hostname: elclub-pre",
  "memory: 8192",
  "mp0: data-pool:subvol-103-disk-1,mp=/srv/backups,size=40G",
  "onboot: 1",
  "ostype: debian",
  "rootfs: data-pool:subvol-103-disk-0,size=80G",
  "unprivileged: 1",
  "",
].join("\n");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pre-ssd-"));
  fake = join(dir, "fake");
  confDir = join(dir, "lxc");
  estado = join(dir, "estado");
  cron = join(dir, "cron.d");
  const stubs = join(dir, "stubs");
  for (const d of [fake, confDir, cron, stubs]) mkdirSync(d, { recursive: true });
  const bins: Record<string, string> = {
    pct: PCT,
    pvesm: PVESM,
    pvesh: PVESH,
    zfs: ZFS,
    smartctl: SMARTCTL,
    curl: CURL,
    "systemd-run": LOGGER("systemd-run"),
    ls: LS,
    sleep: LOGGER("sleep"),
  };
  for (const [name, body] of Object.entries(bins)) {
    writeFileSync(join(stubs, name), body.replace(/\r\n/g, "\n"));
    chmodSync(join(stubs, name), 0o755);
  }
  writeFileSync(join(fake, "log"), "");
  writeFileSync(join(fake, "volumes"), "data-pool:subvol-103-disk-0\ndata-pool:subvol-103-disk-1\n");
  writeFileSync(join(confDir, "103.conf"), CONF_103);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const slash = (p: string) => p.replace(/\\/g, "/");
function run(...args: string[]) {
  return runEnv({}, ...args);
}
function runEnv(extra: Record<string, string>, ...args: string[]) {
  const res = spawnSync("bash", ["-c", 'PATH="$(cd "$STUBS" && pwd):$PATH"; exec bash "$SCRIPT" "$@"', "_", ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      STUBS: slash(join(dir, "stubs")),
      SCRIPT: slash(script),
      FAKE: slash(fake),
      WEBHOOK,
      PRE_CONF_DIR: slash(confDir),
      PRE_ESTADO: slash(estado),
      PRE_CRON_DIR: slash(cron),
      PRE_LXC_ROOT: slash(join(dir, "lxc-root")),
      PRE_COPIAS_DIR: slash(join(dir, "copias-ct")),
      PRE_SSD_DESATADO: "",
      ...extra,
    },
  });
  return { code: res.status, out: res.stdout ?? "", err: res.stderr ?? "", all: (res.stdout ?? "") + (res.stderr ?? "") };
}
const log = () => readFileSync(join(fake, "log"), "utf8");
const calls = (prefix: string) =>
  log()
    .split("\n")
    .filter((l) => l.startsWith(prefix));
const conf = (id = "103") => readFileSync(join(confDir, `${id}.conf`), "utf8");
const touch = (name: string, body = "") => writeFileSync(join(fake, name), body);

describe.skipIf(!hasBash)("pre-ssd.sh comprobar", { timeout: 60_000 }, () => {
  test("comprobar da todo listo con el CT en los discos duros y sitio en la SSD", () => {
    const r = run("comprobar");
    expect(r.all).toContain("pre-ssd: todo listo");
    expect(r.code).toBe(0);
  });

  test("comprobar se niega si el CT tiene instantáneas", () => {
    touch("snapshots", "`-> antes-de-actualizar    2026-12-01 10:00:00     sin descripción\n");
    const r = run("comprobar");
    expect(r.code).toBe(1);
    expect(r.all).toContain("antes-de-actualizar");
  });

  test("comprobar se niega si el CT está bloqueado", () => {
    writeFileSync(join(confDir, "103.conf"), CONF_103 + "lock: backup\n");
    const r = run("comprobar");
    expect(r.code).toBe(1);
    expect(r.all).toContain("bloqueado");
  });

  test("comprobar se niega si no quedarían 100 GB libres en la SSD", () => {
    touch("local-avail", String(150 * 1024 * 1024));
    const r = run("comprobar");
    expect(r.code).toBe(1);
    expect(r.all).toContain("sitio");
  });

  test("comprobar se niega si la SSD no está sana", () => {
    touch("wear", "60");
    expect(run("comprobar").code).toBe(1);
    touch("wear", "4");
    touch("media", "3");
    expect(run("comprobar").code).toBe(1);
    touch("media", "0");
    touch("smart", "FAILED!");
    expect(run("comprobar").code).toBe(1);
  });

  test("comprobar se niega si el disco sin comprimir no cabe", () => {
    touch("logical", String(78 * 1024 ** 3));
    const r = run("comprobar");
    expect(r.code).toBe(1);
    expect(r.all).toContain("no cabe");
  });

  test("comprobar se niega si la SSD no admite contenedores", () => {
    touch("local-no-rootdir");
    const r = run("comprobar");
    expect(r.code).toBe(1);
    expect(r.all).toContain("pvesm set local");
  });

  test("comprobar dice que ya está hecho si el CT ya vive en la SSD", () => {
    writeFileSync(join(confDir, "103.conf"), CONF_103.replace("rootfs: data-pool:subvol-103-disk-0", "rootfs: local:103/vm-103-disk-0.raw"));
    const r = run("comprobar");
    expect(r.code).toBe(0);
    expect(r.all).toContain("ya está en la SSD");
  });

  test("comprobar no cambia nada", () => {
    run("comprobar");
    expect(log()).not.toMatch(/^pct (shutdown|stop|start|set|move-volume|snapshot|destroy|clone)/m);
    expect(conf()).toBe(CONF_103);
  });

  test("estado enseña el CT sin cambiar nada", () => {
    const r = run("estado");
    expect(r.code).toBe(0);
    expect(r.all).toContain("status: running");
    expect(r.all).toContain("rootfs: data-pool:subvol-103-disk-0");
  });

  test("una orden desconocida dice cómo se usa", () => {
    const r = run("mudar");
    expect(r.code).toBe(2);
    expect(r.all).toContain("Uso:");
  });
});


// The fake ls: looking into .zfs/snapshot/<name> mounts the snapshot there (ZFS automount), from $FAKE/automount-src.
const LS = `#!/usr/bin/env bash
printf 'ls %s\\n' "$*" >> "$FAKE/log"
for a in "$@"; do
  case "$a" in
    */.zfs/snapshot/*) if [ -d "$FAKE/automount-src" ] && [ ! -e "$a" ]; then mkdir -p "$a" && cp -R "$FAKE/automount-src/." "$a"; fi ;;
  esac
done
exit 0
`;

/** The clone's root (what `pct mount 9103` would show) and the snapshot's, each with the same files. */
function arbolesDelEnsayo(extraEnSnapshot = 0, automount = false) {
  const clon = join(dir, "lxc-root", "9103", "rootfs");
  const snap = automount ? join(fake, "automount-src") : join(fake, "zfs", "subvol-103-disk-0", ".zfs", "snapshot", "ensayo-ssd");
  for (const root of [clon, snap]) {
    mkdirSync(join(root, "etc"), { recursive: true });
    mkdirSync(join(root, "var", "lib", "docker"), { recursive: true });
    writeFileSync(join(root, "etc", "hostname"), "elclub-pre\n");
    writeFileSync(join(root, "var", "lib", "docker", "capa"), "x");
  }
  // mkfs.ext4 makes lost+found in the new image; the count leaves it out.
  mkdirSync(join(clon, "lost+found"));
  for (let i = 0; i < extraEnSnapshot; i++) writeFileSync(join(snap, `extra-${i}`), "y");
}
const pctCalls = () => calls("pct ").map((l) => l.replace(/^pct /, ""));
const indexOfCall = (re: RegExp) => pctCalls().findIndex((l) => re.test(l));

describe.skipIf(!hasBash)("pre-ssd.sh ensayo", { timeout: 60_000 }, () => {
  test("el ensayo monta la instantánea antes de contarla", () => {
    arbolesDelEnsayo(0, true);
    const r = run("ensayo");
    expect(r.all).toContain("ensayo bien");
    expect(r.code).toBe(0);
    expect(readFileSync(join(estado, "ensayo.txt"), "utf8")).toMatch(/^archivos_origen=7$/m);
  });

  test("el ensayo copia con Proxmox a un clon que nunca arranca y lo borra", () => {
    arbolesDelEnsayo();
    const r = run("ensayo");
    expect(r.all).toContain("pre-ssd: ensayo bien");
    expect(r.code).toBe(0);
    const order = [
      /^snapshot 103 ensayo-ssd\b/,
      /^clone 103 9103 --snapname ensayo-ssd --full 1 --storage local --hostname ensayo-ssd$/,
      /^set 9103 --onboot 0 --delete net0$/,
      /^mount 9103$/,
      /^unmount 9103$/,
      /^destroy 9103$/,
      /^delsnapshot 103 ensayo-ssd$/,
    ].map(indexOfCall);
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(pctCalls().some((l) => /^start 9103/.test(l))).toBe(false);
    const informe = readFileSync(join(estado, "ensayo.txt"), "utf8");
    expect(informe).toMatch(/^segundos=\d+$/m);
    expect(informe).toMatch(/^archivos_origen=7$/m);
    expect(informe).toMatch(/^archivos_copia=7$/m);
  });

  test("el ensayo falla si la copia no tiene los mismos archivos", () => {
    arbolesDelEnsayo(2);
    const r = run("ensayo");
    expect(r.code).toBe(1);
    expect(r.all).toContain("distinta");
    expect(indexOfCall(/^destroy 9103$/)).toBeGreaterThan(-1);
    expect(indexOfCall(/^delsnapshot 103 ensayo-ssd$/)).toBeGreaterThan(-1);
  });

  test("si el clon falla, el ensayo borra la instantánea y sale con error", () => {
    arbolesDelEnsayo();
    touch("clone-fails");
    const r = run("ensayo");
    expect(r.code).toBe(1);
    expect(indexOfCall(/^delsnapshot 103 ensayo-ssd$/)).toBeGreaterThan(-1);
    expect(indexOfCall(/^destroy/)).toBe(-1);
  });

  test("el ensayo no toca un 9103 que ya existe", () => {
    writeFileSync(join(confDir, "9103.conf"), "hostname: otra-cosa\n");
    const r = run("ensayo");
    expect(r.code).toBe(1);
    expect(r.all).toContain("9103");
    expect(indexOfCall(/^snapshot/)).toBe(-1);
    expect(indexOfCall(/^destroy/)).toBe(-1);
  });

  test("el ensayo no borra un clon que no se llame ensayo-ssd", () => {
    arbolesDelEnsayo();
    touch("clone-hostname", "otra-cosa");
    const r = run("ensayo");
    expect(r.code).toBe(1);
    expect(indexOfCall(/^destroy/)).toBe(-1);
  });

  test("el ensayo no empieza si comprobar no da el visto bueno", () => {
    touch("wear", "80");
    const r = run("ensayo");
    expect(r.code).toBe(1);
    expect(indexOfCall(/^snapshot/)).toBe(-1);
  });
});

const desatado = (...args: string[]) => runEnv({ PRE_SSD_DESATADO: "1" }, ...args);
const migrado = () => readFileSync(join(estado, "migrado"), "utf8");

describe.skipIf(!hasBash)("pre-ssd.sh migrar y volver", { timeout: 120_000 }, () => {
  test("migrar se desata con systemd-run para que cerrar la terminal no lo pare", () => {
    const r = run("migrar");
    expect(r.code).toBe(0);
    const sd = calls("systemd-run ");
    expect(sd).toHaveLength(1);
    expect(sd[0]).toContain("--unit=pre-ssd-migrar --collect --setenv=PRE_SSD_DESATADO=1");
    expect(sd[0]).toContain("migrar.log");
    expect(indexOfCall(/^shutdown/)).toBe(-1);
  });

  test("migrar no se desata si comprobar no da el visto bueno", () => {
    touch("wear", "80");
    const r = run("migrar");
    expect(r.code).toBe(1);
    expect(calls("systemd-run ")).toHaveLength(0);
  });

  test("migrar no apaga nada si hay alguien jugando", () => {
    touch("online", "1");
    const r = desatado("migrar");
    expect(r.code).toBe(1);
    expect(r.all).toContain("jugadores");
    expect(indexOfCall(/^shutdown/)).toBe(-1);
    expect(indexOfCall(/^move-volume/)).toBe(-1);
  });

  test("migrar no apaga nada si Prometheus no contesta", () => {
    touch("prom-fails");
    const r = desatado("migrar");
    expect(r.code).toBe(1);
    expect(indexOfCall(/^shutdown/)).toBe(-1);
  });

  test("migrar no apaga nada si la copia de antes falla", () => {
    touch("backup-fails");
    const r = desatado("migrar");
    expect(r.code).toBe(1);
    expect(indexOfCall(/^shutdown/)).toBe(-1);
  });

  test("migrar copia, apaga, mueve el disco a la SSD y arranca", () => {
    const r = desatado("migrar");
    expect(r.all).toContain("pre-ssd: hecho");
    expect(r.code).toBe(0);
    const order = [
      /^exec 103 -- \/usr\/local\/sbin\/elclub-pre-backup$/,
      /^exec 103 -- \/usr\/local\/sbin\/elclub-pre-offsite backup$/,
      /^exec 103 -- docker builder prune -af$/,
      /^shutdown 103 --timeout 300$/,
      /^move-volume 103 rootfs local$/,
      /^start 103$/,
    ].map(indexOfCall);
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(pctCalls().some((l) => /^move-volume .*--delete/.test(l))).toBe(false);
    expect(migrado()).toMatch(/^viejo=data-pool:subvol-103-disk-0$/m);
    expect(migrado()).toMatch(/^nuevo=local:103\/vm-103-disk-0\.raw$/m);
    expect(migrado()).toMatch(/^fecha=\d+$/m);
    expect(conf()).toMatch(/^rootfs: local:103\/vm-103-disk-0\.raw,size=80G$/m);
    expect(readFileSync(join(estado, "103.conf.antes"), "utf8")).toBe(CONF_103);
    expect(readFileSync(join(cron, "pre-ssd-limpiar"), "utf8")).toMatch(/^0 10 \* \* \* root .*pre-ssd\.sh limpiar --auto/m);
    expect(readFileSync(join(cron, "pre-ssd-limpiar"), "utf8")).toMatch(/^PATH=\S*\/usr\/sbin/m);
  });

  test("si mover el disco falla, PRE arranca otra vez en el disco de antes", () => {
    touch("move-fails");
    const r = desatado("migrar");
    expect(r.code).toBe(1);
    expect(conf()).toBe(CONF_103);
    expect(indexOfCall(/^start 103$/)).toBeGreaterThan(indexOfCall(/^move-volume/));
    expect(existsSync(join(estado, "migrado"))).toBe(false);
  });

  test("si PRE no responde en la SSD, vuelve solo al disco de antes y deja el nuevo sin usar", () => {
    touch("down-after-start");
    const r = desatado("migrar");
    expect(r.code).toBe(1);
    expect(r.all).toContain("disco de antes");
    expect(conf()).toBe(CONF_103 + "unused0: local:103/vm-103-disk-0.raw\n");
    expect(pctCalls().filter((l) => l === "start 103")).toHaveLength(2);
    expect(existsSync(join(estado, "migrado"))).toBe(false);
    expect(existsSync(join(cron, "pre-ssd-limpiar"))).toBe(false);
  });

  test("si PRE no arranca en la SSD, vuelve solo al disco de antes", () => {
    touch("start-fails-ssd");
    const r = desatado("migrar");
    expect(r.code).toBe(1);
    expect(r.all).toContain("disco de antes");
    expect(conf()).toBe(CONF_103 + "unused0: local:103/vm-103-disk-0.raw\n");
    expect(pctCalls().filter((l) => l === "start 103")).toHaveLength(2);
    expect(existsSync(join(estado, "migrado"))).toBe(false);
  });

  test("si PRE tarda en apagarse, no se muda y vuelve a arrancar en su disco", () => {
    touch("shutdown-late");
    const r = desatado("migrar");
    expect(r.code).toBe(1);
    expect(r.all).toContain("tardó");
    expect(indexOfCall(/^move-volume/)).toBe(-1);
    expect(indexOfCall(/^start 103$/)).toBeGreaterThan(indexOfCall(/^shutdown/));
    expect(conf()).toBe(CONF_103);
  });

  test("si PRE no se apaga, migrar para sin forzar nada", () => {
    touch("shutdown-fails");
    const r = desatado("migrar");
    expect(r.code).toBe(1);
    expect(indexOfCall(/^move-volume/)).toBe(-1);
    expect(indexOfCall(/^stop/)).toBe(-1);
  });

  test("volver sin confirmar no hace nada", () => {
    desatado("migrar");
    const antes = conf();
    const r = run("volver");
    expect(r.code).toBe(1);
    expect(conf()).toBe(antes);
    expect(pctCalls().filter((l) => l.startsWith("shutdown"))).toHaveLength(1);
  });

  test("volver con --perdiendo-lo-jugado pone el disco de antes y guarda el nuevo", () => {
    desatado("migrar");
    const r = run("volver", "--perdiendo-lo-jugado");
    expect(r.code).toBe(0);
    expect(conf()).toBe(CONF_103 + "unused0: local:103/vm-103-disk-0.raw\n");
    expect(existsSync(join(estado, "migrado"))).toBe(false);
    expect(existsSync(join(cron, "pre-ssd-limpiar"))).toBe(false);
  });

  test("volver --copiando se desata con systemd-run, como migrar", () => {
    desatado("migrar");
    const r = run("volver", "--copiando");
    expect(r.code).toBe(0);
    const sd = calls("systemd-run ");
    expect(sd).toHaveLength(1);
    expect(sd[0]).toContain("--unit=pre-ssd-volver --collect --setenv=PRE_SSD_DESATADO=1");
    expect(sd[0]).toContain("volver.log");
    expect(pctCalls().filter((l) => l.startsWith("shutdown"))).toHaveLength(1);
  });

  test("volver --copiando mueve el disco de vuelta sin perder nada", () => {
    desatado("migrar");
    const r = desatado("volver", "--copiando");
    expect(r.code).toBe(0);
    expect(indexOfCall(/^move-volume 103 rootfs data-pool$/)).toBeGreaterThan(-1);
    expect(conf()).toMatch(/^rootfs: data-pool:subvol-103-disk-2,size=80G$/m);
    expect(existsSync(join(estado, "migrado"))).toBe(false);
  });
});

const DIA = 86_400;
/** CT 103 already on the SSD, moved `dias` days ago, with the old disk in slot `hueco` (and another disk in unused0). */
function yaMudado(dias: number, hueco = 0) {
  const otros = hueco > 0 ? "unused0: data-pool:subvol-103-disk-9\n" : "";
  writeFileSync(
    join(confDir, "103.conf"),
    CONF_103.replace("rootfs: data-pool:subvol-103-disk-0", "rootfs: local:103/vm-103-disk-0.raw") + otros + `unused${hueco}: data-pool:subvol-103-disk-0\n`,
  );
  writeFileSync(join(fake, "volumes"), "data-pool:subvol-103-disk-0\ndata-pool:subvol-103-disk-1\ndata-pool:subvol-103-disk-9\nlocal:103/vm-103-disk-0.raw\n");
  mkdirSync(estado, { recursive: true });
  const fecha = Math.floor(Date.now() / 1000) - dias * DIA;
  writeFileSync(join(estado, "migrado"), `fecha=${fecha}\nviejo=data-pool:subvol-103-disk-0\nnuevo=local:103/vm-103-disk-0.raw\n`);
  writeFileSync(join(cron, "pre-ssd-limpiar"), "0 10 * * * root /bin/bash /root/pre-ssd/pre-ssd.sh limpiar --auto\n");
}
const volumes = () => readFileSync(join(fake, "volumes"), "utf8");

describe.skipIf(!hasBash)("pre-ssd.sh limpiar y copias", { timeout: 120_000 }, () => {
  test("limpiar no borra nada antes de 7 días", () => {
    yaMudado(2);
    const r = run("limpiar");
    expect(r.code).toBe(1);
    expect(r.all).toContain("faltan 5");
    expect(calls("pvesm free")).toHaveLength(0);
    expect(indexOfCall(/^set/)).toBe(-1);
  });

  test("limpiar no borra nada si PRE no corre desde la SSD o no responde", () => {
    yaMudado(8);
    writeFileSync(join(confDir, "103.conf"), CONF_103);
    expect(run("limpiar").code).toBe(1);
    yaMudado(8);
    touch("down-103");
    expect(run("limpiar").code).toBe(1);
    expect(calls("pvesm free")).toHaveLength(0);
    expect(volumes()).toContain("data-pool:subvol-103-disk-0");
  });

  test("limpiar borra justo el disco viejo aunque esté en otro hueco", () => {
    yaMudado(8, 1);
    const r = run("limpiar");
    expect(r.code).toBe(0);
    expect(indexOfCall(/^set 103 --delete unused1$/)).toBeGreaterThan(-1);
    expect(calls("pvesm free")).toEqual(["pvesm free data-pool:subvol-103-disk-0"]);
    expect(volumes()).not.toContain("data-pool:subvol-103-disk-0\n");
    expect(volumes()).toContain("data-pool:subvol-103-disk-9");
    expect(conf()).toContain("unused0: data-pool:subvol-103-disk-9");
    expect(existsSync(join(estado, "migrado"))).toBe(false);
  });

  test("limpiar --auto quita su cron después de limpiar, y no antes", () => {
    yaMudado(2);
    expect(run("limpiar", "--auto").code).toBe(0);
    expect(existsSync(join(cron, "pre-ssd-limpiar"))).toBe(true);
    expect(calls("pvesm free")).toHaveLength(0);
    yaMudado(8);
    expect(run("limpiar", "--auto").code).toBe(0);
    expect(existsSync(join(cron, "pre-ssd-limpiar"))).toBe(false);
    expect(calls("pvesm free")).toEqual(["pvesm free data-pool:subvol-103-disk-0"]);
  });

  test("limpiar --auto con PRE caído no borra nada y deja su cron", () => {
    yaMudado(8);
    touch("down-103");
    expect(run("limpiar", "--auto").code).toBe(1);
    expect(existsSync(join(cron, "pre-ssd-limpiar"))).toBe(true);
    expect(calls("pvesm free")).toHaveLength(0);
  });

  test("copias monta el almacenamiento, el trabajo semanal y los avisos", () => {
    const r = run("copias");
    expect(r.code).toBe(0);
    const all = log();
    expect(all).toMatch(/^zfs create data-pool\/copias-ct$/m);
    expect(all).toMatch(/^pvesm add dir copias-ct --path \S+copias-ct --content backup --is_mountpoint yes$/m);
    expect(all).toMatch(
      /^pvesh create \/cluster\/backup --id pre-semanal --vmid 103 --schedule sun 05:30 --storage copias-ct --mode stop --compress zstd --prune-backups keep-last=4 --enabled 1\b/m,
    );
    const hook = calls("pvesh create /cluster/notifications/endpoints/webhook");
    expect(hook).toHaveLength(1);
    expect(hook[0]).toContain("--name discord-pre");
    // As in Proxmox's docs: the URL keeps its host and path, and only the id/token part is a secret.
    expect(hook[0]).toContain("--url https://discord.example/api/webhooks/{{ secrets.token }}");
    expect(hook[0]).toContain(`--secret name=token,value=${Buffer.from("123/SECRETO-NO-SE-IMPRIME").toString("base64")}`);
    const matcher = calls("pvesh create /cluster/notifications/matchers");
    expect(matcher).toHaveLength(1);
    expect(matcher[0]).toMatch(/--name pre-copias --target discord-pre\b.*--match-field exact:type=vzdump/);
    // One rule with both severities: two --match-severity under mode all would have to match at once, never.
    expect(matcher[0].match(/--match-severity/g)).toHaveLength(1);
    expect(matcher[0]).toContain("--match-severity warning,error");
    const tarea = readFileSync(join(cron, "pre-ssd"), "utf8");
    expect(tarea).toMatch(/^30 6 \* \* 0 root \/usr\/sbin\/pct fstrim 103\b/m);
    expect(tarea).toMatch(/mountpoint -q \S*copias-ct && .*storage\.cfg/);
    expect(tarea).toMatch(/^PATH=\S*\/usr\/sbin/m);
  });

  test("copias no crea nada si el webhook de Discord no tiene su forma", () => {
    const r = runEnv({ WEBHOOK: "no-es-un-webhook" }, "copias");
    expect(r.code).toBe(1);
    expect(log()).not.toMatch(/^(zfs create|pvesm add|pvesh create)/m);
  });

  test("copias dos veces no duplica nada", () => {
    run("copias");
    const antes = log().split("\n").filter((l) => / create | add /.test(` ${l} `)).length;
    expect(run("copias").code).toBe(0);
    const despues = log().split("\n").filter((l) => / create | add /.test(` ${l} `)).length;
    expect(despues).toBe(antes);
  });

  test("copias nunca imprime el webhook", () => {
    const r = run("copias");
    expect(r.all).not.toContain(WEBHOOK);
    expect(r.all).not.toContain("SECRETO");
  });
});
