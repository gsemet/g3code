#!/usr/bin/env bash
# G3code: the installed T3 Code, drawn with G3code's interface (macOS and Linux).
# Saves a copy of T3 Code's database, refreshes the interface folder from the latest
# G3code release and opens T3 Code. Point T3 Code at that folder once, with
# View → Use Custom Frontend…
set -euo pipefail

repo="gsemet/g3code"
home="${G3CODE_HOME:-$HOME/.g3code}"
t3_data="${T3CODE_HOME:-$HOME/.t3}/userdata"
frontend="$home/frontend"
backups="$home/backups"
keep_backups=3

mkdir -p "$home"
work="$(mktemp -d "$home/.tmp.XXXXXX")"
trap 'rm -rf "$work"' EXIT

# Copy the sessions first: T3 Code may be running, so this uses SQLite's online backup.
if [ -f "$t3_data/statev2.sqlite" ] && command -v sqlite3 >/dev/null; then
  mkdir -p "$backups"
  chmod 700 "$backups"
  if sqlite3 -readonly "$t3_data/statev2.sqlite" ".backup '$work/backup.sqlite'"; then
    saved="$backups/statev2-$(date +%Y%m%d-%H%M%S).sqlite"
    mv "$work/backup.sqlite" "$saved"
    echo "g3: T3 Code sessions saved to $saved"
    ls -1t "$backups"/statev2-*.sqlite | tail -n "+$((keep_backups + 1))" |
      while read -r old; do rm -f "$old"; done
  else
    echo "g3: could not save a copy of T3 Code's database" >&2
  fi
fi

url="$(curl -fsSL "https://api.github.com/repos/$repo/releases?per_page=10" |
  grep -o '"browser_download_url": *"[^"]*/g3code-web\.zip"' | head -n 1 | cut -d'"' -f4 || true)"
if [ -z "$url" ]; then
  echo "g3: no G3code interface found online, keeping the current one" >&2
elif [ ! -f "$frontend/index.html" ] || [ "$url" != "$(cat "$home/frontend.url" 2>/dev/null)" ]; then
  echo "g3: downloading the interface"
  curl -fL --progress-bar "$url" -o "$work/web.zip"
  unzip -q "$work/web.zip" -d "$work/web"
  [ -f "$work/web/index.html" ] || { echo "g3: the download holds no interface" >&2; exit 1; }
  rm -rf "$frontend"
  mv "$work/web" "$frontend"
  printf '%s' "$url" >"$home/frontend.url"
fi
[ -f "$frontend/index.html" ] || { echo "g3: no interface to show" >&2; exit 1; }

if ! grep -qF "$frontend" "$t3_data/desktop-settings.json" 2>/dev/null; then
  echo "g3: once, in T3 Code, choose View → Use Custom Frontend… and paste:"
  echo "    $frontend"
  if command -v pbcopy >/dev/null; then
    printf '%s' "$frontend" | pbcopy
    echo "    (already copied to the clipboard)"
  fi
fi

# The data server keeps G3code's folders, colors and icons in ~/.g3code/data.json.
server_js="$frontend/g3code-server.mjs"
if [ -f "$server_js" ] && ! curl -fs --max-time 2 http://127.0.0.1:37373/health >/dev/null 2>&1; then
  if command -v node >/dev/null; then
    G3CODE_HOME="$home" nohup node "$server_js" >"$home/server.log" 2>&1 &
  else
    t3_app="$(ls -d /Applications/"T3 Code"*.app "$HOME/Applications/T3 Code"*.app 2>/dev/null | head -n 1 || true)"
    t3_bin="$(ls "$t3_app"/Contents/MacOS/* 2>/dev/null | head -n 1 || true)"
    if [ -n "$t3_bin" ]; then
      ELECTRON_RUN_AS_NODE=1 G3CODE_HOME="$home" nohup "$t3_bin" "$server_js" >"$home/server.log" 2>&1 &
    else
      echo "g3: no Node found to run the G3code data server, data stays in the browser" >&2
    fi
  fi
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
