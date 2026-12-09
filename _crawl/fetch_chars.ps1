$ErrorActionPreference = 'Continue'
$UA = 'hvv-ACGN100b-local/1.0 (personal offline copy research)'
$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root '_crawl\chars'
New-Item -ItemType Directory -Force $outDir | Out-Null
$ids = Get-Content (Join-Path $PSScriptRoot 'new_ids.txt') | Where-Object { $_ -match '^\d+$' }
Write-Output ("works: " + $ids.Count)
$done = 0
for ($i = 0; $i -lt $ids.Count; $i += 10) {
    $batch = $ids[$i..([Math]::Min($i + 9, $ids.Count - 1))]
    $jobs = @()
    foreach ($id in $batch) {
        $jobs += Start-Job -ScriptBlock {
            param($id, $outDir, $UA)
            $out = Join-Path $outDir ($id + '.json')
            if ((Test-Path $out) -and (Get-Item $out).Length -gt 100) { return }
            for ($try = 1; $try -le 4; $try++) {
                & curl.exe -sS -x http://127.0.0.1:7890 -A $UA --max-time 40 -o $out "https://api.bgm.tv/v0/subjects/$id/characters?limit=100" 2>$null
                $t = ''
                if (Test-Path $out) { $t = Get-Content $out -Raw }
                if ($t.Length -gt 90 -and $t -notmatch 'Internal Server Error' -and $t -notmatch 'Not Found') { break }
                Start-Sleep -Milliseconds 700
            }
        } -ArgumentList $id, $outDir, $UA
    }
    $jobs | Wait-Job -Timeout 120 | Out-Null
    $jobs | Remove-Job -Force -ErrorAction SilentlyContinue
    $done += $batch.Count
    if ($done % 100 -lt 10) { Write-Output ("progress " + $done + " / " + $ids.Count) }
}
$count = (Get-ChildItem $outDir -Filter *.json).Count
Write-Output ("done, files: " + $count)
