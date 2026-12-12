# A private build of one runtime commit: git archive of the commit to <Root>\<Name>, the runtime's node_modules copied
# in (junctions skipped), then with -Build the staged build into npm.built, renamed to npm so the snapshot's scripts and
# tests read their own build. The caller holds BUILD.lock for -Build only, and takes it in its own call.
# <Root> is -Root, or the CJS_SNAPSHOT_ROOT environment variable.
#   powershell -File scripts/graph/snapshot.ps1 -Commit <sha> -Name <name> [-Root <folder>]    (archive and copy)
#   powershell -File scripts/graph/snapshot.ps1 -Name <name> -Build [-Root <folder>]           (build, under BUILD.lock)
param([string]$Commit, [string]$Name, [switch]$Build, [string]$Root = $env:CJS_SNAPSHOT_ROOT)
if (-not $Root) { throw 'Set -Root or CJS_SNAPSHOT_ROOT to the folder that holds snapshots.' }
$runtime = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$snap = Join-Path $Root $Name
if (-not $Build)
{
  if (Test-Path $snap) { throw "$snap exists" }
  New-Item -ItemType Directory -Force $snap | Out-Null
  $tar = "$snap.tar"
  git -C $runtime archive --format=tar -o $tar $Commit
  if ($LASTEXITCODE -ne 0) { throw "git archive failed" }
  tar -xf $tar -C $snap
  Remove-Item $tar
  robocopy "$runtime\node_modules" "$snap\node_modules" /E /XJ /NFL /NDL /NJH /NJS /NP /MT:16 | Out-Null
  "snapshot $snap at $Commit"
  return
}
Set-Location $snap
$env:CJS_NPM_STAGING = 'npm.built'; $env:CJS_NPM_NO_SWAP = '1'; $env:NODE_OPTIONS = '--max-old-space-size=4096'
node scripts/build-npm-staged.js *> "$snap.build.log"
$code = $LASTEXITCODE
Remove-Item Env:CJS_NPM_STAGING; Remove-Item Env:CJS_NPM_NO_SWAP; Remove-Item Env:NODE_OPTIONS
if ($code -ne 0) { throw "build failed, see $snap.build.log" }
if (Test-Path "$snap\npm") { Remove-Item -Recurse -Force "$snap\npm" }
Rename-Item "$snap\npm.built" "npm"
"built $snap\npm"
