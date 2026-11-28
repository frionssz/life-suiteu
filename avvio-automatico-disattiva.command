#!/bin/bash
# Disattiva l'avvio automatico della Life Suite (i tuoi dati restano dove sono).
launchctl bootout "gui/$(id -u)/local.life-suite" 2>/dev/null
PLIST="$HOME/Library/LaunchAgents/local.life-suite.plist"
[ -f "$PLIST" ] && mv "$PLIST" "$PLIST.disattivato"
echo "✓ Avvio automatico disattivato. Puoi sempre avviare la Life Suite con avvia.command"
