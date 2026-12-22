param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[A-Za-z0-9._-]{3,48}$')]
  [string]$Username
)

$ErrorActionPreference = 'Stop'
$secret = Read-Host 'Nhập mật khẩu owner (14–128 ký tự)' -AsSecureString
if ($secret.Length -lt 14 -or $secret.Length -gt 128) {
  $secret.Dispose()
  throw 'Mật khẩu phải dài từ 14 đến 128 ký tự.'
}

$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
  $env:ELIO_OWNER_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  npm.cmd run staff:create-owner -- $Username
  if ($LASTEXITCODE -ne 0) { throw 'Không tạo được tài khoản owner.' }
} finally {
  Remove-Item Env:ELIO_OWNER_PASSWORD -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  $secret.Dispose()
  Pop-Location
}
