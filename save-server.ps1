# save-server.ps1 — 本機上傳端點（TcpListener，不需管理員權限）
# 用途：讓遊戲頁把 window.__saveText 直接 POST 存回 dist/，避開對話截斷
# 用法：powershell -ExecutionPolicy Bypass -File save-server.ps1
# 上傳：POST http://127.0.0.1:8098/upload?name=<檔名>  (Content-Type: text/plain)
# 停止：GET http://127.0.0.1:8098/quit
$port = 8098
$root = Join-Path (Get-Location) 'dist'
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $port)
$listener.Start()
Write-Output "save-server listening on 127.0.0.1:$port root=$root"
while ($true) {
  $client = $listener.AcceptTcpClient()
  $rawpath = '/'
  try {
    $stream = $client.GetStream()
    $hbuf = New-Object System.Collections.Generic.List[byte]
    $b = New-Object byte[] 1
    while ($true) {
      $n = $stream.Read($b, 0, 1)
      if ($n -le 0) { break }
      $hbuf.Add($b[0])
      $c = $hbuf.Count
      if ($c -ge 4 -and $hbuf[$c-4] -eq 13 -and $hbuf[$c-3] -eq 10 -and $hbuf[$c-2] -eq 13 -and $hbuf[$c-1] -eq 10) { break }
      if ($c -gt 65536) { break }
    }
    $head = [System.Text.Encoding]::ASCII.GetString($hbuf.ToArray())
    $lines = $head -split "`r`n"
    $parts = $lines[0] -split ' '
    $method = $parts[0]
    $rawpath = $parts[1]
    $len = 0
    foreach ($l in $lines) { if ($l -match '^Content-Length:\s*(\d+)') { $len = [int]$Matches[1] } }
    $body = New-Object byte[] $len
    $got = 0
    while ($got -lt $len) { $r = $stream.Read($body, $got, $len - $got); if ($r -le 0) { break }; $got += $r }
    $respBody = 'ok'
    if ($method -eq 'POST' -and $rawpath -like '/upload*') {
      $name = 'upload.bin'
      if ($rawpath -match 'name=([^& ]+)') { $name = [Uri]::UnescapeDataString($Matches[1]) }
      $safe = [IO.Path]::GetFileName($name)
      if ([string]::IsNullOrEmpty($safe)) { $safe = 'upload.bin' }
      [IO.File]::WriteAllBytes((Join-Path $root $safe), $body)
      $respBody = "saved $safe ($got bytes)"
    } elseif ($rawpath -like '/quit*') {
      $respBody = 'bye'
    }
    $rb = [System.Text.Encoding]::UTF8.GetBytes($respBody)
    $hdr = "HTTP/1.1 200 OK`r`nAccess-Control-Allow-Origin: *`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($rb.Length)`r`nConnection: close`r`n`r`n"
    $hb = [System.Text.Encoding]::ASCII.GetBytes($hdr)
    $stream.Write($hb, 0, $hb.Length)
    $stream.Write($rb, 0, $rb.Length)
    $stream.Flush()
  } finally { $client.Close() }
  if ($rawpath -like '/quit*') { break }
}
$listener.Stop()
Write-Output 'save-server stopped'
