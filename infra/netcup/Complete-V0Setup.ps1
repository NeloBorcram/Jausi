# One administrator session: verified helper update, normal release CI, and account write setup.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Revision,
    [Parameter(Mandatory)][string]$Server,
    [switch]$ConfigureOnly,
    [switch]$StagingOnly,
    [string]$StagingRevision,
    [string]$ProductionRevision
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($Revision -cnotmatch '^[0-9a-f]{40}$') { throw 'Supply the full reviewed main SHA.' }
if ($StagingOnly -and -not $ConfigureOnly) { throw "StagingOnly requires ConfigureOnly." }
if ($ConfigureOnly) {
    if ($StagingRevision -cnotmatch '^[0-9a-f]{40}$' -or $ProductionRevision -cnotmatch '^[0-9a-f]{40}$') {
        throw 'ConfigureOnly requires both exact installed staging and production revisions.'
    }
} elseif ($PSBoundParameters.ContainsKey('StagingRevision') -or $PSBoundParameters.ContainsKey('ProductionRevision')) {
    throw 'Separate environment revisions require ConfigureOnly.'
}
if ($Server -cnotmatch '^jausi-admin@[a-zA-Z0-9][a-zA-Z0-9.-]*$') { throw 'Expected jausi-admin@known-host.' }
$repo = 'NeloBorcram/Jausi'
$sshOptions = @('-o','IdentityFile=none','-o','IdentitiesOnly=no','-o','StrictHostKeyChecking=yes',
    '-o','ForwardAgent=no','-o','ClearAllForwardings=yes')
$local = Join-Path ([System.IO.Path]::GetTempPath()) ('jausi-v0-' + [Guid]::NewGuid().ToString('N'))
$remote = $null
$summary = @("JAUSI setup | $Revision")

function Require-NativeSuccess([int]$Code, [string]$Phase) {
    if ($Code -ne 0) { throw "$Phase failed (exit $Code). See the terminal for details." }
}

function Invoke-VerifiedWorkflow([string]$Workflow, [hashtable]$Inputs, [string[]]$Jobs) {
    $body = @{ ref = 'main'; inputs = $Inputs; return_run_details = $true } |
        ConvertTo-Json -Compress -Depth 5
    $response = $body | gh api --method POST -H 'X-GitHub-Api-Version: 2022-11-28' `
        "repos/$repo/actions/workflows/$Workflow/dispatches" --input -
    Require-NativeSuccess $LASTEXITCODE "Dispatch $Workflow"
    $run = ($response -join "`n") | ConvertFrom-Json
    $id = [string]$run.workflow_run_id
    if ($id -cnotmatch '^[1-9][0-9]*$') { throw "GitHub did not return the exact run ID for $Workflow." }
    Write-Host "Following https://github.com/$repo/actions/runs/$id"
    $info = $null
    for ($i = 0; $i -lt 5; $i++) {
        $raw = gh run view $id --repo $repo --json headSha
        if ($LASTEXITCODE -eq 0) { $info = ($raw -join "`n") | ConvertFrom-Json; break }
        Start-Sleep -Seconds 3
    }
    if ($null -eq $info -or $info.headSha -cne $Revision) { throw 'Dispatched revision does not match the reviewed main SHA.' }
    gh run watch $id --repo $repo --interval 10 --exit-status
    Require-NativeSuccess $LASTEXITCODE "Workflow $Workflow"
    $raw = gh run view $id --repo $repo --json headSha,conclusion,jobs
    Require-NativeSuccess $LASTEXITCODE "Verify $Workflow"
    $info = ($raw -join "`n") | ConvertFrom-Json
    if ($info.headSha -cne $Revision -or $info.conclusion -cne 'success') { throw 'The verified workflow did not succeed on the selected revision.' }
    $successful = @($info.jobs | Where-Object { $_.conclusion -ceq 'success' } | ForEach-Object { $_.name })
    foreach ($job in $Jobs) {
        if ($successful -cnotcontains $job) { throw "Required job did not succeed: $job" }
    }
    $script:summary += "JAUSI $Workflow succeeded | run $id"
}

function Invoke-RootArchive([ValidateSet('install','configure-roles')][string]$Action) {
    # The unprivileged upload may be changed after scp. Copy it into a root-private directory,
    # then verify that copy against the exact local Git archive before extracting any code.
    $source = @'
set -euo pipefail
umask 077
work=$(mktemp -d /root/.jausi-v0.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
cp -- '__REMOTE__/archive.tar' "$work/archive.tar"
cd "$work"
printf '%s  archive.tar\n' '__CHECKSUM__' | sha256sum --check --status
tar --extract --file archive.tar --no-same-owner --no-same-permissions
/usr/bin/python3 -I infra/netcup/setup-v0-host.py __ACTION__ __ARGS__ < /dev/tty
'@
    $arguments = if ($Action -ceq 'configure-roles') {
        if ($ConfigureOnly) {
            $selection = "--staging-revision $StagingRevision --production-revision $ProductionRevision"
            if ($StagingOnly) { $selection += " --staging-only" }
            $selection
        }
        else { "--revision $Revision" }
    } else { '' }
    $source = $source.Replace('__REMOTE__', $remote).Replace('__CHECKSUM__', $checksum)
    $source = $source.Replace('__ACTION__', $Action).Replace('__ARGS__', $arguments)
    $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($source -replace "`r`n", "`n") + "`n"))
    $command = "sudo /bin/bash --noprofile --norc -c 'printf %s $encoded | base64 -d | /bin/bash --noprofile --norc'"
    # Only the installer JSON is redirected. The terminal carries sudo and Keycloak prompts.
    if ($Action -ceq 'install') { $command += " > '$remote/status.json'" }
    ssh.exe @sshOptions -tt $Server $command
    Require-NativeSuccess $LASTEXITCODE "VPS $Action"
}

