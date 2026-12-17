# Простейший статический сервер для разработки BOX BRAWL (TcpListener, работает в песочнице).
# Запуск:  .\serve.ps1 [-Port 8383]
param([int]$Port = 8383)

$root = $PSScriptRoot
if (-not $root) { $root = (Get-Location).Path }
$rootFull = [System.IO.Path]::GetFullPath($root)

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.mjs'  = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.svg'  = 'image/svg+xml'
  '.ico'  = 'image/x-icon'
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
try {
  $listener.Start()
} catch {
  Write-Host "Не удалось занять порт $Port : $_"
  exit 1
}

Write-Host "BOX BRAWL: http://localhost:$Port/   (корень: $rootFull)"
Write-Host "Остановка: Ctrl+C"

while ($true) {
  $client = $listener.AcceptTcpClient()
  try {
    $client.NoDelay = $true
    $stream = $client.GetStream()
    $stream.ReadTimeout = 5000
    $buf = New-Object byte[] 16384
    $n = $stream.Read($buf, 0, $buf.Length)
    if ($n -le 0) { continue }
    $request = [System.Text.Encoding]::UTF8.GetString($buf, 0, $n)
    $firstLine = ($request -split "`r`n")[0]
    $parts = $firstLine -split ' '
    $path = if ($parts.Length -ge 2) { $parts[1] } else { '/' }
    if ($path -eq '/') { $path = '/index.html' }
    # Декодирование %- escape и защита от path traversal
    $path = [System.Uri]::UnescapeDataString($path.Split('?')[0])
    $rel = ($path.TrimStart('/') -replace '/', '\')
    $full = [System.IO.Path]::GetFullPath((Join-Path $rootFull $rel))

    $status = '200 OK'
    $ctype = 'application/octet-stream'
    $body = $null
    if ($full.StartsWith($rootFull) -and (Test-Path -LiteralPath $full -PathType Leaf)) {
      $ext = [System.IO.Path]::GetExtension($full).ToLower()
      if ($mime.ContainsKey($ext)) { $ctype = $mime[$ext] }
      $body = [System.IO.File]::ReadAllBytes($full)
    } else {
      $status = '404 Not Found'
      $ctype = 'text/plain; charset=utf-8'
      $body = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found')
    }

    $header = "HTTP/1.1 $status`r`nContent-Type: $ctype`r`nContent-Length: $($body.Length)`r`nConnection: close`r`nCache-Control: no-store`r`n`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $stream.Write($headerBytes, 0, $headerBytes.Length)
    $stream.Write($body, 0, $body.Length)
    $stream.Flush()
    Write-Host "$($client.Client.RemoteEndPoint) $path -> $status ($($body.Length) b)"
  } catch {
    # игнорируем обрывы соединений
  } finally {
    try { $client.Close() } catch {}
  }
}
