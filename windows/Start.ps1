param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$appRoot = [IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\')
$nodePath = Join-Path $appRoot 'runtime\node.exe'
if (-not (Test-Path -LiteralPath $nodePath)) { $nodePath = (Get-Command node.exe -ErrorAction Stop).Source }
$statePath = Join-Path $appRoot 'data\server.json'
$hash = [Security.Cryptography.SHA256]::Create()
try { $key = [BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::UTF8.GetBytes($appRoot.ToLowerInvariant()))).Replace('-', '') }
finally { $hash.Dispose() }
$mutex = New-Object Threading.Mutex($false, ('Local\PowerTagStudio-' + $key))
$locked = $false

function Find-App {
  $ports = @(4340)
  if (Test-Path -LiteralPath $statePath) {
    try { $ports = @([int](Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json).port) + $ports } catch {}
  }
  foreach ($appPort in ($ports | Select-Object -Unique)) {
    if ($appPort -lt 4340 -or $appPort -gt 4359) { continue }
    $url = 'http://127.0.0.1:' + $appPort
    try {
      $health = Invoke-RestMethod -Uri ($url + '/api/health') -TimeoutSec 1
      if ($health.app -eq 'powertag-studio' -and [string]::Equals($health.root, $appRoot, [StringComparison]::OrdinalIgnoreCase)) { return $url }
    } catch {}
  }
  return $null
}

try {
  try { $locked = $mutex.WaitOne(60000) } catch [Threading.AbandonedMutexException] { $locked = $true }
  if (-not $locked) { throw 'Another launch is still in progress. Try again shortly.' }
  $appUrl = Find-App
  if (-not $appUrl) {
    $logDir = Join-Path $appRoot 'logs'
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
    $process = Start-Process -FilePath $nodePath -ArgumentList ('"' + (Join-Path $appRoot 'server.mjs') + '"') -WorkingDirectory $appRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'server.log') -RedirectStandardError (Join-Path $logDir 'server-error.log') -PassThru
    $deadline = [DateTime]::UtcNow.AddSeconds(40)
    do {
      Start-Sleep -Milliseconds 250
      $appUrl = Find-App
      if ($appUrl) { break }
      if ($process.HasExited) { throw 'App exited during startup. See logs\server-error.log.' }
    } while ([DateTime]::UtcNow -lt $deadline)
  }
  if (-not $appUrl) { throw 'App did not start. See logs\server-error.log.' }
} finally {
  if ($locked) { $mutex.ReleaseMutex() }
  $mutex.Dispose()
}
if (-not $NoBrowser) { Start-Process $appUrl }
Write-Output $appUrl
