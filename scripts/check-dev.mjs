import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'vite';
import smoke from '../src-tauri/test.conf.json' with { type: 'json' };
import native from '../src-tauri/tauri.conf.json' with { type: 'json' };
if (process.platform !== 'win32') throw Error('The WebView2 development check requires Windows.');
if (smoke.identifier !== native.identifier + '.smoke')
  throw Error('Check smoke identifier before launching.');
// Compile the dev protocol with the smoke identity. Only run our own loopback server.
const build = spawnSync(
  process.execPath,
  ['scripts/native.mjs', 'cargo', 'build', '--locked', '--manifest-path', 'src-tauri/Cargo.toml'],
  { stdio: 'inherit', env: { ...process.env, TAURI_CONFIG: JSON.stringify(smoke) } },
);
if (build.status !== 0) throw build.error ?? Error('Development build failed');
const server = await createServer({ server: { strictPort: true } });
try {
  await server.listen();
  const child = spawn(process.execPath, ['scripts/desktop-test.mjs', '--dev'], {
    stdio: 'inherit',
    windowsHide: true,
  });
  const [code] = await once(child, 'exit');
  process.exitCode = code ?? 1;
} finally {
  await server.close();
}
