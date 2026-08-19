# Zero-dependency static file server (.NET HttpListener)
$root = $PSScriptRoot
$port = 8910
$prefix = "http://localhost:$port/"
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)
$listener.Start()
Write-Host "Serving $root at $prefix"

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.json' = 'application/json'
  '.png'  = 'image/png'
  '.svg'  = 'image/svg+xml'
  '.woff2'= 'font/woff2'
}

while ($listener.IsListening) {
  try { $ctx = $listener.GetContext() } catch { break }
  $req = $ctx.Request
  $resp = $ctx.Response
  $urlPath = $req.Url.AbsolutePath
  if ($urlPath -eq '/') { $urlPath = '/index.html' }
  $rel = $urlPath.TrimStart('/').Replace('/', '\')
  $file = Join-Path $root $rel
  if ((Test-Path $file -PathType Leaf)) {
    $ext = [System.IO.Path]::GetExtension($file).ToLower()
    $ct = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
    $bytes = [System.IO.File]::ReadAllBytes($file)
    $resp.ContentType = $ct
    $resp.ContentLength64 = $bytes.Length
    $resp.OutputStream.Write($bytes, 0, $bytes.Length)
    Write-Host "200 $urlPath ($($bytes.Length) bytes)"
  } else {
    $resp.StatusCode = 404
    $resp.ContentType = 'text/plain'
    $body = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $urlPath")
    $resp.ContentLength64 = $body.Length
    $resp.OutputStream.Write($body, 0, $body.Length)
    Write-Host "404 $urlPath"
  }
  $resp.Close()
}
