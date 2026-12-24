# Preparing a signed desktop release

The release workflow ends at an **unpublished draft**. Checking the source locally does not require a tag, a remote repository or signing credentials. Ordinary builds and pull requests have no signing access.

## Review before enabling releases

1. Review the exact changes to [Desktop checks](../.github/workflows/ci.yml), [Prepare signed draft](../.github/workflows/release.yml), [release scripts](../scripts/release) and lockfiles. Review any build scripts that run with signing credentials.
2. Run `npm ci`, `npm run check`, the Windows desktop test and `npm run make`. Test an upgrade over the prior version, user data retention, offline launch, shortcuts, protocol activation and uninstallation on the target systems.
3. After repository setup, manually run **Desktop checks** once normally and once with **rebrand** selected. The latter changes only the disposable checkout. Verify the new identity, icons and deep-link scheme survive a subsequent rename.
4. Configure protected `signing` and `publishing` environments in the product repository. Restrict deployment to reviewed version tags and require independent reviewers. Protect tag creation and workflow changes. The workflow references environments by name. GitHub repository administrators configure enforcement separately.

## Signing inputs

Use GitHub environment secrets for all confidential values. Never store private keys or passwords in the repository or renderer. Use a certificate that permits CI signing on the selected runner. Hardware-backed certificates need their own signing integration.

| Target | Secrets in signing | Variables in signing |
| --- | --- | --- |
| Windows | `WINDOWS_CERTIFICATE_BASE64` containing a PFX, `WINDOWS_CERTIFICATE_PASSWORD` | `WINDOWS_PUBLISHER` matching the full certificate subject |
| macOS | `APPLE_CERTIFICATE_BASE64` containing the Developer ID Application P12, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_ID`, `APPLE_APP_PASSWORD` containing an app-specific password | `APPLE_SIGNING_IDENTITY` containing the exact Developer ID Application identity, `APPLE_TEAM_ID` |
| Optional updater | `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if encrypted | Commit only the matching public key and HTTPS service base in app.config.json |

The publishing job uses its scoped GitHub token. Only that job has repository write permission. Signing runs on fresh GitHub-hosted machines. Windows removes imported signing keys and its temporary PFX. macOS uses a temporary keychain and removes it on exit.

## Package checks

| Host | Draft payloads | Checks |
| --- | --- | --- |
| Windows | MSI and NSIS setup executable | Local desktop tests, CI MSI installation and removal, SHA-256 Authenticode signing with timestamping. The application and both installers must have valid signatures from the selected leaf certificate with timestamps. |
| macOS | DMG | CI mounts and copies the app, then checks launch. Release builds verify the Developer ID, team, hardened runtime, code signature, stapled notarization ticket and Gatekeeper assessment of the app. The disk image gets an integrity check. |
| Linux | DEB, RPM and AppImage | CI installs and launches the DEB under Xvfb, then removes it. All formats get integrity hashes. Distribution-specific repository signing is separate. |

The install checks run only for manual dispatch on disposable hosts, including the checks called by the release workflow. They exercise unsigned builds before signing. Test the final signed installers on clean machines before approving publication.

## Draft procedure after approval

1. Confirm package.json, package-lock.json, app.config.json and the Tauri identifier agree. The Tauri product version follows package.json. Select an existing reviewed tag named exactly `v<version>` in **Prepare signed draft**. A branch, fork with mismatched identity, or different version fails validation.
2. The workflow checks the repository, tag and commit, runs desktop CI, and builds on three hosts. Review the protected signing request. An absent certificate or failed signature check stops the release.
3. Each host uploads only selected packages and a manifest with its commit, product version, repository and SHA-256 hashes. The draft job rechecks these records and rejects missing, duplicate, changed or unpaired files. It normalizes filenames before hashing and verifies the tag still resolves to the original commit.
4. Review the publishing environment request. Approving this job allows **draft creation only**. It refuses an existing release or draft for the same tag. No build runs in this job. An interrupted upload can leave an incomplete draft. Inspect it manually before retrying.
5. Download all draft assets together and run `sha256sum --check SHA256SUMS`. Review release notes, package names, platform coverage, signatures, installs and upgrades. Keep the draft unpublished until explicitly approved. There is no automatic publication or update-feed deployment.

## Updates

Leave both `updateBase` and `updatePublicKey` empty for manual upgrades. With the updates feature enabled, providing either field requires both. The workflow enables Tauri v2 updater artifacts only for a configured product, passes its public key to the bundler and checks detached signatures against the application's public key using [the verifier](../src-tauri/examples/verify_update.rs).

The extra files are Windows installer signatures, the macOS app tarball and signature, and an AppImage signature. The app tarball is separate from the DMG. Manual package-manager upgrades remain appropriate for DEB and RPM. After separately approving publication, prepare stable or beta manifests as described in [development](development.md), using the final release URLs and exact signature contents. Keep the previous signed release available for recovery.

See the official [Windows signing](https://v2.tauri.app/distribute/sign/windows/), [macOS signing and notarization](https://v2.tauri.app/distribute/sign/macos/) and [updater](https://v2.tauri.app/plugin/updater/) guides.

## Protecting unsaved work

Apps with editable documents can register a [RestartGuard](../src-tauri/src/restart.rs) on the Tauri builder. Supply two thread-safe closures over the same native document store. The first checks all windows for dirty documents. The second saves pending work and returns an error on failure. Keep locks out of the confirmation dialog.

When a downloaded update is ready, the restart action asks before saving dirty work. Cancellation, save failure or edits that remain after saving keep the update ready for a retry. Test all three paths and a successful save before enabling the feed. The sample has no editable documents and registers no guard. Handle normal close and quit separately.
