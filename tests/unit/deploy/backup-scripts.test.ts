// @vitest-environment node
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

// PRE's local backups (deploy/preprod/backup/elclub-pre-backup, spec 2026-12-15-galaxy-pre-ssd-y-menores): the nightly
// DB dump and Storage files, and since PRE lives on the SSD an hourly DB dump on the HDD pool. Run with a fake `docker`,
// `tar` and `flock` that write down what they were asked. Needs sh/bash (CI's Ubuntu; Git Bash on Windows).

const root = process.cwd();
const script = join(root, "deploy/preprod/backup/elclub-pre-backup");
const hasBash = spawnSync("bash", ["-c", "exit 0"]).status === 0;
const PASSWORD = "contrasena-super-secreta";

const DOCKER = `#!/usr/bin/env bash
printf 'docker %s\\n' "$*" >> "$FAKE/log"
[ -e "$FAKE/dump-fails" ] && exit 1
echo "PGDMP-falso"
`;
const TAR = `#!/usr/bin/env bash
printf 'tar %s\\n' "$*" >> "$FAKE/log"
while [ $# -gt 0 ]; do case "$1" in -czf) echo tar > "$2" ;; esac; shift; done
`;
const FLOCK = `#!/usr/bin/env bash
printf 'flock %s\\n' "$*" >> "$FAKE/log"
`;

let dir: string;
let fake: string;
let dest: string;
let hora: string;
let supa: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pre-backup-"));
  fake = join(dir, "fake");
  dest = join(dir, "srv", "elclub-pre");
  hora = join(dir, "srv", "elclub-pre-hora");
  supa = join(dir, "supabase");
  const stubs = join(dir, "stubs");
  for (const d of [fake, stubs, join(supa, "volumes", "storage")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(supa, ".env"), `OTRA=1\nPOSTGRES_PASSWORD=${PASSWORD}\n`);
  for (const [name, body] of Object.entries({ docker: DOCKER, tar: TAR, flock: FLOCK })) {
    writeFileSync(join(stubs, name), body.replace(/\r\n/g, "\n"));
    chmodSync(join(stubs, name), 0o755);
  }
  writeFileSync(join(fake, "log"), "");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const slash = (p: string) => p.replace(/\\/g, "/");
function run(...args: string[]) {
  const res = spawnSync("bash", ["-c", 'PATH="$(cd "$STUBS" && pwd):$PATH"; exec sh "$SCRIPT" "$@"', "_", ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      STUBS: slash(join(dir, "stubs")),
      SCRIPT: slash(script),
      FAKE: slash(fake),
      ELCLUB_BACKUP_DEST: slash(dest),
      ELCLUB_BACKUP_HORA: slash(hora),
      ELCLUB_SUPABASE_DIR: slash(supa),
      ELCLUB_BACKUP_LOCK: slash(join(dir, "lock")),
    },
  });
  return { code: res.status, all: (res.stdout ?? "") + (res.stderr ?? "") };
}
const log = () => readFileSync(join(fake, "log"), "utf8");
const files = (d: string) => (existsSync(d) ? readdirSync(d).sort() : []);

describe.skipIf(!hasBash)("elclub-pre-backup", { timeout: 60_000 }, () => {
  test("la copia de cada noche vuelca la base de datos y storage como antes", () => {
    mkdirSync(dest, { recursive: true });
    const vieja = join(dest, "db-20261101T0330Z.dump");
    writeFileSync(vieja, "x");
    const ochoDias = Date.now() / 1000 - 8 * 86_400;
    utimesSync(vieja, ochoDias, ochoDias);
    const r = run();
    expect(r.code).toBe(0);
    expect(r.all).toContain("backup ok");
    const now = files(dest);
    expect(now.filter((f) => /^db-\d{8}T\d{4}Z\.dump$/.test(f))).toHaveLength(1);
    expect(now.filter((f) => /^storage-\d{8}T\d{4}Z\.tar\.gz$/.test(f))).toHaveLength(1);
    expect(now).not.toContain("db-20261101T0330Z.dump");
    expect(log()).toMatch(/^docker exec -e PGPASSWORD supabase-db pg_dump -U supabase_admin -h 127\.0\.0\.1 -d postgres -Fc$/m);
    expect(log()).toMatch(/^flock -w 600 9$/m);
  });

  test("la copia de cada hora solo vuelca la base de datos y guarda las 48 últimas", () => {
    mkdirSync(hora, { recursive: true });
    for (let i = 0; i < 50; i++) {
      const f = join(hora, `db-202612${String(10 + Math.floor(i / 24)).padStart(2, "0")}T${String(i % 24).padStart(2, "0")}17Z.dump`);
      writeFileSync(f, "x");
      const t = Date.now() / 1000 - (60 - i) * 3600;
      utimesSync(f, t, t);
    }
    const r = run("hora");
    expect(r.code).toBe(0);
    expect(r.all).toContain("backup hora ok");
    const now = files(hora).filter((f) => f.endsWith(".dump"));
    expect(now).toHaveLength(48);
    expect(now).not.toContain("db-20261210T0017Z.dump");
    expect(log()).not.toMatch(/^tar /m);
  });

  test("la contraseña nunca va en los argumentos", () => {
    run();
    run("hora");
    expect(log()).not.toContain(PASSWORD);
  });

  test("la copia de cada hora no toca la carpeta de la noche", () => {
    run("hora");
    expect(files(dest)).toEqual([]);
    expect(files(hora)).toHaveLength(1);
  });

  test("un volcado que falla no deja un archivo a medias que parezca bueno", () => {
    writeFileSync(join(fake, "dump-fails"), "");
    const r = run("hora");
    expect(r.code).not.toBe(0);
    expect(files(hora).filter((f) => f.endsWith(".dump"))).toEqual([]);
  });

  test("una orden desconocida dice cómo se usa", () => {
    const r = run("semana");
    expect(r.code).toBe(2);
    expect(r.all).toContain("Uso:");
  });
});

describe("las copias en el repo y en la guía", () => {
  const cron = readFileSync(join(root, "deploy/preprod/backup/elclub-pre-backup.cron"), "utf8");
  const guia = readFileSync(join(root, "docs/deploy/preproduccion-homelab.md"), "utf8");

  test("el cron vuelca la base de datos cada hora además de cada noche", () => {
    expect(cron).toMatch(/^17 \* \* \* \* root \/usr\/local\/sbin\/elclub-pre-backup hora >> \/var\/log\/elclub-pre-backup\.log 2>&1$/m);
    expect(cron).toMatch(/^30 3 \* \* \* root \/usr\/local\/sbin\/elclub-pre-backup >> /m);
  });

  test("la guía instala el script del repo en vez de escribirlo a mano", () => {
    expect(guia).not.toContain("cat > /usr/local/sbin/elclub-pre-backup <<'EOF'");
    expect(guia).toContain("install -m 700 deploy/preprod/backup/elclub-pre-backup /usr/local/sbin/elclub-pre-backup");
  });

  test("los scripts de las copias se guardan con LF aunque no tengan extensión", () => {
    // They run on Linux (cron in the CT, the host); a CRLF shebang line fails with "bad interpreter".
    expect(readFileSync(join(root, ".gitattributes"), "utf8")).toMatch(/^deploy\/preprod\/backup\/\* text eol=lf$/m);
  });

  test("la guía explica qué hacer si se rompe la SSD", () => {
    expect(guia).toMatch(/^#{2,4} .*Si se rompe la SSD/m);
    for (const paso of ["zpool import", "pct restore", "subvol-103-disk-1", "elclub-pre-hora"]) expect(guia).toContain(paso);
  });
});
