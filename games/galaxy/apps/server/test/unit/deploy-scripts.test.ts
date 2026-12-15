import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

// Scaling step 4b (2026-12-14): the blue/green deploy scripts of PRE (deploy/preprod/galaxy), run with a fake `docker`,
// `curl` and `sleep` on the PATH that write down what they were asked and answer from files in a temp folder. Nothing
// here talks to Docker. Needs bash (CI's Ubuntu; Git Bash on Windows).

const root = fileURLToPath(new URL('../../../../../../', import.meta.url));
const scripts = root + 'deploy/preprod/galaxy/';
const hasBash = spawnSync('bash', ['-c', 'exit 0']).status === 0;
const C = (x: string) => `elclub-pre-galaxy-${x}-1`;

// The fake docker: `inspect -f '{{.State.Running}}' NAME` reads $FAKE/running/NAME (a number of «still running»
// answers left, or `forever`), and its restart policy $FAKE/restart/NAME (`no` without it); `exec <proxy> caddy reload`
// fails while $FAKE/reload-fails exists; `logs` prints a few lines of every level. Every call is logged.
const DOCKER = `#!/usr/bin/env bash
printf 'docker %s\\n' "$*" >> "$FAKE/log"
case "$1" in
  inspect)
    name="\${@: -1}"
    case "$*" in *RestartPolicy*) cat "$FAKE/restart/$name" 2>/dev/null || echo no; exit 0 ;; esac
    f="$FAKE/running/$name"
    [ -e "$f" ] || [ -e "$FAKE/exists/$name" ] || exit 1
    if [ -e "$f" ]; then
      n=$(cat "$f")
      if [ "$n" = forever ]; then echo true; exit 0; fi
      if [ "$n" -gt 0 ]; then echo $((n - 1)) > "$f"; echo true; exit 0; fi
      rm -f "$f"
    fi
    echo false ;;
  exec)
    if [ "$3" = caddy ] && [ -e "$FAKE/reload-fails" ]; then echo "reload: bad config" >&2; exit 1; fi ;;
  kill|stop)
    for a in "$@"; do case "$a" in elclub-*) [ "$(cat "$FAKE/running/$a" 2>/dev/null)" = forever ] || rm -f "$FAKE/running/$a" ;; esac; done ;;
  rm)
    for a in "$@"; do case "$a" in elclub-*) rm -f "$FAKE/running/$a" "$FAKE/exists/$a" ;; esac; done ;;
  images) cat "$FAKE/images" 2>/dev/null ;;
  logs) printf '%s\\n' '{"level":30,"msg":"mail_sent","account":"a-1"}' '{"level":50,"msg":"db_unreachable"}' 'Error: GALAXY_TOTP_KEY missing' ;;
esac
exit 0
`;
// The fake curl: the color's health answers $FAKE/health-<port> (or fails without it); the landing has its <h1>, and
// with $FAKE/big-landing 200 KB more after it (a reader that stops at the <h1> leaves curl writing to a closed pipe).
// -o FILE writes there instead of stdout.
const CURL = `#!/usr/bin/env bash
printf 'curl %s\\n' "$*" >> "$FAKE/log"
url="\${@: -1}"
out=""
while [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done
[ -n "$out" ] && exec > "$out"
port=$(printf '%s' "$url" | sed -E 's#^https?://[^:/]+:([0-9]+).*#\\1#')
case "$url" in
  */galaxy/api/health) [ -e "$FAKE/health-$port" ] || exit 7; cat "$FAKE/health-$port" ;;
  */) echo '<!doctype html><h1>Galaxy Survivor</h1>'
    if [ -e "$FAKE/big-landing" ]; then for i in $(seq 1 3200); do echo "<p>relleno de la portada para pasar de 64 KB, línea $i</p>"; done; fi ;;
esac
`;
const SLEEP = `#!/usr/bin/env bash
printf 'sleep %s\\n' "$*" >> "$FAKE/log"
`;

