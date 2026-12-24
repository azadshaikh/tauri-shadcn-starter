import { toast } from '@/components/ui/toast';
import { isScreen, type Screen } from '../shared/preferences';

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Settings } from '../shared/preferences';
import { version as react } from 'react';
export interface DesktopState extends Settings {
  name: string;
  version: string;
  platform: string;
  arch: string;
  tauri: string;
  webview: string;
  rust: string;
  react: string;
  scheme: string;
  packaged: boolean;
  windows: number;
  maximized: boolean;
  dark: boolean;
  shortcutUnavailable: boolean;
  tray: boolean;
  launch: boolean;
  canLaunch: boolean;
  osManagedStartup: boolean;
  canShortcut: boolean;
  deepLinks: boolean;
  notifications: boolean;
  protocol: boolean;
  updates: boolean;
  status: string;
  notes: string;
}
async function read(): Promise<DesktopState> {
  const state = await invoke<DesktopState>('read');
  return {
    ...state,
    react,
    dark:
      state.theme === 'dark' ||
      (state.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches),
  };
}
function subscribe<T>(event: string, cb: (value: T) => void) {
  const off = listen<T>(event, (e) => cb(e.payload));
  return () => {
    void off.then((dispose) => dispose());
  };
}
export const bridge = {
  Read: read,
  Change: (key: string, value: string) => invoke<boolean>('change', { key, value }),
  SetShortcut: (name: string, value: string) => invoke<string>('set_shortcut', { name, value }),
  RecordShortcut: (active: boolean) => invoke<boolean>('record_shortcut', { active }),
  Perform: (action: string) => invoke<string>('perform', { action }),
  ShowMenu: (section: string, left: number, top: number) =>
    invoke<boolean>('show_menu', {
      section,
      left,
      top,
      spanish: document.documentElement.lang === 'es',
    }),
  onChanged(cb: (s: DesktopState) => void) {
    const theme = matchMedia('(prefers-color-scheme: dark)');
    let revision = 0;
    const refresh = () => {
      const id = ++revision;
      void read().then((s) => {
        if (id === revision) cb(s);
      });
    };
    const off = subscribe('changed', refresh);
    theme.addEventListener('change', refresh);
    return () => {
      off();
      theme.removeEventListener('change', refresh);
    };
  },
  onNavigate: (cb: (page: string) => void) => subscribe('navigate', cb),
  onCapturedGlobal: (cb: (binding: string) => void) => subscribe('captured', cb),
};

export function route(): Screen {
  const name = location.hash.slice(1);
  return isScreen(name) ? name : 'overview';
}
export function navigate(name: string) {
  if (isScreen(name)) location.hash = name;
}
export function local(en: string, es: string) {
  return document.documentElement.lang === 'es' ? es : en;
}
function actionUnavailable() {
  toast.add({
    type: 'error',
    title: local('Action unavailable', 'Acción no disponible'),
    description: local(
      'Check your system settings or try again.',
      'Revisa la configuración del sistema o inténtalo de nuevo.',
    ),
  });
}
export async function showMenu(section: string, button: HTMLButtonElement) {
  const { left, bottom } = button.getBoundingClientRect();
  if (!(await bridge?.ShowMenu(section, left, bottom + 4).catch(() => false))) actionUnavailable();
}
export async function perform(action: string) {
  try {
    if (!bridge) throw new Error();
    const result = await bridge.Perform(action);
    if (result === 'unavailable') throw new Error();
    if (result.startsWith('file:'))
      toast.add({ title: local('Selected file', 'Archivo seleccionado'), description: result.slice(5) });
    if (result === 'ok' && ['copy', 'link'].includes(action))
      toast.add({ title: local('Copied to clipboard', 'Copiado al portapapeles'), type: 'success' });
  } catch {
    actionUnavailable();
  }
}
export async function change(key: string, value: string | boolean) {
  try {
    if (!(await bridge?.Change(key, String(value)))) throw new Error();
  } catch {
    toast.add({
      type: 'error',
      title: local('Setting could not be saved', 'No se pudo guardar el ajuste'),
      description: local(
        'Check permissions and shortcut availability.',
        'Comprueba los permisos y los atajos disponibles.',
      ),
    });
  }
}
