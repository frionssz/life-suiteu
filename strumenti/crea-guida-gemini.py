"""Rigenera la guida in PDF «Collegare Google Gemini» (static/docs/guida-gemini.pdf): chiave, piani, privacy, uso, problemi.

La sorgente è static/docs/guida-gemini.html. Come per la guida del Laboratorio codice (crea-guida-codice.py, di cui
usa la lettura dei segnalibri): avvia per un momento un server della Life SuiteU su 127.0.0.1 (porta 8799, o PORT) con
una cartella dati temporanea, vuota e poi cancellata (i dati veri non si toccano), fa stampare la pagina a Chrome con
pdf.py, legge dai segnalibri del PDF la pagina di ogni sezione, scrive i numeri nell'indice della sorgente e ristampa.

    python3 strumenti/crea-guida-gemini.py
"""
import importlib.util, os, re, shutil, sys, tempfile, threading

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, "static", "docs", "guida-gemini.html")
OUT = os.path.join(BASE, "static", "docs", "guida-gemini.pdf")

# la lettura dei segnalibri del PDF è la stessa della guida del Laboratorio codice
_spec = importlib.util.spec_from_file_location("crea_guida_codice", os.path.join(BASE, "strumenti", "crea-guida-codice.py"))
_codice = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_codice)
pagine_dei_titoli = _codice.pagine_dei_titoli

SEZIONI = {   # id nella sorgente -> titolo del segnalibro (il testo del titolo)
    "idea": "1. Che cos'è una chiave API", "passi": "2. Creare e collegare la chiave in tre passi",
    "gratis": "3. Gratis o a pagamento?", "privacy": "4. Privacy: che cosa vede Google",
    "uso": "5. Usare Gemini nella Life SuiteU", "file": "PDF, immagini e materiali", "riserva": "Gemini come riserva",
    "problemi": "6. Se qualcosa non va", "abbonamento": "7. Perché non posso usare il mio abbonamento Google?",
    "sicurezza": "8. Dove sta la chiave", "link": "A. Indirizzi utili",
}


def stampa(html):
    import pdf, server
    data = pdf.render(html, server.PORT)
    titoli, tot = pagine_dei_titoli(data)
    manca = [t for t in SEZIONI.values() if t not in titoli]
    if manca:
        sys.exit(f"Segnalibri non trovati nel PDF: {manca} (trovati: {sorted(titoli)})")
    return data, {k: titoli[t] for k, t in SEZIONI.items()}, tot


def main():
    tmp = tempfile.mkdtemp(prefix="ls-guida-")
    os.environ["LS_DATA_DIR"] = tmp
    os.environ.setdefault("PORT", "8799")
    os.environ["HOST"] = "127.0.0.1"
    sys.path.insert(0, BASE)
    import db, server
    assert os.path.realpath(db.DATA_DIR) == os.path.realpath(tmp)
    db.init()
    srv = server.ThreadingHTTPServer(("127.0.0.1", server.PORT), server.Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        with open(SRC, encoding="utf-8") as f:
            html = f.read()
        data, pag, tot = stampa(html)
        nuovo = re.sub(r'(<span class="pg" data-pg="(\w+)">)\d*(</span>)',
                       lambda m: f"{m.group(1)}{pag.get(m.group(2), '')}{m.group(3)}", html)
        if nuovo != html:   # l'indice aveva numeri vecchi: si aggiorna la sorgente e si ristampa
            with open(SRC, "w", encoding="utf-8") as f:
                f.write(nuovo)
            data, pag2, tot = stampa(nuovo)
            if pag2 != pag:
                sys.exit(f"Le pagine cambiano tra una stampa e l'altra: {pag} → {pag2}. Rilancia lo script.")
        with open(OUT, "wb") as f:
            f.write(data)
        print(f"Guida scritta: {OUT} ({tot} pagine, {len(data) // 1024} KB)")
        print("Pagine:", ", ".join(f"{k} {v}" for k, v in pag.items()))
    finally:
        srv.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