let dir: string;
let fake: string;
let estado: string;
let bin: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'galaxy-despliegue-'));
  fake = join(dir, 'fake');
  estado = join(dir, 'estado');
  bin = join(dir, 'bin');
  const stubs = join(dir, 'stubs');
  for (const d of [fake, join(fake, 'running'), join(fake, 'exists'), join(fake, 'restart'), stubs]) mkdirSync(d, { recursive: true });
  for (const [name, body] of Object.entries({ docker: DOCKER, curl: CURL, sleep: SLEEP })) {
    writeFileSync(join(stubs, name), body.replace(/\r\n/g, '\n'));
    chmodSync(join(stubs, name), 0o755);
  }
  writeFileSync(join(fake, 'log'), '');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const slash = (p: string) => p.replace(/\\/g, '/');
function run(script: string, ...args: string[]) {
  const res = spawnSync('bash', ['-c', 'PATH="$(cd "$STUBS" && pwd):$PATH"; exec bash "$SCRIPT" "$@"', '_', ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      STUBS: slash(join(dir, 'stubs')),
      SCRIPT: slash(scripts + script),
      FAKE: slash(fake),
      GALAXY_ESTADO: slash(estado),
      GALAXY_BIN: slash(bin),
      COMPOSE: 'docker compose -f deploy/preprod/docker-compose.yml',
      // Short waits: the fake sleep returns at once, so only the number of rounds matters.
      GALAXY_ESPERA_DRENAJE: '30',
      GALAXY_ESPERA_PRISA: '10',
      GALAXY_ESPERA_SALUD: '10',
      GALAXY_PASO: '5',
    },
  });
  return { code: res.status, out: `${res.stdout}${res.stderr}`, log: readFileSync(join(fake, 'log'), 'utf8').split('\n').filter(Boolean) };
}
const state = (f: string) => (existsSync(join(estado, f)) ? readFileSync(join(estado, f), 'utf8').trim() : null);
const running = (name: string, answers: number | 'forever' = 'forever') => writeFileSync(join(fake, 'running', name), String(answers));
const healthy = (color: string, port = color === 'blue' ? 8081 : 8082) => writeFileSync(join(fake, `health-${port}`), `{"ok":true,"db":"up","color":"${color}"}`);
const activeIs = (color: string) => {
  mkdirSync(estado, { recursive: true });
  writeFileSync(join(estado, 'activo'), `${color}\n`);
  writeFileSync(join(estado, 'rutas.caddy'), '# old routes\n');
  writeFileSync(join(estado, 'Caddyfile'), '# old Caddyfile\n');
};

describe.skipIf(!hasBash)('rutas.sh', () => {
  test('manda las salas con cookie a su color y lo demás al activo', () => {
    const { code, out } = run('rutas.sh', 'green');
    expect(code, out).toBe(0);
    const rooms = '/galaxy/api/rooms /galaxy/api/rooms/* /galaxy/api/coop/* /galaxy/api/chat/room /galaxy/api/chat/room/*';
    for (const c of ['blue', 'green']) {
      expect(out).toContain(`@pegado_${c} {\n\tpath ${rooms}\n\theader_regexp Cookie \`(^|;\\s*)gs_srv=${c}(;|$)\`\n}`);
    }
    // A room on the old color stays there while it lives, then falls back to the active one; the active is listed once.
    expect(out).toContain('handle @pegado_blue {\n\treverse_proxy galaxy-blue:8080 galaxy-green:8080 {\n\t\timport pegado\n\t}\n}');
    expect(out).toContain('handle @pegado_green {\n\treverse_proxy galaxy-green:8080 {\n\t\timport pegado\n\t}\n}');
    expect(out.trimEnd().endsWith('handle {\n\treverse_proxy galaxy-green:8080 {\n\t\timport activo\n\t}\n}')).toBe(true);
  });

  test('un moderador que mira una partida del color viejo llega a ese color con ?color=', () => {
    const { code, out } = run('rutas.sh', 'green');
    expect(code, out).toBe(0);
    for (const c of ['blue', 'green']) {
      expect(out).toContain(`@visto_${c} {\n\tpath /galaxy/api/admin/coop/watch/ws\n\tquery color=${c}\n}`);
    }
    expect(out).toContain('handle @visto_blue {\n\treverse_proxy galaxy-blue:8080 galaxy-green:8080 {\n\t\timport pegado\n\t}\n}');
    // Before the catch-all: Caddy runs the first handle that matches, in the order they are written.
    expect(out.indexOf('handle @visto_blue')).toBeLessThan(out.indexOf('handle {'));
  });

  test('no acepta otro color', () => {
    expect(run('rutas.sh', 'red').code).not.toBe(0);
    expect(run('rutas.sh').code).not.toBe(0);
  });
});

