import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setPriority, constants } from 'node:os';
import { execute } from './engine.mjs';
import * as platform from './platform.mjs';
import policy from '../../maintenance.json' with { type: 'json' };
const mode = process.argv[2];
try {
  const root = realpathSync.native(fileURLToPath(new URL('../../', import.meta.url)));
  if (root !== realpathSync.native('.')) throw Error('Run from the starter root');
  if (!['disk', 'preview', 'auto', 'clean', 'deep', 'all'].includes(mode)) throw Error('Unknown mode');
  if (mode === 'all' && !process.argv.includes('--yes'))
    throw Error('Confirm with npm run clean:all -- --yes');
  if (mode === 'auto') setPriority(constants.priority.PRIORITY_LOW);
  const result = execute(
    root,
    mode,
    policy,
    platform,
    process.argv.includes('--all') ? 'all' : process.argv.includes('--deep') ? 'deep' : 'clean',
  );
  if (mode !== 'auto' && !result) throw Error('Maintenance busy or storage unavailable');

  if (mode !== 'auto') {
    if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
    else {
      const mb = (n) => (n / 2 ** 20).toFixed(1) + ' MiB';
      const total = Object.values(result.areas).reduce((sum, n) => sum + n, 0);
      console.log('Build and cache usage before cleanup  ' + mb(total) + '  (' + result.level + ')');
      for (const [path, bytes] of Object.entries(result.areas))
        console.log(mb(bytes).padStart(14) + '  ' + path);
      if (result.previous)
        console.log(
          'Last run  ' +
            new Date(result.previous.now).toISOString() +
            '  ' +
            result.previous.mode +
            '  removed ' +
            mb(result.previous.bytes) +
            '  skipped ' +
            result.previous.skipped,
        );
      if (mode !== 'disk') {
        for (const entry of result.entries)
          console.log(mb(entry.bytes).padStart(14) + '  ' + entry.path);
        console.log(
          (mode === 'preview' ? 'Eligible' : 'Removed') +
            '  ' +
            result.count +
            ' entries  ' +
            mb(result.bytes) +
            '  skipped ' +
            result.skipped,
        );
      }
      if (result.level !== 'normal')
        console.warn(
          'Above configured disk budget. Review large outputs manually. Protected files stay in place.',
        );
    }
  }
} catch (e) {
  if (mode !== 'auto') throw e;
}
