# 윈도우가 알려 주는 스포티파이 재생 상태를 한 줄 JSON 으로 계속 내보내고, 표준 입력의 조작 명령을 실행한다.
# 서버에 묻지 않으므로 요청 제한(429)이 없다. 명령: play / pause / next / prev / seek <초>
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Wait-Op($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); if (-not $t.Wait(3000)) { throw 'timeout' }; $t.Result }
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
# 윈도우 스트림은 PowerShell 이 형식을 몰라 봐서 변환 함수를 직접 불러야 한다
$asRead = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [Type[]]@([Windows.Storage.Streams.IInputStream]))
$manager = Wait-Op ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])

$stdin = [Console]::OpenStandardInput()
$reader = New-Object System.IO.StreamReader $stdin
$pending = $reader.ReadLineAsync()
$track = ''; $art = $null; $tries = 0

while ($true) {
  try {
    $s = $manager.GetSessions() | Where-Object { $_.SourceAppUserModelId -match 'Spotify' } | Select-Object -First 1
    while ($pending.IsCompleted) {
      $line = $pending.Result
      if ($null -eq $line) { exit } # 앱이 닫혔다
      $cmd, $arg = $line -split ' '
      if ($s) {
        $op = switch ($cmd) {
          'play' { $s.TryPlayAsync() }
          'pause' { $s.TryPauseAsync() }
          'next' { $s.TrySkipNextAsync() }
          'prev' { $s.TrySkipPreviousAsync() }
          'seek' { $s.TryChangePlaybackPositionAsync([long]([double]$arg * 10000000)) }
        }
        if ($op) { $null = Wait-Op $op ([bool]) }
      }
      $pending = $reader.ReadLineAsync()
    }
    if (-not $s) { '{"track":null}' }
    else {
      $p = Wait-Op ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $time = $s.GetTimelineProperties()
      $playing = $s.GetPlaybackInfo().PlaybackStatus -eq 'Playing'
      $pos = $time.Position.TotalSeconds
      if ($playing) { $pos += [Math]::Max(0.0, ([DateTimeOffset]::Now - $time.LastUpdatedTime).TotalSeconds) }
      $key = "$($p.Title)|$($p.Artist)"
      $fresh = $key -ne $track
      if ($fresh) { $track = $key; $art = $null; $tries = 0 }
      # 앨범 그림은 곡이 바뀐 직후 늦게 올 수 있어 몇 번 다시 읽는다
      $send = $null
      if ($p.Thumbnail -and ($tries -lt 1 -or $tries -eq 4)) {
        try {
          $stream = Wait-Op ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
          $mem = New-Object System.IO.MemoryStream
          $asRead.Invoke($null, @($stream)).CopyTo($mem)
          $data = [Convert]::ToBase64String($mem.ToArray())
          if ($data -ne $art) { $art = $data; $send = "data:image/png;base64,$data" }
        } catch { [Console]::Error.WriteLine('art: ' + $_.Exception.Message) }
      }
      $tries++
      ConvertTo-Json -Compress @{ track = $key; title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle; duration = $time.EndTime.TotalSeconds; playing = $playing; progress = $pos; art = $send }
    }
    [Console]::Out.Flush()
  } catch { [Console]::Error.WriteLine($_.Exception.Message) }
  Start-Sleep -Milliseconds 400
}
