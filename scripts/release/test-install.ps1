# Run only on a disposable GitHub-hosted runner, without signing credentials.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:GITHUB_EVENT_NAME -ne 'workflow_dispatch') { throw 'Disposable manual CI only' }
$cfg = Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json
$binary = $cfg.mainBinaryName ?? 'tauri-shadcn-starter'
$packages = @(Get-ChildItem src-tauri/target/release/bundle/msi -Filter '*.msi')
if ($packages.Count -ne 1) { throw 'Expected one MSI' }
function Invoke-Installer([string]$action) {
  $result = Start-Process msiexec.exe -ArgumentList "$action `"$($packages[0].FullName)`" /qn /norestart" -WindowStyle Hidden -Wait -PassThru
  if ($result.ExitCode -ne 0) { throw "Installer failed with $($result.ExitCode)" }
}
Invoke-Installer '/i'
try {
  $apps = @(Get-ChildItem -LiteralPath $env:ProgramFiles -Filter "$binary.exe" -File -Recurse -ErrorAction SilentlyContinue)
  if ($apps.Count -ne 1) { throw 'Expected one installed application' }
  $p = Start-Process -FilePath $apps[0].FullName -PassThru -WindowStyle Hidden
  try {
    for ($i = 0; $i -lt 60; $i++) {
      Start-Sleep -Milliseconds 500
      $p.Refresh()
      if ($p.HasExited) { throw 'Early exit' }
      if ($p.MainWindowTitle -eq $cfg.productName -and $p.Responding) { break }
    }
    if ($p.MainWindowTitle -ne $cfg.productName -or !$p.Responding) { throw 'No responsive window' }
  } finally {
    if (!$p.HasExited) {
      [void]$p.CloseMainWindow()
      if (!$p.WaitForExit(10000)) { $p.Kill() }
    }
  }
} finally {
  Invoke-Installer '/x'
}
if (Test-Path -LiteralPath $apps[0].FullName) { throw 'Uninstall left the executable behind' }
