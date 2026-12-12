"""Borsa per i widget «Titoli» e «Grafico titolo»: prezzi, andamento e ricerca dei titoli.

Fonti: Twelve Data con la chiave dell'utente (piano gratuito: azioni ed ETF USA, cambi, cripto; niente Borsa Italiana) e,
solo se l'utente la accende (impostazioni borsa.yahoo, spenta di base), Yahoo Finance: interfaccia NON ufficiale, senza
chiave (azioni, ETF, indici, cambi, cripto, anche Borsa Italiana con circa 15 minuti di ritardo), non autorizzata dai
termini di Yahoo e che può smettere di funzionare: solo per uso personale. Con Yahoo acceso si prova prima Yahoo e
Twelve Data fa da riserva; con Yahoo spento solo Twelve Data; senza nessuna delle due il widget spiega come attivarle.
Le richieste partono SOLO da qui, mai dal browser, e il server non fa da passacarte: accetta solo simboli e periodi
validi, chiama solo i due indirizzi scritti qui sotto, con un tempo massimo, un tetto alla dimensione della risposta e
un limite di richieste al minuto.
Ogni risposta va in cache (in memoria e nella tabella borsa_cache): senza internet si mostrano gli ultimi dati salvati
con l'avviso. La chiave di Twelve Data sta nelle impostazioni (borsa.twelvedata_key) e non arriva mai alla pagina.
"""
import datetime, http.client, json, os, re, threading, time, urllib.error, urllib.parse, urllib.request
import zoneinfo
from concurrent.futures import ThreadPoolExecutor, wait

import db

# gli indirizzi delle fonti (le prove li puntano a un finto servizio su 127.0.0.1)
YAHOO = os.environ.get("LS_BORSA_YAHOO", "https://query2.finance.yahoo.com").rstrip("/")
TWELVE = os.environ.get("LS_BORSA_TWELVE", "https://api.twelvedata.com").rstrip("/")
UA = "Mozilla/5.0"          # con un User-Agent più lungo (o nessuno) Yahoo risponde «troppe richieste»
TIMEOUT, MAX_BYTES = 8, 2_000_000

# un simbolo come li scrive Yahoo: ENI.MI, AAPL, ^GSPC, EURUSD=X, BTC-EUR, GC=F, BRK-B. Niente «/», niente «..», niente
# spazi: il simbolo finisce dentro un indirizzo (codificato) e non deve poterne cambiare il senso
SIMBOLO = re.compile(r"(?=.{1,24}$)\^?[A-Z0-9](?:[A-Z0-9\-]|\.(?=[A-Z0-9]))*(?:=[XF])?")
MAX_SIMBOLI = 8
# periodo → (range e intervallo di Yahoo, intervallo e numero di punti di Twelve Data, secondi di cache)
PERIODI = {
    "1G": ("1d", "5m", "5min", 100, 120),
    "5G": ("5d", "30m", "30min", 70, 600),
    "1M": ("1mo", "1d", "1day", 23, 3600),
    "6M": ("6mo", "1d", "1day", 130, 6 * 3600),
    "1A": ("1y", "1d", "1day", 255, 6 * 3600),
    "5A": ("5y", "1wk", "1week", 262, 24 * 3600),
}
# ritardo dei dati di Yahoo per borsa (minuti), quando la risposta non lo dice
RITARDI = {"MIL": 15, "PAR": 15, "AMS": 15, "BRU": 15, "LIS": 15, "GER": 15, "FRA": 15, "STU": 15, "MUN": 15,
           "LSE": 15, "MCE": 15, "EBS": 15, "VIE": 15, "OSL": 15, "STO": 15, "CPH": 15, "HEL": 15}
TIPI = {"EQUITY": "Azione", "ETF": "ETF", "INDEX": "Indice", "CURRENCY": "Cambio", "CRYPTOCURRENCY": "Cripto",
        "MUTUALFUND": "Fondo", "FUTURE": "Future"}


class Errore(Exception):
    """Errore da mostrare così com'è (simbolo non valido, fonte che non risponde...)."""


