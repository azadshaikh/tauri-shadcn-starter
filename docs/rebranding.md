# Rebrand a desktop product

## Create a new product

Work in a new checkout. Preview before applying.

```sh
npm run setup -- --name "North Studio" --id dev.example.northstudio --repo example/north-studio --author "Example" --dry-run
```

Omit `--dry-run` to apply. Add `--source` and a full starter commit SHA for upstream reviews. The setup command derives `northstudio://settings`, starts the product at 0.1.0, sets the binary name, updates the Tauri, preview and test identifiers, and resets the updater configuration. The internal Cargo crate retains the starter name. The packaged product version comes from package.json. Keep the original license notices.

## Primary and secondary colors

```sh
npm run rebrand -- --name "North Studio" --logo ./north.svg --primary "#1666bd" --secondary "#eef4fc" --dry-run
```

Use a square SVG with visible paths. The icon generator renders PNG, ICO and ICNS locally. Preview changes, apply, then run `npm run branding:check` and `npm run make`. Compare light and dark modes, icon sizes, long names and contrast. Rebrand preserves the application ID, executable identity, version and repository. A name-derived scheme follows the new name. Supply `--scheme` to pin a custom prefix. Test upgrade and old protocol removal with your installers.

## Optional integrations

Edit the feature flags in app.config.json. After changing deepLinks, run `npm run rebrand -- --name "Your Current Product Name"` with the exact current name to resynchronize Tauri scheme metadata. Turn off previously enabled OS registrations before disabling their controls. Keep credentials out of this file and frontend assets. Update the sample documentation and GitHub links for your product.
