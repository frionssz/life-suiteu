"""Google Gemini con la chiave API dell'utente (creata su Google AI Studio): elenco dei modelli, prova della chiave,
risposte a pezzi, errori in italiano.

Solo l'API nativa (generativelanguage.googleapis.com, v1beta), con urllib: niente SDK. Niente abbonamento Google né
account Google: Google non offre un modo ufficiale per usarli da un'app di terzi e i suoi termini lo vietano.

La chiave va SOLO nell'intestazione x-goog-api-key, mai nell'indirizzo (che può finire in un registro); i messaggi
d'errore passano da senza_chiave. Le richieste partono solo dal server, mai dal browser.
LS_GEMINI_URL: solo per le prove (un Gemini finto, o un indirizzo spento al posto di quello vero).
"""
import datetime
import hashlib
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://generativelanguage.googleapis.com"

# indirizzi ufficiali, controllati il 7 dicembre 2026 (ai.google.dev ora rimanda a aistudio.google.com/docs)
LINK = {"chiavi": "https://aistudio.google.com/apikey",
        "guida_chiavi": "https://aistudio.google.com/docs/api-key",
        "prezzi": "https://aistudio.google.com/docs/pricing",
        "limiti": "https://aistudio.google.com/docs/rate-limits",
        "termini": "https://aistudio.google.com/docs/terms"}

CHIAVE_RE = re.compile(r"[A-Za-z0-9_\-.]{20,200}")     # il formato preciso non è documentato (cambiato a maggio 2026)
NOME_RE = re.compile(r"[a-z0-9][a-z0-9.\-]{0,79}")     # «gemini-3.8-flash», senza «models/»
# varianti che non servono a una chat di testo
SCARTA = re.compile(r"tts|image|embedding|live|audio|robotics|computer-use|aqa|veo|imagen|lyria|learnlm", re.I)

ELENCO_S, ERRORE_S = 600, 60
_ELENCO = {}            # impronta della chiave → (quando, modelli o Errore)


class Errore(Exception):
    """Un errore di Gemini già in italiano. tipo: None = un problema della richiesta (anche un altro modello
    risponderebbe allo stesso modo); «chiave», «limite», «rete», «servizio» = Gemini non è disponibile adesso.
    reset: fino a quando (time.time()) aspettare con il limite. pensiero: il modello non accetta il livello di
    ragionamento chiesto (si riprova senza)."""

    def __init__(self, msg, tipo=None, reset=None, pensiero=False):
        super().__init__(msg)
        self.tipo, self.reset, self.pensiero = tipo, reset, pensiero


def base():
    return (os.environ.get("LS_GEMINI_URL") or BASE).rstrip("/")


def pulisci_chiave(k):
    k = str(k or "").strip()
    if not CHIAVE_RE.fullmatch(k):
        raise ValueError("La chiave di Gemini non sembra giusta: copiala per intero da Google AI Studio, senza spazi")
    return k


def fine_chiave(k):
    """Gli ultimi 4 caratteri: l'unica parte della chiave che vede la pagina."""
    return str(k or "")[-4:] if k else ""


_SEGRETO = re.compile(r"AIza[0-9A-Za-z_\-]{20,}|([?&]key=)[^&\s\"']+")


def senza_chiave(testo, chiave=None):
    """Il testo senza la chiave (e senza nulla che le somigli): per messaggi d'errore e registro."""
    t = str(testo or "")
    if chiave:
        t = t.replace(chiave, "[chiave]")
    return _SEGRETO.sub(lambda m: (m.group(1) or "") + "[chiave]", t)


def _ssl():
    import ssl
    try:
        import certifi  # il Python di python.org su macOS non trova i certificati di sistema
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


_SSL = None


def _apri(percorso, chiave, corpo=None, timeout=20, modello=None, pagamento=False):
    """La risposta HTTP aperta (da chiudere), o Errore. La chiave solo nell'intestazione."""
    global _SSL
    url = base() + percorso
    req = urllib.request.Request(url, data=json.dumps(corpo).encode() if corpo is not None else None,
                                 headers={"x-goog-api-key": chiave, "Content-Type": "application/json"},
                                 method="POST" if corpo is not None else "GET")
    try:
        if url.startswith("https:"):
            _SSL = _SSL or _ssl()
            return urllib.request.urlopen(req, timeout=timeout, context=_SSL)
        return urllib.request.urlopen(req, timeout=timeout)
    except urllib.error.HTTPError as e:
        try:
            testo = e.read().decode("utf-8", "replace")
        except Exception:
            testo = ""
        raise errore_http(e.code, testo, chiave, modello, pagamento) from None
    except (urllib.error.URLError, TimeoutError, OSError):
        raise Errore("Gemini non è raggiungibile: controlla la connessione a internet.", "rete") from None


