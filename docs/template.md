# Start a product from this template

## Create the repository

1. Record the full commit SHA of the starter revision you reviewed. On GitHub, select **Use this template → Create a new repository**, choose the owner and visibility and copy the default branch. The new repository starts with its own history. For an unpublished starter, use a separate clean source copy.
2. Clone **your new repository** and open its root. Confirm the destination with `git remote -v`. Install the [development prerequisites](../README.md#run-locally).
3. Run `npm ci`. This restores locked dependencies and generates the platform icons. Keep the Cargo lockfile as well. Do not copy another checkout’s dependency directories, build outputs or local profiles.

## Assign an identity before first launch

Replace the example values below. The repository must match the owner and name on GitHub. A unique reverse-DNS ID and protocol keep the new app separate from the starter and other products.

```sh
npm run setup -- --name "North Studio" --id dev.example.northstudio --repo example/north-studio --author "Example" --dry-run
```

Review the proposed files. Add `--source` followed by the original starter's 40-character SHA if available. Omit `--dry-run` to apply. Check `git diff` before continuing. The product starts at `0.1.0` and has no configured update feed. Use [rebrand](rebranding.md) for later changes. A derived protocol follows a rename unless you supply a fixed `--scheme`.

## Verify the result

```sh
npm run check
npm start
```

- Confirm the name, app icon and repository link. Open a second window. Change the theme and language in one window and check both. Search for a setting, cancel shortcut recording and resize the sidebar. Quit through the app menu.
- Run `npm run test:desktop` on Windows with WebView2. Run `npm run make` on each target OS before distributing installers. Preview and smoke tests use separate identifiers. Preview settings persist between preview launches.
- Review [feature switches](../app.config.json), [settings conventions](settings.md) and [the contributor guide](../AGENTS.md). Replace the demo routes, tests and sample copy together. Keep the starter copyright notice and review third-party licenses.
- Update the README, badges, links, support information and images for your repository. While the sample screens are present, `npm run screenshots` on Windows refreshes the five examples in `docs/images`. Ordinary tests leave these images alone.
- Check the destination and review changes before the first push. Run **Desktop checks** on the target hosts. Keep signing secrets and update feeds disabled until the [release checklist](releases.md) is complete. The starter's rebrand CI scenario exercises the original demo and should be adapted when replacing it.

## Maintaining the template

Keep the original upstream URL in `scripts/upstream.mjs` for starter reviews. Run `npm run upstream -- --fetch` after recording the reviewed revision. Inspect changes before adopting them. Keep product identity, migrations and permissions under product control.

For starter maintainers, verify a clean installation and a renamed product before enabling GitHub's [Template repository setting](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-template-repository). Verify the default branch contains the lockfiles, workflows, agent skill, license and assets. Never include generated packages, signing keys, profiles or local caches.
