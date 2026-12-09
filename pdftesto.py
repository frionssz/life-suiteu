"""Il testo dei PDF per i modelli locali (Ollama), che i PDF non li leggono da soli.

L'estrazione usa PDFKit, già presente in macOS, attraverso osascript (strumenti/pdf-testo.js): nessuna libreria nuova.
Il risultato tiene il numero di pagina («[pagina 3]») ed è ricordato finché il file non cambia. Un PDF senza testo (una
scansione: solo immagini) si riconosce e si dice, invece di mandare al modello un materiale vuoto.
"""
import json
import os
import shutil
import subprocess
import threading

QUI = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(QUI, "strumenti", "pdf-testo.js")
MAX_CARATTERI = 400_000      # oltre, il testo si tronca (il taglio per il contesto del modello viene dopo, in ai.py)
MIN_CARATTERI_PAGINA = 20    # una pagina con meno caratteri di così non ha testo (es. solo una figura o una scansione)
_RICORDATI = {}              # (percorso, mtime, dimensione) → risultato
_LOCK = threading.Lock()


def disponibile():
    return bool(shutil.which("osascript")) and os.path.exists(SCRIPT)


def estrai(percorso, timeout=60):
    """{"pagine": [testo, …], "errore": None} oppure {"pagine": [], "errore": "protetto" | "illeggibile" | "non disponibile"
    | "tempo scaduto"}. Ricordato per lo stesso file (stessa data e dimensione)."""
    try:
        st = os.stat(percorso)
    except OSError:
        return {"pagine": [], "errore": "illeggibile"}
    chiave = (percorso, st.st_mtime_ns, st.st_size)
    with _LOCK:
        if chiave in _RICORDATI:
            return _RICORDATI[chiave]
    if not disponibile():
        return {"pagine": [], "errore": "non disponibile"}
    try:
        p = subprocess.run(["osascript", "-l", "JavaScript", SCRIPT, percorso], capture_output=True, text=True,
                           timeout=timeout)
        d = json.loads(p.stdout or "{}")
        out = {"pagine": [str(x) for x in d.get("pagine") or []], "errore": d.get("errore")}
        if not out["pagine"] and not out["errore"]:
            out["errore"] = "illeggibile"
    except subprocess.TimeoutExpired:
        return {"pagine": [], "errore": "tempo scaduto"}
    except (OSError, ValueError):
        out = {"pagine": [], "errore": "illeggibile"}
    with _LOCK:
        if len(_RICORDATI) > 32:
            _RICORDATI.clear()
        _RICORDATI[chiave] = out
    return out


def senza_testo(pagine):
    """I numeri (da 1) delle pagine senza testo."""
    return [i + 1 for i, t in enumerate(pagine) if len("".join(t.split())) < MIN_CARATTERI_PAGINA]


def testo(percorso):
    """(testo con «[pagina N]», problema). problema = None se va bene, altrimenti una frase da dire all'utente:
    «è una scansione senza testo», «è protetto da password»… Le pagine vuote sparse non sono un problema: si segnano."""
    r = estrai(percorso)
    if r["errore"]:
        return "", {"protetto": "è protetto da password", "non disponibile": "su questo computer non so estrarre il testo dei PDF",
                    "tempo scaduto": "l'estrazione del testo ci ha messo troppo"}.get(r["errore"], "non si riesce ad aprire")
    pagine = r["pagine"]
    vuote = senza_testo(pagine)
    if len(vuote) == len(pagine):
        return "", "è una scansione senza testo (solo immagini)"
    righe = []
    for i, t in enumerate(pagine, 1):
        righe.append(f"[pagina {i}]" + (" (senza testo: forse solo figure o una scansione)" if i in vuote else ""))
        if i not in vuote:
            righe.append(t.strip())
    out = "\n".join(righe)
    if len(out) > MAX_CARATTERI:
        out = out[:MAX_CARATTERI] + "\n[…il resto del PDF è stato tagliato…]"
    return out, None
