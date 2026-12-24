#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${APPLE_CERTIFICATE_BASE64:?}" "${APPLE_CERTIFICATE_PASSWORD:?}" "${APPLE_TEAM_ID:?}" "${APPLE_SIGNING_IDENTITY:?}" "${APPLE_ID:?}" "${APPLE_PASSWORD:?}"
cert="$RUNNER_TEMP/developer-id.p12"
keychain="$RUNNER_TEMP/release.keychain-db"
password="$(openssl rand -hex 24)"
trap 'security delete-keychain "$keychain" || true; rm -f "$cert"' EXIT
printf '%s' "$APPLE_CERTIFICATE_BASE64" | base64 -D > "$cert"
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 7200 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$cert" -k "$keychain" -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain" login.keychain-db
unset APPLE_CERTIFICATE_BASE64 APPLE_CERTIFICATE_PASSWORD
rm -f "$cert"
node scripts/release/build.mjs
shopt -s nullglob
apps=(src-tauri/target/release/bundle/macos/*.app)
images=(src-tauri/target/release/bundle/dmg/*.dmg)
[[ ${#apps[@]} == 1 && ${#images[@]} == 1 ]]
app="${apps[0]}"
codesign --verify --deep --strict "$app"
details="$(codesign -dv --verbose=4 "$app" 2>&1)"
grep -Fx "TeamIdentifier=$APPLE_TEAM_ID" <<< "$details"
grep -Fx "Authority=$APPLE_SIGNING_IDENTITY" <<< "$details"
grep -E 'flags=.*runtime' <<< "$details"
xcrun stapler validate "$app"
spctl --assess --type execute --verbose "$app"
hdiutil verify "${images[0]}"