def _secondi(v):
    m = re.fullmatch(r"\s*(\d+(?:\.\d+)?)s\s*", str(v or ""))
    return float(m.group(1)) if m else None


def _mezzanotte_pacifico(ora=None):
    """I limiti giornalieri di Gemini ripartono a mezzanotte del Pacifico."""
    try:
        from zoneinfo import ZoneInfo
        tz = ZoneInfo("America/Los_Angeles")
    except Exception:
        tz = datetime.timezone(datetime.timedelta(hours=-8))
    adesso = datetime.datetime.fromtimestamp(ora or time.time(), tz)
    domani = (adesso + datetime.timedelta(days=1)).replace(hour=0, minute=0, second=5, microsecond=0)
    return domani.timestamp()


def errore_http(stato, testo, chiave=None, modello=None, pagamento=False):
    """Dalla risposta d'errore di Google ({error: {code, message, status, details}}) all'Errore in italiano."""
    try:
        err = (json.loads(testo) or {}).get("error") or {}
        if isinstance(err, list):
            err = err[0] if err else {}
    except (ValueError, AttributeError):
        err = {}
    if not isinstance(err, dict):
        err = {}
    msg = senza_chiave(err.get("message") or testo or "", chiave)[:300]
    basso = msg.lower()
    det = [d for d in (err.get("details") or []) if isinstance(d, dict)]
    motivi = {str(d.get("reason") or "") for d in det}
    stat = str(err.get("status") or err.get("code") or "")
    if "leaked" in basso:
        return Errore("Google ha bloccato questa chiave perché risulta diffusa (pubblicata da qualche parte): creane una "
                      "nuova su Google AI Studio e incollala in Impostazioni → Intelligenza artificiale.", "chiave")
    if "FREE_TIER_VERIFICATION_REQUIRED" in motivi or "free_tier_verification" in basso:
        return Errore("Google chiede di verificare l'account prima di usare il piano gratuito: apri Google AI Studio "
                      f"({LINK['chiavi']}) e segui le istruzioni.", "chiave")
    if stato == 401 or "API_KEY_INVALID" in motivi or stat in ("UNAUTHENTICATED", "authentication") \
            or (stato in (400, 403) and ("api key" in basso or "api_key" in basso)):
        return Errore("La chiave di Gemini non è valida o è scaduta: controlla di averla copiata per intero, oppure "
                      "creane una nuova su Google AI Studio.", "chiave")
    if stato == 403:
        return Errore(f"La chiave di Gemini non ha il permesso per questa richiesta ({msg or 'accesso negato'}).", "chiave")
    if stato == 402:
        return Errore("Il credito di Gemini è finito: ricaricalo su Google AI Studio o usa un altro fornitore.", "limite",
                      time.time() + 3600)
    if stato == 429:
        ritardo = next((_secondi(d.get("retryDelay")) for d in det if d.get("retryDelay")), None)
        quote = " ".join(str(v.get("quotaId") or v.get("quotaMetric") or "") for d in det
                         for v in (d.get("violations") or []) if isinstance(v, dict))
        if re.search(r"limit:\s*0\b", msg):
            return Errore(f"Il modello «{modello or 'scelto'}» non è compreso nel piano gratuito di Gemini: scegli un "
                          "modello Flash, o attiva il piano a pagamento su Google AI Studio.", "limite", time.time() + 3600)
        giorno = "PerDay" in quote or "per day" in basso
        reset = _mezzanotte_pacifico() if giorno else time.time() + min(max(ritardo or 60, 5), 3600)
        if pagamento:
            return Errore("Hai raggiunto il limite di richieste di Gemini, riprova più tardi o usa un altro fornitore.",
                          "limite", reset)
        return Errore("Hai raggiunto il limite gratuito di Gemini, riprova più tardi o usa un altro fornitore.", "limite", reset)
    if stato == 404:
        return Errore(f"Il modello «{modello or '?'}» non è disponibile con la tua chiave: scegline un altro in "
                      "Impostazioni → Intelligenza artificiale.")
    if stato == 400 and re.search(r"think", basso):
        return Errore(f"Il modello non accetta questo livello di ragionamento ({msg}).", pensiero=True)
    if stato >= 500:
        return Errore(f"Il servizio di Gemini ha un problema (errore {stato}): riprova tra poco o usa un altro fornitore.",
                      "servizio")
    return Errore(f"Gemini ha rifiutato la richiesta (errore {stato}): {msg or 'nessun dettaglio'}")


