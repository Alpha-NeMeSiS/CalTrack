// @vitest-environment node
// Script des hooks graphify (refresh-graph.sh) : il relance l'extraction en
// arrière-plan, une seule à la fois. Un faux « docker » placé en tête du PATH
// note les appels, pour tester sans Docker.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const SCRIPT = resolve(__dirname, 'refresh-graph.sh');

/** sh qui lance le script, comme les hooks (`exec sh …`). Sous Windows : celui de Git for Windows. */
function findSh(): string {
  if (process.platform !== 'win32') return 'sh';
  const gitCore = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(); // …/Git/<mingw64|ucrt64>/libexec/git-core
  return resolve(gitCore, '../../../bin/sh.exe');
}

const SH = findSh();

// Faux docker : « info » réussit sauf si FAKE_DOCKER_DOWN, « ps » renvoie
// FAKE_DOCKER_RUNNING (conteneurs en marche), « compose » note l'appel.
const FAKE_DOCKER = `#!/bin/sh
case "$1" in
  info) [ -z "\${FAKE_DOCKER_DOWN:-}" ] ;;
  ps) [ -n "\${FAKE_DOCKER_RUNNING:-}" ] && echo "$FAKE_DOCKER_RUNNING"; exit 0 ;;
  compose) echo "$*" >> "$FAKE_DOCKER_CALLS" ;;
esac
`;

let dir: string;
let repo: string;
let calls: string;

const lock = () => join(repo, 'graphify-out', '.hook.lock');
const log = () => join(repo, 'graphify-out', 'hook.log');
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

function setup() {
  dir = mkdtempSync(join(tmpdir(), 'caltrack-hook-'));
  repo = join(dir, 'repo');
  const bin = join(dir, 'bin');
  mkdirSync(repo);
  mkdirSync(bin);
  writeFileSync(join(bin, 'docker'), FAKE_DOCKER, { mode: 0o755 });
  calls = join(dir, 'calls.txt');
  execFileSync('git', ['init', '-q'], { cwd: repo });
  return bin;
}

function run(bin: string, env: Record<string, string> = {}) {
  const result = spawnSync(SH, [SCRIPT, 'test'], {
    cwd: repo,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}${delimiter}${process.env.PATH}`,
      FAKE_DOCKER_CALLS: calls.replace(/\\/g, '/'),
      ...env,
    },
  });
  expect(result.status).toBe(0); // ne bloque jamais Git
}

/** Attend la fin de la mise à jour en arrière-plan */
async function waitForUpdate() {
  await vi.waitFor(
    () => {
      expect(existsSync(log()) && readFileSync(log(), 'utf8')).toContain('=== fin');
      expect(existsSync(lock())).toBe(false);
    },
    { timeout: 10_000, interval: 100 },
  );
}

/** Laisse le temps à une éventuelle mise à jour en arrière-plan de démarrer */
async function expectNoUpdate() {
  await sleep(1_000);
  expect(existsSync(calls)).toBe(false);
}

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

describe('refresh-graph.sh (hooks graphify)', () => {
  it('relance l’extraction en arrière-plan puis retire le verrou', async () => {
    const bin = setup();
    run(bin);
    await waitForUpdate();
    expect(readFileSync(calls, 'utf8')).toContain('compose -f docker/graphify/compose.yml run --rm -T extract');
  });

  it('ne fait rien si Docker est arrêté', async () => {
    const bin = setup();
    run(bin, { FAKE_DOCKER_DOWN: '1' });
    await expectNoUpdate();
  });

  it('ne lance rien si une extraction tourne déjà (conteneur en marche)', async () => {
    const bin = setup();
    run(bin, { FAKE_DOCKER_RUNNING: 'abc123' });
    await expectNoUpdate();
  });

  it('ne lance rien si une autre mise à jour vient de commencer (verrou récent)', async () => {
    const bin = setup();
    mkdirSync(lock(), { recursive: true });
    run(bin);
    await expectNoUpdate();
    expect(existsSync(lock())).toBe(true);
  });

  it('retire un verrou orphelin (terminal fermé pendant une mise à jour) et relance', async () => {
    const bin = setup();
    mkdirSync(lock(), { recursive: true });
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60_000);
    utimesSync(lock(), fiveMinutesAgo, fiveMinutesAgo);
    run(bin);
    await waitForUpdate();
    expect(existsSync(calls)).toBe(true);
  });
});
