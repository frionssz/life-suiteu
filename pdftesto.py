"""Il testo dei PDF per i modelli locali (Ollama), che i PDF non li leggono da soli.

Su macOS l'estrazione usa PDFKit, già presente nel sistema, attraverso osascript (strumenti/pdf-testo.js): nessuna libreria.
Su Windows e Linux (e su macOS se PDFKit non riesce) si usa pypdf, una libreria facoltativa di requirements.txt: gira in un
processo a parte con un tempo massimo, come PDFKit. Senza pypdf il testo dei PDF non si estrae e l'app lo dice.
Il risultato tiene il numero di pagina («[pagina 3]») ed è ricordato finché il file non cambia. Un PDF senza testo (una
scansione: solo immagini) si riconosce e si dice, invece di mandare al modello un materiale vuoto.
"""
import json
import os
import importlib.util
import shutil
import subprocess
import sys
import threading

import piattaforma

QUI = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(QUI, "strumenti", "pdf-testo.js")
SCRIPT_INDICE = os.path.join(QUI, "strumenti", "pdf-indice.js")      # pagine, segnalibri e testo a blocchi (gli indici dei materiali)
MAX_CARATTERI = 400_000      # oltre, il testo si tronca (il taglio per il contesto del modello viene dopo, in ai.py)
MIN_CARATTERI_PAGINA = 20    # una pagina con meno caratteri di così non ha testo (es. solo una figura o una scansione)
_RICORDATI = {}              # (percorso, mtime, dimensione) → risultato
_LOCK = threading.Lock()


# pypdf, in un processo a parte (isolato: ignora le variabili d'ambiente e la cartella corrente)
_SCRIPT_PYPDF = r"""
import json, sys
def fine(d):
    sys.stdout.write(json.dumps(d))
    sys.exit(0)
try:
    from pypdf import PdfReader
except ImportError:
    fine({"errore": "non disponibile"})
try:
    r = PdfReader(sys.argv[1], strict=False)
    if r.is_encrypted:
        try:
            ok = r.decrypt("")
        except Exception:
            ok = 0
        if not ok:
            fine({"errore": "protetto"})
    pagine = []
    for p in r.pages:
        try:
            pagine.append(p.extract_text() or "")
        except Exception:
            pagine.append("")
    fine({"pagine": pagine})
except Exception:
    fine({"errore": "illeggibile"})
"""


def _pdfkit_ok():
    return piattaforma.IS_MAC and bool(shutil.which("osascript")) and os.path.exists(SCRIPT)


def _pypdf_ok():
    return importlib.util.find_spec("pypdf") is not None


def disponibile():
    return _pdfkit_ok() or _pypdf_ok()


