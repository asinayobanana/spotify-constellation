# 별자리 앱만 끈다 (재생 정보를 읽는 보조 프로그램은 앱이 닫히면 스스로 끝난다)
$root = Split-Path $PSScriptRoot
Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$root\runtime\*" } | Stop-Process -Force
Start-Sleep 3
$left = Get-CimInstance Win32_Process -Filter "Name='electron.exe' or Name='powershell.exe'" | Where-Object { $_.CommandLine -match 'spotify-constellation\\(runtime|media\.ps1)' }
"left running: $(@($left).Count)"
