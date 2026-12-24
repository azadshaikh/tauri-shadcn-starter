import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import pkg from '../../package.json' with { type: 'json' };
import config from '../../app.config.json' with { type: 'json' };
import native from '../../src-tauri/tauri.conf.json' with { type: 'json' };

export function identity(env, app = config) {
  if (
    env.GITHUB_REF !== 'refs/tags/v' + pkg.version ||
    env.GITHUB_REPOSITORY !== app.repository ||
    !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? '') ||
    native.identifier !== app.id ||
    native.productName !== pkg.productName ||
    native.version !== '../package.json' ||
    pkg.repository.url !== 'https://github.com/' + app.repository + '.git'
  )
    throw Error('Repository, tagged version, commit or product identity mismatch');
  const updates = Boolean(app.features.updates && (app.updateBase || app.updatePublicKey));
  if (updates) {
    const u = new URL(app.updateBase);
    if (
      !app.updatePublicKey?.trim() ||
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.search ||
      u.hash
    )
      throw Error('Updater needs HTTPS and a public key');
  }
  return { repository: app.repository, version: pkg.version, commit: env.GITHUB_SHA, updates };
}

// Each directory may contribute exactly one package per format. Never flatten
// arbitrary workflow downloads or silently replace duplicate filenames.
const targets = {
  Windows: [
    ['msi', '.msi', true],
    ['nsis', '-setup.exe', true],
  ],
  macOS: [
    ['dmg', '.dmg'],
    ['macos', '.app.tar.gz', true],
  ],
  Linux: [
    ['deb', '.deb'],
    ['rpm', '.rpm'],
    ['appimage', '.AppImage', true],
  ],
};
function expected(os, updates) {
  if (!Object.hasOwn(targets, os)) throw Error('Unexpected platform');
  return targets[os]
    .filter(([, ext]) => updates || ext !== '.app.tar.gz')
    .map(([dir, ext, sign]) => ({ dir, ext, signed: updates && sign === true }));
}
function files(root) {
  return readdirSync(root, { withFileTypes: true })
    .map((entry) => {
      if (!entry.isFile()) throw Error('Expected regular files only in ' + root);
      return entry.name;
    })
    .sort();
}
function sha(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}
function validateName(name) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._+ -]*$/.test(name)) throw Error('Unsafe artifact name ' + name);
}
export function stage(os, info, source, destination, verify) {
  const names = [],
    payloads = [];
  mkdirSync(destination);
  for (const { dir, ext, signed } of expected(os, info.updates)) {
    const folder = join(source, dir);
    const matches = readdirSync(folder, { withFileTypes: true }).filter(
      (f) => f.isFile() && f.name.endsWith(ext),
    );
    if (matches.length !== 1) throw Error('Expected exactly one ' + ext);
    const name = matches[0].name;
    validateName(name);
    // GitHub normalizes spaces in asset names. Hash the final release names.
    const asset = name.replace(/ +/g, '-');
    if (signed) payloads.push(join(destination, asset));
    for (const item of signed ? [name, name + '.sig'] : [name]) {
      const src = join(folder, item);
      if (
        !readdirSync(folder, { withFileTypes: true }).some((f) => f.name === item && f.isFile()) ||
        !statSync(src).size
      )
        throw Error('Missing or empty ' + item);
      const finalName = item === name ? asset : asset + '.sig';
      copyFileSync(src, join(destination, finalName));
      names.push(finalName);
    }
  }
  if (payloads.length) verify(payloads);
  const hashes = Object.fromEntries(names.sort().map((n) => [n, sha(join(destination, n))]));
  writeFileSync(join(destination, 'manifest.json'), JSON.stringify({ ...info, os, hashes }, null, 2));
}
export function collect(info, root, destination) {
  const verified = new Map();
  for (const os of Object.keys(targets)) {
    const folder = join(root, 'native-' + os);
    const names = files(folder).filter((n) => n !== 'manifest.json');
    const { hashes, ...meta } = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8'));
    if (
      Object.keys(meta).length !== Object.keys(info).length + 1 ||
      meta.os !== os ||
      Object.entries(info).some(([k, v]) => meta[k] !== v)
    )
      throw Error('Wrong build provenance for ' + os);
    const extensions = expected(os, info.updates).flatMap(({ ext, signed }) =>
      signed ? [ext, ext + '.sig'] : [ext],
    );
    if (
      names.length !== extensions.length ||
      extensions.some((ext) => names.filter((n) => n.endsWith(ext)).length !== 1) ||
      Object.keys(hashes).length !== names.length
    )
      throw Error('Unexpected package set for ' + os);
    for (const name of names) {
      validateName(name);
      if (name.endsWith('.sig') && !names.includes(name.slice(0, -4)))
        throw Error('Unpaired updater signature');
      const path = join(folder, name);
      const digest = sha(path);
      if (!statSync(path).size || digest !== hashes[name] || verified.has(name))
        throw Error('Invalid or duplicate release artifact ' + name);
      verified.set(name, { path, digest });
    }
  }
  mkdirSync(destination);
  const lines = [];
  for (const name of [...verified.keys()].sort()) {
    const { path, digest } = verified.get(name);
    copyFileSync(path, join(destination, name));
    lines.push(digest + '  ' + name);
  }
  writeFileSync(join(destination, 'SHA256SUMS'), lines.join('\n') + '\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const info = identity(process.env);
  const action = process.argv[2];
  if (action === 'verify') {
    if (execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() !== info.commit)
      throw Error('Checkout mismatch');
  } else if (action === 'stage') {
    stage(
      process.env.RUNNER_OS,
      info,
      'src-tauri/target/release/bundle',
      'release-assets',
      (payloads) => {
        execFileSync(
          process.execPath,
          [
            'scripts/native.mjs',
            'cargo',
            'run',
            '--locked',
            '--manifest-path',
            'src-tauri/Cargo.toml',
            '--example',
            'verify_update',
            '--',
            ...payloads.map((p) => resolve(p)),
          ],
          { stdio: 'inherit' },
        );
      },
    );
  } else if (action === 'collect') collect(info, 'artifacts', 'release');
  else throw Error('Expected verify, stage or collect');
}
