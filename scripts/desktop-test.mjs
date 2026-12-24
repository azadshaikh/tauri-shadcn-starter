import { captureScreens } from './screenshots.mjs';
import pkg from '../package.json' with { type: 'json' };
import native from '../src-tauri/tauri.conf.json' with { type: 'json' };
const dev = process.argv.includes('--dev');
// Raw Cargo builds use the internal crate name. Tauri bundles use the product binary.
const binary = dev ? 'tauri-shadcn-starter' : (native.mainBinaryName ?? 'tauri-shadcn-starter');
// Smoke-test only the dedicated Windows debug build. Never attach to an existing browser.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { readFile } from 'node:fs/promises';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
import config from '../app.config.json' with { type: 'json' };
if (process.platform !== 'win32') throw new Error('These tests use Windows WebView2.');
const profile = mkdtempSync(resolve(tmpdir(), 'starter-webview-'));
const exe = resolve('src-tauri/target/debug/' + binary + '.exe');
const child = spawn(exe, [], {
  windowsHide: true,
  stdio: 'inherit',
  env: {
    ...process.env,
    WEBVIEW2_USER_DATA_FOLDER: profile,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=0 --disable-gpu --no-first-run',
    STARTER_TEST_TRACE: '1',
  },
});

let browser;
try {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null)
      throw Error(
        'Test app exited with code ' +
          child.exitCode +
          '. Check WebView2 and close other test instances.',
      );
    const portFile = resolve(profile, 'EBWebView', 'DevToolsActivePort');
    const [port, endpoint] = (await readFile(portFile, 'utf8').catch(() => '')).trim().split(/\r?\n/);
    if (Number(port) > 0 && endpoint?.startsWith('/devtools/browser/')) {
      browser = await chromium.connectOverCDP('ws://127.0.0.1:' + port + endpoint, { timeout: 10000 });
      console.log('WebView2 ready', browser.version());
      break;
    }
    await sleep(250);
  }
  if (!browser) {
    console.error('Profile entries', readdirSync(profile));
    const diagnostic =
      'Get-Process -Id ' +
      child.pid +
      ' | Select-Object ProcessName,MainWindowTitle,Responding; Get-CimInstance Win32_Process -Filter "Name = \'msedgewebview2.exe\'" | Select-Object ProcessId,ParentProcessId';
    execFileSync('powershell.exe', ['-NoProfile', '-Command', diagnostic], {
      stdio: 'inherit',
      windowsHide: true,
    });
    throw Error(
      'No WebView2 debugging endpoint after 60s for PID ' +
        child.pid +
        '. Verify the runtime and check startup dialogs.',
    );
  }
  const ctx = browser.contexts()[0];
  const page = ctx.pages()[0] ?? (await ctx.waitForEvent('page'));
  page.setDefaultTimeout(6000);
  page.on('pageerror', console.error);
  await sleep(650);
  console.log(page.url(), (await page.locator('body').innerText()).slice(0, 250));
  await page.locator('.hero').waitFor();
  const invoke = (cmd, args = {}) =>
    page.evaluate(([cmd, args]) => window.__TAURI_INTERNALS__.invoke(cmd, args), [cmd, args]);
  const state = await invoke('read');
  if (process.argv.includes('--memory')) {
    const command = `$all=Get-CimInstance Win32_Process; $ids=@(${child.pid}); do { $more=@($all | Where-Object { $_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids } | Select-Object -ExpandProperty ProcessId); $ids+=$more } while ($more.Count); Get-Process -Id $ids -ErrorAction SilentlyContinue | Select-Object Id,ProcessName,WorkingSet64,PrivateMemorySize64 | ConvertTo-Json`;
    console.log(
      execFileSync('powershell.exe', ['-NoProfile', '-Command', command], {
        windowsHide: true,
        encoding: 'utf8',
      }),
    );
  }
  assert.match(state.tauri, /^2\./);
  assert.equal(state.windows, 1);
  assert.equal(await invoke('change', { key: 'language', value: 'xx' }), false);
  assert.equal(await invoke('perform', { action: 'unknown' }), 'unavailable');
  assert.equal(
    await invoke('set_shortcut', { name: 'search', value: 'CommandOrControl+N' }),
    'newWindow',
  );
  assert.equal(await invoke('set_shortcut', { name: 'search', value: 'Alt+F4' }), 'reserved');
  await invoke('change', { key: 'theme', value: 'light' });
  await invoke('change', { key: 'language', value: 'en' });
  await invoke('set_shortcut', { name: 'all', value: '' });
  await page.waitForFunction(
    () => document.documentElement.lang === 'en' && !document.documentElement.classList.contains('dark'),
  );
  assert.equal(state.name, pkg.productName);
  assert.equal(state.version, pkg.version);
  assert.equal(await page.title(), pkg.productName);
  assert.equal(await page.locator('.titlebar').evaluate((bar) => bar.offsetHeight), 36);
  assert.deepEqual(
    await page.evaluate(() =>
      ['--primary', '--secondary'].map((key) =>
        getComputedStyle(document.documentElement).getPropertyValue(key).trim(),
      ),
    ),
    [config.primaryColor, config.secondaryColor],
  );
  if (dev) {
    assert.equal(new URL(page.url()).origin, new URL(native.build.devUrl).origin);
    await page.locator('a[href="#windows"]').click();
    await page.getByText('Open windows · 1', { exact: true }).waitFor();
    await page.reload();
    await page.getByText('Open windows · 1', { exact: true }).waitFor();
    assert.equal((await invoke('read')).packaged, false);
    await page.locator('a[href="#overview"]').click();
    await page.locator('.hero').waitFor();
  }
  if (process.argv.includes('--screenshots')) await captureScreens(page);
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox').first().fill('language');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/#settings');
  await page.getByText('Language', { exact: true }).first().waitFor();
  const popup = ctx.waitForEvent('page', { timeout: 10000 });
  await page.keyboard.press('Control+n');
  const other = await popup;
  await other.locator('.hero').waitFor({ timeout: 10000 });
  assert.equal((await invoke('read')).windows, 2);
  await invoke('change', { key: 'theme', value: 'dark' });
  await other.waitForFunction(() => document.documentElement.classList.contains('dark'));
  await page.locator('a[href="#appearance"]').click();
  await page.locator('.sample').waitFor();
  await page.locator('a[href="#updates"]').first().click();
  await page.getByText('Current version', { exact: true }).waitFor();
  await page.locator('a[href="#native"]').click();
  await page.getByText('Deep link', { exact: true }).waitFor();
  const badge = page.locator('#primary-sidebar a[href="#windows"] [data-slot="badge"]');
  const badgeFill = () => badge.evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.equal(await badge.getAttribute('data-variant'), 'default');
  const inactiveFill = await badgeFill();
  await page.locator('a[href="#windows"]').click();
  await page.getByText('Open windows · 2', { exact: true }).waitFor();
  assert.equal(await badgeFill(), inactiveFill);
  assert.equal(await badge.textContent(), '2');
  await invoke('change', { key: 'language', value: 'es' });
  await other.waitForFunction(() => document.documentElement.lang === 'es');
  await invoke('change', { key: 'language', value: 'en' });
  await other
    .evaluate(() => window.__TAURI_INTERNALS__.invoke('perform', { action: 'close' }))
    .catch(() => {});
  await sleep(500);
  assert.equal((await invoke('read')).windows, 1);
  await page.getByText('Open windows · 1', { exact: true }).waitFor();
  if (state.tray) {
    assert.equal(await invoke('change', { key: 'background', value: 'true' }), true);
    assert.equal(await invoke('perform', { action: 'close' }), 'ok');
    await sleep(200);
    assert.equal((await invoke('read')).background, true);
    await invoke('change', { key: 'background', value: 'false' });
  }
  const second = spawn(exe, [config.scheme + '://shortcuts'], { windowsHide: true });
  await new Promise((r) => second.once('exit', r));
  await page.waitForURL('**/#shortcuts');
  assert.equal(await badgeFill(), inactiveFill);
  assert.equal(await badge.textContent(), '1');
  await page.locator('#shortcut-search').waitFor();
  const offsets = await page.locator('.shortcut-control button[aria-pressed]').evaluateAll((buttons) =>
    buttons.map((button) => {
      const key = button.querySelector('[data-slot="kbd"]');
      const css = getComputedStyle(button);
      return (
        key.getBoundingClientRect().left -
        button.getBoundingClientRect().left -
        parseFloat(css.paddingLeft) -
        parseFloat(css.borderLeftWidth)
      );
    }),
  );
  assert.equal(offsets.length, 6);
  assert.ok(
    offsets.every((offset) => Math.abs(offset) < 1),
    'Shortcut keys should start at the button padding',
  );
  await page.locator('#shortcut-search').click();
  await page.keyboard.press('Control+n');
  await page.getByText(/Already used by/).waitFor();
  await page.locator('#shortcut-search').click();
  await page.keyboard.press('Control+p');
  await page.waitForFunction(() =>
    document.querySelector('#shortcut-search')?.getAttribute('aria-label')?.includes('Ctrl+P'),
  );
  await invoke('set_shortcut', { name: 'all', value: '' });
  await page.keyboard.press('Control+b');
  await page.getByRole('button', { name: 'Show sidebar' }).waitFor();
  await page.keyboard.press('Control+b');
  await invoke('change', { key: 'language', value: 'system' });
  await invoke('change', { key: 'theme', value: 'system' });
  await invoke('perform', { action: 'quit' }).catch(() => {});
  console.log('Desktop smoke passed');
} finally {
  await browser?.close();
  if (child.exitCode === null) {
    await sleep(800);
    if (child.exitCode === null) child.kill();
  }
  rmSync(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 });
}
