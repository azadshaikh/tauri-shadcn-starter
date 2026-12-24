import native from '../src-tauri/tauri.conf.json' with { type: 'json' };
const binary = native.mainBinaryName ?? 'tauri-shadcn-starter';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
const exe = resolve('src-tauri/target/debug/' + binary + (process.platform === 'win32' ? '.exe' : ''));
const result = spawnSync(exe, [], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
