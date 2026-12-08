# Run from Windows PowerShell; requires owner-configured SSH alias novara-db.
# Never closes unrelated processes or changes server settings.
$ErrorActionPreference = 'Stop'
$port = 15432
$aliasName = 'novara-db'
$ssh = (Get-Command ssh.exe -ErrorAction Stop).Source
$logDir = Join-Path $env:LOCALAPPDATA 'NovaraHipmi\Tunnel'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
function Get-Listener {
    @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}
function Test-ManagedListener($listeners) {
    if ($listeners.Count -ne 1 -or $listeners[0].LocalAddress -ne '127.0.0.1') { return $false }
    $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($listeners[0].OwningProcess)" -ErrorAction Stop
    return ($null -ne $p -and $p.Name -eq 'ssh.exe' -and $p.CommandLine -match '(?:^|\s)novara-db(?:\s|$)')
}
$mutex = New-Object System.Threading.Mutex($false, 'Local\NovaraHipmiDbTunnel15432')
$locked = $false
try {
    try { $locked = $mutex.WaitOne(30000) } catch [System.Threading.AbandonedMutexException] { $locked = $true }
    if (-not $locked) { throw 'Another tunnel check is running. Retry later.' }
    $listeners = @(Get-Listener)
    if ($listeners.Count -gt 0) {
        if (-not (Test-ManagedListener $listeners)) { throw 'Port 15432 is already in use by an unmanaged listener. Owner must inspect/close the old tunnel; no process was stopped.' }
        Write-Output 'TUNNEL_LISTENING: 127.0.0.1:15432 (existing)'
        return
    }
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
    $errLog = Join-Path $logDir "$stamp.stderr.log"
    $outLog = Join-Path $logDir "$stamp.stdout.log"
    $process = Start-Process -FilePath $ssh -ArgumentList @('-N','-T','-o','BatchMode=yes','-o','ExitOnForwardFailure=yes','-o','StrictHostKeyChecking=yes',$aliasName) -WindowStyle Hidden -RedirectStandardError $errLog -RedirectStandardOutput $outLog -PassThru
    for ($i=0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 500
        $process.Refresh()
        if ($process.HasExited) { throw "SSH exited ($($process.ExitCode)). Review $errLog locally; do not disclose secrets." }
        $listeners = @(Get-Listener)
        if ($listeners.Count -gt 0) {
            if (-not (Test-ManagedListener $listeners) -or $listeners[0].OwningProcess -ne $process.Id) { throw 'Unexpected listener detected; stop and ask owner.' }
            Write-Output 'TUNNEL_LISTENING: 127.0.0.1:15432 (started)'
            return
        }
    }
    if (-not $process.HasExited) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue }
    throw "SSH did not bind in time. Review $errLog locally."
} catch {
    Write-Error $_.Exception.Message -ErrorAction Continue
    exit 1
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
# Listening is not proof of PostgreSQL connectivity; validate separately with Prisma.
