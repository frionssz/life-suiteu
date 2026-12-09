#!/bin/bash
# Doppio clic: lancia tutte le prove automatiche della Life SuiteU e mostra il riepilogo.
# Lavorano su una copia di prova (porta 8799) con dati finti in una cartella temporanea: i tuoi dati e il server
# vero (porta 8790) non vengono toccati, e nessuna prova chiama davvero l'AI.
# Per saltare le prove con Chrome: aggiungi --veloce (es. da Terminale: strumenti/prova-tutto.command --veloce).
cd "$(dirname "$0")/.." || exit 1
if [ -x .venv/bin/python ]; then PY=.venv/bin/python; else PY=python3; fi
"$PY" tests/esegui.py "$@"
codice=$?
echo
read -n 1 -s -r -p "Premi un tasto per chiudere questa finestra…"
echo
exit $codice
