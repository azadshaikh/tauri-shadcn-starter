// Run only on an explicit documentation refresh in the isolated desktop test.
export async function captureScreens(page) {
  const ctrl = process.platform === 'darwin' ? 'Meta' : 'Control';
  const shot = async (name) => {
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: 'docs/images/' + name + '.png',
      scale: 'css',
      animations: 'disabled',
      caret: 'hide',
    });
  };
  await page.locator('.hero').waitFor();
  await shot('overview');
  await page.keyboard.press(ctrl + '+k');
  await page.getByRole('combobox').first().fill('language');
  await page.getByRole('dialog').waitFor();
  await shot('search');
  await page.keyboard.press('Enter');
  await page.getByText('Language', { exact: true }).first().waitFor();
  await shot('settings');
  await page.locator('a[href="#appearance"]').click();
  await page.getByText('Dark', { exact: true }).click();
  await page.locator('html.dark .sample').waitFor();
  await shot('appearance');
  await page.getByText('Light', { exact: true }).click();
  await page.locator('html:not(.dark)').waitFor();
  await page.locator('a[href="#shortcuts"]').click();
  await page.locator('#shortcut-search').click();
  await page.keyboard.press(ctrl + '+n');
  await page.getByText(/Already used by/).waitFor();
  await shot('shortcuts');
  await page.keyboard.press('Escape');
  await page.locator('a[href="#overview"]').click();
  await page.locator('.hero').waitFor();
}
