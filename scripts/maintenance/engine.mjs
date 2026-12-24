import {
  lstatSync,
  realpathSync,
  readdirSync,
  readFileSync,
  rmSync,
  mkdirSync,
  renameSync,
  writeFileSync,
  unlinkSync,
} from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { enabled } from './schedule.mjs';

export const day = 86400000;
export const state = 'node_modules/.cache/starter-maintenance';
export function local(root, path) {
  const abs = resolve(root, path);
  const rel = relative(root, abs);
  if (!rel || rel.startsWith('..') || resolve(root, rel) !== abs || !abs.startsWith(root + sep))
    return false;
  try {
    return !relative(abs, realpathSync.native(abs)) && !lstatSync(abs).isSymbolicLink();
  } catch {
    return false;
  }
}
export function dirs(root, path) {
  if (!local(root, path)) return [];
  return readdirSync(join(root, path), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);
}
// Return null if the tree contains links, unexpected files or special nodes.
export function inspect(path, accept = () => true) {
  const info = lstatSync(path);
  if (info.isFile()) return accept(path) ? { bytes: info.size, mtime: info.mtimeMs } : null;
  if (!info.isDirectory()) return null;
  let bytes = 0,
    mtime = info.mtimeMs;
  for (const name of readdirSync(path)) {
    const child = inspect(join(path, name), accept);
    if (!child) return null;
    bytes += child.bytes;
    mtime = Math.max(mtime, child.mtime);
  }
  return { bytes, mtime };
}
function size(path) {
  try {
    const info = lstatSync(path);
    if (info.isFile()) return info.size;
    if (info.isDirectory()) return readdirSync(path).reduce((sum, n) => sum + size(join(path, n)), 0);
  } catch {
    /* A build may have moved the file. */
  }
  return 0;
}
export function usage(root, areas) {
  return Object.fromEntries(areas.map((path) => [path, local(root, path) ? size(join(root, path)) : 0]));
}
export function pressure(bytes, policy) {
  const { warnGiB, highGiB } = policy;
  if (!(Number.isFinite(warnGiB) && Number.isFinite(highGiB) && warnGiB > 0 && highGiB > warnGiB))
    throw Error('Invalid disk limits');
  return bytes >= highGiB * 2 ** 30 ? 'high' : bytes >= warnGiB * 2 ** 30 ? 'warning' : 'normal';
}
export function vite(ctx) {
  const base = 'node_modules/.vite';
  for (const name of dirs(ctx.root, base)) {
    if (!/^deps_temp_[a-f0-9]{8,32}$/.test(name)) continue;
    const path = join(base, name);
    try {
      if (!local(ctx.root, path)) continue;
      const info = inspect(join(ctx.root, path), (file) => /\.(js|mjs|cjs|map|json)$/.test(file));
      if (!info || ctx.now - info.mtime < (ctx.deep || ctx.level === 'high' ? 1 : 7) * day) continue;
      ctx.remove(path, info.bytes, () => rmSync(join(ctx.root, path), { recursive: true }));
    } catch {
      ctx.skipped++;
    }
  }
}
export function dead(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (e) {
    return e.code === 'ESRCH';
  }
}
export function withLock(root, run) {
  for (const path of ['node_modules', 'node_modules/.cache', state]) {
    if (!local(root, path)) mkdirSync(join(root, path));
    if (!local(root, path)) return;
  }
  const dir = join(root, state),
    lock = join(dir, 'worker.pid'),
    file = join(dir, 'history.json');
  try {
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
  } catch (e) {
    if (e.code !== 'EEXIST' || !local(root, lock) || !dead(Number(readFileSync(lock, 'utf8')))) return;
    unlinkSync(lock);
    writeFileSync(lock, String(process.pid), { flag: 'wx' });
  }
  try {
    let history = [];
    if (local(root, file)) history = JSON.parse(readFileSync(file, 'utf8'));
    const result = run(history.at(-1));
    if (!result) return;
    const tmp = file + '.' + process.pid;
    writeFileSync(
      tmp,
      JSON.stringify([...history.slice(-19), { ...result, entries: undefined, previous: undefined }]),
      { flag: 'wx' },
    );
    renameSync(tmp, file);
    return result;
  } finally {
    unlinkSync(lock);
  }
}
export function execute(root, mode, policy, platform, previewMode = 'clean') {
  if (mode === 'auto' && !enabled()) return;
  const actionMode = mode === 'preview' ? previewMode : mode;
  const preview = mode === 'preview' || mode === 'disk';
  function run(last) {
    const now = Date.now();
    if (mode === 'auto' && last && now - last.now < day / 4) return;
    const areas = usage(root, platform.areas);
    const level = pressure(
      Object.values(areas).reduce((a, b) => a + b, 0),
      policy,
    );
    const entries = [];
    const ctx = {
      root,
      level,
      now,
      deep: actionMode === 'deep' || actionMode === 'all',
      all: actionMode === 'all',
      preview,
      skipped: 0,
      remove(path, bytes, action) {
        if (!local(root, path)) return;
        if (!preview) action();
        entries.push({ path, bytes });
      },
    };
    if (mode !== 'disk') {
      vite(ctx);
      platform.prune(ctx);
    }
    const result = {
      now,
      mode,
      level,
      areas,
      skipped: ctx.skipped,
      bytes: entries.reduce((s, e) => s + e.bytes, 0),
      count: entries.length,
    };
    if (mode !== 'auto') return { ...result, entries, previous: last };
    return result;
  }
  if (preview) {
    const file = join(root, state, 'history.json');
    return run(local(root, file) ? JSON.parse(readFileSync(file, 'utf8')).at(-1) : undefined);
  }
  return withLock(root, run);
}