def _esegui(cmd, timeout):
    """Il JSON scritto da PDFKit o da pypdf, come dizionario di estrai()."""
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        d = json.loads(p.stdout or "{}")
        out = {"pagine": [str(x) for x in d.get("pagine") or []], "errore": d.get("errore")}
        if not out["pagine"] and not out["errore"]:
            out["errore"] = "illeggibile"
        return out
    except subprocess.TimeoutExpired:
        return {"pagine": [], "errore": "tempo scaduto"}
    except (OSError, ValueError):
        return {"pagine": [], "errore": "illeggibile"}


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
    out = None
    if _pdfkit_ok():
        out = _esegui(["osascript", "-l", "JavaScript", SCRIPT, percorso], timeout)
    # pypdf: l'unico metodo su Windows e Linux, la riserva su macOS (solo se PDFKit non ha potuto leggere il file)
    if (out is None or out["errore"] in ("non disponibile", "illeggibile")) and _pypdf_ok():
        altro = _esegui([piattaforma.python_console(), "-I", "-c", _SCRIPT_PYPDF, percorso], timeout)
        if out is None or not altro["errore"] or altro["errore"] == "protetto":
            out = altro
    if out is None:
        out = {"pagine": [], "errore": "non disponibile"}
    if out["errore"] in ("tempo scaduto", "non disponibile"):      # non si ricordano: la prossima volta può andare
        return out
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
        return "", {"protetto": "è protetto da password", "non disponibile": ("su questo computer non so estrarre il testo dei PDF" if piattaforma.IS_MAC else
                            "su questo computer non so estrarre il testo dei PDF: manca la libreria pypdf (avvia la Life SuiteU "
                            "con avvia.bat o avvia.command a internet acceso, oppure esegui «pip install pypdf»)"),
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


# ---------------------------------------------------------------- struttura e testo a blocchi (gli indici dei materiali, indici.py)
# Non ricordano niente e non caricano in memoria tutto il testo: un PDF di 1000 pagine si legge a blocchi di poche pagine.
SEGNALIBRI_MAX = 400
_SCRIPT_PYPDF_BLOCCHI = r"""
import json, sys
def fine(d):
    sys.stdout.write(json.dumps(d))
    sys.exit(0)
try:
    from pypdf import PdfReader
except ImportError:
    fine({"errore": "non disponibile"})
try:
    r = PdfReader(sys.argv[1], strict=False)
    if r.is_encrypted:
        try:
            ok = r.decrypt("")
        except Exception:
            ok = 0
        if not ok:
            fine({"errore": "protetto"})
    n = len(r.pages)
    if sys.argv[2] == "info":
        out = []
        def visita(lista, livello):
            for x in lista:
                if len(out) >= 400:
                    return
                if isinstance(x, list):
                    if livello < 3:
                        visita(x, livello + 1)
                    continue
                try:
                    p = r.get_destination_page_number(x) + 1
                except Exception:
                    p = None
                out.append({"t": str(getattr(x, "title", "") or ""), "p": p, "l": livello})
        try:
            visita(r.outline, 0)
        except Exception:
            pass
        fine({"pagine": n, "segnalibri": out})
    da, a = max(1, int(sys.argv[3])), min(n, int(sys.argv[4]))
    pagine = []
    for i in range(da - 1, a):
        try:
            pagine.append(r.pages[i].extract_text() or "")
        except Exception:
            pagine.append("")
    fine({"pagine": pagine})
except Exception:
    fine({"errore": "illeggibile"})
"""


def _json(cmd, timeout):
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        d = json.loads(p.stdout or "{}")
        return d if isinstance(d, dict) and (d.get("errore") or "pagine" in d) else {"errore": "illeggibile"}
    except subprocess.TimeoutExpired:
        return {"errore": "tempo scaduto"}
    except (OSError, ValueError):
        return {"errore": "illeggibile"}


def _blocchi(percorso, args, timeout):
    """Il JSON di pdf-indice.js (PDFKit, su macOS) o dello script di pypdf (Windows, Linux e riserva su macOS)."""
    out = None
    if _pdfkit_ok() and os.path.exists(SCRIPT_INDICE):
        out = _json(["osascript", "-l", "JavaScript", SCRIPT_INDICE, percorso, *args], timeout)
    if (out is None or out.get("errore") in ("non disponibile", "illeggibile")) and _pypdf_ok():
        altro = _json([piattaforma.python_console(), "-I", "-c", _SCRIPT_PYPDF_BLOCCHI, percorso, *args], timeout)
        if out is None or not altro.get("errore") or altro["errore"] == "protetto":
            out = altro
    return out or {"errore": "non disponibile"}


def struttura(percorso, timeout=60):
    """{"pagine": N, "segnalibri": [{"t": titolo, "p": pagina da 1 o None, "l": livello da 0}], "errore": None}, oppure
    {"pagine": 0, "segnalibri": [], "errore": "protetto" | "illeggibile" | "non disponibile" | "tempo scaduto"}."""
    d = _blocchi(percorso, ["info"], timeout)
    if d.get("errore"):
        return {"pagine": 0, "segnalibri": [], "errore": d["errore"]}
    segn = [{"t": str(x.get("t") or ""), "p": x["p"] if isinstance(x.get("p"), int) else None, "l": int(x.get("l") or 0)}
            for x in (d.get("segnalibri") or [])[:SEGNALIBRI_MAX] if isinstance(x, dict)]
    return {"pagine": int(d.get("pagine") or 0), "segnalibri": segn, "errore": None}


def intervallo(percorso, da, a, timeout=60):
    """{"pagine": [testo delle pagine da…a (da 1, estremi compresi)], "errore": None} oppure con un errore come struttura()."""
    d = _blocchi(percorso, ["testo", str(int(da)), str(int(a))], timeout)
    if d.get("errore"):
        return {"pagine": [], "errore": d["errore"]}
    return {"pagine": [str(x) for x in d.get("pagine") or []], "errore": None}
