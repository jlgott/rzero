# Build rzero inside Docker. Nothing is installed on Windows.
# Compiles TypeScript, runs the tests, then replaces docs/ with the result.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

docker build -t rzero-build .
if ($LASTEXITCODE -ne 0) { throw "docker build failed" }

$out = Join-Path $env:TEMP ("rzero-out-" + [guid]::NewGuid())
New-Item -ItemType Directory $out | Out-Null
docker run --rm -v "${out}:/out" rzero-build sh -c "cp -r /build/. /out/"
if ($LASTEXITCODE -ne 0) { throw "docker run failed" }

if (Test-Path docs) { Remove-Item -Recurse -Force docs }
Copy-Item -Recurse $out docs
Remove-Item -Recurse -Force $out
Write-Host "docs/ updated:"
Get-ChildItem -Recurse docs | ForEach-Object { $_.FullName.Substring($PSScriptRoot.Length + 1) }