# ---------------------------------------------------------------- i modelli
def _impronta(chiave):
    return hashlib.sha256((base() + "\n" + chiave).encode()).hexdigest()[:20]


def nome_bello(modello):
    """«gemini-3.8-flash» → «Gemini 3.8 Flash», «gemini-3.5-flash-lite» → «Gemini 3.5 Flash-Lite» (come li chiama Google)."""
    m = str(modello or "").split("/")[-1].replace("flash-lite", "flash~lite")
    return " ".join((w if w[:1].isdigit() else w.capitalize()).replace("~l", "-L") for w in m.split("-") if w) or str(modello)


def nome(modello):
    """Il nome che dà Google (displayName), se l'elenco è già noto; altrimenti nome_bello. Senza chiedere niente in rete."""
    for _, v in list(_ELENCO.values()):
        if isinstance(v, list):
            for m in v:
                if m["id"] == modello:
                    return m["label"]
    return nome_bello(modello)


def _versione(mid):
    v = re.search(r"-(\d+(?:\.\d+)?)", mid)
    return float(v.group(1)) if v else 0.0


def elenco(chiave, fresco=False):
    """I modelli di Gemini per una chat di testo che questa chiave può usare: [{id, label, input, output, thinking}].
    Dall'API (GET /v1beta/models, a pagine), mai scritti a mano. Ricordati 10 minuti (un errore 1 minuto). Errore se
    la chiave non va o Gemini non risponde."""
    k = _impronta(chiave)
    hit = _ELENCO.get(k)
    if hit and not fresco and time.time() - hit[0] < (ERRORE_S if isinstance(hit[1], Errore) else ELENCO_S):
        if isinstance(hit[1], Errore):
            raise hit[1]
        return hit[1]
    try:
        modelli, token = [], ""
        for _ in range(10):
            q = "?pageSize=1000" + (f"&pageToken={urllib.parse.quote(token)}" if token else "")
            with _apri("/v1beta/models" + q, chiave, timeout=8) as r:
                d = json.loads(r.read() or b"{}")
            for m in d.get("models") or []:
                mid = str(m.get("name") or "").split("/")[-1]
                metodi = m.get("supportedGenerationMethods") or []
                if not mid.startswith("gemini") or not NOME_RE.fullmatch(mid) or SCARTA.search(mid):
                    continue
                if metodi and "generateContent" not in metodi:
                    continue
                modelli.append({"id": mid, "label": str(m.get("displayName") or nome_bello(mid))[:60],
                                "input": m.get("inputTokenLimit") if isinstance(m.get("inputTokenLimit"), int) else None,
                                "output": m.get("outputTokenLimit") if isinstance(m.get("outputTokenLimit"), int) else None,
                                "thinking": m.get("thinking") if isinstance(m.get("thinking"), bool) else None})
            token = d.get("nextPageToken") or ""
            if not token:
                break
        # prima i Flash, poi gli altri; i più recenti in alto
        modelli.sort(key=lambda m: ("flash" not in m["id"], -_versione(m["id"]), m["id"]))
        _ELENCO[k] = (time.time(), modelli)
        return modelli
    except Errore as e:
        _ELENCO[k] = (time.time(), e)
        raise
    except (ValueError, AttributeError, TypeError):
        e = Errore("Gemini ha risposto in un modo inatteso all'elenco dei modelli: riprova tra poco.", "servizio")
        _ELENCO[k] = (time.time(), e)
        raise e from None


def dimentica():
    _ELENCO.clear()


def flash_predefinito(modelli):
    """Il modello da proporre di base: un Flash, perché è quello del piano gratuito. Prima l'alias «gemini-flash-latest»,
    poi il Flash stabile più recente (non lite, non anteprima), poi un Flash qualsiasi, poi il primo."""
    ids = [m["id"] for m in modelli or []]
    if "gemini-flash-latest" in ids:
        return "gemini-flash-latest"
    stabili = [i for i in ids if re.fullmatch(r"gemini-\d+(?:\.\d+)?-flash(?:-\d{3})?", i)]
    if stabili:
        return max(stabili, key=_versione)
    flash = [i for i in ids if "flash" in i and "lite" not in i] or [i for i in ids if "flash" in i]
    if flash:
        return max(flash, key=_versione)
    return ids[0] if ids else ""


def info(chiave, modello):
    """I dati di un modello dall'elenco (limiti di contesto e di risposta, ragionamento), o None."""
    return next((m for m in elenco(chiave) if m["id"] == modello), None)


