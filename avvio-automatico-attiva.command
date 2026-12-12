#!/bin/bash
# Avvia la Life SuiteU automaticamente a ogni accesso al Mac (e la riavvia se si chiude).
cd "$(dirname "$0")" || exit 1
DIR="$(pwd)"
PLIST="$HOME/Library/LaunchAgents/local.life-suite.plist"

if [ ! -x "$DIR/.venv/bin/python" ]; then
  python3 -m venv .venv
fi
.venv/bin/python strumenti/avvio.py prepara || { echo "Installazione non riuscita"; exit 1; }

mkdir -p "$HOME/Library/LaunchAgents" "$DIR/data"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>local.life-suite</string>
  <key>ProgramArguments</key>
  <array><string>$DIR/.venv/bin/python</string><string>$DIR/server.py</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$DIR/data/server.log</string>
  <key>StandardErrorPath</key><string>$DIR/data/server.log</string>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)/local.life-suite" 2>/dev/null
launchctl bootstrap "gui/$(id -u)" "$PLIST" && echo "✓ Avvio automatico attivo. Apri http://localhost:8790"