# ---------------------------------------------------------------- controlli dell'input
def simbolo(s):
    s = (s or "").strip().upper()
    if not SIMBOLO.fullmatch(s):
        raise ValueError("Simbolo non valido")
    return s


def simboli(testo):
    out = []
    for s in (testo or "").split(","):
        if s.strip():
            s = simbolo(s)
            if s not in out:
                out.append(s)
    if not out:
        raise ValueError("Nessun simbolo")
    if len(out) > MAX_SIMBOLI:
        raise ValueError(f"Al massimo {MAX_SIMBOLI} titoli per volta")
    return out


def periodo(p):
    p = (p or "1G").upper()
    if p not in PERIODI:
        raise ValueError("Periodo non valido")
    return p


# ---------------------------------------------------------------- limiti delle richieste
class Limite:
    """Al massimo n richieste per finestra di secondi (in uscita verso una fonte, o in entrata dalla pagina)."""

    def __init__(self, n, secondi):
        self.n, self.secondi, self.t, self.lock = n, secondi, [], threading.Lock()

    def prendi(self):
        with self.lock:
            ora = time.time()
            self.t = [x for x in self.t if ora - x < self.secondi]
            if len(self.t) >= self.n:
                return False
            self.t.append(ora)
            return True


LIM_YAHOO = Limite(30, 60)
LIM_TWELVE = Limite(8, 60)
LIM_TWELVE_GIORNO = Limite(780, 86400)
LIM_PAGINA = Limite(120, 60)          # richieste dalla pagina alle rotte /api/borsa


def entrata_ok():
    return LIM_PAGINA.prendi()


# ---------------------------------------------------------------- cache
_mem, _mem_lock = {}, threading.Lock()


def _cache_leggi(chiave):
    with _mem_lock:
        if chiave in _mem:
            return _mem[chiave]
    try:
        r = db.conn().execute("SELECT aggiornato, dati FROM borsa_cache WHERE chiave=?", (chiave,)).fetchone()
    except Exception:
        return None
    if not r:
        return None
    try:
        v = (r["aggiornato"], json.loads(r["dati"]))
    except Exception:
        return None
    with _mem_lock:
        _mem[chiave] = v
    return v


CACHE_MAX = 500          # X8: le ultime 500 voci (prima ogni ricerca diversa restava per sempre, in memoria e nel database)
_scritture_cache = 0


def pota_cache():
    """Tiene solo le ultime CACHE_MAX voci (le più recenti) in memoria e nella tabella."""
    with _mem_lock:
        if len(_mem) > CACHE_MAX:
            for k in sorted(_mem, key=lambda k: _mem[k][0])[:len(_mem) - CACHE_MAX]:
                del _mem[k]
    try:
        with db.tx():
            db.conn().execute("DELETE FROM borsa_cache WHERE chiave NOT IN "
                              "(SELECT chiave FROM borsa_cache ORDER BY aggiornato DESC LIMIT ?)", (CACHE_MAX,))
    except Exception:
        pass


def _cache_scrivi(chiave, dati):
    global _scritture_cache
    v = (time.time(), dati)
    with _mem_lock:
        _mem[chiave] = v
        _scritture_cache += 1
        pota = _scritture_cache % 25 == 0
    try:
        with db.tx():
            db.conn().execute("INSERT OR REPLACE INTO borsa_cache (chiave, aggiornato, dati) VALUES (?,?,?)",
                              (chiave, v[0], json.dumps(dati, ensure_ascii=False)))
    except Exception:
        pass
    if pota:                                   # ogni 25 scritture: il costo della pulizia resta trascurabile
        pota_cache()


def svuota_memoria():
    """Per le prove: dimentica la cache in memoria (quella nel database resta)."""
    with _mem_lock:
        _mem.clear()


# ---------------------------------------------------------------- richieste alle fonti
class _NessunRinvio(urllib.request.HTTPRedirectHandler):
    """W4: i rinvii (301, 302…) della fonte non si seguono: porterebbero la richiesta, con la chiave di Twelve Data
    nell'indirizzo, verso un indirizzo qualsiasi (anche in http). Diventano un errore."""
    def redirect_request(self, *a, **kw):
        return None


_APRI = None


