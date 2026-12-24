import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { identity, stage, collect } from '../scripts/release/artifacts.mjs';
import pkg from '../package.json';
import config from '../app.config.json';

const env = {
  GITHUB_REF: 'refs/tags/v' + pkg.version,
  GITHUB_SHA: 'a'.repeat(40),
  GITHUB_REPOSITORY: config.repository,
};
const meta = { ...identity(env), updates: false };
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture(updates = false) {
  const root = mkdtempSync(join(tmpdir(), 'tauri-release-'));
  roots.push(root);
  const input = join(root, 'in');
  const output = join(root, 'release');
  const verify = vi.fn();
  mkdirSync(input);
  const groups = {
    Windows: ['msi/demo app.msi', 'nsis/app-setup.exe'],
    macOS: ['dmg/app.dmg', 'macos/app.app.tar.gz'],
    Linux: ['deb/app.deb', 'rpm/app.rpm', 'appimage/app.AppImage'],
  };
  for (const [os, files] of Object.entries(groups)) {
    for (const name of files) {
      mkdirSync(join(root, name.split('/')[0]), { recursive: true });
      const file = join(root, name);
      writeFileSync(file, name);
      if (updates && /\.(msi|exe|gz|AppImage)$/.test(name))
        writeFileSync(file + '.sig', 'signature fixture');
    }
    stage(os, { ...meta, updates }, root, join(input, 'native-' + os), verify);
  }
  return { root, input, output, verify };
}
it('pins repository, tag, commit and product', () => {
  expect(identity(env).version).toBe(pkg.version);
  for (const change of [
    { GITHUB_REF: 'refs/heads/main' },
    { GITHUB_REF: 'refs/tags/v99.0.0' },
    { GITHUB_REPOSITORY: 'fork/repo' },
    { GITHUB_SHA: '' },
  ]) {
    expect(() => identity({ ...env, ...change })).toThrow();
  }
});
it('rejects a partial updater configuration', () => {
  const app = {
    ...config,
    features: { ...config.features, updates: true },
    updatePublicKey: '',
    updateBase: 'https://example.org',
  };
  expect(() => identity(env, app)).toThrow();
  expect(() =>
    identity(env, { ...app, updatePublicKey: 'key', updateBase: 'http://example.org' }),
  ).toThrow();
});
it('collects exactly the native packages in sorted checksum order', () => {
  const { input, output, verify } = fixture();
  collect(meta, input, output);
  expect(verify).not.toHaveBeenCalled();
  const lines = readFileSync(join(output, 'SHA256SUMS'), 'utf8').trim().split('\n');
  expect(lines).toHaveLength(6);
  expect(lines.map((line) => line.slice(66))).toEqual([
    'app-setup.exe',
    'app.AppImage',
    'app.deb',
    'app.dmg',
    'app.rpm',
    'demo-app.msi',
  ]);
});
it('requires update signature checks for every platform when enabled', () => {
  const { input, output, verify } = fixture(true);
  expect(verify.mock.calls.map((c) => c[0].length)).toEqual([2, 1, 1]);
  collect({ ...meta, updates: true }, input, output);
  expect(readFileSync(join(output, 'SHA256SUMS'), 'utf8').trim().split('\n')).toHaveLength(11);
});
it.each(['replace', 'missing', 'extra', 'wrong commit', 'missing signature'])(
  'blocks %s before draft creation',
  (kind) => {
    const { input, output } = fixture(true);
    const dir = join(input, 'native-Windows');
    if (kind === 'replace') writeFileSync(join(dir, 'demo-app.msi'), 'changed');
    if (kind === 'missing') unlinkSync(join(dir, 'demo-app.msi'));
    if (kind === 'extra') writeFileSync(join(dir, 'stray.exe'), 'extra');
    if (kind === 'missing signature') unlinkSync(join(dir, 'demo-app.msi.sig'));
    const commit = kind === 'wrong commit' ? 'b'.repeat(40) : meta.commit;
    expect(() => collect({ ...meta, commit, updates: true }, input, output)).toThrow();
  },
);
it('refuses ambiguous bundles and propagates verifier failures', () => {
  const { root } = fixture(true);
  expect(() =>
    stage('Windows', { ...meta, updates: true }, root, join(root, 'stage1'), () => {
      throw Error('untrusted');
    }),
  ).toThrow('untrusted');
  writeFileSync(join(root, 'msi', 'old.msi'), 'stale');
  expect(() => stage('Windows', meta, root, join(root, 'stage2'), vi.fn())).toThrow('exactly one');
});
