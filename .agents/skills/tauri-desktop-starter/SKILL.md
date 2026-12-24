---
name: tauri-desktop-starter
description: Extend a Tauri shadcn desktop application using this starter. Use for new screens, searchable settings, shared preferences, window actions, native integrations, rebranding and regression checks.
---

# Extend a Tauri desktop app

Use the checkout's `AGENTS.md` and inspect current symbols before editing a downstream fork. Trace the existing Windows page for window-local actions or Appearance for shared state. Choose the smallest applicable recipe.

## Add a page or searchable setting

1. Inspect `src/shared/preferences.ts` for `workspaceScreens` and `settingsScreens`. Register the stable route in the appropriate list. Keep old routes working. Check validation, menus and deep-link allowlists for exhaustive switches.
2. Add the translated destination, Lucide icon and both sets of keywords to `src/renderer/navigation.ts`. Wire the screen into the existing shell or settings switch. Search by a control keyword in each language. Avoid a second navigation state store.
3. Use `SettingsGroup` and `SettingsRow` from `components/settings-layout.tsx` and existing `controls.tsx` choices. Keep one source of truth for duplicate controls. Provide a keyboard-accessible label and disabled reason.
4. For persisted state, add a backwards-compatible default, validate old and malformed values, and update the shared snapshot. Match serde field names, defaults and validation in `src-tauri/src/preferences.rs`. Verify a second window receives changes without losing its own route.
5. For shortcuts, inspect `src/shared/shortcuts.ts` and the native menu. Test duplicate rejection, reset, cancellation, Cmd/Ctrl differences and disabled global registration.

## Add a native action

Start from a file picker or notification. Define the smallest request and response, including user cancellation. Guard the capability before rendering the action and again on invocation.

- In `src-tauri/src/main.rs` locate the handler registration and window lifecycle. Implement a narrow command in the relevant module. Check allowed windows and payload bounds before invoking the OS. Keep blocking work off the UI thread.
- Wire the typed call in `src/renderer/bridge.ts`. Check serde casing and the emitted snapshot on success and failure. Review capability scope if a plugin is necessary.
- For a missing command, check registration, build configuration, window label and permission errors. Reproduce in `npm start`. Keep the Windows smoke identifier separate from the everyday app.

## Verify the feature

- Add a focused spec in `tests/` near the closest example. Include one negative case. Run `npx vitest run tests/controls.spec.tsx` for shared controls and `npm run check` before handoff.
- Exercise keyboard-only navigation, Ctrl/Cmd+K search, Escape focus return, both languages, light and dark, narrow layout, two windows and restart. Check that disabled features disappear from menus and search.
- For branding use [the product guide](../../../docs/rebranding.md) and verify the generated metadata. For slow or large builds inspect [disk maintenance](../../../docs/maintenance.md) before changing caches.
- Report what ran on real hardware, what was simulated, and what still needs another host or release credentials. Keep publishing separate.
