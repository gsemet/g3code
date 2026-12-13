# G3code: the installed T3 Code, drawn with G3code's interface (Windows).
# Refreshes the interface folder from the latest G3code release (checked at most once an
# hour) and opens T3 Code. Point T3 Code at that folder once, with
# View -> Use Custom Frontend... (tap Alt to show the menu).
$ErrorActionPreference = "Stop"

$repo = "gsemet/g3code"
$g3Home = if ($env:G3CODE_HOME) { $env:G3CODE_HOME } else { Join-Path $env:USERPROFILE ".g3code" }
$t3Home = if ($env:T3CODE_HOME) { $env:T3CODE_HOME } else { Join-Path $env:USERPROFILE ".t3" }
$t3Data = Join-Path $t3Home "userdata"
$frontend = Join-Path $g3Home "frontend"

New-Item -ItemType Directory -Force $g3Home | Out-Null
$work = Join-Path $g3Home (".tmp." + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory $work | Out-Null

try {
  $urlFile = Join-Path $g3Home "frontend.url"
  $checkFile = Join-Path $g3Home "frontend.checked"
  $known = if (Test-Path $urlFile) { (Get-Content $urlFile -Raw).Trim() } else { "" }
  $haveFrontend = Test-Path (Join-Path $frontend "index.html")
  $recent = (Test-Path $checkFile) -and ((Get-Date) - (Get-Item $checkFile).LastWriteTime).TotalMinutes -lt 60
  if (-not ($haveFrontend -and $recent)) {
    $url = $null
    try {
      [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
      $releases = Invoke-RestMethod "https://api.github.com/repos/$repo/releases?per_page=10"
      $asset = $releases.assets | Where-Object { $_.name -eq "g3code-web.zip" } | Select-Object -First 1
      if ($asset) { $url = $asset.browser_download_url }
      Set-Content -NoNewline -Path $checkFile -Value (Get-Date -Format o)
    } catch {
      Write-Warning "g3: could not reach GitHub: $_"
    }
    if (-not $url) {
      Write-Warning "g3: no G3code interface found online, keeping the current one"
    } elseif (-not $haveFrontend -or $url -ne $known) {
      Write-Host "g3: downloading the interface"
      $zip = Join-Path $work "web.zip"
      Invoke-WebRequest $url -OutFile $zip
      $expected = (Invoke-RestMethod "$url.sha256").ToString().Trim().ToLower()
      if ((Get-FileHash $zip -Algorithm SHA256).Hash.ToLower() -ne $expected) {
        throw "g3: the download does not match its checksum, nothing was installed"
      }
      Expand-Archive $zip (Join-Path $work "web")
      if (-not (Test-Path (Join-Path $work "web\index.html"))) {
        throw "g3: the download holds no interface"
      }
      if (Test-Path $frontend) { Remove-Item $frontend -Recurse -Force }
      Move-Item (Join-Path $work "web") $frontend
      Set-Content -NoNewline -Path $urlFile -Value $url
    }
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
  if ($app) {
    Start-Process $app.FullName
  } else {
    Write-Warning "g3: T3 Code was not found, open it yourself"
  }
} finally {
  Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
}
