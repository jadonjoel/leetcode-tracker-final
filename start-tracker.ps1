param([switch]$NoBrowser, [switch]$Restart)

$ErrorActionPreference = 'Stop'
$appUrl = 'http://127.0.0.1:3000/'

function Test-Tracker {
    try {
        $response = Invoke-WebRequest -Uri $appUrl -UseBasicParsing -TimeoutSec 2
        return ($response.StatusCode -eq 200 -and $response.Content -match '<title>Loop - LeetCode tracker</title>')
    } catch {
        return $false
    }
}

$trackerRunning = Test-Tracker
if ($Restart -and $trackerRunning) {
    $listener = Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort 3000 -State Listen
    $runningTracker = Get-Process -Id $listener.OwningProcess
    if ($runningTracker.ProcessName -ne 'node') {
        throw 'The tracker on port 3000 is served by a different program. Close that program before restarting.'
    }
    Stop-Process -InputObject $runningTracker
    Wait-Process -InputObject $runningTracker -Timeout 5
    $trackerRunning = $false
}

if (-not $trackerRunning) {
    $nodePath = (Get-Command node -ErrorAction Stop).Source
    $serverProcess = Start-Process -FilePath $nodePath -ArgumentList 'local-server.js' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $PSScriptRoot 'server.log') -RedirectStandardError (Join-Path $PSScriptRoot 'server-error.log')
    $ready = $false
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        if (Test-Tracker) { $ready = $true; break }
        if ($serverProcess.HasExited) { break }
        Start-Sleep -Milliseconds 500
    }
    if (-not $ready) {
        throw "The app could not start. See server-error.log in $PSScriptRoot."
    }
}

if (-not $NoBrowser) { Start-Process $appUrl }
Write-Output "Tracker is ready at $appUrl"
