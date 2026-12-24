import { join } from 'node:path';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { day, dirs, inspect, local } from './engine.mjs';

export const areas = ['src-tauri/target', 'dist', 'node_modules/.vite'];
export function prune(ctx) {
  if (process.env.CARGO_TARGET_DIR || process.env.CARGO_BUILD_BUILD_DIR) return;
  const { root, now } = ctx;
  let temp, helper;
  try {
    for (const profile of ['debug', 'release']) {
      const base = join('src-tauri/target', profile, 'incremental');
      for (const crate of dirs(root, base)) {
        if (!/^[a-zA-Z0-9_]+-[a-z0-9]{13}$/.test(crate)) continue;
        const group = join(base, crate);
        const sessions = dirs(root, group);
        if (sessions.some((s) => s.endsWith('-working'))) continue;
        const complete = sessions
          .filter((s) => /^s-[a-z0-9]{10}-[a-z0-9]{7}-[a-z0-9]{25}$/.test(s))
          .sort()
          .reverse();
        for (const [index, name] of complete.entries()) {
          const age =
            index === 0
              ? ctx.all
                ? 0
                : ctx.deep
                  ? 1
                  : ctx.level === 'high'
                    ? 30
                    : Infinity
              : ctx.deep || ctx.level === 'high'
                ? 1
                : 7;
          if (!Number.isFinite(age)) continue;
          const path = join(group, name);
          try {
            if (
              !local(root, path) ||
              !local(root, join(path, 'dep-graph.bin')) ||
              !local(root, join(group, name.slice(0, 20) + '.lock'))
            )
              continue;
            const info = inspect(join(root, path), (f) =>
              /(?:[\\/](?:dep-graph|query-cache|work-products)\.bin|[a-z0-9-]+\.(?:o|bc))$/.test(f),
            );
            if (!info || now - info.mtime < age * day) continue;
            ctx.remove(path, info.bytes, () => {
              if (!temp) {
                temp = mkdtempSync(join(tmpdir(), 'starter-rust-'));
                const bin = join(temp, process.platform === 'win32' ? 'guard.exe' : 'guard');
                const rustup = join(
                  process.env.CARGO_HOME ?? join(homedir(), '.cargo'),
                  'bin',
                  'rustc.exe',
                );
                const rustc = process.platform === 'win32' && existsSync(rustup) ? rustup : 'rustc';
                const src = fileURLToPath(new URL('./guard.rs', import.meta.url));
                if (
                  spawnSync(rustc, [src, '-o', bin], { windowsHide: true, timeout: 30000 }).status === 0
                )
                  helper = bin;
              }
              if (
                !helper ||
                spawnSync(helper, [path], { cwd: root, windowsHide: true, timeout: 10000 }).status !== 0
              )
                throw Error('Rust cache busy or unsupported');
            });
          } catch {
            ctx.skipped++;
          }
        }
      }
    }
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true });
  }
}
