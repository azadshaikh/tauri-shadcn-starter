import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
  existsSync,
  symlinkSync,
  utimesSync,
  readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, afterEach, beforeEach, vi } from 'vitest';
import { day, state, execute, pressure, withLock } from '../scripts/maintenance/engine.mjs';
import { enabled } from '../scripts/maintenance/schedule.mjs';
import * as platform from '../scripts/maintenance/platform.mjs';
let root: string;
const policy = { warnGiB: 3, highGiB: 5 };
const base = 'node_modules/.vite';
const stale = new Date(Date.now() - day * 9);
function fixture(dir: string, file = 'index.js') {
  const path = join(root, dir);
  mkdirSync(path, { recursive: true });
  writeFileSync(join(path, file), 'cache');
  utimesSync(join(path, file), stale, stale);
  utimesSync(path, stale, stale);
  return path;
}
beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'starter-check-')));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});
it('keeps warm caches, links, unknown files, profiles and releases even on deep cleanup', () => {
  const old = fixture(base + '/deps_temp_abcd1234');
  const warm = fixture(base + '/deps_temp_abcdef12');
  writeFileSync(join(warm, 'recent.js'), 'new');
  const keep = [
    warm,
    fixture(base + '/deps'),
    fixture('out/make', 'signed.exe'),
    fixture('src-tauri/target/release/bundle', 'signed.exe'),
    fixture(base + '/deps_temp_1234abcd', 'key.pem'),
    fixture('.local'),
    fixture('src'),
    fixture('node_modules/pkg'),
  ];
  symlinkSync(keep[5], join(root, base, 'deps_temp_12341234'), 'junction');
  expect(execute(root, 'preview', policy, platform)?.bytes).toBe(5);
  expect(existsSync(old)).toBe(true);
  expect(existsSync(join(root, state))).toBe(false);
  expect(execute(root, 'clean', policy, platform)?.bytes).toBe(5);
  expect(existsSync(old)).toBe(false);
  expect(execute(root, 'all', policy, platform)?.count).toBe(0);
  for (const path of keep) expect(existsSync(path)).toBe(true);
});
it('skips concurrent workers and retains at most twenty history records', () => {
  withLock(root, () => {
    expect(execute(root, 'clean', policy, platform)).toBeUndefined();
  });
  for (let i = 0; i < 22; i++) execute(root, 'clean', policy, platform);
  expect(JSON.parse(readFileSync(join(root, state, 'history.json'), 'utf8'))).toHaveLength(20);
});
it('respects limits and skips disabled or recently completed runs', () => {
  expect(pressure(3 * 2 ** 30, policy)).toBe('warning');
  expect(pressure(5 * 2 ** 30, policy)).toBe('high');
  expect(enabled({ CI: 'true' })).toBe(false);
  expect(enabled({ DESKTOP_MAINTENANCE: '0' })).toBe(false);
  for (const key of [
    'CI',
    'GITHUB_ACTIONS',
    'DESKTOP_MAINTENANCE',
    'TAURI_SIGNING_PRIVATE_KEY',
    'FORGE_TEST_BUILD',
    'CSC_LINK',
  ])
    vi.stubEnv(key, undefined);
  execute(root, 'auto', policy, platform);
  const old = fixture(base + '/deps_temp_12345678');
  expect(execute(root, 'auto', policy, platform)).toBeUndefined();
  expect(existsSync(old)).toBe(true);
});

it('prunes only superseded Rust sessions under Cargo locks', () => {
  const profile = 'src-tauri/target/debug';
  const group = profile + '/incremental/test-0wmfjpfpgp5d7/';
  function session(prefix: string) {
    const key = 's-' + prefix + 'pdjt05gj0-00sp1pm';
    const dir = fixture(group + key + '-0wy094erdjvufcf4rnssv18zy', 'dep-graph.bin');
    writeFileSync(join(root, group, key + '.lock'), '');
    return dir;
  }
  const old = session('a'),
    recent = session('b');
  expect(execute(root, 'preview', policy, platform)?.count).toBe(1);
  if (process.env.TEST_RUST_GUARD !== '1') return;
  expect(execute(root, 'clean', policy, platform)?.skipped).toBe(1);
  expect(existsSync(old)).toBe(true);
  for (const name of ['.cargo-lock', '.cargo-build-lock', '.cargo-artifact-lock'])
    writeFileSync(join(root, profile, name), '');
  expect(execute(root, 'clean', policy, platform)?.count).toBe(1);
  expect(existsSync(old)).toBe(false);
  expect(existsSync(recent)).toBe(true);
}, 60000);

it('never traverses a redirected cache root', () => {
  const target = fixture('other/deps_temp_12345678');
  mkdirSync(join(root, 'node_modules'));
  symlinkSync(join(root, 'other'), join(root, base), 'junction');
  expect(execute(root, 'all', policy, platform)?.count).toBe(0);
  expect(existsSync(target)).toBe(true);
});
