# Test rzero in a headless browser, inside Docker. Nothing is installed on Windows.
# Builds the app image, builds the test image, runs the tests, saves screenshots in e2e/shots.
# Exits non-zero if a test fails.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

docker build -t rzero-build .
if ($LASTEXITCODE -ne 0) { throw "docker build (app) failed" }

docker build -t rzero-e2e e2e
if ($LASTEXITCODE -ne 0) { throw "docker build (e2e) failed" }

$shots = Join-Path $PSScriptRoot "shots"
New-Item -ItemType Directory -Force $shots | Out-Null
docker run --rm -v "${shots}:/work/shots" rzero-e2e
if ($LASTEXITCODE -ne 0) { throw "tests failed" }

Write-Host "screenshots in e2e/shots:"
Get-ChildItem $shots | ForEach-Object { $_.Name }