def prova(chiave):
    """«Prova la chiave»: chiede l'elenco dei modelli (nessuna richiesta di generazione: non consuma il limite).
    {ok, motivo, modelli, predefinito}."""
    try:
        modelli = elenco(chiave, fresco=True)
    except Errore as e:
        return {"ok": False, "motivo": str(e), "tipo": e.tipo}
    if not modelli:
        return {"ok": False, "motivo": "La chiave funziona, ma con questa chiave non si vede nessun modello Gemini per la chat.",
                "tipo": "chiave"}
    return {"ok": True, "motivo": "", "modelli": len(modelli), "predefinito": flash_predefinito(modelli)}


# ---------------------------------------------------------------- il ragionamento
LIVELLO = {"low": "low", "medium": "medium", "high": "high"}
BUDGET = {"low": 1024, "medium": 8192, "high": 24576}          # i Gemini 2.x: thinkingBudget invece del livello


def config_pensiero(modello, sforzo, dati=None):
    """Lo sforzo della Life SuiteU (basso, medio, alto) nel parametro di ragionamento di Gemini adatto al modello:
    thinkingLevel per i Gemini 3 e successivi, thinkingBudget per i 2.x. None per un modello che non ragiona."""
    if sforzo not in LIVELLO or (dati and dati.get("thinking") is False):
        return None
    if re.match(r"gemini-(1|2)\.", modello or ""):
        return {"thinkingBudget": BUDGET[sforzo], "includeThoughts": True}
    return {"thinkingLevel": LIVELLO[sforzo], "includeThoughts": True}


# ---------------------------------------------------------------- la risposta a pezzi
BLOCCHI = {"SAFETY": "contenuti ritenuti pericolosi", "PROHIBITED_CONTENT": "contenuti vietati",
           "BLOCKLIST": "parole bloccate", "SPII": "dati personali sensibili",
           "RECITATION": "testo copiato da fonti protette", "IMAGE_SAFETY": "immagini ritenute pericolose",
           "OTHER": "un altro motivo"}


def _bloccata(motivo, domanda=False):
    cosa = "la domanda" if domanda else "la risposta"
    return Errore(f"Google ha bloccato {cosa} con i suoi filtri di sicurezza (motivo: {BLOCCHI.get(motivo, motivo.lower())}). "
                  "Riformula la domanda o usa un altro fornitore.")


def eventi(chiave, modello, corpo, timeout=300, pagamento=False):
    """Gli eventi della risposta a pezzi (streamGenerateContent?alt=sse), ognuno un GenerateContentResponse. Chiudere
    il generatore («Ferma») chiude la connessione: Google smette di generare."""
    with _apri(f"/v1beta/models/{urllib.parse.quote(modello)}:streamGenerateContent?alt=sse", chiave, corpo,
               timeout=timeout, modello=modello, pagamento=pagamento) as r:
        dati = []
        for riga in r:
            riga = riga.decode("utf-8", "replace").rstrip("\r\n")
            if riga.startswith("data:"):
                dati.append(riga[5:].lstrip())
            elif not riga.strip() and dati:
                yield _evento("\n".join(dati), chiave, modello, pagamento)
                dati = []
        if dati:
            yield _evento("\n".join(dati), chiave, modello, pagamento)


def _evento(testo, chiave, modello, pagamento):
    try:
        ev = json.loads(testo)
    except ValueError:
        raise Errore("Gemini ha mandato una risposta che non si riesce a leggere: riprova.", "servizio") from None
    if isinstance(ev, dict) and ev.get("error"):
        e = ev["error"] if isinstance(ev["error"], dict) else {}
        raise errore_http(e.get("code") if isinstance(e.get("code"), int) else 500, testo, chiave, modello, pagamento)
    return ev if isinstance(ev, dict) else {}


def pezzi(ev):
    """Da un evento: (testo, ragionamento, motivo di fine). Errore se Google ha bloccato domanda o risposta."""
    pf = ev.get("promptFeedback") or {}
    if pf.get("blockReason"):
        raise _bloccata(str(pf["blockReason"]), domanda=True)
    testo, pensiero, fine = [], [], None
    for c in (ev.get("candidates") or [])[:1]:
        for p in ((c.get("content") or {}).get("parts") or []):
            if not isinstance(p, dict) or not isinstance(p.get("text"), str):
                continue
            (pensiero if p.get("thought") else testo).append(p["text"])
        fine = c.get("finishReason")
    if fine in BLOCCHI:
        raise _bloccata(fine)
    return "".join(testo), "".join(pensiero), fine
