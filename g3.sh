#!/usr/bin/env bash
# G3code: the installed T3 Code, drawn with G3code's interface (macOS and Linux).
# Refreshes the interface folder from the latest G3code release (checked at most once an
# hour) and opens T3 Code. Point T3 Code at that folder once, with
# View → Use Custom Frontend…
set -euo pipefail

repo="gsemet/g3code"
home="${G3CODE_HOME:-$HOME/.g3code}"
t3_data="${T3CODE_HOME:-$HOME/.t3}/userdata"
frontend="$home/frontend"

mkdir -p "$home"
work="$(mktemp -d "$home/.tmp.XXXXXX")"
trap 'rm -rf "$work"' EXIT

check="$home/frontend.checked"
if [ -f "$frontend/index.html" ] && [ -n "$(find "$check" -mmin -60 2>/dev/null)" ]; then
  :
else
  url="$(curl -fsSL "https://api.github.com/repos/$repo/releases?per_page=10" |
    grep -o '"browser_download_url": *"[^"]*/g3code-web\.zip"' | head -n 1 | cut -d'"' -f4 || true)"
  if [ -z "$url" ]; then
    echo "g3: no G3code interface found online, keeping the current one" >&2
  else
    touch "$check"
    if [ ! -f "$frontend/index.html" ] || [ "$url" != "$(cat "$home/frontend.url" 2>/dev/null)" ]; then
      echo "g3: downloading the interface"
      curl -fL --progress-bar "$url" -o "$work/web.zip"
      expected="$(curl -fsSL "$url.sha256" | tr -d '[:space:]' | tr 'A-F' 'a-f')"
      if command -v sha256sum >/dev/null; then
        actual="$(sha256sum "$work/web.zip" | cut -d' ' -f1)"
      else
        actual="$(shasum -a 256 "$work/web.zip" | cut -d' ' -f1)"
      fi
      [ -n "$expected" ] && [ "$expected" = "$actual" ] ||
        { echo "g3: the download does not match its checksum, nothing was installed" >&2; exit 1; }
      unzip -q "$work/web.zip" -d "$work/web"
      [ -f "$work/web/index.html" ] || { echo "g3: the download holds no interface" >&2; exit 1; }
      rm -rf "$frontend"
      mv "$work/web" "$frontend"
      printf '%s' "$url" >"$home/frontend.url"
    fi
  fi
fi
[ -f "$frontend/index.html" ] || { echo "g3: no interface to show" >&2; exit 1; }

if ! grep -qF "$frontend" "$t3_data/desktop-settings.json" 2>/dev/null; then
  echo "g3: once, in T3 Code, choose View → Use Custom Frontend… and paste:"
  echo "    $frontend"
  for copier in pbcopy wl-copy "xclip -selection clipboard"; do
    if command -v "${copier%% *}" >/dev/null; then
      printf '%s' "$frontend" | $copier && echo "    (already copied to the clipboard)"
      break
    fi
  done
fi

if [ "$(uname -s)" = "Darwin" ]; then
  app="$(ls -d /Applications/"T3 Code"*.app "$HOME/Applications/T3 Code"*.app 2>/dev/null | head -n 1 || true)"
  if [ -n "$app" ]; then
    open "$app"
  else
    echo "g3: T3 Code is not in Applications, open it yourself" >&2
  fi
else
  echo "g3: open T3 Code"
fi