def _apri(req):
    global _APRI
    if _APRI is None:
        _APRI = urllib.request.build_opener(_NessunRinvio, urllib.request.HTTPSHandler(context=_ssl()))
    return _APRI.open(req, timeout=TIMEOUT)


def _http(url, limite):
    if not limite.prendi():
        raise Errore("Troppe richieste alla fonte dei dati: riprova tra un minuto")
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    t0 = time.monotonic()
    try:
        with _apri(req) as r:
            # W2: si legge a pezzi con una scadenza totale (una fonte che manda un byte ogni tanto non tiene fermo il widget)
            parti, n = [], 0
            while n <= MAX_BYTES:
                if time.monotonic() - t0 > 2 * TIMEOUT:
                    raise Errore("La fonte dei dati è troppo lenta: riprova tra poco")
                pezzo = r.read(min(65536, MAX_BYTES + 1 - n))
                if not pezzo:
                    break
                parti.append(pezzo)
                n += len(pezzo)
            corpo = b"".join(parti)
    except urllib.error.HTTPError as e:
        if e.code == 429:
            raise Errore("La fonte dei dati ha ricevuto troppe richieste: riprova tra poco")
        if e.code == 404:
            raise Errore("Titolo non trovato")
        raise Errore(f"La fonte dei dati non risponde (errore {e.code})")
    except http.client.HTTPException:
        # W3: la risposta si è interrotta a metà (la rete cade, IncompleteRead): un errore come gli altri, non un 500
        raise Errore("La risposta della fonte dei dati si è interrotta: riprova tra poco")
    except (urllib.error.URLError, TimeoutError, OSError):
        raise Errore("Nessuna connessione con la fonte dei dati")
    if len(corpo) > MAX_BYTES:
        raise Errore("Risposta troppo grande")
    try:
        return json.loads(corpo)
    except ValueError:
        raise Errore("Risposta della fonte non valida")


_SSL = None


def _ssl():
    # i certificati di certifi (il Python di python.org su macOS non trova quelli di sistema), come per il meteo
    global _SSL
    if _SSL is None:
        import ssl
        try:
            import certifi
            _SSL = ssl.create_default_context(cafile=certifi.where())
        except ImportError:
            _SSL = ssl.create_default_context()
    return _SSL


def _num(x):
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return x if x == x and abs(x) != float("inf") else None


def _punti(ts, valori, max_punti=0):
    pts = [[int(_num(t)), round(_num(v), 6)] for t, v in zip(ts or [], valori or []) if _num(t) is not None and _num(v) is not None]
    if max_punti and len(pts) > max_punti:          # per la lineetta del widget bastano pochi punti
        passo = len(pts) / max_punti
        pts = [pts[int(i * passo)] for i in range(max_punti - 1)] + [pts[-1]]
    return pts


# ---- Yahoo
def _yahoo_chart(sym, rng, intervallo):
    url = f"{YAHOO}/v8/finance/chart/{urllib.parse.quote(sym, safe='')}?" + urllib.parse.urlencode(
        {"range": rng, "interval": intervallo, "includePrePost": "false"})
    d = _http(url, LIM_YAHOO)
    res = ((d or {}).get("chart") or {}).get("result") or []
    if not res:
        err = ((d or {}).get("chart") or {}).get("error") or {}
        raise Errore("Titolo non trovato" if err else "Risposta della fonte non valida")
    r = res[0]
    meta = r.get("meta") or {}
    q = ((r.get("indicators") or {}).get("quote") or [{}])[0]
    return meta, r.get("timestamp") or [], q.get("close") or []


def _mercato_aperto(meta, ora=None):
    reg = (meta.get("currentTradingPeriod") or {}).get("regular") or {}
    s, e = _num(reg.get("start")), _num(reg.get("end"))
    ora = ora or time.time()
    return bool(s and e and s <= ora < e)


