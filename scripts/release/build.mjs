import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { identity } from './artifacts.mjs';
import config from '../../app.config.json' with { type: 'json' };

const env = process.env;
const info = identity(env);
const bundle = { createUpdaterArtifacts: info.updates };
const plugins = {};
if (info.updates) {
  if (!env.TAURI_SIGNING_PRIVATE_KEY?.trim()) throw Error('Updater signing key missing');
  plugins.updater = { pubkey: config.updatePublicKey };
} else {
  delete env.TAURI_SIGNING_PRIVATE_KEY;
  delete env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD;
}
if (process.platform === 'win32') {
  if (!/^[A-F0-9]{40}$/i.test(env.WINDOWS_CERTIFICATE_THUMBPRINT ?? ''))
    throw Error('Missing Windows signing certificate');
  bundle.windows = {
    certificateThumbprint: env.WINDOWS_CERTIFICATE_THUMBPRINT,
    digestAlgorithm: 'sha256',
    timestampUrl: 'http://timestamp.digicert.com',
    tsp: true,
  };
} else if (process.platform === 'darwin') {
  for (const name of ['APPLE_SIGNING_IDENTITY', 'APPLE_ID', 'APPLE_PASSWORD', 'APPLE_TEAM_ID']) {
    if (!env[name]?.trim()) throw Error('Missing ' + name);
  }
  bundle.macOS = { signingIdentity: env.APPLE_SIGNING_IDENTITY };
} else if (process.platform !== 'linux') throw Error('Unsupported platform');
const path = join(env.RUNNER_TEMP, 'release-config.json');
writeFileSync(path, JSON.stringify({ bundle, plugins }), { flag: 'wx' });
execFileSync(process.execPath, ['scripts/native.mjs', 'build', '--config', path, '--', '--locked'], {
  stdio: 'inherit',
});
