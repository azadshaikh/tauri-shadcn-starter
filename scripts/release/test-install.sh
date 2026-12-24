#!/usr/bin/env bash
set -euo pipefail
[[ "$RUNNER_ENVIRONMENT" == github-hosted && "$GITHUB_EVENT_NAME" == workflow_dispatch ]]
shopt -s nullglob
name=$(node -p 'require("./package.json").productName')
binary=$(node -p 'require("./src-tauri/tauri.conf.json").mainBinaryName || "tauri-shadcn-starter"')
bundle=src-tauri/target/release/bundle
if [[ "$RUNNER_OS" == macOS ]]; then
  images=("$bundle"/dmg/*.dmg)
  [[ ${#images[@]} == 1 ]]
  mount="$RUNNER_TEMP/installer"
  hdiutil attach "${images[0]}" -readonly -nobrowse -mountpoint "$mount"
  trap 'hdiutil detach "$mount"' EXIT
  ditto "$mount/$name.app" "$RUNNER_TEMP/$name.app"
  binary=$(/usr/libexec/PlistBuddy -c "Print :CFBundleExecutable" "$RUNNER_TEMP/$name.app/Contents/Info.plist")
  exe="$RUNNER_TEMP/$name.app/Contents/MacOS/$binary"
  "$exe" &
  app=$!
  sleep 8
  kill -0 "$app"
  kill "$app"
else
  packages=("$bundle"/deb/*.deb)
  [[ ${#packages[@]} == 1 ]]
  pkg=$(dpkg-deb -f "${packages[0]}" Package)
  sudo apt-get install -y "./${packages[0]}"
  trap 'sudo apt-get remove -y "$pkg"' EXIT
  test -x "/usr/bin/$binary"
  export WEBKIT_DISABLE_DMABUF_RENDERER=1
  xvfb-run -a dbus-run-session -- bash -ec '
    "$1" &
    pid=$!
    trap "kill $pid || true" EXIT
    timeout 30 xdotool search --sync --onlyvisible --name "$2"
    kill -0 "$pid"
  ' bash "/usr/bin/$binary" "$name"
fi
