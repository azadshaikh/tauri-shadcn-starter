# Development and release guide

## Architecture

The UI runs from packaged assets or the local Vite server. The window builder rejects external navigation and popups. [Capabilities](../src-tauri/capabilities/desktop.json) allow event subscriptions and title bar actions for local workspace windows. Calls use a narrow command set. Keep action names, routes, URLs and preference values validated in Rust. Never expose general shell, filesystem or unrestricted URL access to the renderer.

The React bridge reads a Rust snapshot and subscribes to invalidations. Each window owns its route, focus and sidebar. Preferences are shared. Rust validates and replaces a JSON file under the app configuration directory. The window-state plugin stores geometry. Secrets require separate OS-backed storage. The file picker returns only a filename. External links are constructed from the configured repository. A deep link may navigate to a known screen and cannot run an action.

The global shortcut is opt-in. Native registration is attempted before replacing the previous binding. A failed save rolls the new registration back. Foreground shortcuts use physical keys. See [settings](settings.md) for the UI conventions.

## Verification

Run `npm run check`, `npm run tauri -- cargo fmt --manifest-path src-tauri/Cargo.toml -- --check` and `npm run tauri -- cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`. On Windows, close the running Vite development server before `npm run test:dev`. It needs port 1420 and checks navigation and reload against the Rust shell. The Windows desktop test creates a dedicated debug app with a separate identifier, launches WebView2 with an ephemeral debug port, and exercises the UI. Only `npm run screenshots` refreshes the documentation images. The preview uses a third identifier ending in `.preview` so its preferences stay separate from the app and smoke test. Close any previous smoke instance first. The Windows debug builder accepts a temporary WebView2 profile only for the smoke identifier. It assigns a loopback debugging port through the browser API and reads the endpoint from that profile. Release builds exclude the automation settings. Never enable debugging in shipped builds.

Before publishing, verify the installed build on each advertised OS. Cover cold start, close and reopen, off-screen recovery, multiple monitors, keyboard navigation, menus, tray, native file dialogs, notifications and activation, clipboard, launch at login, global shortcut conflicts, deep links, uninstall and upgrades. Check each supported Linux display server separately. A successful build alone does not validate these integrations.

## Distribution

CI runs native checks and bundles on Windows, macOS and Ubuntu. The [manual release workflow](releases.md) verifies the tag, signs Windows packages, notarizes the macOS app and checks artifacts before preparing an unpublished draft. Review the exact native and frontend dependency notices before redistribution.

The update UI falls back to manual instructions without a feed. To enable the [Tauri updater](https://v2.tauri.app/plugin/updater/), set the HTTPS updateBase and updatePublicKey in app.config.json. The release job enables bundle.createUpdaterArtifacts for configured products. Keep the matching private key in protected CI secrets. Host signed platform manifests at `<base>/stable/latest.json` and `<base>/beta/latest.json`. Linux in-app updating is restricted to AppImage. The app checks on startup and every four hours when opted in. It downloads a verified update and asks before installation. Validate rejection of invalid signatures, offline failure and upgrade from a previous signed build before enabling a channel.

## Maintaining derived projects

Keep product changes separate from the starter baseline. Once the upstream exists, `npm run upstream -- --fetch --from <full-sha>` fetches the starter branch and lists changes for review. Review each commit and preserve the downstream ID, data migrations, preferences, secrets and signing policy. Record accepted and deferred changes before advancing starterRevision.
