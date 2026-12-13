$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$root = $PSScriptRoot
$xpiPath = Join-Path $root "zotero-tag-boolean-search.xpi"
$zipTemp = Join-Path $root "temp_build.zip"

if (Test-Path $xpiPath) { Remove-Item $xpiPath -Force }
if (Test-Path $zipTemp) { Remove-Item $zipTemp -Force }

Push-Location $root
try {
    Compress-Archive -Path "manifest.json", "bootstrap.js" -DestinationPath $zipTemp -Force
    Rename-Item -Path $zipTemp -NewName "zotero-tag-boolean-search.xpi" -Force
} finally {
    Pop-Location
}

Write-Host "Generado correctamente: $xpiPath" -ForegroundColor Green
