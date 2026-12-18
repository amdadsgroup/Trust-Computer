# Safe GitHub Synchronization Script for Trust Computer
param(
    [string]$Message = "chore: sync repository updates",
    [string]$Branch = "",
    [switch]$AllowProductionPush,
    [switch]$SkipChecks
)

$ErrorActionPreference = "Stop"

$gitCmd = "git"
if (Test-Path "C:\Program Files\Git\cmd\git.exe") {
    $gitCmd = "C:\Program Files\Git\cmd\git.exe"
}

$currentBranch = (& $gitCmd rev-parse --abbrev-ref HEAD).Trim()
$targetBranch = if ($Branch) { $Branch } else { $currentBranch }

if ($targetBranch -eq "main" -and -not $AllowProductionPush) {
    Write-Error "Refusing direct push to production branch 'main' without -AllowProductionPush. Switch to a feature/dev branch first."
    exit 1
}

if ($targetBranch -ne $currentBranch) {
    Write-Host "==> Switching to branch '$targetBranch'..." -ForegroundColor Cyan
    & $gitCmd checkout -B $targetBranch
}

# Prevent staging sensitive files
$trackedCandidates = & $gitCmd status --porcelain
foreach ($line in $trackedCandidates) {
    if ($line -match "\.env($|\.)" -and $line -notmatch "\.env\.example") {
        Write-Error "Detected sensitive .env file in working tree status: $line. Aborting."
        exit 1
    }
}

if (-not $SkipChecks) {
    Write-Host "==> Running TypeScript & test verification..." -ForegroundColor Cyan
    & npx.cmd tsc --noEmit
    if ($LASTEXITCODE -ne 0) { Write-Error "TypeScript check failed."; exit $LASTEXITCODE }

    & npm.cmd test
    if ($LASTEXITCODE -ne 0) { Write-Error "Unit tests failed."; exit $LASTEXITCODE }
}

Write-Host "==> Staging changes..." -ForegroundColor Cyan
& $gitCmd add -A

$status = & $gitCmd status --porcelain
if ($status) {
    Write-Host "==> Committing updates on '$targetBranch': $Message" -ForegroundColor Cyan
    & $gitCmd commit -m "$Message"
    if ($LASTEXITCODE -ne 0) { Write-Error "Git commit failed."; exit $LASTEXITCODE }
} else {
    Write-Host "==> Working tree clean; no new commit needed." -ForegroundColor Yellow
}

Write-Host "==> Fetching remote branch state..." -ForegroundColor Cyan
& $gitCmd fetch origin

$remoteExists = & $gitCmd ls-remote --heads origin $targetBranch
if ($remoteExists) {
    Write-Host "==> Rebasing onto origin/$targetBranch..." -ForegroundColor Cyan
    & $gitCmd pull --rebase origin $targetBranch
    if ($LASTEXITCODE -ne 0) { Write-Error "Rebase conflict encountered. Resolve conflicts before pushing."; exit $LASTEXITCODE }
}

Write-Host "==> Pushing '$targetBranch' to origin..." -ForegroundColor Cyan
& $gitCmd push -u origin $targetBranch
if ($LASTEXITCODE -ne 0) { Write-Error "Git push failed."; exit $LASTEXITCODE }

$localSha = (& $gitCmd rev-parse HEAD).Trim()
$remoteLine = (& $gitCmd ls-remote origin "refs/heads/$targetBranch").Trim()
$remoteSha = ($remoteLine -split "\s+")[0]

if ($localSha -ne $remoteSha) {
    Write-Error "Synchronization mismatch: local HEAD ($localSha) != remote ($remoteSha)."
    exit 1
}

Write-Host "==> Verified GitHub synchronization on '$targetBranch' at commit $localSha." -ForegroundColor Green
