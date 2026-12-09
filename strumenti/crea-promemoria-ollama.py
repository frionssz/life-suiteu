"""Crea il PDF del promemoria di Ollama da strumenti/promemoria-ollama.html, con Chrome senza interfaccia.

Uso: .venv/bin/python strumenti/crea-promemoria-ollama.py [percorso del PDF]
     (di base ~/Desktop/Ollama-promemoria-comandi.pdf)
"""
import os
import shutil
import subprocess
import sys
import tempfile

QUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(QUI))
import pdf  # noqa: E402

SORGENTE = os.path.join(QUI, "promemoria-ollama.html")


def main():
    out = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Desktop/Ollama-promemoria-comandi.pdf"))
    exe = pdf.chrome_bin()
    if not exe:
        sys.exit("Serve Google Chrome (o Edge, Brave, Chromium).")
    tmp = tempfile.mkdtemp(prefix="ls-promemoria-")
    try:
        prova = os.path.join(tmp, "promemoria.pdf")
        subprocess.run([exe, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
                        "--disable-extensions", f"--user-data-dir={os.path.join(tmp, 'profilo')}",
                        "--no-pdf-header-footer", f"--print-to-pdf={prova}", "file://" + SORGENTE],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120, check=False)
        if not os.path.exists(prova) or os.path.getsize(prova) < 1000:
            sys.exit("Chrome non ha creato il PDF.")
        shutil.move(prova, out)
        print(out)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
