import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Prefer the rustup MSVC toolchain over any unrelated GNU Rust in PATH.
if (process.platform === 'win32') {
  const bin = join(process.env.CARGO_HOME ?? join(homedir(), '.cargo'), 'bin');
  if (existsSync(join(bin, 'rustup.exe'))) process.env.PATH = bin + ';' + process.env.PATH;
}
process.env.CARGO_BUILD_JOBS ??= '4';
// The Tauri CLI expects a boolean even when a CI runner sets CI=1.
if (process.env.CI === '1') process.env.CI = 'true';
if (process.env.CI === '0') process.env.CI = 'false';
const [cmd, ...args] = process.argv.slice(2);
const result =
  cmd === 'cargo'
    ? spawnSync('cargo', args, { stdio: 'inherit' })
    : spawnSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', cmd, ...args], {
        stdio: 'inherit',
      });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
