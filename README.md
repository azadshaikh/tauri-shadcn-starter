# Tauri Shadcn Starter

[![Desktop checks](https://github.com/azadshaikh/tauri-shadcn-starter/actions/workflows/ci.yml/badge.svg)](https://github.com/azadshaikh/tauri-shadcn-starter/actions/workflows/ci.yml) [![MIT license](https://img.shields.io/badge/license-MIT-orange)](LICENSE)

**Start with a working desktop app. Bring your own brand and build your first feature.**

Open two windows, change the theme in one, and watch both update. Try a native file picker, search for a setting or remap a shortcut. The React interface calls Rust commands through a typed bridge.

Built with **Tauri 2**, **Rust**, **React**, **TypeScript**, **Vite**, **Tailwind CSS** and **shadcn/ui**. The app uses the operating system WebView.

[Run locally](#run-locally) · [Explore the app](#explore-the-app) · [Build a product](#build-a-product) · [Build and test](#build-and-test)

**[Use this template](https://github.com/azadshaikh/tauri-shadcn-starter/generate)** · Same desktop UI in [Electron Forge Shadcn Starter](https://github.com/azadshaikh/electron-forge-shadcn-starter) for Node.js and bundled Chromium.

![Overview on Windows](docs/images/overview.png)

## What you get

| Area | Features |
| --- | --- |
| Desktop shell | Resizable sidebar, multiple windows, native menus, tray, saved geometry and single-instance deep links |
| Search and shortcuts | Translated search, keyboard navigation, conflict detection, reset controls and an optional global shortcut |
| Preferences | Shared theme, language, appearance, shortcuts and update settings |
| Native actions | File picker, clipboard, branded Windows notifications and optional launch at login |
| Product development | Typed React bridge, Rust commands, SVG icon generation, branding tools and release workflows |

## Use as a GitHub template

Choose **Use this template → Create a new repository**, then follow the [product setup checklist](docs/template.md). Assign a unique app ID, protocol and repository before launching your product. To explore the unchanged starter, follow the local steps below.

## Run locally

Install Node 24.15+ or 26+, npm 11, stable Rust via rustup and the [native Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). On Windows use MSVC, the Windows SDK and WebView2. Use a desktop session.

```sh
git clone https://github.com/azadshaikh/tauri-shadcn-starter.git
cd tauri-shadcn-starter
npm ci
npm start
```

The first build compiles Rust dependencies. Later launches reuse Cargo's cache. On Windows the npm wrapper puts the rustup bin directory first for its child process. The starter needs no account or API key.

**Try it in two windows.** Press **Ctrl+N**, then **Ctrl+K** and search for `language`. Change the language or theme and watch both windows update. Use **Ctrl+,** for Settings and **Ctrl+B** for the sidebar. On macOS substitute Command for Ctrl. Try a duplicate assignment in Shortcuts.

## Explore the app

| General settings | Dark appearance |
| --- | --- |
| ![General](docs/images/settings.png) | ![Appearance](docs/images/appearance.png) |
| **Search** | **Shortcut conflict** |
| ![Search](docs/images/search.png) | ![Shortcuts](docs/images/shortcuts.png) |

## Build a product

1. Start from a clean copy and record the reviewed starter commit. Run `npm run setup` to assign a unique product name, ID, repository, scheme and author. See [rebranding](docs/rebranding.md).
2. Configure native features in [app.config.json](app.config.json). Replace [Overview](src/renderer/overview.tsx) and [sample screens](src/renderer/screens.tsx). Keep the shared sidebar, keyboard behavior and [settings layout](docs/settings.md).
3. Extend [Rust commands](src-tauri/src/main.rs) and the [typed bridge](src/renderer/bridge.ts) together. Use the [development guide](docs/development.md) to test changes and prepare a release.

## Build and test

| Command | Purpose |
| --- | --- |
| `npm start` | Development app with Vite on loopback port 1420 |
| `npm run preview` | Run bundled frontend assets in the debug app, using a separate persistent preview profile |
| `npm run screenshots` | Refresh the five README examples from the desktop test on Windows |
| `npm run check` | Branding, types, lint, formatting, frontend and Rust tests |
| `npm run test:dev` | Check live Vite navigation, reload and native commands on Windows |
| `npm run test:desktop` | Windows WebView2 smoke test using a separate app ID |
| `npm run profile:memory` | Same test with a Windows process-tree memory snapshot |
| `npm run package` | Optimized executable without installers |
| `npm run make` | Host-native bundles under `src-tauri/target/release/bundle` |

**Distribution.** Windows uses MSI and NSIS. macOS targets app and DMG. Linux targets DEB, RPM and AppImage. The [signed release workflow](docs/releases.md) prepares a verified GitHub draft after manual approval. Signing and update publication require product-owned credentials. The default configuration has no update service. Repository and release buttons point to the configured GitHub location and require that repository to exist.

## License

This independent community starter is available under the [MIT License](LICENSE). Keep the copyright and license notice when reusing the starter. See [frontend notices](THIRD_PARTY_NOTICES.txt) and review native dependency licenses before redistribution.

## Working in this starter

Read the [agent and contributor guide](AGENTS.md) for architecture, feature workflows and verification. Run `npm run disk` for local build usage or `npm run clean:preview` to inspect eligible caches. See [disk maintenance](docs/maintenance.md) for retention, safeguards and opt-out.
