import { expect, it } from 'vitest';
import { change, defaults, readPreferences } from '../src/shared/preferences';
import { acceleratorFor, bindingIssue, defaultBindings, isShortcut } from '../src/shared/shortcuts';
it('normalizes physical keys and modifiers consistently on either platform', () => {
  const key = { code: 'KeyP', metaKey: false, ctrlKey: true, shiftKey: true, altKey: false };
  expect(acceleratorFor(key, false)).toBe('CommandOrControl+Shift+P');
  expect(acceleratorFor(key, true)).toBeUndefined();
  const mac = { ...key, ctrlKey: false, metaKey: true };
  expect(acceleratorFor(mac, true)).toBe('CommandOrControl+Shift+P');
  expect(acceleratorFor({ ...mac, metaKey: false, altKey: true, code: 'Digit4' }, true)).toBe(
    'Alt+Shift+4',
  );
  expect(acceleratorFor({ ...key, code: 'Comma', shiftKey: false }, false)).toBe(
    defaultBindings.settings,
  );
  expect(acceleratorFor({ ...key, code: 'Space' }, false)).toBe(defaultBindings.global);
  expect(acceleratorFor({ ...key, ctrlKey: false }, false)).toBeUndefined();
  expect(acceleratorFor({ ...key, code: 'ShiftLeft' }, false)).toBeUndefined();
});

it.each([
  'K',
  'Shift+K',
  'Ctrl+K',
  'CommandOrControl+Shift+Shift+N',
  'Alt+F13',
  'Alt+Tab',
  'Alt+Fn',
  'Alt+K+L',
  'Alt+K\n',
])('refuses unsupported accelerators including %s', (value) => {
  expect(bindingIssue(defaultBindings, 'sidebar', value)).toBe('invalid');
});
it.each(['CommandOrControl+C', 'Alt+F4', 'CommandOrControl+W', 'CommandOrControl+Shift+I'])(
  'reserves %s',
  (value) => {
    expect(bindingIssue(defaultBindings, 'sidebar', value)).toBe('reserved');
  },
);

it('validates complete maps on load and rejects untrusted or conflicting edits', () => {
  expect(isShortcut('__proto__')).toBe(false);
  expect(change(defaults, 'bindings', defaultBindings)).toBeUndefined();
  expect(bindingIssue(defaultBindings, 'sidebar', defaultBindings.newWindow)).toBe('newWindow');
  expect(bindingIssue(defaultBindings, 'sidebar', defaultBindings.global)).toBe('global');
  expect(bindingIssue(defaultBindings, 'sidebar', defaultBindings.sidebar)).toBeUndefined();
  const swapped = {
    ...defaultBindings,
    search: defaultBindings.settings,
    settings: defaultBindings.search,
  };
  expect(readPreferences({ bindings: swapped }).bindings).toEqual(swapped);
  for (const search of [false, 'Alt+F4', 'X', defaultBindings.settings]) {
    expect(readPreferences({ theme: 'light', bindings: { search } })).toEqual({
      ...defaults,
      theme: 'light',
    });
  }
});