try {
    New-Item -ItemType Directory -Path $local | Out-Null
    git -C $local init --quiet
    Require-NativeSuccess $LASTEXITCODE 'Initialize temporary repository'
    git -C $local fetch --quiet --depth=1 --no-tags "https://github.com/$repo.git" refs/heads/main
    Require-NativeSuccess $LASTEXITCODE 'Fetch reviewed main'
    $head = git -C $local rev-parse FETCH_HEAD
    Require-NativeSuccess $LASTEXITCODE 'Read fetched revision'
    if ($head -cne $Revision) { throw 'Main moved. Use the latest reviewed SHA, not an older setup bundle.' }
    $archive = Join-Path $local 'archive.tar'
    # Archive conversion also obeys core.autocrlf: Windows CRLF breaks Linux shebangs.
    git -C $local -c core.autocrlf=false -c core.eol=lf archive --format=tar --output=$archive $Revision infra/netcup infra/identity
    Require-NativeSuccess $LASTEXITCODE 'Create setup archive from reviewed revision'
    $checksum = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    $dir = ssh.exe @sshOptions -T $Server 'umask 077 && mktemp -d /tmp/jausi-v0.XXXXXXXX'
    Require-NativeSuccess $LASTEXITCODE 'Create private upload directory'
    if ($dir -isnot [string] -or $dir -cnotmatch '^/tmp/jausi-v0\.[A-Za-z0-9]{8}$') { throw 'Unexpected upload directory.' }
    $remote = $dir
    scp.exe @sshOptions -q $archive "${Server}:$remote/archive.tar"
    Require-NativeSuccess $LASTEXITCODE 'Upload reviewed archive'

    if ($ConfigureOnly) {
        Write-Host 'Configure only: verify both installed releases and configure administration; no deployment or release-helper update.'
        $summary += "JAUSI configure-only | staging $StagingRevision | production $ProductionRevision"
        if ($StagingOnly) { Write-Host 'Staging only; production stays unchanged.' }
        Write-Host 'Enter sudo and the selected Keycloak administrator password(s) only at the terminal prompts.'
        Invoke-RootArchive 'configure-roles'
        if ($StagingOnly) { $summary += 'JAUSI staging write setup succeeded. Sign in again to verify role management.' }
        else { $summary += 'JAUSI admin write setup succeeded in both environments. Sign in again to verify role management.' }
        Write-Host 'Setup complete. Verified application revisions were not changed.'
        return
    }

    Write-Host 'Phase 1/3: update the existing restricted VPS release helpers'
    Invoke-RootArchive 'install'
    $raw = ssh.exe @sshOptions -T $Server "cat '$remote/status.json'"
    Require-NativeSuccess $LASTEXITCODE 'Read non-secret release status'
    $state = ($raw -join "`n") | ConvertFrom-Json
    if ($state.production_revision -cnotmatch '^[0-9a-f]{40}$') { throw 'Production has no verified Git revision for the release baseline.' }
    if ($null -ne $state.staging_revision -and $state.staging_revision -cnotmatch '^[0-9a-f]{40}$') { throw 'Invalid staging release status.' }
    $summary += "JAUSI release helpers verified | production $($state.production_revision) | staging $($state.staging_revision)"

    Write-Host 'Phase 2/3: deploy the exact reviewed application via GitHub CI'
    if ($state.staging_revision -cne $Revision) {
        if ($state.production_revision -ceq $Revision) { throw 'Production is already current but staging differs; run a verified staging redeployment with the previous baseline.' }
        Invoke-VerifiedWorkflow 'app-ci.yml' @{
            compatibility_base = $state.production_revision; deploy_staging = 'true'; expected_revision = $Revision
        } @('Quality gate','Deployable artifact','N-1 database and API compatibility','Deploy staging','Staging public acceptance')
    } else { Write-Host 'Staging already runs the reviewed revision.' }
    if ($state.production_revision -cne $Revision) {
        Invoke-VerifiedWorkflow 'netcup-deploy.yml' @{
            action = 'promote'; release_scope = 'v0-app'; revision = $Revision; owner_approved = 'true'
        } @('deploy')
    } else { Write-Host 'Production already runs the reviewed revision.' }

    Write-Host 'Phase 3/3: configure separate administrative write clients for staging and production'
    Write-Host 'Enter sudo and each Keycloak administrator password only at the terminal prompts.'
    Invoke-RootArchive 'configure-roles'
    $summary += 'JAUSI admin write setup succeeded in both environments. Sign in again to verify role management.'
    Write-Host 'Setup complete. Staging and production run the same reviewed application revision.'
} catch {
    $summary += 'JAUSI setup incomplete. See the terminal for the failed phase.'
    throw
} finally {
    if ($null -ne $remote) {
        ssh.exe @sshOptions -T $Server "rm -rf -- '$remote'" | Out-Null
    }
    if (Test-Path -LiteralPath $local) { Remove-Item -LiteralPath $local -Recurse -Force }
    try { Set-Clipboard -Value ($summary -join "`r`n") } catch { Write-Warning 'Could not copy the non-secret status to the clipboard.' }
}
