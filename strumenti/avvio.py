"""Aiuti degli script di avvio (avvia.bat, avvia.command, avvio automatico). Solo libreria standard.

    python strumenti/avvio.py porta [PORTA]    codice 0 = la Life SuiteU risponde già, 1 = porta libera, 2 = occupata da altro
    python strumenti/avvio.py apri [PORTA]     aspetta che il server risponda (al massimo 40 s) e apre il browser
    python strumenti/avvio.py prepara          installa le librerie di requirements.txt nell'ambiente di questo Python
    python strumenti/avvio.py avviso TESTO     (per i .bat: scrive TESTO nella console in UTF-8)

Le librerie facoltative (pypdf) non fermano l'avvio se non si riescono a installare: l'app parte e lo dice.
"""
import http.client, os, re, socket, subprocess, sys, time

QUI = os.path.dirname(os.path.abspath(__file__))
RADICE = os.path.dirname(QUI)
OPZIONALI = {"pypdf"}            # se l'installazione fallisce si va avanti senza
RIPROVA_S = 24 * 3600            # le librerie facoltative mancanti si riprovano al massimo una volta al giorno


def porta_di_default():
    try:
        return int(os.environ.get("PORT") or 8790)
    except ValueError:
        return 8790


def stato_porta(porta, timeout=2.0):
    """0 = risponde la Life SuiteU, 1 = nessuno ascolta, 2 = ascolta un altro programma."""
    try:
        socket.create_connection(("127.0.0.1", porta), timeout=timeout).close()
    except OSError:
        return 1
    try:
        c = http.client.HTTPConnection("127.0.0.1", porta, timeout=timeout)
        c.request("GET", "/api/auth/status", headers={"Host": f"localhost:{porta}"})
        r = c.getresponse()
        corpo = r.read(4096)
        c.close()
        if r.status == 200 and corpo.lstrip().startswith(b"{"):
            return 0
    except (OSError, http.client.HTTPException):
        pass
    return 2


def apri(porta, attesa=40.0, apri_pagina=None):
    """Aspetta il server e apre la pagina. True se l'ha aperta."""
    import webbrowser
    apri_pagina = apri_pagina or webbrowser.open
    fine = time.monotonic() + attesa
    while time.monotonic() < fine:
        if stato_porta(porta, 1.0) == 0:
            apri_pagina(f"http://localhost:{porta}")
            return True
        time.sleep(0.5)
    return False


# ---------------------------------------------------------------- le librerie
def nome_pacchetto(riga):
    return re.split(r"[<>=!~\[;@ ]", riga.strip(), maxsplit=1)[0].lower()


def leggi_requisiti(percorso):
    with open(percorso, encoding="utf-8") as f:
        return [r.strip() for r in f if r.strip() and not r.strip().startswith("#")]


def _pip(argomenti):
    """(codice, ultime righe di output) di `python -m pip …`."""
    r = subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--disable-pip-version-check", "--retries", "1",
                        "--timeout", "15", *argomenti], capture_output=True, text=True, errors="replace")
    righe = ((r.stdout or "") + (r.stderr or "")).strip().splitlines()
    return r.returncode, righe[-4:]


def prepara(radice=RADICE, pip=_pip, stampa=print, segno=None):
    """0 = tutto pronto (anche con librerie facoltative mancanti), 1 = manca una libreria necessaria."""
    req = os.path.join(radice, "requirements.txt")
    segno = segno or os.path.join(sys.prefix, "requisiti.ok")
    try:
        testo = open(req, encoding="utf-8").read()
        righe = leggi_requisiti(req)
    except OSError:
        stampa("Non trovo requirements.txt: la cartella della Life SuiteU è incompleta.")
        return 1
    try:
        if os.path.isfile(segno):
            vecchio = open(segno, encoding="utf-8").read()
            base, _, senza = vecchio.partition("\n#senza:")
            if base == testo and (not senza.strip() or time.time() - os.path.getmtime(segno) < RIPROVA_S):
                return 0
    except OSError:
        pass
    stampa("Preparo le librerie di Python (serve internet, solo la prima volta)…")
    rc, coda = pip(["-r", req])
    mancano = []
    if rc != 0:
        for riga in righe:                       # una per una: una facoltativa che non si installa non ferma le altre
            rc1, coda = pip([riga])
            if rc1 != 0:
                mancano.append(riga)
        necessarie = [m for m in mancano if nome_pacchetto(m) not in OPZIONALI]
        if necessarie:
            stampa("Non sono riuscito a installare: " + ", ".join(necessarie) + ".")
            for r in coda:
                stampa("   " + r)
            stampa("Controlla la connessione a internet e riprova.")
            return 1
        stampa("Non sono riuscito a installare «" + ", ".join(mancano) + "» (facoltativa): vado avanti senza. "
               "Le dispense e il resto funzionano; per leggere il testo dei PDF con i modelli locali serve pypdf: "
               "riprovo al prossimo avvio con internet.")
    try:
        with open(segno, "w", encoding="utf-8") as f:
            f.write(testo + ("\n#senza: " + ",".join(mancano) if mancano else ""))
    except OSError:
        pass
    return 0


def main(argv):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    cmd = argv[0] if argv else ""
    porta = int(argv[1]) if len(argv) > 1 and argv[1].isdigit() else porta_di_default()
    if cmd == "porta":
        return stato_porta(porta)
    if cmd == "apri":
        apri(porta)
        return 0
    if cmd == "prepara":
        return prepara()
    if cmd == "avviso":
        print(" ".join(argv[1:]))
        return 0
    print(__doc__)
    return 64


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
