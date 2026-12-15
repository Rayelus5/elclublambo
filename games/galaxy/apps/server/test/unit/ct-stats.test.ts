import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';

// Scaling step 2 (2026-12-14): PRE is an LXC, and lxcfs answers /proc for the cgroup of whoever reads it, so
// node-exporter (in its own Docker cgroup) cannot see the container's memory or CPU. ct-stats.sh reads them from the
// container's own cgroup and writes them for node-exporter's textfile collector.
const script = fileURLToPath(new URL('../../../../../../deploy/preprod/monitoring/ct-stats.sh', import.meta.url));

let dir = '';
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
});

function fixture(files: Record<string, string>, activo?: string, before?: string) {
  dir = mkdtempSync(join(tmpdir(), 'ct-stats-'));
  mkdirSync(join(dir, 'ct', 'cgroup'), { recursive: true });
  mkdirSync(join(dir, 'out'));
  mkdirSync(join(dir, 'galaxy'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, 'ct', name), text);
  if (activo !== undefined) writeFileSync(join(dir, 'galaxy', 'activo'), activo);
  if (before !== undefined) writeFileSync(join(dir, 'out', 'activo.prom'), before);
  const env = { ...process.env, CT_SRC: join(dir, 'ct'), CT_OUT: join(dir, 'out'), CT_ACTIVO: join(dir, 'galaxy', 'activo'), CT_ONCE: '1' };
  return spawnSync('sh', [script], { env, encoding: 'utf8' });
}

const PRE = {
  meminfo: 'MemTotal:        8388608 kB\nMemFree:         8387464 kB\nMemAvailable:    8387563 kB\n',
  'cgroup/memory.current': '1557385216\n',
  'cgroup/memory.stat': 'anon 892149760\nfile 517853184\nshmem 20971520\nactive_file 269074432\ninactive_file 248778752\nslab_reclaimable 104857600\n',
  'cgroup/cpu.stat': 'usage_usec 380700457592\nuser_usec 283891699452\nsystem_usec 96808152859\n',
  'cgroup/cpuset.cpus.effective': '0,2-3,5\n',
};

test('escribe la memoria, su límite, la CPU y los núcleos del contenedor', () => {
  const run = fixture(PRE);
  expect(run.status, run.stderr).toBe(0);
  const text = readFileSync(join(dir, 'out', 'ct.prom'), 'utf8');
  expect(text).toContain('ct_memory_limit_bytes 8589934592\n');
  // Without the disk cache: the files' pages (shmem is not cache, tmpfs lives there) and the kernel's reclaimable slab.
  // On ext4 (the SSD, 2026-12-15) that cache counts in the container; on ZFS it was the host's.
  expect(text).toContain('ct_memory_used_bytes 955645952\n');
  expect(text).not.toContain('ct_memory_working_set_bytes');
  expect(text).toContain('ct_cpu_usage_seconds_total 380700.457592\n');
  expect(text).toContain('ct_cpus 4\n');
  expect(text).toContain('# TYPE ct_cpu_usage_seconds_total counter\n');
});

test('si falta un dato no escribe nada a medias', () => {
  const { 'cgroup/memory.current': _gone, ...rest } = PRE;
  const run = fixture(rest);
  expect(run.status).not.toBe(0);
  expect(existsSync(join(dir, 'out', 'ct.prom'))).toBe(false);
});

test('si falta una cifra de la caché no escribe una memoria de más', () => {
  const run = fixture({ ...PRE, 'cgroup/memory.stat': 'anon 892149760\nfile 517853184\nshmem 20971520\n' });
  expect(run.status).not.toBe(0);
  expect(existsSync(join(dir, 'out', 'ct.prom'))).toBe(false);
});

// Scaling step 4b minors (2026-12-15): which color the porter serves (desplegar.sh's state folder, mounted read-only),
// so an alert can tell the active color being down from the free one being stopped.
test('publica qué color sirve el portero', () => {
  const run = fixture(PRE, 'green\n');
  expect(run.status, run.stderr).toBe(0);
  const text = readFileSync(join(dir, 'out', 'activo.prom'), 'utf8');
  expect(text).toContain('# TYPE ct_active_color gauge\n');
  expect(text).toContain('ct_active_color{color="blue"} 0\n');
  expect(text).toContain('ct_active_color{color="green"} 1\n');
});

test('sin el archivo activo no publica ningún color, y quita el de antes', () => {
  const run = fixture(PRE, undefined, 'ct_active_color{color="blue"} 1\n');
  expect(run.status, run.stderr).toBe(0);
  expect(existsSync(join(dir, 'out', 'activo.prom'))).toBe(false);
  expect(existsSync(join(dir, 'out', 'ct.prom'))).toBe(true);
});

test('un archivo activo con otra cosa no publica ningún color', () => {
  fixture(PRE, 'red\n');
  expect(existsSync(join(dir, 'out', 'activo.prom'))).toBe(false);
});

test('el color activo se publica aunque falte una cifra del contenedor', () => {
  const { 'cgroup/memory.current': _gone, ...rest } = PRE;
  fixture(rest, 'blue\n');
  expect(readFileSync(join(dir, 'out', 'activo.prom'), 'utf8')).toContain('ct_active_color{color="blue"} 1\n');
});
