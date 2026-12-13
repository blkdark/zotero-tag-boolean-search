$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$root = $PSScriptRoot
$xpiName = "zotero-tag-boolean-search.xpi"
$xpiPath = Join-Path $root $xpiName
$zipTemp = Join-Path $root "temp_build.zip"
$manifestPath = Join-Path $root "manifest.json"
$updateJsonPath = Join-Path $root "update.json"

$manifest = Get-Content -Path $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$addonId = $manifest.applications.zotero.id
$version = $manifest.version
$minVer = $manifest.applications.zotero.strict_min_version
$maxVer = $manifest.applications.zotero.strict_max_version

if (Test-Path $xpiPath) { Remove-Item $xpiPath -Force }
if (Test-Path $zipTemp) { Remove-Item $zipTemp -Force }

Push-Location $root
try {
    Compress-Archive -Path "manifest.json", "bootstrap.js" -DestinationPath $zipTemp -Force
    Rename-Item -Path $zipTemp -NewName $xpiName -Force
} finally {
    Pop-Location
}

$hash = (Get-FileHash -Path $xpiPath -Algorithm SHA256).Hash.ToLowerInvariant()
$updateObj = [ordered]@{
    addons = [ordered]@{
        $addonId = [ordered]@{
            updates = @(
                [ordered]@{
                    version = $version
                    update_link = "https://github.com/blkdark/zotero-tag-boolean-search/releases/download/v$version/$xpiName"
                    update_hash = "sha256:$hash"
                    applications = [ordered]@{
                        zotero = [ordered]@{
                            strict_min_version = $minVer
                            strict_max_version = $maxVer
                        }
                    }
                }
            )
        }
    }
}

$jsonText = ($updateObj | ConvertTo-Json -Depth 10) + "`n"
[System.IO.File]::WriteAllText($updateJsonPath, $jsonText, [System.Text.UTF8Encoding]::new($false))

Write-Host "Generado correctamente: $xpiPath" -ForegroundColor Green
Write-Host "Actualizado: $updateJsonPath (v$version, sha256:$hash)" -ForegroundColor Green
