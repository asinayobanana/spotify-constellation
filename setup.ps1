# 새 PC 에서 한 번만: 실행 파일(Electron)을 공식 배포처에서 받아 runtime/ 에 푼다
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$version = '40.9.1'
$runtime = Join-Path $PSScriptRoot 'runtime'
if (Test-Path (Join-Path $runtime 'electron.exe')) { Write-Host '이미 설치돼 있어.'; exit 0 }

$name = "electron-v$version-win32-x64.zip"
$base = "https://github.com/electron/electron/releases/download/v$version"
$zip = Join-Path $env:TEMP $name
Write-Host "Electron $version 받는 중 (100MB 남짓)..."
Invoke-WebRequest "$base/$name" -OutFile $zip -UseBasicParsing

# 받은 파일이 배포된 것과 같은지 확인
$sums = Join-Path $env:TEMP "electron-v$version-SHASUMS256.txt"
Invoke-WebRequest "$base/SHASUMS256.txt" -OutFile $sums -UseBasicParsing
$want = (Get-Content $sums | Where-Object { $_.EndsWith($name) }).Split(' ')[0]
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $want) { Remove-Item $zip; throw '받은 파일이 손상됐어. 다시 실행해줘.' }

Expand-Archive $zip -DestinationPath $runtime -Force
Remove-Item $zip, $sums
Write-Host '설치 끝.'