def _yahoo_prezzo(sym):
    meta, ts, close = _yahoo_chart(sym, "1d", "5m")
    prezzo = _num(meta.get("regularMarketPrice"))
    prec = _num(meta.get("chartPreviousClose")) or _num(meta.get("previousClose"))
    if prezzo is None:
        raise Errore("Prezzo non disponibile")
    borsa = meta.get("exchangeName") or ""
    ritardo = _num(meta.get("exchangeDataDelayedBy"))
    return _quota(sym, nome=meta.get("longName") or meta.get("shortName") or sym, valuta=meta.get("currency") or "",
                  prezzo=prezzo, prec=prec, ora=_num(meta.get("regularMarketTime")),
                  aperto=_mercato_aperto(meta), borsa=meta.get("fullExchangeName") or borsa,
                  ritardo=int(ritardo) if ritardo else RITARDI.get(borsa, 0),
                  tipo=TIPI.get(meta.get("instrumentType") or "", ""), linea=_punti(ts, close, 60), fonte="yahoo")


def _yahoo_storico(sym, p):
    rng, intervallo, *_ = PERIODI[p]
    meta, ts, close = _yahoo_chart(sym, rng, intervallo)
    pts = _punti(ts, close)
    if not pts:
        raise Errore("Nessun dato per questo periodo")
    prezzo = _num(meta.get("regularMarketPrice")) or pts[-1][1]
    rif = (_num(meta.get("chartPreviousClose")) or pts[0][1]) if p == "1G" else pts[0][1]
    borsa = meta.get("exchangeName") or ""
    ritardo = _num(meta.get("exchangeDataDelayedBy"))
    return {"simbolo": sym, "periodo": p, "nome": meta.get("longName") or meta.get("shortName") or sym,
            "valuta": meta.get("currency") or "", "prezzo": prezzo, "riferimento": rif,
            "chiusura_prec": _num(meta.get("chartPreviousClose")) if p == "1G" else None,
            "punti": pts, "aperto": _mercato_aperto(meta), "borsa": meta.get("fullExchangeName") or borsa,
            "ritardo": int(ritardo) if ritardo else RITARDI.get(borsa, 0), "fuso": meta.get("exchangeTimezoneName") or "",
            "fonte": "yahoo"}


def _yahoo_cerca(q):
    url = f"{YAHOO}/v1/finance/search?" + urllib.parse.urlencode({"q": q, "quotesCount": 10, "newsCount": 0, "listsCount": 0})
    d = _http(url, LIM_YAHOO)
    out = []
    for x in (d or {}).get("quotes") or []:
        s, t = (x.get("symbol") or "").upper(), x.get("quoteType") or ""
        if not SIMBOLO.fullmatch(s) or t not in TIPI:
            continue
        out.append({"simbolo": s, "nome": (x.get("longname") or x.get("shortname") or s)[:120], "tipo": TIPI[t],
                    "borsa": (x.get("exchDisp") or x.get("exchange") or "")[:60]})
    return out[:10]


# ---- le fonti accese
def yahoo_acceso():
    """Yahoo Finance solo se l'utente l'ha acceso (Impostazioni → Widget → Borsa). Di base spento; chi lo usava già prima
    lo trova acceso (db.migra_borsa)."""
    return (db.get_settings().get("borsa") or {}).get("yahoo") is True


SENZA_FONTE = ("Nessuna fonte dei dati di borsa: aggiungi la chiave gratuita di Twelve Data in Impostazioni → Widget → "
               "Borsa (oppure accendi lì Yahoo Finance, solo per uso personale)")


# ---- Twelve Data (con la chiave dell'utente)
def chiave_twelve():
    return (db.get_settings().get("borsa") or {}).get("twelvedata_key") or ""


def _td_simbolo(sym):
    """Il simbolo nel formato di Twelve Data, se il piano gratuito lo copre: USA, cambi e cripto."""
    m = re.fullmatch(r"([A-Z]{3})([A-Z]{3})=X", sym)
    if m:
        return f"{m.group(1)}/{m.group(2)}"
    m = re.fullmatch(r"([A-Z0-9]{2,10})-([A-Z]{3})", sym)
    if m:
        return f"{m.group(1)}/{m.group(2)}"
    if re.fullmatch(r"[A-Z]{1,5}", sym):
        return sym
    return None


