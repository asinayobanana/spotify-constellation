# 앱을 껐다 켠다
$root = Split-Path $PSScriptRoot
Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$root\runtime\*" } | Stop-Process -Force
Start-Sleep 2
Start-Process "$root\runtime\electron.exe" -ArgumentList "`"$root`"" -WorkingDirectory $root
'restarted'
