# 打包本地分发 zip
# 用法: powershell -ExecutionPolicy Bypass -File package-local.ps1
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = "Stop"

$root = $PSScriptRoot
$out = Join-Path $root "release"
$pkg = Join-Path $out "excel-qc-addin-local"

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force -Path $pkg | Out-Null

# 用通配符复制根目录所有需要的文件 (含中文文件名)
$patterns = @(
  "manifest.xml", "manifest.template.xml",
  "package.json", "package-lock.json",
  "tsconfig.json", "webpack.config.js", ".gitignore",
  "*.bat", "*.md"
)
foreach ($p in $patterns) {
  Get-ChildItem -Path $root -Filter $p -File -ErrorAction SilentlyContinue |
    Copy-Item -Destination $pkg
}

# 目录
foreach ($d in "src", "assets") {
  $src = Join-Path $root $d
  if (Test-Path $src) {
    Copy-Item $src -Destination $pkg -Recurse
  }
}

Write-Host "Packaged files:"
Get-ChildItem $pkg | ForEach-Object { Write-Host "  $($_.Name)" }
Write-Host ""

# zip
$zip = Join-Path $out "excel-qc-addin-local.zip"
Compress-Archive -Path "$pkg\*" -DestinationPath $zip -Force

$size = [math]::Round((Get-Item $zip).Length / 1KB, 1)
Write-Host "========================================="
Write-Host " Package built"
Write-Host "========================================="
Write-Host " zip path: $zip"
Write-Host " size:     $size KB"
Write-Host ""
Write-Host " Send this zip + USER-LOCAL.md to your users."
Write-Host " They unzip and double-click the start .bat file."
