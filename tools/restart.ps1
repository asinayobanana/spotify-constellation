# 앱을 껐다 켠다. 터미널에서 직접 실행해야 실제 로그인 정보를 쓴다
$root = Split-Path $PSScriptRoot
Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$root\runtime\*" } | Stop-Process -Force
Start-Sleep 2
Remove-Item 'C:\Users\asina\AppData\Local\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\spotify-constellation\spotify.bin' -ErrorAction SilentlyContinue
Start-Process "$root\runtime\electron.exe" -ArgumentList "`"$root`"" -WorkingDirectory $root
'restarted'
