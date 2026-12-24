import {
  Component,
  lazy,
  startTransition,
  StrictMode,
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import { Minus, Square, Copy, X } from 'lucide-react';
import { useDefaultLayout } from 'react-resizable-panels';
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable';
import { PrimarySidebar, TitlebarNavigation } from '@/components/navigation';
import { pageLabel } from '@/navigation';
import { acceleratorFor, shortcutNames } from '../shared/shortcuts';
import { displayLanguage, isSettingsScreen, type Screen } from '../shared/preferences';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Overview } from '@/overview';
import SearchPalette from '@/components/search-palette';
import { bridge, local as t, navigate, perform, route, type DesktopState } from '@/bridge';
import { primaryColor, secondaryColor } from '../../app.config.json';
import mark from '../../assets/mark.svg';
import './styles.css';

const ScreenBody = lazy(() => import('@/screens'));
const SettingsView = lazy(() => import('@/settings'));

// Use the same WCAG contrast choice on WebViews without contrast-color().
function foreground(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return r * 0.2126 + g * 0.7152 + b * 0.0722 > 0.17913 ? '#000' : '#fff';
}
document.documentElement.style.setProperty('--primary-foreground', foreground(primaryColor));
document.documentElement.style.setProperty('--secondary-foreground', foreground(secondaryColor));
document.documentElement.style.setProperty('--primary', primaryColor);
document.documentElement.style.setProperty('--secondary', secondaryColor);

class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Recovery /> : this.props.children;
  }
}
function Recovery() {
  return (
    <main className="recovery">
      <h1>Unable to load this window</h1>
      <p>Start the desktop app to connect to its local services.</p>
      <Button onClick={() => location.reload()}>Reload window</Button>
    </main>
  );
}
function App() {
  const [state, setState] = useState<DesktopState>();
  const [failed, fail] = useState(false);
  const [page, setPage] = useState(route);
  useEffect(() => {
    if (!bridge?.Read) return fail(true);
    let active = true;
    function sync(s: DesktopState) {
      if (!active) return;
      document.documentElement.lang = displayLanguage(s.language, navigator.language);
      document.documentElement.classList.toggle('dark', s.dark);
      document.title = s.name;
      setState(s);
    }
    const changed = bridge.onChanged(sync);
    void bridge
      .Read()
      .then(sync)
      .catch(() => {
        if (active) fail(true);
      });
    function hash() {
      startTransition(() => setPage(route()));
      document.querySelector('main')?.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', hash);
    return () => {
      active = false;
      changed();
      window.removeEventListener('hashchange', hash);
    };
  }, []);
  if (failed) return <Recovery />;
  if (!state)
    return (
      <div className="boot">
        <img src={mark} width="42" alt="Loading" />
      </div>
    );
  return <Workspace s={state} page={page} />;
}

function Workspace({ s, page }: { s: DesktopState; page: Screen }) {
  // Keep Search ready for keystrokes sent immediately after its shortcut.
  const [searchOrigin, setSearchOrigin] = useState<HTMLElement | null>(null);
  const toggleSearch = useCallback(() => {
    const origin = document.activeElement;
    setSearchOrigin((previous) =>
      previous ? null : origin instanceof HTMLElement ? origin : document.body,
    );
  }, []);
  useEffect(() => {
    if (searchOrigin) return () => searchOrigin.focus({ preventScroll: true });
  }, [searchOrigin]);
  const [visible, setVisible] = useState(true);
  const openPage = useCallback((name: string) => {
    setSearchOrigin(null);
    navigate(name);
  }, []);
  useEffect(
    () =>
      bridge?.onNavigate((name) => {
        if (name === 'search') {
          const origin = document.activeElement;
          setSearchOrigin(
            (previous) => previous ?? (origin instanceof HTMLElement ? origin : document.body),
          );
        } else openPage(name);
      }),
    [openPage],
  );
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: 'workspace',
    onlySaveAfterUserInteractions: true,
  });
  const isMac = s.platform === 'darwin';
  const settings = isSettingsScreen(page);
  const label = pageLabel(page);
  function toggleSidebar() {
    setVisible((current) => !current);
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.getModifierState('AltGraph')) return;
      const binding = acceleratorFor(event, isMac);
      if (!binding) return;
      const action = shortcutNames.find((name) => s.bindings[name] === binding);
      if (!action || action === 'global') return;
      event.preventDefault();
      if (event.repeat) return;
      if (action === 'search') toggleSearch();
      else {
        setSearchOrigin(null);
        if (action === 'sidebar') toggleSidebar();
        else if (action === 'newWindow') void perform('new');
        else openPage(action);
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [isMac, openPage, s.bindings, toggleSearch]);
  return (
    <TooltipProvider delay={500}>
      <Toaster>
        <div className={cn('shell', isMac && 'mac')}>
          <header className="titlebar" data-tauri-drag-region>
            <img
              data-tauri-drag-region
              src={mark}
              width="22"
              height="22"
              alt={s.name}
              draggable={false}
            />
            <TitlebarNavigation visible={visible} toggle={toggleSidebar} s={s} />
            <span className="title" data-tauri-drag-region>
              {label}
            </span>
            {!isMac && (
              <div className="caption">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('Minimize', 'Minimizar')}
                  onClick={() => perform('minimize')}
                >
                  <Minus />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={s.maximized ? t('Restore', 'Restaurar') : t('Maximize', 'Maximizar')}
                  onClick={() => perform('maximize')}
                >
                  {s.maximized ? <Copy /> : <Square />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('Close', 'Cerrar')}
                  onClick={() => perform('close')}
                >
                  <X />
                </Button>
              </div>
            )}
          </header>
          <ResizablePanelGroup
            id="workspace"
            orientation="horizontal"
            defaultLayout={defaultLayout}
            onLayoutChanged={onLayoutChanged}
          >
            <ResizablePanel
              id="navigation"
              minSize={visible ? 200 : 0}
              maxSize={visible ? 360 : 0}
              defaultSize="22%"
            >
              {visible && <PrimarySidebar s={s} page={page} openSettings={() => openPage('settings')} />}
            </ResizablePanel>
            <ResizableHandle
              withHandle={visible}
              disabled={!visible}
              aria-label={t('Resize sidebar', 'Cambiar ancho de la barra lateral')}
            />
            <ResizablePanel id="content" minSize="60%">
              <main className={settings ? 'settings-main' : 'workspace-main'}>
                <Suspense fallback={null}>
                  {settings ? (
                    <SettingsView s={s} page={page} />
                  ) : (
                    <div className="page">
                      {page === 'overview' ? <Overview s={s} /> : <ScreenBody page={page} s={s} />}
                    </div>
                  )}
                </Suspense>
              </main>
            </ResizablePanel>
          </ResizablePanelGroup>
          {searchOrigin && (
            <SearchPalette
              openPage={openPage}
              s={s}
              close={() => setSearchOrigin(null)}
              visible={visible}
              toggleSidebar={toggleSidebar}
            />
          )}
        </div>
      </Toaster>
    </TooltipProvider>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boundary>
      <App />
    </Boundary>
  </StrictMode>,
);
