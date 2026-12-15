# G3code: the installed T3 Code, drawn with G3code's interface (Windows).
# Saves a copy of T3 Code's database, refreshes the interface folder from the latest
# G3code release and opens T3 Code. Point T3 Code at that folder once, with
# View -> Use Custom Frontend... (tap Alt to show the menu).
$ErrorActionPreference = "Stop"

$repo = "gsemet/g3code"
$g3Home = if ($env:G3CODE_HOME) { $env:G3CODE_HOME } else { Join-Path $env:USERPROFILE ".g3code" }
$t3Home = if ($env:T3CODE_HOME) { $env:T3CODE_HOME } else { Join-Path $env:USERPROFILE ".t3" }
$t3Data = Join-Path $t3Home "userdata"
$frontend = Join-Path $g3Home "frontend"
$backups = Join-Path $g3Home "backups"
$keepBackups = 3

New-Item -ItemType Directory -Force $g3Home | Out-Null
$work = Join-Path $g3Home (".tmp." + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory $work | Out-Null

try {
  # Copy the sessions first. A running T3 Code keeps its recent writes in the -wal file, so take it too.
  $db = Join-Path $t3Data "statev2.sqlite"
  if (Test-Path $db) {
    New-Item -ItemType Directory -Force $backups | Out-Null
    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    try {
      foreach ($suffix in "", "-wal", "-shm") {
        $source = "$db$suffix"
        if (Test-Path $source) {
          Copy-Item $source (Join-Path $backups "statev2-$stamp.sqlite$suffix")
        }
      }
      Write-Host "g3: T3 Code sessions saved to $backups\statev2-$stamp.sqlite"
      Get-ChildItem $backups -Filter "statev2-*.sqlite" | Sort-Object Name -Descending |
        Select-Object -Skip $keepBackups | ForEach-Object {
          Remove-Item "$($_.FullName)*" -Force
        }
    } catch {
      Write-Warning "g3: could not save a copy of T3 Code's database: $_"
    }
  }

  $url = $null
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $releases = Invoke-RestMethod "https://api.github.com/repos/$repo/releases?per_page=10"
    $asset = $releases.assets | Where-Object { $_.name -eq "g3code-web.zip" } | Select-Object -First 1
    if ($asset) { $url = $asset.browser_download_url }
  } catch {
    Write-Warning "g3: could not reach GitHub: $_"
  }

  $urlFile = Join-Path $g3Home "frontend.url"
  $known = if (Test-Path $urlFile) { (Get-Content $urlFile -Raw).Trim() } else { "" }
  if (-not $url) {
    Write-Warning "g3: no G3code interface found online, keeping the current one"
  } elseif (-not (Test-Path (Join-Path $frontend "index.html")) -or $url -ne $known) {
    Write-Host "g3: downloading the interface"
    $zip = Join-Path $work "web.zip"
    Invoke-WebRequest $url -OutFile $zip
    Expand-Archive $zip (Join-Path $work "web")
    if (-not (Test-Path (Join-Path $work "web\index.html"))) {
      throw "g3: the download holds no interface"
    }
    if (Test-Path $frontend) { Remove-Item $frontend -Recurse -Force }
    Move-Item (Join-Path $work "web") $frontend
    Set-Content -NoNewline -Path $urlFile -Value $url
  }
  if (-not (Test-Path (Join-Path $frontend "index.html"))) { throw "g3: no interface to show" }

  $settingsFile = Join-Path $t3Data "desktop-settings.json"
  $escaped = $frontend.Replace("\", "\\")
  $isSet = (Test-Path $settingsFile) -and ((Get-Content $settingsFile -Raw).Contains($escaped))
  if (-not $isSet) {
    Set-Clipboard -Value $frontend
    Write-Host "g3: once, in T3 Code (tap Alt for the menu), choose View -> Use Custom Frontend... and paste:"
    Write-Host "    $frontend"
    Write-Host "    (already copied to the clipboard)"
    Write-Host ""
    Write-Host "g3: the same steps in short: View -> Use Custom Frontend... -> paste -> Trust and Use."
  }

  $app = Get-ChildItem (Join-Path $env:LOCALAPPDATA "Programs") -Directory -ErrorAction SilentlyContinue |
    ForEach-Object { Get-ChildItem $_.FullName -Filter "T3 Code*.exe" -ErrorAction SilentlyContinue } |
    Where-Object { $_.Name -notlike "Uninstall*" } | Select-Object -First 1
  # The data server keeps G3code's folders, colors and icons in ~/.g3code/data.json.
  $serverJs = Join-Path $frontend "g3code-server.mjs"
  $serverUp = $false
  try { $serverUp = (Invoke-RestMethod "http://127.0.0.1:37373/health" -TimeoutSec 2).name -eq "g3code-server" } catch {}
  if (-not $serverUp -and (Test-Path $serverJs)) {
    $env:G3CODE_HOME = $g3Home
    $node = Get-Command node -ErrorAction SilentlyContinue
    if ($node) {
      Start-Process $node.Source -ArgumentList "`"$serverJs`"" -WindowStyle Hidden
    } elseif ($app) {
      $env:ELECTRON_RUN_AS_NODE = "1"
      Start-Process $app.FullName -ArgumentList "`"$serverJs`"" -WindowStyle Hidden
      Remove-Item Env:ELECTRON_RUN_AS_NODE
    } else {
      Write-Warning "g3: no Node found to run the G3code data server, data stays in the browser"
    }
  }
  if ($app) {
    Start-Process $app.FullName
  } else {
    Write-Warning "g3: T3 Code was not found, open it yourself"
  }
} finally {
  Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
}
