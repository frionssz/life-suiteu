"""Rigenera la guida in PDF del Laboratorio codice (static/docs/guida-laboratorio-codice.pdf).

La sorgente è static/docs/guida-laboratorio-codice.html. Lo script avvia per un momento un server della Life SuiteU
su 127.0.0.1 (porta 8799, o PORT) con una cartella dati temporanea, vuota e poi cancellata: i dati veri non si toccano.
Fa stampare la pagina a Chrome con pdf.py, legge dai segnalibri del PDF la pagina di ogni sezione, scrive i numeri
nell'indice della sorgente e ristampa. Alla fine controlla che i numeri usati dall'app (GUIDA_PAG in
static/js/codelab.js) siano quelli giusti, e se no dice quali scrivere.

    python3 strumenti/crea-guida-codice.py
"""
import os, re, shutil, sys, tempfile, threading, zlib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, "static", "docs", "guida-laboratorio-codice.html")
OUT = os.path.join(BASE, "static", "docs", "guida-laboratorio-codice.pdf")
APP = os.path.join(BASE, "static", "js", "codelab.js")


# ---------------------------------------------------------------- lettura minima di un PDF di Chrome
def _oggetti(data):
    objs = {}
    for m in re.finditer(rb"(\d+) 0 obj\s*(.*?)endobj", data, re.S):
        objs[int(m.group(1))] = m.group(2)
    # oggetti dentro gli object stream (/Type /ObjStm), se Chrome li usa
    for body in list(objs.values()):
        if b"/ObjStm" not in body:
            continue
        s = re.search(rb"stream\r?\n(.*)endstream", body, re.S)
        n, first = int(re.search(rb"/N (\d+)", body).group(1)), int(re.search(rb"/First (\d+)", body).group(1))
        raw = zlib.decompress(s.group(1).rstrip(b"\r\n")) if b"/FlateDecode" in body else s.group(1)
        nums = list(map(int, raw[:first].split()))
        for i in range(n):
            a = first + nums[2 * i + 1]
            b = first + nums[2 * i + 3] if i + 1 < n else len(raw)
            objs.setdefault(nums[2 * i], raw[a:b])
    return objs


def _testo(t):
    """Una stringa PDF: (letterale) o <esadecimale>, anche in UTF-16."""
    if t.startswith(b"<"):
        b = bytes.fromhex(t[1:-1].decode())
    else:
        b, s, i = bytearray(), t[1:-1], 0
        while i < len(s):
            c = s[i]
            if c == 0x5C and i + 1 < len(s):
                i += 1
                e = s[i:i + 1]
                if e.isdigit():
                    o = re.match(rb"[0-7]{1,3}", s[i:]).group(0)
                    b.append(int(o, 8)); i += len(o); continue
                b += {b"n": b"\n", b"r": b"\r", b"t": b"\t", b"b": b"\b", b"f": b"\f"}.get(e, e)
            else:
                b.append(c)
            i += 1
        b = bytes(b)
    return b[2:].decode("utf-16-be") if b.startswith(b"\xfe\xff") else b.decode("latin-1")


def pagine_dei_titoli(data):
    """{titolo del segnalibro: numero di pagina (da 1)} e il numero di pagine."""
    objs = _oggetti(data)
    radici = [k for k, v in objs.items() if re.search(rb"/Type\s*/Pages\b", v) and b"/Parent" not in v]
    ordine = []

    def visita(k):
        v = objs[k]
        if re.search(rb"/Type\s*/Pages\b", v):
            for kid in re.findall(rb"(\d+) 0 R", re.search(rb"/Kids\s*\[(.*?)\]", v, re.S).group(1)):
                visita(int(kid))
        else:
            ordine.append(k)
    visita(radici[0])
    num = {k: i + 1 for i, k in enumerate(ordine)}
    out = {}
    for v in objs.values():
        t = re.search(rb"/Title\s*(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]*>)", v, re.S)
        d = re.search(rb"/Dest\s*\[\s*(\d+) 0 R", v)
        if t and d and int(d.group(1)) in num:
            out.setdefault(_testo(t.group(1)).strip(), num[int(d.group(1))])
    return out, len(ordine)


# ---------------------------------------------------------------- la guida
SEZIONI = {   # id nella sorgente -> titolo del segnalibro (il testo del titolo)
    "come": "1. Come funziona", "avvertenze": "2. Avvertenze", "installare": "3. Installare i compilatori",
    "mac": "macOS", "windows": "Windows", "linux": "Linux", "octave": "Octave", "primi": "4. Primi passi",
    "problemi": "5. Problemi comuni",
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
    # il server della Life SuiteU solo per Chrome, con una cartella dati temporanea (LS_DATA_DIR prima di importare db)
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
        app = open(APP, encoding="utf-8").read()
        m = re.search(r"const GUIDA_PAG = (\{[^}]*\})", app)
        usate = dict(re.findall(r"(\w+): (\d+)", m.group(1))) if m else {}
        diverse = {k: v for k, v in pag.items() if k in usate and int(usate[k]) != v}
        if diverse or not m:
            print("ATTENZIONE: aggiorna GUIDA_PAG in static/js/codelab.js:",
                  "{ " + ", ".join(f"{k}: {v}" for k, v in pag.items()) + " }")
        else:
            print("GUIDA_PAG in codelab.js è giusto.")
    finally:
        srv.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
