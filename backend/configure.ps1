param([switch]$Clear)
$ErrorActionPreference = "Stop"
$folder = Join-Path $env:LOCALAPPDATA 'SAIG\Taoxianju'
$path = Join-Path $folder 'markyin.dpapi'
if ($Clear) {
  if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path }
  Write-Output "Local model credential cleared."
  exit
}
if (Test-Path -LiteralPath $path) {
  if ((Read-Host 'Replace the local MarkYin credential? Type YES') -cne 'YES') { exit 1 }
}
Write-Host "MarkYin API key for https://llm.markyin.com/v1 (hidden, press Enter):"
$key = [System.Security.SecureString]::new()
try {
  do {
    $event = [Console]::ReadKey($true)
    if ($event.Key -eq 'Enter') {break}
    if ($event.Key -eq 'Escape') {throw 'Cancelled'}
    if ($event.Key -eq 'Backspace' -and $key.Length) {$key.RemoveAt($key.Length-1);continue}
    if ([int]$event.KeyChar -ge 33 -and [int]$event.KeyChar -le 126) { $key.AppendChar($event.KeyChar) }
    if ($key.Length -gt 512) { throw "Invalid length." }
  } while ($true)
  if ($key.Length -lt 16) { throw "No valid key supplied." }
  $key.MakeReadOnly()
  [IO.Directory]::CreateDirectory($folder) | Out-Null
  [IO.File]::WriteAllText($path, (ConvertFrom-SecureString $key), [Text.Encoding]::ASCII)
  Write-Output "Saved outside project for this Windows user (DPAPI)."
} finally { $key.Dispose() }
