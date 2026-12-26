# Run from the reviewed checkout after deployment. Only fixed status lines go to the clipboard.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Server,
    [ValidateSet('staging','production','both')][string]$Target = 'both'
)
$ErrorActionPreference = 'Stop'
if ($Server -notmatch '^jausi-admin@[a-zA-Z0-9.:-]+$') { throw 'Expected jausi-admin@host' }
$options = @('-o','IdentityFile=none','-o','IdentitiesOnly=no','-o','StrictHostKeyChecking=yes')
$files = @('owner_console.py','backup.py','app_identity_edge_plan.py',
    'prepare-staging-role-mapper.py','compose.production-app-identity.yml')
$targets = if ($Target -eq 'both') { 'staging','production' } else { $Target }
$summary = @("Jausi OWNER | $Target | $(Get-Location)")
try {
    $dir = ssh.exe @options -T $Server 'umask 077 && mktemp -d /tmp/jausi-owner.XXXXXXXX'
    if ($LASTEXITCODE -ne 0 -or $dir -isnot [string] -or $dir -cnotmatch '^/tmp/jausi-owner\.[A-Za-z0-9]{8}$') {
        throw 'Private upload directory unavailable'
    }
    $sources = foreach ($file in $files) { Join-Path $PSScriptRoot $file }
    scp.exe @options -q @sources "${Server}:$dir/"
    if ($LASTEXITCODE -ne 0) { throw 'Upload failed' }
    $checks = foreach ($file in $files) {
        $digest = (Get-FileHash -LiteralPath (Join-Path $PSScriptRoot $file) -Algorithm SHA256).Hash.ToLowerInvariant()
        "'$digest  $file'"
    }
    foreach ($environment in $targets) {
        Write-Host "Jausi $environment | sudo, verified Google email, then Keycloak admin password"
        $verify = "printf '%s\n' $($checks -join ' ') | sha256sum --check --status"
        ssh.exe @options -t $Server "cd $dir && $verify && sudo /usr/bin/python3 -EsB owner_console.py $environment"
        $code = $LASTEXITCODE
        $summary += "$environment | Exit $code"
        $lines = ssh.exe @options -T $Server "cat $dir/status-$environment"
        $summary += @($lines | Where-Object { $_ -cmatch '^JAUSI [a-zA-Z0-9 .:_(),/-]+$' })
        if ($code -ne 0) { throw "Stopped on $environment. See the JAUSI STOP phase above." }
    }
} finally {
    Set-Clipboard -Value ($summary -join "`r`n")
    Write-Host 'Status copied to clipboard.'
}
