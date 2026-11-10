# Minimal local static server for smoke tests (GET/HEAD only, no caching).
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File serve-static.ps1 <port>
param([int]$port = 8123)
$root = Join-Path $PSScriptRoot 'dist'
$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.htm' = 'text/html; charset=utf-8';
  '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8';
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json';
  '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.glb' = 'model/gltf-binary';
  '.bin' = 'application/octet-stream'; '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'
}
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
$listener.Start()
Write-Output "static serving $root on 127.0.0.1:$port"
try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $stream = $client.GetStream()
      $reader = [System.IO.StreamReader]::new($stream)
      $requestLine = $reader.ReadLine()
      if (-not $requestLine) { continue }
      $parts = $requestLine -split ' '
      $method = $parts[0]; $rawPath = $parts[1]
      # drain headers
      while (($line = $reader.ReadLine()) -ne $null -and $line -ne '') { }
      $path = ($rawPath -split '\?')[0]
      [string]$decoded = [System.Uri]::UnescapeDataString($path).Replace('/', '\')
      $full = Join-Path $root $decoded.TrimStart('\')
      if ($decoded -eq '\' -or $decoded -eq '') { $full = Join-Path $root 'fine.html' }
      if (($method -eq 'GET' -or $method -eq 'HEAD') -and (Test-Path $full -PathType Leaf)) {
        $bytes = [System.IO.File]::ReadAllBytes($full)
        $ext = [System.IO.Path]::GetExtension($full).ToLower()
        $ct = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
        $header = "HTTP/1.1 200 OK`r`nContent-Type: $ct`r`nContent-Length: $($bytes.Length)`r`nConnection: close`r`n`r`n"
        $hbytes = [System.Text.Encoding]::ASCII.GetBytes($header)
        $stream.Write($hbytes, 0, $hbytes.Length)
        if ($method -eq 'GET') { $stream.Write($bytes, 0, $bytes.Length) }
      } else {
        $body = [System.Text.Encoding]::UTF8.GetBytes('not found')
        $header = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n"
        $hbytes = [System.Text.Encoding]::ASCII.GetBytes($header)
        $stream.Write($hbytes, 0, $hbytes.Length)
        $stream.Write($body, 0, $body.Length)
      }
      $stream.Flush()
    } catch { } finally { $client.Close() }
  }
} finally { $listener.Stop() }
