# Working in the Tauri starter

Read the [feature workflow](.agents/skills/tauri-desktop-starter/SKILL.md) when adding a screen, preference or desktop action. Use [development](docs/development.md) for host setup. Keep this template product-neutral. In a downstream product, put domain features in their own modules so the desktop shell can still receive upstream fixes.


## Before editing

- Confirm the repository root and review `git status --short`. Preserve unrelated work. Use npm from the root with the committed lockfile and preserve the Cargo lockfile. Use `npm ci` on a fresh checkout. Avoid reinstalling dependencies in a running workspace.
- Trace a similar feature from the renderer through the bridge and back. Identify what belongs to one window, what must sync across windows and what must survive a restart. Plan the failure and cancellation paths before adding permissions.
- Check `app.config.json` for product identity, colors and switches for tray, notifications, global shortcut, deep links, launch at login and updates. Hide disabled actions everywhere, including search and native menus. Enforce the same decision in the native layer.
- Use `npm start` for real desktop development. A browser preview alone cannot verify window behavior, system integration or updates.

## Follow the existing design

| Change | Starting point |
| --- | --- |
| Shell, title bar, window navigation | `src/renderer/entry.tsx`, `components/navigation.tsx`, `navigation.ts` |
| Overview, Windows, Native features | `src/renderer/overview.tsx`, `screens.tsx` |
| Settings, search and shortcuts | [Settings conventions](docs/settings.md), `settings.tsx`, `settings-pages.tsx`, `src/shared/shortcuts.ts` |
| State, defaults and persistence | `src/shared/preferences.ts`, `src/renderer/bridge.ts`, `src-tauri/src/preferences.rs` |
| Native lifecycle and commands | `src-tauri/src/main.rs`, `menus.rs`, `notifications.rs`, `updates.rs` |

Use React, strict TypeScript, existing shadcn/ui primitives, Lucide icons and semantic tokens in `styles.css`. Match nearby spacing, grouping, focus rings and typography. Keep window counts filled with the primary color on active and inactive pages. Align shortcut groups to the start. Preserve draggable regions and exclude interactive title-bar controls from dragging.

Keep every label, keyword, error and accessible name usable in English and Spanish. Reuse the translated navigation registry. Support keyboard operation, visible focus, Esc dismissal, dark and system themes, small windows and the resizable sidebar. Keep page selection independent per window while shared settings update immediately.

## Protect native boundaries

Keep privilege in Rust. Pair a typed `bridge.ts` call with a narrow registered command and matching serde types. Validate the caller, input and target in Rust. Review `src-tauri/capabilities/desktop.json` before granting any plugin access. Preserve local navigation, CSP and window restrictions. Use `scripts/native.mjs` via npm for the intended Windows toolchain. Keep generated schemas and `src-tauri/target` out of commits.

Avoid arbitrary shell commands, unrestricted paths and generic URL openers. Treat deep links and stored preferences as untrusted. Never include secrets in renderer state, logs, screenshots or tests. Require an explicit user action for notifications, registrations and login changes. Test these with stubs or isolated profiles.

## Branding and delivery

Follow [rebranding](docs/rebranding.md). Reserve `npm run setup` for a new product. Preview changes to an existing product with `npm run rebrand -- --name "North Studio" --dry-run`. Preserve installed profile, app ID, protocol and update identity. Check `npm run branding:check`. Regenerate icons with `npm run icons` and keep `assets/generated` untracked.

1. Add a regression test for changed behavior. Run focused Vitest tests first, then `npm run check` including locked Rust tests.
2. Run `npm run test:desktop` on Windows for WebView2 smoke coverage. Use `npm run screenshots` only for intentional documentation updates. Use `npm run profile:memory` for lifecycle or memory work. Keep tests separate from real user profiles.
3. Review diffs and generated files. Summarize changed behavior, commands run, platforms tested, skipped checks and any user-visible tradeoffs. A passing local build covers only that host.
4. Read [releases](docs/releases.md) before packaging. `npm run package` and `npm run make` serve different stages. Keep signing, tagging, publishing, pushing and feed changes separate from testing. Wait for explicit release approval.

## Workspace care

Read [disk maintenance](docs/maintenance.md). Begin with `npm run disk` and `npm run clean:preview`. Use the built-in cleanup command for routine pruning. Never blanket-delete ignored files, dependency stores, application profiles, release assets or build trees. Preserve busy locks and links. Ask before expanding deletion scope. Keep maintenance out of the shipped app and hot reload path.
