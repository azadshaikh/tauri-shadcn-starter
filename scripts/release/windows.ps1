$ErrorActionPreference = 'Stop'
$certificatePath = Join-Path $env:RUNNER_TEMP 'signing.pfx'
if (!$env:WINDOWS_CERTIFICATE_BASE64 -or !$env:WINDOWS_CERTIFICATE_PASSWORD -or !$env:WINDOWS_PUBLISHER) {
  throw 'Windows certificate, password and publisher are required'
}
$imported = @()
try {
  [IO.File]::WriteAllBytes($certificatePath, [Convert]::FromBase64String($env:WINDOWS_CERTIFICATE_BASE64))
  $password = ConvertTo-SecureString $env:WINDOWS_CERTIFICATE_PASSWORD -AsPlainText -Force
  Remove-Item Env:WINDOWS_CERTIFICATE_BASE64,Env:WINDOWS_CERTIFICATE_PASSWORD
  $existing = @(Get-ChildItem Cert:\CurrentUser\My | Select-Object -ExpandProperty Thumbprint)
  $imported = @(Import-PfxCertificate -FilePath $certificatePath -CertStoreLocation Cert:\CurrentUser\My -Password $password)
  $leaf = @($imported | Where-Object { $_.HasPrivateKey -and $_.Subject -eq $env:WINDOWS_PUBLISHER })
  if ($leaf.Count -ne 1) { throw 'Expected one matching publisher certificate with a private key' }
  $env:WINDOWS_CERTIFICATE_THUMBPRINT = $leaf[0].Thumbprint
  Remove-Item -LiteralPath $certificatePath
  node scripts/release/build.mjs
  if ($LASTEXITCODE) { throw 'Windows build or signing failed' }
  $config = Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json
  $binary = $config.mainBinaryName ?? 'tauri-shadcn-starter'
  $files = @(Get-Item -LiteralPath "src-tauri/target/release/$binary.exe")
  $files += @(Get-ChildItem src-tauri/target/release/bundle/msi -Filter '*.msi' -File)
  $files += @(Get-ChildItem src-tauri/target/release/bundle/nsis -Filter '*-setup.exe' -File)
  if ($files.Count -ne 3) { throw 'Missing or ambiguous Windows outputs' }
  foreach ($file in $files) {
    $signature = Get-AuthenticodeSignature -LiteralPath $file.FullName
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $env:WINDOWS_CERTIFICATE_THUMBPRINT -or !$signature.TimeStamperCertificate) {
      throw "Invalid, unexpected or untimestamped signature on $($file.Name)"
    }
  }
} finally {
  Remove-Item -LiteralPath $certificatePath -Force -ErrorAction SilentlyContinue
  foreach ($cert in $imported) {
    if ($cert.Thumbprint -notin $existing) {
      Remove-Item -LiteralPath "Cert:\CurrentUser\My\$($cert.Thumbprint)" -DeleteKey:$cert.HasPrivateKey
    }
  }
}
