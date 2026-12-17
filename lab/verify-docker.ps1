[CmdletBinding()]
param([ValidateRange(0, 10000)][int]$LoadOrders = 100)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$dockerCommand = Get-Command docker.exe -ErrorAction SilentlyContinue
$dockerExe = if ($dockerCommand) { $dockerCommand.Source } else {
    @(
        (Join-Path $env:LOCALAPPDATA 'Programs/DockerDesktop/resources/bin/docker.exe')
        (Join-Path $env:ProgramFiles 'Docker/Docker/resources/bin/docker.exe')
    ) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}
if (!$dockerExe) { throw 'Docker Desktop belum tersedia. Aktifkan WSL 2 dan mulai Docker Desktop sebelum menjalankan tes.' }
if ($env:DOCKER_HOST) { throw 'Kosongkan DOCKER_HOST pada terminal lab agar tes hanya memakai engine lokal.' }

function Invoke-Docker {
    & $dockerExe @args
    if ($LASTEXITCODE -ne 0) { throw "Docker gagal pada perintah $($args[0]) (kode $LASTEXITCODE)." }
}

$endpoint = Invoke-Docker context inspect --format '{{(index .Endpoints "docker").Host}}'
if ($endpoint -notmatch '^npipe:////\./pipe/') { throw 'Pilih konteks Docker Desktop lokal sebelum menjalankan tes.' }
if ((Invoke-Docker info --format '{{.OSType}}') -ne 'linux') { throw 'Docker Desktop harus menjalankan Linux containers.' }
Invoke-Docker compose version

$composeArgs = @('compose','--project-name','busipit-lab','--env-file','lab/.env','-f','lab/compose.yaml')
function Invoke-Lab {
    Invoke-Docker @composeArgs @args
}

function Wait-Replicas {
    param([string[]]$Expected)
    for ($attempt = 0; $attempt -lt 25; $attempt++) {
        $seen = @()
        for ($i = 0; $i -lt 4; $i++) {
            try {
                $response = Invoke-WebRequest -Uri "$base/healthz" -TimeoutSec 2 -UseBasicParsing
                $who = [string]($response.Headers['X-Instance-ID'] | Select-Object -First 1)
                if ($response.StatusCode -eq 200 -and $who) { $seen += $who }
            } catch {}
        }
        if ($seen.Count -eq 4 -and !(Compare-Object ($seen | Sort-Object -Unique) ($Expected | Sort-Object))) {
            return
        }
        Start-Sleep -Milliseconds 750
    }
    throw "Gateway belum melayani dari replika yang diharapkan: $($Expected -join ', ')."
}

function Invoke-Smoke {
    param([string]$Instance)
    $nodeArgs = @('lab/smoke.mjs',$base,'--worker')
    if ($Instance) { $nodeArgs += $Instance }
    $password | node @nodeArgs
    if ($LASTEXITCODE -ne 0) { throw 'Smoke test Docker gagal.' }
}

Push-Location -LiteralPath $repo
$savedEncoding = $OutputEncoding
try {
    $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $secure = Read-Host 'Kata sandi admin lab (buat minimal 12 karakter jika lab/.env belum ada)' -AsSecureString
    $password = [System.Net.NetworkCredential]::new('', $secure).Password
    if (!(Test-Path -LiteralPath 'lab/.env' -PathType Leaf)) {
        $password | node lab/setup-env.mjs
        if ($LASTEXITCODE -ne 0) { throw 'lab/.env belum berhasil dibuat.' }
    }
    $filePort = node -e "const e=require('node:util').parseEnv(require('node:fs').readFileSync('lab/.env','utf8')); console.log(e.BUSIPIT_LAB_PORT || '8080');"
    if ($LASTEXITCODE -ne 0) { throw 'Tidak bisa membaca port lab.' }
    $port = if ($env:BUSIPIT_LAB_PORT) { $env:BUSIPIT_LAB_PORT } else { $filePort }
    if ($port -notmatch '^\d{1,5}$' -or [int]$port -lt 1 -or [int]$port -gt 65535) { throw 'Port lab tidak valid.' }
    $base = "http://127.0.0.1:$port"

    Invoke-Lab config --quiet
    Invoke-Lab up -d --build --wait --wait-timeout 180 --scale worker=2
    Wait-Replicas -Expected @('app-a','app-b')
    Invoke-Smoke

    $proofSql = "SELECT payload->>'proofId' FROM voucher_records WHERE kind='orders' AND payload->>'method'='QRIS' AND payload->'customer'->>'customerName'='Pelanggan Simulasi' AND payload ? 'proofId' ORDER BY (payload->>'confirmedAt')::bigint DESC LIMIT 1;"
    $proof = Invoke-Lab exec -T db psql -U busipit_lab -d voucher_qa_busipit -v ON_ERROR_STOP=1 -Atc $proofSql
    if ($proof -notmatch '^[a-f0-9]{48}$') { throw 'Bukti simulasi belum ditemukan di PostgreSQL.' }

    try {
        Invoke-Lab stop app-a
        Wait-Replicas -Expected @('app-b')
        Invoke-Smoke -Instance 'app-b'
        $photo = Invoke-WebRequest -Uri "$base/proof/$proof" -UseBasicParsing -TimeoutSec 5
        if ($photo.StatusCode -ne 200 -or [string]($photo.Headers['X-Instance-ID'] | Select-Object -First 1) -ne 'app-b') {
            throw 'App B gagal membaca bukti yang tersimpan sebelum failover.'
        }
    } finally {
        Invoke-Lab start app-a
    }
    Wait-Replicas -Expected @('app-a','app-b')

    if ($LoadOrders -gt 0) {
        $load = node lab/load.mjs $base $LoadOrders 10 20 mixed
        $loadStatus = $LASTEXITCODE
        $load = $load | Out-String | ConvertFrom-Json
        if ($load.run -notmatch '^load-[a-f0-9]{8}-[a-f0-9]{3}$') { throw 'ID uji beban tidak valid.' }
        $countSql = "SELECT count(*) FROM voucher_records WHERE kind='orders' AND payload->>'status'='confirmed' AND payload->>'key' LIKE '$($load.run)-%';"
        $count = Invoke-Lab exec -T db psql -U busipit_lab -d voucher_qa_busipit -v ON_ERROR_STOP=1 -Atc $countSql
        $load | Add-Member -NotePropertyName postgresConfirmed -NotePropertyValue ([int]$count)
        New-Item -Path '.data/lab' -ItemType Directory -Force | Out-Null
        $load | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath '.data/lab/docker-load.json' -Encoding UTF8
        $load | ConvertTo-Json -Depth 5
        if ($loadStatus -ne 0 -or $load.uniqueConfirmed -ne $LoadOrders -or [int]$count -ne $LoadOrders) {
            throw 'Jumlah checkout berhasil tidak cocok dengan target atau PostgreSQL.'
        }
    }
    Invoke-Lab ps
    Write-Output 'PASS Docker Compose, smoke, worker, failover, dan pemulihan dua replika.'
} finally {
    $password = $null
    $OutputEncoding = $savedEncoding
    Pop-Location
}
