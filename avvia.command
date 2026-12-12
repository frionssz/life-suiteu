#!/bin/bash
# Life SuiteU - doppio clic per avviare il server locale e aprire la pagina.
cd "$(dirname "$0")" || exit 1

if [ ! -x ".venv/bin/python" ]; then
  echo "Prima installazione: creo l'ambiente Python…"
  python3 -m venv .venv || { echo "Serve Python 3 (https://www.python.org)"; read -r; exit 1; }
fi
# le librerie di requirements.txt (le stesse di avvia.bat); si reinstalla solo se il file è cambiato
.venv/bin/python strumenti/avvio.py prepara || { echo "Installazione non riuscita"; read -r; exit 1; }

PORT="${PORT:-8790}"
if lsof -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "La Life SuiteU è già in esecuzione."
  open "http://localhost:$PORT"
  exit 0
fi

(sleep 1.5 && open "http://localhost:$PORT") &
exec .venv/bin/python server.py