def _da_td(x):
    """Il simbolo di Twelve Data nel formato di Yahoo (quello che si salva): EUR/USD → EURUSD=X, BTC/EUR → BTC-EUR."""
    s = (x.get("symbol") or "").upper()
    if "/" in s:
        a, _, b = s.partition("/")
        return f"{a}-{b}" if "digital" in (x.get("instrument_type") or "").lower() else f"{a}{b}=X"
    return s


def _td(percorso, params):
    k = chiave_twelve()
    if not k:
        raise Errore("Twelve Data non configurato")
    if not LIM_TWELVE_GIORNO.prendi():
        raise Errore("Limite giornaliero di Twelve Data raggiunto")
    d = _http(f"{TWELVE}/{percorso}?" + urllib.parse.urlencode({**params, "apikey": k}), LIM_TWELVE)
    if isinstance(d, dict) and d.get("status") == "error":
        raise Errore("Twelve Data: " + str(d.get("message") or "errore")[:120].replace(k, "…"))
    return d


def _td_prezzo(sym):
    s = _td_simbolo(sym)
    if not s:
        raise Errore("Titolo non coperto da Twelve Data")
    q = _td("quote", {"symbol": s})
    ts = _td("time_series", {"symbol": s, "interval": "5min", "outputsize": 80})
    vals = list(reversed((ts or {}).get("values") or []))
    fuso = ((ts or {}).get("meta") or {}).get("exchange_timezone") or q.get("exchange_timezone")
    linea = _punti([_ts(v.get("datetime"), fuso) for v in vals], [v.get("close") for v in vals], 60)
    prezzo = _num(q.get("close"))
    if prezzo is None:
        raise Errore("Prezzo non disponibile")
    return _quota(sym, nome=q.get("name") or sym, valuta=q.get("currency") or q.get("currency_quote") or "",
                  prezzo=prezzo, prec=_num(q.get("previous_close")), ora=_num(q.get("last_quote_at")) or _num(q.get("timestamp")),
                  aperto=bool(q.get("is_market_open")), borsa=q.get("exchange") or "", ritardo=0, tipo="",
                  linea=linea, fonte="twelvedata")


def _td_storico(sym, p):
    s = _td_simbolo(sym)
    if not s:
        raise Errore("Titolo non coperto da Twelve Data")
    _, _, intervallo, n, _ = PERIODI[p]
    d = _td("time_series", {"symbol": s, "interval": intervallo, "outputsize": n})
    vals = list(reversed((d or {}).get("values") or []))
    meta = (d or {}).get("meta") or {}
    pts = _punti([_ts(v.get("datetime"), meta.get("exchange_timezone")) for v in vals], [v.get("close") for v in vals])
    if not pts:
        raise Errore("Nessun dato per questo periodo")
    return {"simbolo": sym, "periodo": p, "nome": sym, "valuta": meta.get("currency") or "", "prezzo": pts[-1][1],
            "riferimento": pts[0][1], "chiusura_prec": None, "punti": pts, "aperto": None, "borsa": meta.get("exchange") or "",
            "ritardo": 0, "fuso": meta.get("exchange_timezone") or "", "fonte": "twelvedata"}


def _database_fusi():
    """Vero se il computer conosce i fusi orari (database di sistema o pacchetto tzdata): «UTC» si legge sempre."""
    try:
        zoneinfo.ZoneInfo("UTC")
        return True
    except (zoneinfo.ZoneInfoNotFoundError, ValueError, OSError):
        return False


def _ts(s, fuso=None):
    """L'istante (secondi Unix) di un orario di Twelve Data. W9: quegli orari sono nel fuso della borsa
    (exchange_timezone, es. America/New_York), non in quello del Mac; senza fuso (o con un nome sconosciuto) si usa
    quello del Mac come prima."""
    tz = None
    if fuso:
        try:
            tz = zoneinfo.ZoneInfo(str(fuso))
        except (zoneinfo.ZoneInfoNotFoundError, ValueError, OSError):
            tz = None
            if not _database_fusi():
                # Windows non ha i fusi orari di suo: senza il pacchetto tzdata i nomi non si leggono. Meglio dirlo che
                # mostrare orari spostati di ore (quelli del computer, nel fuso sbagliato)
                raise Errore("Mancano i fusi orari su questo computer: installa il pacchetto «tzdata» "
                             "(riavvia la Life SuiteU: lo fa da sola con internet) per vedere gli orari della borsa.") from None
    for f in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            t = datetime.datetime.strptime(s, f)
        except (TypeError, ValueError):
            continue
        return int(t.replace(tzinfo=tz).timestamp()) if tz else int(time.mktime(t.timetuple()))
    return None