describe.skipIf(!hasBash)('desplegar.sh', () => {
  test('el primer despliegue levanta el azul, retira el contenedor antiguo y arranca el portero', () => {
    writeFileSync(join(fake, 'exists', 'elclub-pre-galaxy-1'), '');
    running('elclub-pre-galaxy-1');
    healthy('blue');
    const { code, out, log } = run('desplegar.sh', 'abc123');
    expect(code, out).toBe(0);
    expect(state('activo')).toBe('blue');
    expect(state('rutas.caddy')).toContain('handle {\n\treverse_proxy galaxy-blue:8080 {');
    expect(state('Caddyfile')).toBe(readFileSync(scripts + 'Caddyfile', 'utf8').trim());
    const i = (s: string) => log.findIndex((l) => l.includes(s));
    expect(i('docker tag elclub-galaxy:abc123 elclub-galaxy:blue')).toBeGreaterThanOrEqual(0);
    expect(i('up -d --no-build --no-deps --force-recreate galaxy-blue')).toBeGreaterThan(i('docker tag'));
    // The old container leaves only once blue answers, right before the porter takes its port: the one cut.
    expect(i('docker stop -t 60 elclub-pre-galaxy-1')).toBeGreaterThan(i('localhost:8081/galaxy/api/health'));
    expect(i('docker rm elclub-pre-galaxy-1')).toBeGreaterThan(i('docker stop -t 60 elclub-pre-galaxy-1'));
    expect(i('up -d --no-build galaxy-proxy')).toBeGreaterThan(i('docker rm elclub-pre-galaxy-1'));
    // The porter's image is fetched before the cut, so a failed pull leaves the old container serving.
    expect(i('pull --policy missing galaxy-proxy')).toBeGreaterThanOrEqual(0);
    expect(i('pull --policy missing galaxy-proxy')).toBeLessThan(i('docker stop -t 60 elclub-pre-galaxy-1'));
    expect(log.some((l) => l.includes('docker kill'))).toBe(false);
    for (const f of ['galaxy-cli', 'galaxy-activo']) expect(existsSync(join(bin, f)), f).toBe(true);
  });

  test('un despliegue normal arranca el otro color, cambia el portero y deja drenar el viejo', () => {
    activeIs('blue');
    running(C('blue'));
    running(C('proxy'));
    healthy('green');
    const { code, out, log } = run('desplegar.sh', 'def456');
    expect(code, out).toBe(0);
    expect(state('activo')).toBe('green');
    expect(state('rutas.caddy')).toContain('handle {\n\treverse_proxy galaxy-green:8080 {');
    const i = (s: string) => log.findIndex((l) => l.includes(s));
    expect(i('up -d --no-build --no-deps --force-recreate galaxy-green')).toBeGreaterThanOrEqual(0);
    expect(i(`docker exec ${C('proxy')} caddy reload --config /etc/caddy/estado/Caddyfile --adapter caddyfile`)).toBeGreaterThan(i('localhost:8082/galaxy/api/health'));
    // The old color never comes back on its own, and exits once its group runs end.
    expect(i(`docker update --restart=no ${C('blue')}`)).toBeGreaterThan(i('caddy reload'));
    expect(i(`docker kill -s TERM ${C('blue')}`)).toBeGreaterThan(i('docker update'));
    expect(log.some((l) => /docker (stop|rm)\b/.test(l))).toBe(false);
    expect(log.some((l) => l.includes('up -d --no-build galaxy-proxy'))).toBe(false);
    expect(log.some((l) => l.includes('pull'))).toBe(false);
  });

  test('una portada de más de 64 KB no hace fallar la comprobación del color nuevo', () => {
    activeIs('blue');
    running(C('blue'));
    running(C('proxy'));
    healthy('green');
    writeFileSync(join(fake, 'big-landing'), '');
    const { code, out } = run('desplegar.sh', 'def456');
    expect(code, out).toBe(0);
    expect(state('activo')).toBe('green');
  });

  test('sin el archivo activo, deduce el color activo de las rutas del portero', () => {
    activeIs('green');
    rmSync(join(estado, 'activo'));
    writeFileSync(join(estado, 'rutas.caddy'), run('rutas.sh', 'green').out);
    running(C('green'));
    running(C('proxy'));
    healthy('blue');
    const { code, out, log } = run('desplegar.sh', 'def456');
    expect(code, out).toBe(0);
    expect(out).toContain('activo: green');
    expect(state('activo')).toBe('blue');
    const i = (s: string) => log.findIndex((l) => l.includes(s));
    // green served, so it drains after the switch instead of being sent away before it.
    expect(i(`docker kill -s TERM ${C('green')}`)).toBeGreaterThan(i('caddy reload'));
  });

  test('sin el archivo activo ni rutas, con un color en marcha, para sin tocar nada', () => {
    running(C('blue'));
    const { code, out, log } = run('desplegar.sh', 'def456');
    expect(code).not.toBe(0);
    expect(out).toContain('no sé qué color');
    expect(log.some((l) => /docker (tag|kill|stop|rm|update)\b|compose .*up/.test(l))).toBe(false);
  });

  test('si el color nuevo no responde, lo para, no cambia el portero y falla', () => {
    activeIs('blue');
    running(C('blue'));
    running(C('proxy'));
    // Green answers, but as another color (an old image): never switched to.
    writeFileSync(join(fake, 'health-8082'), '{"ok":true,"db":"up","color":"blue"}');
    const { code, log, out } = run('desplegar.sh', 'bad789');
    expect(code).not.toBe(0);
    expect(state('activo')).toBe('blue');
    expect(state('rutas.caddy')).toBe('# old routes');
    expect(log.some((l) => l.includes('caddy reload'))).toBe(false);
    expect(log.some((l) => l.includes(`docker kill -s TERM ${C('blue')}`))).toBe(false);
    expect(log.some((l) => l.includes(`docker stop ${C('green')}`))).toBe(true);
    // The run's log is public (the repo is): only warnings, errors and what is not a log line, never the info lines.
    expect(log.some((l) => l.includes(`docker logs --tail 200 ${C('green')}`))).toBe(true);
    expect(out).toContain('db_unreachable');
    expect(out).toContain('GALAXY_TOTP_KEY missing');
    expect(out).not.toContain('mail_sent');
  });

  test('si el portero no acepta las rutas nuevas, vuelve a las de antes y no toca el color viejo', () => {
    activeIs('blue');
    running(C('blue'));
    running(C('proxy'));
    healthy('green');
    writeFileSync(join(fake, 'reload-fails'), '');
    const { code, log } = run('desplegar.sh', 'def456');
    expect(code).not.toBe(0);
    expect(state('activo')).toBe('blue');
    expect(state('rutas.caddy')).toBe('# old routes');
    expect(state('Caddyfile')).toBe('# old Caddyfile');
    expect(log.some((l) => l.includes(`docker kill -s TERM ${C('blue')}`))).toBe(false);
    // The new color never served anyone: it stops, so no second server keeps its jobs running until the next deploy.
    expect(log.some((l) => l.includes(`docker stop ${C('green')}`))).toBe(true);
  });

  // A deploy that failed after starting its color (before the porter switched) leaves it running with its restart
  // policy: it never served, so it is told to drain at once instead of being waited for as if it held group runs.
  test('si el color libre corre sin haber servido nunca, le pide que salga sin esperar', () => {
    activeIs('green');
    running(C('green'));
    running(C('proxy'));
    running(C('blue'), 1);
    writeFileSync(join(fake, 'restart', C('blue')), 'unless-stopped');
    healthy('blue');
    const { code, out, log } = run('desplegar.sh', 'ccc333');
    expect(code, out).toBe(0);
    const i = (s: string) => log.findIndex((l) => l.includes(s));
    expect(i(`docker update --restart=no ${C('blue')}`)).toBeGreaterThanOrEqual(0);
    expect(i(`docker kill -s TERM ${C('blue')}`)).toBeGreaterThan(i(`docker update --restart=no ${C('blue')}`));
    expect(i('docker tag elclub-galaxy:ccc333 elclub-galaxy:blue')).toBeGreaterThan(i(`docker kill -s TERM ${C('blue')}`));
    expect(log.filter((l) => l.startsWith('sleep')).length).toBe(0);
    expect(state('activo')).toBe('blue');
  });

  test('si el color libre aún drena, espera a que salga', () => {
    activeIs('green');
    running(C('green'));
    running(C('proxy'));
    // Blue is still finishing its group runs: it answers «running» to the first look and to two more, then exits.
    running(C('blue'), 3);
    healthy('blue');
    const { code, out, log } = run('desplegar.sh', 'aaa111');
    expect(code, out).toBe(0);
    expect(state('activo')).toBe('blue');
    expect(log.filter((l) => l.startsWith('sleep')).length).toBeGreaterThanOrEqual(2);
    expect(log.some((l) => l.includes(`docker kill -s TERM ${C('blue')}`))).toBe(false);
    expect(log.some((l) => l.includes(`docker rm -f ${C('blue')}`))).toBe(false);
  });

  test('si el color libre sigue drenando al final de la espera, le mete prisa y al fin lo quita', () => {
    activeIs('green');
    running(C('green'));
    running(C('proxy'));
    running(C('blue'), 'forever');
    healthy('blue');
    const { code, out, log } = run('desplegar.sh', 'aaa111');
    expect(code, out).toBe(0);
    const i = (s: string) => log.findIndex((l) => l.includes(s));
    // A second SIGTERM hurries the drain (its runs are paid as interrupted by the active color), then it is removed.
    expect(i(`docker kill -s TERM ${C('blue')}`)).toBeGreaterThanOrEqual(0);
    expect(i(`docker rm -f ${C('blue')}`)).toBeGreaterThan(i(`docker kill -s TERM ${C('blue')}`));
    expect(i('docker tag elclub-galaxy:aaa111 elclub-galaxy:blue')).toBeGreaterThan(i(`docker rm -f ${C('blue')}`));
    expect(state('activo')).toBe('blue');
  });

  test('sin commit no hace nada', () => {
    const { code, log } = run('desplegar.sh');
    expect(code).not.toBe(0);
    expect(log).toEqual([]);
  });
});

describe.skipIf(!hasBash)('activar.sh', () => {
  test('cambia el portero al color que se le dice con una recarga', () => {
    activeIs('green');
    running(C('proxy'));
    const { code, out, log } = run('activar.sh', 'blue');
    expect(code, out).toBe(0);
    expect(state('activo')).toBe('blue');
    expect(log.some((l) => l.includes('caddy reload'))).toBe(true);
  });

  test('no acepta otro color', () => {
    expect(run('activar.sh', 'purple').code).not.toBe(0);
    expect(state('activo')).toBeNull();
  });
});
