import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';

export function enabled(env = process.env) {
  return (
    !env.CI &&
    !env.GITHUB_ACTIONS &&
    !env.FORGE_TEST_BUILD &&
    !env.TAURI_SIGNING_PRIVATE_KEY &&
    !env.CSC_LINK &&
    env.DESKTOP_MAINTENANCE !== '0'
  );
}
export function schedule() {
  if (!enabled()) return;
  try {
    const last = statSync('node_modules/.cache/starter-maintenance/history.json', {
      throwIfNoEntry: false,
    });
    if (last && Date.now() - last.mtimeMs < 6 * 3600000) return;
    const child = spawn(process.execPath, [resolve('scripts/maintenance/cli.mjs'), 'auto'], {
      stdio: 'ignore',
      detached: true,
      windowsHide: true,
    });
    child.on('error', () => {}).unref();
  } catch {
    /* Maintenance must never block development. */
  }
}
export const maintenancePlugin = {
  name: 'starter-maintenance',
  configureServer(server) {
    if (!enabled() || !server.httpServer) return;
    const first = setTimeout(schedule, 60000).unref();
    const timer = setInterval(schedule, 3600000).unref();
    server.httpServer.once('close', () => {
      clearTimeout(first);
      clearInterval(timer);
    });
  },
};