def _quota(sym, *, nome, valuta, prezzo, prec, ora, aperto, borsa, ritardo, tipo, linea, fonte):
    var = round(prezzo - prec, 6) if prec else None
    return {"simbolo": sym, "nome": str(nome)[:120], "valuta": str(valuta)[:8], "prezzo": prezzo, "chiusura_prec": prec,
            "variazione": var, "variazione_pct": round(var / prec * 100, 4) if prec and var is not None else None,
            "ora": int(ora) if ora else None, "aperto": aperto, "borsa": str(borsa)[:60], "ritardo": ritardo,
            "tipo": tipo, "linea": linea, "fonte": fonte}


# ---------------------------------------------------------------- con cache e riserva
_ERRORI, ERRORE_MEMORIA = {}, 90       # chiave → (quando, messaggio): un titolo che non risponde non si richiede ogni minuto
_ERRORI_LOCK = threading.Lock()


def _errore_ricordato(chiave):
    with _ERRORI_LOCK:
        e = _ERRORI.get(chiave)
    return e[1] if e and time.time() - e[0] < ERRORE_MEMORIA else None


def _ricorda_errore(chiave, msg):
    with _ERRORI_LOCK:
        ora = time.time()
        if len(_ERRORI) > 200:
            for k in [k for k, e in _ERRORI.items() if ora - e[0] >= ERRORE_MEMORIA]:
                del _ERRORI[k]
        _ERRORI[chiave] = (ora, msg)


def _con_cache(chiave, durata, yahoo, twelve, forza=False):
    """I dati dalla cache se sono freschi; altrimenti dalla fonte (Yahoo se è acceso, poi Twelve Data se c'è la chiave); se le
    fonti non rispondono, gli ultimi dati salvati con l'avviso; se non ce ne sono, l'errore. W8: dopo un errore le fonti
    si lasciano in pace per 90 secondi (un titolo che non esiste più non consuma ogni minuto la quota di Twelve Data);
    un «Aggiorna adesso» esplicito riprova subito."""
    con_yahoo = yahoo_acceso()
    fonti = ([yahoo] if con_yahoo else []) + ([twelve] if chiave_twelve() else [])
    if not fonti:                       # nessuna fonte accesa: nemmeno i dati salvati
        raise Errore(SENZA_FONTE)
    c = _cache_leggi(chiave)
    if c and not con_yahoo and (c[1] or {}).get("fonte") == "yahoo":
        c = None                        # Yahoo spento: i suoi dati salvati non si mostrano più
    if c and not forza and time.time() - c[0] < durata(c[1]):
        return {**c[1], "aggiornato": int(c[0]), "vecchio": False}
    ricordato = None if forza else _errore_ricordato(chiave)
    if ricordato:
        if c:
            return {**c[1], "aggiornato": int(c[0]), "vecchio": True, "avviso": ricordato}
        raise Errore(ricordato)
    errore = None
    for f in fonti:
        try:
            dati = f()
            _cache_scrivi(chiave, dati)
            with _ERRORI_LOCK:
                _ERRORI.pop(chiave, None)
            return {**dati, "aggiornato": int(time.time()), "vecchio": False}
        except Errore as e:
            errore = errore or str(e)
    _ricorda_errore(chiave, errore or "Dati non disponibili")
    if c:
        return {**c[1], "aggiornato": int(c[0]), "vecchio": True, "avviso": errore}
    raise Errore(errore or "Dati non disponibili")


