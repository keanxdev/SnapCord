# Reproducible Windows x64 Release Publish Script for SnapCord Desktop (v1.0.0)
param(
    [string]$Configuration = "Release",
    [string]$Runtime = "win-x64",
    [switch]$SelfContained
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
$ProjectPath = Join-Path $RepoRoot "apps\desktop\src\SnapCord.Desktop\SnapCord.Desktop.csproj"
$OutputDir = Join-Path $RepoRoot "apps\desktop\dist\$Runtime"

$selfContainedFlag = if ($SelfContained) { "true" } else { "false" }

Write-Host "Publishing SnapCord Desktop ($Configuration, $Runtime, SelfContained=$selfContainedFlag)..."
dotnet publish $ProjectPath `
    -c $Configuration `
    -r $Runtime `
    --self-contained $selfContainedFlag `
    -p:PublishSingleFile=true `
    -p:IncludeNativeLibrariesForSelfExtract=true `
    -o $OutputDir

if ($LASTEXITCODE -ne 0) {
    throw "dotnet publish failed with exit code $LASTEXITCODE"
}

$exePath = Join-Path $OutputDir "SnapCord.exe"
if (-not (Test-Path $exePath)) {
    throw "Expected published binary not found at $exePath"
}

$sizeMb = [math]::Round((Get-Item $exePath).Length / 1MB, 2)
Write-Host "Publish succeeded: $exePath ($sizeMb MB)"
