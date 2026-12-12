"""Modelli locali (Ollama): quali sono installati, cosa sanno fare, come si chiamano per esteso.

Ollama risponde su http://localhost:11434 (Impostazioni → Intelligenza artificiale). L'elenco dei modelli viene da
/api/tags, le capacità (vision, thinking…) da /api/tags se le dà, altrimenti da /api/show. Le risposte si ricordano per
poco: i menu dell'app li chiedono spesso, e se Ollama è spento la pagina non deve aspettare.
"""
import json
import os
import re
import subprocess
import time
import urllib.error
import urllib.request

PREDEFINITO = "llama3.1"
_ELENCO = {}   # indirizzo → (quando, {"acceso", "modelli"})
_CAP = {}      # (indirizzo, modello) → (quando, [capacità])
_CONTESTO = {}  # (indirizzo, modello) → (quando, lunghezza massima del contesto in token, o None)
ELENCO_S, CAP_S = 10, 60


def url(cfg):
    return ((cfg or {}).get("ollama_url") or "http://localhost:11434").rstrip("/")


def _chiedi(cfg, percorso, corpo=None, timeout=2.0):
    dati = json.dumps(corpo).encode() if corpo is not None else None
    req = urllib.request.Request(url(cfg) + percorso, data=dati, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def elenco(cfg, fresco=False):
    """{acceso, modelli: [{id, capacita}]}: i modelli installati in Ollama. Se Ollama non risponde: acceso falso."""
    u = url(cfg)
    hit = _ELENCO.get(u)
    if hit and not fresco and time.time() - hit[0] < ELENCO_S:
        return hit[1]
    try:
        d = _chiedi(cfg, "/api/tags", timeout=1.5)
        modelli = []
        for m in d.get("models") or []:
            nome = m.get("name") or m.get("model")
            if isinstance(nome, str) and nome:
                cap = m.get("capabilities")
                if isinstance(cap, list):
                    _CAP[(u, nome)] = (time.time(), cap)
                modelli.append({"id": nome, "capacita": cap if isinstance(cap, list) else None,
                                "dimensione": m.get("size") if isinstance(m.get("size"), int) else 0})
        out = {"acceso": True, "modelli": modelli}
    except Exception:
        out = {"acceso": False, "modelli": []}
    _ELENCO[u] = (time.time(), out)
    return out


def capacita(cfg, modello):
    """Le capacità di un modello (es. ["completion", "vision", "thinking"]); vuoto se Ollama non risponde."""
    u = url(cfg)
    hit = _CAP.get((u, modello))
    if hit and time.time() - hit[0] < CAP_S:
        return hit[1]
    _mostra(cfg, modello)
    return _CAP[(u, modello)][1]


def _mostra(cfg, modello):
    """/api/show: capacità e lunghezza massima del contesto (model_info «<architettura>.context_length»)."""
    u = url(cfg)
    try:
        d = _chiedi(cfg, "/api/show", {"model": modello})
        cap = d.get("capabilities") or []
        info = d.get("model_info") or {}
        ctx = next((v for k, v in info.items() if k.endswith(".context_length") and isinstance(v, int)), None)
    except Exception:
        cap, ctx = [], None
    _CAP[(u, modello)] = (time.time(), cap)
    _CONTESTO[(u, modello)] = (time.time(), ctx)


def dimentica():
    _ELENCO.clear()
    _CAP.clear()
    _CONTESTO.clear()


# ---------------------------------------------------------------- il contesto (num_ctx)
# Senza num_ctx Ollama usa un contesto piccolo e taglia il prompt in silenzio (B12). Qui: abbastanza per la richiesta,
# ma mai oltre il massimo del modello né oltre un tetto per la RAM del Mac (la memoria della conversazione cresce con il
# contesto: su 16 GB un 9B regge circa 32.000 token). A gradini fissi: cambiare num_ctx fa ricaricare il modello.
GRADINI = (8192, 16384, 32768, 65536, 131072)
CARATTERI_PER_TOKEN = 3          # stima prudente (l'italiano è circa 3,5-4; formule e codice meno)


def ram_gb():
    import piattaforma
    if piattaforma.IS_WIN:
        r = piattaforma.ram_gb()
        if r:
            return r
    try:
        return int(subprocess.run(["sysctl", "-n", "hw.memsize"], capture_output=True, text=True, timeout=2).stdout) / 2**30
    except (OSError, ValueError, subprocess.SubprocessError):
        try:
            return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30
        except (OSError, ValueError, AttributeError):
            return 16.0


def contesto_massimo(cfg, modello):
    u = url(cfg)
    hit = _CONTESTO.get((u, modello))
    if not hit or time.time() - hit[0] >= CAP_S:
        _mostra(cfg, modello)
        hit = _CONTESTO[(u, modello)]
    return hit[1]


def tetto(cfg, modello, ram=None):
    """Il contesto più grande da chiedere per questo modello su questo Mac (in token)."""
    ram = ram if ram is not None else ram_gb()
    dim = next((m["dimensione"] for m in elenco(cfg)["modelli"] if m["id"] == modello), 0) or 0
    if ram <= 8.5:
        t = 8192 if dim > 3e9 else 16384
    elif ram <= 16.5:
        t = 32768 if dim > 5e9 else 65536
    elif ram <= 32.5:
        t = 65536 if dim > 10e9 else 131072
    else:
        t = 131072
    massimo = contesto_massimo(cfg, modello)
    return min(t, massimo) if massimo else min(t, 16384)


def gradino(token, massimo):
    """Il primo gradino che contiene la richiesta, senza superare il tetto."""
    return min(next((g for g in GRADINI if g >= token), GRADINI[-1]), massimo)


def nome_bello(modello):
    """«qwen3.5:9b» → «Qwen 3.5 9B», «llama3.1» → «Llama 3.1», «gemma4:12b» → «Gemma 4 12B». Il resto resta com'è."""
    m = str(modello or "").split("/")[-1]
    nome, _, tag = m.partition(":")
    pezzi = re.fullmatch(r"([A-Za-z]+)(\d[\d.]*)", nome)    # nome e versione attaccati: «qwen3.5», «llama3.1»
    nome = f"{pezzi.group(1)} {pezzi.group(2)}" if pezzi else nome
    nome = nome[:1].upper() + nome[1:]
    if tag and tag != "latest":
        nome += " " + (tag.upper() if re.fullmatch(r"\d+(\.\d+)?[bm]", tag, re.I) else tag)
    return nome or str(modello)
