$ErrorActionPreference = "Stop"

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
if ($Host.UI.RawUI -and $Host.UI.RawUI.WindowTitle) {
  $Host.UI.RawUI.WindowTitle = "Web Route PLAYER & EDITOR"
}

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$HostName = "127.0.0.1"
$Port = if ($env:PORT) { [int]$env:PORT } else { 4173 }

$ContentTypes = @{
  ".css" = "text/css; charset=utf-8"
  ".gpx" = "application/gpx+xml; charset=utf-8"
  ".html" = "text/html; charset=utf-8"
  ".ico" = "image/x-icon"
  ".jpeg" = "image/jpeg"
  ".jpg" = "image/jpeg"
  ".js" = "text/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".kml" = "application/vnd.google-earth.kml+xml; charset=utf-8"
  ".md" = "text/markdown; charset=utf-8"
  ".png" = "image/png"
  ".svg" = "image/svg+xml"
  ".webp" = "image/webp"
}

function Write-Response {
  param (
    [System.Net.Sockets.NetworkStream] $Stream,
    [string] $Status,
    [byte[]] $Body,
    [string] $ContentType
  )

  $Header = "HTTP/1.1 $Status`r`nContent-Type: $ContentType`r`nContent-Length: $($Body.Length)`r`nCache-Control: no-store`r`nReferrer-Policy: strict-origin-when-cross-origin`r`nConnection: close`r`n`r`n"
  $HeaderBytes = [Text.Encoding]::ASCII.GetBytes($Header)

  try {
    $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
    $Stream.Write($Body, 0, $Body.Length)
  } catch [System.IO.IOException] {
    # Browserul poate închide conexiunea dacă pagina a fost reîncărcată rapid.
    # Pentru serverul local este sigur să ignorăm acel răspuns întrerupt.
  } catch [System.ObjectDisposedException] {
  }
}

$Address = [System.Net.IPAddress]::Parse($HostName)
$Listener = [System.Net.Sockets.TcpListener]::new($Address, $Port)
$Listener.Start()

Write-Host "Web Route PLAYER & EDITOR ruleaza la http://$HostName`:$Port/"
Write-Host "Apasa Ctrl+C pentru oprire, sau inchide fereastra."

try {
  while ($true) {
    $Client = $Listener.AcceptTcpClient()

    try {
      $Stream = $Client.GetStream()
      $Reader = [System.IO.StreamReader]::new($Stream, [Text.Encoding]::ASCII, $false, 1024, $true)
      $RequestLine = $Reader.ReadLine()

      while ($Reader.Peek() -ge 0) {
        $HeaderLine = $Reader.ReadLine()
        if ([string]::IsNullOrEmpty($HeaderLine)) {
          break
        }
      }

      $Target = "/"
      if ($RequestLine -match "^[A-Z]+\s+([^\s]+)") {
        $Target = $Matches[1]
      }

      $PathOnly = ($Target -split "\?")[0]
      $RelativePath = [Uri]::UnescapeDataString($PathOnly.TrimStart("/"))
      if ([string]::IsNullOrWhiteSpace($RelativePath)) {
        $RelativePath = "index.html"
      }

      $FilePath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($Root, $RelativePath))

      if (-not $FilePath.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase)) {
        $Body = [Text.Encoding]::UTF8.GetBytes("Forbidden")
        Write-Response $Stream "403 Forbidden" $Body "text/plain; charset=utf-8"
        continue
      }

      if (-not [System.IO.File]::Exists($FilePath)) {
        $Body = [Text.Encoding]::UTF8.GetBytes("Not found")
        Write-Response $Stream "404 Not Found" $Body "text/plain; charset=utf-8"
        continue
      }

      $Extension = [System.IO.Path]::GetExtension($FilePath).ToLowerInvariant()
      $ContentType = if ($ContentTypes.ContainsKey($Extension)) { $ContentTypes[$Extension] } else { "application/octet-stream" }
      $Body = [System.IO.File]::ReadAllBytes($FilePath)
      Write-Response $Stream "200 OK" $Body $ContentType
    } catch {
      $Body = [Text.Encoding]::UTF8.GetBytes("Server error")
      Write-Response $Stream "500 Internal Server Error" $Body "text/plain; charset=utf-8"
    } finally {
      $Client.Close()
    }
  }
} finally {
  $Listener.Stop()
}