# W2: i titoli si chiedono in parallelo e tutta la richiesta ha una scadenza (prima uno dopo l'altro, ognuno con il suo
# tempo massimo: con la fonte muta 8 titoli tenevano il widget su «Carico…» 64 s, 128 con Twelve Data). Quelli che non
# arrivano in tempo (anche per un DNS bloccato) risultano «troppo lenta» e riprovano al giro dopo
_LAVORI = ThreadPoolExecutor(max_workers=16, thread_name_prefix="borsa")
LENTA = "La fonte dei dati è troppo lenta: riprovo tra poco"


def _scadenza():
    return 2 * TIMEOUT + 2


def _prezzo(s, forza):
    try:
        return _con_cache(f"p:{s}", lambda d: 120 if d.get("aperto") else 900,
                          lambda: _yahoo_prezzo(s), lambda: _td_prezzo(s), forza)
    except Errore as e:
        return {"simbolo": s, "errore": str(e)}


def prezzi(lista, forza=False):
    lavori = [_LAVORI.submit(_prezzo, s, forza) for s in lista]
    wait(lavori, timeout=_scadenza())
    out = []
    for s, f in zip(lista, lavori):
        if not f.done():
            out.append({"simbolo": s, "errore": LENTA})
            continue
        try:
            out.append(f.result())
        except Exception:
            out.append({"simbolo": s, "errore": "Risposta della fonte non valida"})
    return out


def storico(s, p, forza=False):
    durata = PERIODI[p][4]
    f = _LAVORI.submit(_con_cache, f"s:{s}:{p}", lambda d: durata, lambda: _yahoo_storico(s, p), lambda: _td_storico(s, p), forza)
    wait([f], timeout=_scadenza())
    if not f.done():
        raise Errore(LENTA)
    return f.result()


def cerca(q):
    q = re.sub(r"\s+", " ", (q or "").strip())
    if not q:
        return []
    if len(q) > 40 or not re.fullmatch(r"[\w .&'^=\-/]+", q):
        raise ValueError("Ricerca non valida")
    yahoo, chiave = yahoo_acceso(), chiave_twelve()
    if not yahoo and not chiave:
        raise Errore(SENZA_FONTE)
    # la cache delle ricerche è separata per fonte: con Yahoo spento non escono titoli trovati da Yahoo (e che Twelve Data
    # non copre, come ENI.MI)
    k = ("c:" if yahoo else "ct:") + q.lower()
    c = _cache_leggi(k)
    if c and time.time() - c[0] < 86400:
        return c[1]

    def con_twelve():
        d = _td("symbol_search", {"symbol": q, "outputsize": 10})
        return [{"simbolo": s, "nome": (x.get("instrument_name") or s)[:120], "tipo": x.get("instrument_type") or "",
                 "borsa": (x.get("exchange") or "")[:60]}
                for x in (d or {}).get("data") or [] if (s := _da_td(x)) and SIMBOLO.fullmatch(s) and _td_simbolo(s)][:10]
    try:
        r = _yahoo_cerca(q) if yahoo else con_twelve()
    except Errore:
        if c:
            return c[1]
        if not (yahoo and chiave):
            raise
        r = con_twelve()
    _cache_scrivi(k, r)
    return r


def pubblico(st):
    """Le impostazioni della borsa che vede la pagina: se Yahoo è acceso e se la chiave c'è, mai la chiave."""
    return {"ha_chiave_twelvedata": bool((st or {}).get("twelvedata_key")), "yahoo": (st or {}).get("yahoo") is True}


def pulisci_impostazioni(nuove, attuali):
    out = dict(attuali or {})
    k = nuove.get("twelvedata_key")
    if isinstance(k, str) and k.strip():
        k = k.strip()
        if not re.fullmatch(r"[A-Za-z0-9_-]{8,80}", k):
            raise ValueError("Chiave di Twelve Data non valida")
        out["twelvedata_key"] = k
    if nuove.get("togli_chiave"):
        out["twelvedata_key"] = ""
    if "yahoo" in nuove:
        if not isinstance(nuove["yahoo"], bool):
            raise ValueError("Yahoo Finance: serve sì o no")
        out["yahoo"] = nuove["yahoo"]
    return {"twelvedata_key": out.get("twelvedata_key") or "", "yahoo": out.get("yahoo") is True}
