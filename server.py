#!/usr/bin/env python3
"""Life SuiteU - server locale.

Avvio:  ./avvia.command (Mac) o avvia.bat (Windows)   (oppure: .venv/bin/python server.py)
Apri:   http://localhost:8790
"""
import atexit, email.utils, errno, gc, hashlib, hmac, ipaddress, json, math, mimetypes, os, re, secrets, shutil, signal, socket, socketserver, sqlite3, sys, tempfile, threading, time, traceback, urllib.parse, urllib.request
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from http.cookies import SimpleCookie

import agenda_ai
import ai
import coderun
import db
import gemini
import indici
import memoria
import borsa
import palazzi
import pdf
import piattaforma

PORT = int(os.environ.get("PORT", 8790))
# su quali reti ascolta il server: di base solo su questo Mac (127.0.0.1). Con «Accesso dalla rete» acceso in
# Impostazioni → PIN e sicurezza (security.lan) ascolta su tutte le reti (0.0.0.0), dal riavvio successivo: vedi main().
# La variabile HOST, se c'è, prevale (le prove la usano)
HOST_ENV = os.environ.get("HOST")
HOST = HOST_ENV or "127.0.0.1"
STATIC = os.path.join(db.BASE, "static")
MAX_UPLOAD = 200 * 1024 * 1024
MAX_IMPORT_ZIP = 4 * 1024 * 1024 * 1024   # un'esportazione .zip con le immagini della Memoria
# i formati degli sfondi che il modulo mimetypes di Python non sempre conosce
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("image/avif", ".avif")
# il nome del cookie contiene la porta (S4): i cookie valgono per tutte le porte di localhost, così la copia di prova
# (8799) o un altro servizio locale non ricevono né sovrascrivono la sessione della Life SuiteU vera
COOKIE = f"ls_session_{PORT}"
# tentativi del PIN sbagliati: chiave (ip, o "*" per tutta la rete) -> [errori, bloccato fino a, blocchi già subiti].
# Il controllo e il conteggio avvengono sotto PIN_LOCK, uno alla volta: con richieste parallele non si prova di più
FAILS = {}
PIN_LOCK = threading.Lock()
PIN_MAX = 5           # errori di fila da uno stesso indirizzo prima dell'attesa
PIN_MAX_RETE = 15     # errori in tutto dagli altri dispositivi (indirizzi diversi) prima dell'attesa per tutta la rete
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
# Windows legge i tipi dal registro, dove un programma installato può averli cambiati (.js come testo, .json come altro):
# i file dell'app hanno sempre il loro tipo
for _t, _e in (("application/json", ".json"), ("image/svg+xml", ".svg"), ("font/woff2", ".woff2"), ("font/woff", ".woff"),
               ("application/manifest+json", ".webmanifest"), ("text/html", ".html"), ("application/pdf", ".pdf"),
               ("image/png", ".png"), ("image/jpeg", ".jpg"), ("image/x-icon", ".ico")):
    mimetypes.add_type(_t, _e)
mimetypes.add_type("application/wasm", ".wasm")   # Python nel browser (vendor/pyodide): il browser la compila mentre arriva


# ---------------------------------------------------------------- sicurezza
def hash_pin(pin, salt):
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), 240_000).hex()


def pin_set():
    return bool(db.get_raw("pin_hash"))


def session_ttl():
    try:
        m = int(db.get_settings()["security"].get("autolock_min") or 0)
    except (TypeError, ValueError, AttributeError):
        m = 15   # un valore rovinato (da un file vecchio) non blocca l'app: vale il blocco di base (S3)
    return m * 60 if m > 0 else 12 * 3600


def valid_session(token, rinnova=True):
    """La sessione esiste e non è scaduta. rinnova=False: una richiesta automatica della pagina, che non la tiene viva."""
    if not token:
        return False
    r = db.conn().execute("SELECT last_seen FROM sessions WHERE token=?", (token,)).fetchone()
    if not r:
        return False
    if time.time() - r["last_seen"] > session_ttl():
        with db.tx():
            db.conn().execute("DELETE FROM sessions WHERE token=?", (token,))
        return False
    if rinnova:
        with db.tx():
            db.conn().execute("UPDATE sessions SET last_seen=? WHERE token=?", (time.time(), token))
    return True


def is_local(ip):
    try:
        return ipaddress.ip_address(ip).is_loopback
    except ValueError:
        return False


def _pin_keys(ip):
    # dalla rete conta anche il totale: chi cambia indirizzo (IPv6) non ottiene altri tentativi
    return [ip] if is_local(ip) else [ip, "*"]


def pin_wait(ip):
    """Secondi di attesa prima di poter provare di nuovo il PIN da questo indirizzo (0 = si può provare)."""
    now = time.time()
    return max([0] + [int(FAILS[k][1] - now) + 1 for k in _pin_keys(ip) if k in FAILS and FAILS[k][1] > now])


def pin_check(ip, pin):
    """Controlla il PIN contando i tentativi. Da chiamare con PIN_LOCK preso. True se giusto."""
    if hmac.compare_digest(hash_pin(pin, db.get_raw("pin_salt")), db.get_raw("pin_hash")):
        for k in _pin_keys(ip):
            FAILS.pop(k, None)
        return True
    for k in _pin_keys(ip):
        f = FAILS.setdefault(k, [0, 0, 0])
        f[0] += 1
        if f[0] >= (PIN_MAX if k != "*" else PIN_MAX_RETE):
            # attesa crescente: 1 minuto, poi 2, 4, 8… fino a un'ora
            f[0], f[2] = 0, f[2] + 1
            f[1] = time.time() + min(3600, 60 * 2 ** (f[2] - 1))
    return False


# ---------------------------------------------------------------- meteo (Open-Meteo, gratuito, senza chiave)
def _ssl_context():
    import ssl
    try:
        import certifi  # il Python di python.org su macOS non trova i certificati di sistema
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


SSL_CTX = _ssl_context()


def http_json(url, timeout=12):
    req = urllib.request.Request(url, headers={"User-Agent": "life-suite-local/1.0"})
    with urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX) as r:
        return json.loads(r.read())


def geocode(q):
    url = "https://geocoding-api.open-meteo.com/v1/search?" + urllib.parse.urlencode(
        {"name": q, "count": 6, "language": "it", "format": "json"})
    res = http_json(url).get("results") or []
    return [{"name": r["name"], "label": ", ".join(x for x in (r["name"], r.get("admin1"), r.get("country")) if x),
             "lat": r["latitude"], "lon": r["longitude"]} for r in res]


# limiti di frequenza dalla pagina (X3): dagli altri siti le rotte sono già chiuse; questi servono contro un errore
# dell'interfaccia (un ciclo, un doppio clic) o un dispositivo con il PIN che moltiplica le chiamate a chi paga o a Open-Meteo
LIM_GEOCODE = borsa.Limite(30, 60)             # ricerca della città
LIM_METEO_FORZATO = borsa.Limite(6, 60)        # «aggiorna» del meteo (senza «aggiorna» risponde la memoria)
LIM_AI_MEMORIA = borsa.Limite(12, 60)          # «Suggerisci collegamenti» e immagine vivida: al minuto…
AI_MEMORIA_INSIEME = threading.BoundedSemaphore(2)   # …e al massimo due insieme


# il meteo di un'altra città (widget Meteo con la sua città): coordinate arrotondate, al massimo 6 città in memoria,
# 15 minuti ciascuna. Solo Open-Meteo, solo numeri: il server non chiama altri indirizzi
_WX_CITTA, _WX_LOCK = {}, threading.Lock()


def _coord(v, lim):
    try:
        x = round(float(v), 2)
    except (TypeError, ValueError):
        raise ValueError("Coordinate non valide")
    if not -lim <= x <= lim or x != x:
        raise ValueError("Coordinate non valide")
    return x


def weather_at(lat, lon, force=False):
    lat, lon = _coord(lat, 90), _coord(lon, 180)
    key = f"{lat},{lon}"
    with _WX_LOCK:
        c = _WX_CITTA.get(key)
    if c and not force and time.time() - c["t"] < 900:
        return {"configured": True, **c["data"]}
    data = http_json(_wx_url(lat, lon))
    with _WX_LOCK:
        _WX_CITTA[key] = {"t": time.time(), "data": data}
        for k in sorted(_WX_CITTA, key=lambda k: _WX_CITTA[k]["t"])[:-6]:
            _WX_CITTA.pop(k, None)
    return {"configured": True, **data}


def _wx_url(lat, lon):
    return "https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode({
        "latitude": lat, "longitude": lon, "timezone": "auto", "forecast_days": 6,
        "current": "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day,precipitation",
        "hourly": "temperature_2m,weather_code,precipitation_probability,is_day",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset",
    })


def weather(force=False):
    city = db.get_settings()["city"]
    if city.get("lat") is None:
        return {"configured": False}
    cache = db.get_raw("_weather_cache")
    if (not force and cache and cache.get("lat") == city["lat"] and cache.get("lon") == city["lon"]
            and time.time() - cache.get("t", 0) < 900):
        return {"configured": True, "label": city.get("label"), **cache["data"]}
    url = "https://api.open-meteo.com/v1/forecast?" + urllib.parse.urlencode({
        "latitude": city["lat"], "longitude": city["lon"], "timezone": "auto", "forecast_days": 6,
        "current": "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day,precipitation",
        "hourly": "temperature_2m,weather_code,precipitation_probability,is_day",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset",
    })
    data = http_json(url)
    db.set_setting("_weather_cache", {"t": time.time(), "lat": city["lat"], "lon": city["lon"],
                                      "label": city.get("label"), "data": data})
    return {"configured": True, "label": city.get("label"), **data}


# ---------------------------------------------------------------- handler
class TooBig(ValueError):
    """Corpo della richiesta oltre il limite (risposta 413)."""


def _finiti(x):
    """Una copia dei dati con i numeri non finiti (NaN, infinito) al posto di null."""
    if isinstance(x, float):
        return x if math.isfinite(x) else None
    if isinstance(x, dict):
        return {k: _finiti(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [_finiti(v) for v in x]
    return x


class Interrupted(ValueError):
    """Il corpo della richiesta è arrivato a metà (connessione interrotta): risposta 400, niente salvato."""


# i nomi con cui si può aprire la Life SuiteU: localhost, un indirizzo IP (quello del Mac nella rete di casa), il nome
# Bonjour del Mac (…​.local). Un nome di dominio qualsiasi no: un sito che fa puntare il suo nome a 127.0.0.1
# (DNS rebinding) leggerebbe i dati come se fosse la Life SuiteU stessa
def host_name_ok(host):
    try:
        name = urllib.parse.urlsplit("//" + (host or "")).hostname or ""
    except ValueError:
        return False
    if not name:
        return False
    if name == "localhost" or name.endswith(".local") or name == socket.gethostname().lower():
        return True
    try:
        ipaddress.ip_address(name)
        return True
    except ValueError:
        return False


STDIN_WAIT = re.compile(r"/api/code/stdin/([A-Za-z0-9_-]{16,64})/wait")

# la galleria degli sfondi e il secondo cervello (schede e ripassi) hanno le loro rotte, non il CRUD generico
COLLECTIONS = set(db.TABLES) - {"backgrounds"} - db.MEMORIA_TABLES - db.AI_TABLES


class _Contatore:
    """Il canale della richiesta, che conta i byte letti (B6)."""
    def __init__(self, f):
        self.f, self.n = f, 0

    def read(self, *a):
        b = self.f.read(*a)
        self.n += len(b)
        return b

    def readline(self, *a):
        b = self.f.readline(*a)
        self.n += len(b)
        return b

    def __getattr__(self, k):
        return getattr(self.f, k)


class Handler(BaseHTTPRequestHandler):
    server_version = "LifeSuite/1.0"
    protocol_version = "HTTP/1.1"
    # una connessione che resta ferma (niente dati per 60 s) viene chiusa: non occupa un thread per sempre
    timeout = 60

    def log_message(self, fmt, *args):
        if os.environ.get("LS_DEBUG"):
            sys.stderr.write("%s - %s\n" % (self.client_address[0], fmt % args))

    # ---- intestazioni di sicurezza (S7), aggiunte a ogni risposta in end_headers:
    # - nessun altro sito può mostrare la Life SuiteU dentro una sua pagina (clic nascosti su «Svuota il cestino»):
    #   X-Frame-Options DENY e frame-ancestors 'none'. Eccezioni: i file dei materiali, che il visore dell'app mostra in
    #   un suo iframe (solo la stessa origine), e la pagina isolata di Python, che ha la sua politica (L1);
    # - nosniff: il browser non indovina il tipo di un file (un testo non diventa mai uno script);
    # - Referrer-Policy same-origin e non no-referrer: con no-referrer Chrome manda «Origin: null» su ogni salvataggio
    #   (POST, PUT, DELETE) anche verso la stessa app, e il controllo same_origin() li rifiuterebbe. Con same-origin
    #   l'indirizzo della pagina non esce mai verso altri siti, e l'Origin resta quello vero.
    def send_response(self, code, message=None):
        self._sent = set()
        super().send_response(code, message)

    def send_header(self, keyword, value):
        if hasattr(self, "_sent"):
            self._sent.add(keyword.lower())
        super().send_header(keyword, value)

    def end_headers(self):
        sent = getattr(self, "_sent", set())
        if "x-content-type-options" not in sent:
            self.send_header("X-Content-Type-Options", "nosniff")
        if "referrer-policy" not in sent:
            self.send_header("Referrer-Policy", "same-origin")
        # una sola Content-Security-Policy per risposta: chi ne manda una sua ci mette anche frame-ancestors
        cornice, csp = getattr(self, "cornice", "none"), "content-security-policy" in sent
        if cornice == "none":
            self.send_header("X-Frame-Options", "DENY")
            if not csp:
                self.send_header("Content-Security-Policy", "frame-ancestors 'none'")
        elif cornice == "self":
            self.send_header("X-Frame-Options", "SAMEORIGIN")
            if not csp:
                self.send_header("Content-Security-Policy", "frame-ancestors 'self'")
        super().end_headers()

    # ---- helpers
    @property
    def ip(self):
        return self.client_address[0]

    def cookie_token(self):
        c = SimpleCookie(self.headers.get("Cookie") or "")
        return c[COOKIE].value if COOKIE in c else None

    def send_json(self, code, obj, headers=None):
        # mai NaN o Infinity nelle risposte (non sono JSON valido per il browser): se ce ne sono nei dati, diventano null
        try:
            body = json.dumps(obj, ensure_ascii=False, allow_nan=False).encode()
        except ValueError:
            body = json.dumps(_finiti(obj), ensure_ascii=False, allow_nan=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def send_zip(self, scrivi, filename):
        """Un archivio .zip preparato in un file temporaneo (può essere grande: le immagini) e mandato a pezzi."""
        with tempfile.TemporaryFile() as f:
            scrivi(f)
            size = f.tell()
            f.seek(0)
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Length", str(size))
            self.send_header("Content-Disposition", f"attachment; filename={filename}")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            while chunk := f.read(1024 * 1024):
                self.wfile.write(chunk)

    def err(self, code, msg, extra=None):
        self.send_json(code, {"error": msg, **(extra or {})})

    def length(self):
        """La lunghezza del corpo della richiesta (Content-Length): un numero valido, mai negativo."""
        v = (self.headers.get("Content-Length") or "0").strip()
        if not v.isdigit():
            self.close_connection = True
            raise ValueError("Content-Length non valido")
        return int(v)

    def body_json(self, limit=20 * 1024 * 1024):
        """Il corpo JSON della richiesta: deve essere un oggetto {…} inviato come application/json."""
        n = self.length()
        if n > limit:
            self.close_connection = True   # il corpo non viene letto: la connessione non si può riusare
            raise TooBig("Richiesta troppo grande")
        raw = self.rfile.read(n) if n else b""
        if raw.strip() and not (self.headers.get("Content-Type") or "").lower().startswith("application/json"):
            raise ValueError("i dati devono essere inviati come application/json")
        v = db.json_rigoroso(raw or b"{}")         # niente NaN, Infinity, 1e999 (X2)
        if not isinstance(v, dict):
            raise ValueError("i dati devono essere un oggetto JSON")
        return v

    # i tipi di file che il browser potrebbe eseguire come pagina (script dentro un svg o un html caricato)
    ACTIVE_TYPES = ("text/html", "image/svg+xml", "application/xhtml+xml", "text/xml", "application/xml")

    def send_file(self, path, download_name=None, cache=True, untrusted=False, extra=None):
        """untrusted = un file caricato (materiali): il browser non deve indovinarne il tipo e, se è una pagina o un
        svg, lo apre in una sandbox senza script e senza i permessi dell'app."""
        if not os.path.isfile(path):
            return self.err(404, "File non trovato")
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        st = os.stat(path)
        size = st.st_size
        # "no-cache" = il browser chiede ogni volta se il file è cambiato: se è uguale (stessa impronta) risponde
        # «304, non modificato» e non lo riscarica (Python nel browser pesa 14 MB). Le modifiche si vedono subito lo stesso
        tag = f'"{st.st_mtime_ns:x}-{size:x}"'
        if cache and tag in (self.headers.get("If-None-Match") or ""):
            self.send_response(304)
            self.send_header("ETag", tag)
            self.send_header("Cache-Control", "no-cache")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type", ctype + ("; charset=utf-8" if ctype.startswith("text/") else ""))
        self.send_header("Content-Length", str(size))
        self.send_header("Cache-Control", "no-cache" if cache else "no-store")
        if cache:
            self.send_header("ETag", tag)
            self.send_header("Last-Modified", email.utils.formatdate(st.st_mtime, usegmt=True))
        if download_name:
            q = urllib.parse.quote(download_name)
            self.send_header("Content-Disposition", f"inline; filename*=UTF-8''{q}")
        if untrusted:
            self.send_header("X-Content-Type-Options", "nosniff")
            if ctype in self.ACTIVE_TYPES:
                self.send_header("Content-Security-Policy", "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'; "
                                 + ("frame-ancestors 'self'" if getattr(self, "cornice", "none") == "self" else "frame-ancestors 'none'"))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        with open(path, "rb") as f:
            while chunk := f.read(256 * 1024):
                self.wfile.write(chunk)

    def read_all(self, n):
        """Il corpo della richiesta, tutto: se la connessione si interrompe prima (Interrupted) non si salva niente."""
        data = self.rfile.read(n) if n > 0 else b""
        if len(data) != n:
            self.close_connection = True
            raise Interrupted("Caricamento interrotto: il file non è arrivato completo, riprova")
        return data

    def drain(self, limit=64 * 1024 * 1024):
        """Legge e butta il corpo della richiesta (fino a 64 MB), così la connessione resta pulita."""
        left = min(self.length(), limit)
        while left > 0 and (chunk := self.rfile.read(min(left, 1024 * 1024))):
            left -= len(chunk)

    def authorized(self, rinnova=True):
        # senza PIN entra solo chi è davvero su questo Mac: indirizzo di loopback E nome localhost sulla porta giusta.
        # Un tunnel o un proxy locale (ssh -R, inoltro delle porte di VS Code, tailscale serve) arriva anche lui da
        # 127.0.0.1, ma con un altro nome o un'altra porta: senza PIN resta fuori (S5)
        if not pin_set():
            return self.code_local()
        return valid_session(self.cookie_token(), rinnova)

    # la pagina è stata aperta da questo computer (localhost), e non da un altro indirizzo con un nome qualsiasi:
    # l'indirizzo vero di chi chiama è di loopback E il nome nella barra degli indirizzi è localhost. Il nome da solo
    # non basta a dire che una richiesta è locale; serve solo a rifiutarne di più (DNS rebinding, proxy come tailscale serve)
    def host_local(self):
        host = (self.headers.get("Host") or "").strip().lower()
        m = re.fullmatch(r"(localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?", host)
        return bool(m) and int(m.group(2) or 80) == PORT

    def code_local(self):
        return is_local(self.ip) and self.host_local()

    # la richiesta viene da una pagina della Life SuiteU stessa, non da un altro sito aperto nel browser (né da un'altra
    # porta di localhost). I browser mandano Sec-Fetch-Site (e Origin sulle richieste che modificano); un programma
    # sul Mac (o le prove) può non mandarli: in quel caso decide il PIN, come sempre
    def same_origin(self):
        site = self.headers.get("Sec-Fetch-Site")
        if site and site not in ("same-origin", "none"):
            return False
        origin = self.headers.get("Origin")
        if origin is None:
            return True
        return origin != "null" and urllib.parse.urlparse(origin).netloc.lower() == (self.headers.get("Host") or "").lower()

    # eseguire C, C++ e Octave: solo da questo computer (indirizzo vero di loopback e nome localhost), dalla pagina della
    # Life SuiteU (Origin uguale, X-LS-Code e JSON: da un altro sito servirebbe un preflight, che il server non concede)
    def code_gate(self):
        if not self.code_local():
            return "C e C++ si eseguono solo dal computer dove gira la Life SuiteU, non dal telefono o da un altro dispositivo."
        origin = self.headers.get("Origin") or ""
        if not origin or urllib.parse.urlparse(origin).netloc.lower() != (self.headers.get("Host") or "").lower():
            return "Richiesta non permessa"
        if self.headers.get("X-LS-Code") != "1" or not (self.headers.get("Content-Type") or "").startswith("application/json"):
            return "Richiesta non permessa"
        return None

    def deny(self):
        if not pin_set() and not self.code_local():
            return self.err(403, f"Per usare la Life SuiteU da un altro dispositivo imposta prima un PIN dal {piattaforma.nome_dispositivo()}.",
                            {"code": "pin_required_for_lan"})
        return self.err(401, "Bloccata", {"code": "locked"})

    # ---- routing
    def route(self, method):
        self.cornice = "none"   # vedi end_headers
        u = urllib.parse.urlparse(self.path)
        path, qs = u.path, urllib.parse.parse_qs(u.query)
        q = {k: v[0] for k, v in qs.items()}
        if not host_name_ok(self.headers.get("Host")):
            self.close_connection = True
            return self.err(403, "Indirizzo non riconosciuto: apri la Life SuiteU da http://localhost:%d "
                                 "o dall'indirizzo IP del %s" % (PORT, piattaforma.nome_dispositivo()))
        if path.startswith("/_print/") and method == "GET":
            return self.print_page(path[len("/_print/"):])
        # il worker di Python aspetta l'input: arriva dall'iframe isolato (origine opaca, senza cookie), quindi niente
        # sessione e niente controllo dell'origine. Vale solo con l'id segreto di un canale aperto dalla pagina (L1)
        m = STDIN_WAIT.fullmatch(path)
        if m and method == "POST":
            self.drain(limit=4096)
            if self.length() > 4096:
                self.close_connection = True
            return self.send_json(200, coderun.stdin_wait(m.group(1)), {"Access-Control-Allow-Origin": "*"})
        if not path.startswith("/api/"):
            if method != "GET":
                return self.err(405, "Metodo non consentito")
            return self.static(path)
        # l'API risponde solo alle pagine della Life SuiteU: un altro sito aperto nel browser non può né scrivere né leggere
        if not self.same_origin():
            self.close_connection = True
            return self.err(403, "Richiesta non permessa (arriva da un altro sito)")
        parts = [p for p in path[5:].split("/") if p]
        try:
            if parts and parts[0] == "auth":
                return self.auth(method, parts[1:] if len(parts) > 1 else [""])
            # le richieste automatiche della pagina (X-LS-Auto: nessun gesto da 30 s) valgono solo se la sessione è
            # ancora viva, ma non la rinnovano: così il blocco automatico scatta anche sul server (S8)
            if not self.authorized(rinnova=self.headers.get("X-LS-Auto") != "1"):
                self.close_connection = True   # il corpo non viene letto
                return self.deny()
            return self.api(method, parts, q)
        except ai.AIError as e:
            return self.err(502, str(e))
        except TooBig as e:
            return self.err(413, str(e))
        except sqlite3.IntegrityError as e:
            m = re.match(r"NOT NULL constraint failed: \w+\.(\w+)", str(e))
            return self.err(400, f"Manca un dato obbligatorio: {m.group(1)}" if m else f"Dati non validi: {e}")
        except (ValueError, KeyError, TypeError) as e:
            return self.err(400, f"Richiesta non valida: {e}")
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:
            # qualunque altro errore: una risposta chiara invece di una connessione chiusa (e il dettaglio nel registro)
            traceback.print_exc()
            self.close_connection = True
            try:
                self.err(500, gemini.senza_chiave(f"Errore del server: {e}"))
            except OSError:
                pass

    def static(self, path):
        if path in ("/", ""):
            path = "/index.html"
        try:
            full = db.inside(STATIC, path.lstrip("/"))   # mai fuori da static/ (anche con i collegamenti simbolici, B5)
        except ValueError:
            full = None
        if not full or not os.path.isfile(full):
            full = os.path.join(STATIC, "index.html")
        rel = os.path.relpath(full, os.path.realpath(STATIC)).replace(os.sep, "/")
        extra = {}
        if rel == "pysandbox.html":
            # la pagina di Python (L1): va in un iframe dell'app con origine opaca (sandbox senza allow-same-origin,
            # quindi niente cookie e niente risposte dell'API). La rete è limitata ai file di Pyodide, al worker e
            # all'attesa dell'input; gli script solo da lì (più blob: per il worker e la compilazione del WebAssembly)
            o = "http://" + (self.headers.get("Host") or "localhost:%d" % PORT)
            self.cornice = "propria"
            extra["Content-Security-Policy"] = (
                "sandbox allow-scripts; default-src 'none'; "
                f"script-src {o}/js/pysandbox.js {o}/vendor/pyodide/ blob: 'wasm-unsafe-eval'; worker-src blob:; "
                f"connect-src {o}/vendor/pyodide/ {o}/js/pyworker.js {o}/api/code/stdin/; "
                f"frame-ancestors {o}; base-uri 'none'; form-action 'none'")
        elif rel.startswith("vendor/pyodide/") or rel == "js/pyworker.js":
            # file pubblici letti dall'iframe isolato (origine opaca = un'altra origine): servono gli header CORS.
            # Niente cookie: Access-Control-Allow-Origin * non permette le credenziali
            extra["Access-Control-Allow-Origin"] = "*"
        return self.send_file(full, extra=extra)

    def print_page(self, token):
        """La dispensa da stampare in PDF: solo per il Chrome invisibile lanciato da questo Mac, una volta sola."""
        page = pdf.take_job(token) if is_local(self.ip) else None
        if not page:
            return self.err(404, "Non trovato")
        body = page.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", pdf.PRINT_CSP.rstrip("; ") + "; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)

    # ---- autenticazione
    def auth(self, method, parts):
        action = parts[0]
        if action == "status" and method == "GET":
            return self.send_json(200, {"pin_set": pin_set(), "unlocked": self.authorized(rinnova=self.headers.get("X-LS-Auto") != "1"),
                                        "local": is_local(self.ip)})
        if action == "unlock" and method == "POST":
            pin = str(self.body_json(limit=1024).get("pin", ""))
            if not pin_set():
                return self.send_json(200, {"ok": True})
            with PIN_LOCK:      # un tentativo alla volta: il limite vale anche con tante richieste insieme
                wait = pin_wait(self.ip)
                if wait:
                    return self.err(429, f"Troppi tentativi. Riprova tra {wait} secondi.")
                if not pin_check(self.ip, pin):
                    return self.err(403, "PIN errato")
            token = secrets.token_urlsafe(32)
            with db.tx():
                db.conn().execute("INSERT INTO sessions VALUES (?,?,?)", (token, time.time(), time.time()))
                db.conn().execute("DELETE FROM sessions WHERE last_seen < ?", (time.time() - 7 * 86400,))
            return self.send_json(200, {"ok": True},
                                  {"Set-Cookie": f"{COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict"})
        if action == "lock" and method == "POST":
            t = self.cookie_token()
            if t:
                with db.tx():
                    db.conn().execute("DELETE FROM sessions WHERE token=?", (t,))
            return self.send_json(200, {"ok": True}, {"Set-Cookie": f"{COOKIE}=; Path=/; Max-Age=0"})
        if action == "pin" and method == "POST":
            if not self.authorized():
                return self.deny()
            b = self.body_json(limit=1024)
            new = str(b.get("new", ""))
            # togliere il PIN: solo da questo Mac (U11). Da un altro dispositivo vorrebbe dire chiudersi fuori da soli
            if new == "" and pin_set() and not self.code_local():
                return self.err(403, f"Il PIN si può togliere solo dal {piattaforma.nome_dispositivo()} dove gira la Life SuiteU.")
            if pin_set():
                cur = str(b.get("current", ""))
                with PIN_LOCK:   # stesso limite di tentativi dello sblocco
                    wait = pin_wait(self.ip)
                    if wait:
                        return self.err(429, f"Troppi tentativi. Riprova tra {wait} secondi.")
                    if not pin_check(self.ip, cur):
                        return self.err(403, "PIN attuale errato")
            if new == "":
                with db.tx():
                    db.conn().execute("DELETE FROM settings WHERE key IN ('pin_hash','pin_salt')")
                    db.conn().execute("DELETE FROM sessions")
                return self.send_json(200, {"ok": True, "pin_set": False})
            if not re.fullmatch(r"\d{4,8}", new):
                return self.err(400, "Il PIN deve avere da 4 a 8 cifre")
            salt = secrets.token_hex(16)
            token = secrets.token_urlsafe(32)
            # tutto o niente (B4): sale, impronta e sessioni nella stessa transazione. Prima, un'interruzione tra le
            # due scritture lasciava un sale nuovo con l'impronta vecchia, e nessun PIN funzionava più
            pin_hash = hash_pin(new, salt)
            with db.tx():
                db.set_setting("pin_salt", salt)
                db.set_setting("pin_hash", pin_hash)
                db.conn().execute("DELETE FROM sessions")
                db.conn().execute("INSERT INTO sessions VALUES (?,?,?)", (token, time.time(), time.time()))
            return self.send_json(200, {"ok": True, "pin_set": True},
                                  {"Set-Cookie": f"{COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict"})
        return self.err(404, "Non trovato")

    # ---- API
    def api(self, method, parts, q):
        head = parts[0] if parts else ""

        if head == "bootstrap" and method == "GET":
            today = time.strftime("%Y-%m-%d")
            out = {"settings": db.public_settings(), "today": db.get_daylog(today), "ai": ai.status(),
                   "server": {"lan_ip": lan_ip() if HOST == "0.0.0.0" else None, "port": PORT,
                              # adesso ascolta anche sulla rete (l'impostazione «Accesso dalla rete» vale dal riavvio)
                              "lan": HOST != "127.0.0.1",
                              # le funzioni facoltative degli esami che questo server sa salvare (dopo un aggiornamento,
                              # finché il server non viene riavviato, il browser sa che una funzione nuova non si salva ancora)
                              "features": list(db.FEATURES),
                              # aperta da questo computer: solo qui il Laboratorio codice può eseguire C, C++ e Octave
                              "local": self.code_local(),
                              # il sistema su cui gira il server: i testi dicono «Mac», «PC» o «computer» di conseguenza
                              "sistema": piattaforma.nome_sistema(), "dispositivo": piattaforma.nome_dispositivo(),
                              # i compilatori trovati (None finché il rilevamento, che parte all'avvio, non è finito)
                              "code": coderun.stato(attendi=False)}}
            for t in ("events", "tasks", "goals", "courses", "topics", "links", "folders", "materials"):
                out[t] = db.list_rows(t)
            out["maps"] = db.list_rows("maps", order="created_at DESC")
            out["backgrounds"] = db.list_backgrounds()
            # il secondo cervello: solo il riassunto (quante schede da ripassare per esame), le schede si chiedono a parte
            out["memoria"] = memoria.summary()
            return self.send_json(200, out)

        # gli indici dei materiali (indici.py): lo stato, «Prepara gli indici», «Ferma» e «Riprendi». Il lavoro è in sottofondo
        if head == "indici":
            if parts[1:] == [] and method == "GET":
                return self.send_json(200, indici.stato())
            if parts[1:] == ["avvia"] and method == "POST":
                b = self.body_json(limit=4096)
                corso = b.get("course_id") if isinstance(b, dict) else None
                corso = corso if isinstance(corso, str) and db.get_row("courses", corso) else None
                n = indici.prepara(corso)
                indici.riprendi()                  # chi preme «Prepara» vuole che parta: toglie anche la pausa
                indici.avvia_lavoratore()
                return self.send_json(200, {"in_coda": n, **indici.stato()})
            if parts[1:] == ["ferma"] and method == "POST":
                self.body_json(limit=1024)
                indici.ferma()
                return self.send_json(200, indici.stato())
            if parts[1:] == ["riprendi"] and method == "POST":
                self.body_json(limit=1024)
                indici.riprendi()
                indici.avvia_lavoratore()
                return self.send_json(200, indici.stato())
            return self.err(404, "Non trovato")

        # le proposte «evento» dell'AI controllate contro l'agenda e tra loro, con il primo spazio libero (agenda_ai)
        if head == "agenda" and len(parts) == 2 and parts[1] == "controlla" and method == "POST":
            b = self.body_json(limit=256 * 1024)
            azioni = b.get("azioni") if isinstance(b, dict) else None
            if not isinstance(azioni, list) or len(azioni) > 100:
                return self.err(400, "Servono le azioni da controllare (al massimo 100)")
            pulite = []
            for k, a in enumerate(azioni):
                a = a if isinstance(a, dict) else {}
                pulite.append({f: str(a[f]) for f in ("type", "title", "date", "start", "end", "category", "course")
                               if isinstance(a.get(f), (str, int, float))} | {"i": a.get("i", k) if isinstance(a.get("i"), int) else k})
            r = agenda_ai.controlla(pulite, db.list_rows("events"), db.get_settings().get("studio"), db.list_rows("courses"))
            return self.send_json(200, {"risultati": r})

        # Eliminare più eventi insieme. Niente si perde: ogni evento va nel cestino e «ripristina» li rimette tutti.
        # «cerca» è la proposta dell'AI: dai criteri (mai dagli id) trova gli eventi, al massimo MAX_PROPOSTA; non elimina.
        if head == "agenda" and parts[1:] == ["eventi", "elimina"] and method == "POST":
            b = self.body_json(limit=256 * 1024)
            ev, mancanti = db.elimina_eventi(b.get("ids"))
            return self.send_json(200, {"eliminati": ev, "mancanti": mancanti})
        if head == "agenda" and parts[1:] == ["eventi", "ripristina"] and method == "POST":
            b = self.body_json(limit=64 * 1024)
            n, errori = db.ripristina_molti(b.get("trash_ids"))
            return self.send_json(200, {"ripristinati": n, "errori": errori})
        if head == "agenda" and parts[1:] == ["eventi", "cerca"] and method == "POST":
            b = self.body_json(limit=16 * 1024)
            corso = b.get("corso_id")
            corso = corso if isinstance(corso, str) and db.get_row("courses", corso) else None
            return self.send_json(200, agenda_ai.cerca_eventi(b.get("criteri"), db.list_rows("events"), db.list_rows("courses"), corso))
        if head == "agenda" and len(parts) == 3 and parts[1] == "gruppo" and method == "GET":
            ev = db.eventi_del_gruppo(parts[2])
            return self.send_json(200, {"eventi": ev, "totale": len(ev)})

        # «Ripianifica lo studio» (Agenda): l'anteprima calcolata da agenda_ai.ripianifica, poi «applica» sposta gli eventi
        # tutti insieme. Ogni spostamento porta l'orario di prima: se nel frattempo l'evento è cambiato o non c'è più, si
        # salta. «Annulla» è lo stesso «applica» con prima e dopo scambiati.
        if head == "agenda" and parts[1:] == ["ripianifica"] and method == "POST":
            b = self.body_json(limit=4096)
            r = agenda_ai.ripianifica(db.list_rows("events"), db.get_settings().get("studio"), db.list_rows("courses"),
                                      includi_passate=bool(isinstance(b, dict) and b.get("includi_passate") is True))
            return self.send_json(200, r)
        if head == "agenda" and parts[1:] == ["ripianifica", "applica"] and method == "POST":
            b = self.body_json(limit=512 * 1024)
            sp = b.get("spostamenti") if isinstance(b, dict) else None
            if not isinstance(sp, list) or not sp or len(sp) > 500:
                return self.err(400, "Servono gli spostamenti da applicare (al massimo 500)")
            data_ok = re.compile(r"^\d{4}-\d{2}-\d{2}$")
            ora_ok = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
            def orario(o):
                if not (isinstance(o, dict) and data_ok.match(str(o.get("date") or ""))
                        and ora_ok.match(str(o.get("start") or "")) and ora_ok.match(str(o.get("end") or ""))):
                    raise ValueError("Orario non valido")
                return {"date": o["date"], "start": o["start"], "end": o["end"]}
            fatti, saltati = [], []
            try:
                with db.tx():
                    for x in sp:
                        if not isinstance(x, dict):
                            raise ValueError("Spostamento non valido")
                        prima, dopo = orario(x.get("prima")), orario(x.get("dopo"))
                        e = db.get_row("events", str(x.get("id") or ""))
                        if not e or {k: e.get(k) or "" for k in ("date", "start", "end")} != prima:
                            saltati.append(str(x.get("id") or ""))
                            continue
                        fatti.append(db.update("events", e["id"], dopo))
            except ValueError as e:
                return self.err(400, str(e))
            return self.send_json(200, {"events": fatti, "saltati": saltati})

        if head == "widgets" and method == "GET":
            # il layout e le sue revisioni (la pagina lo rilegge entrando in modifica: W5)
            w = db.get_settings().get("widgets")
            return self.send_json(200, {"widgets": w, "widgets_rev": db.widgets_revs(w)})

        if head == "settings" and method == "PUT":
            b = self.body_json()
            if "widgets" in b:
                # W5: leggere, controllare e scrivere in un'unica transazione; se la pagina parte da un layout che nel
                # frattempo è cambiato (un'altra scheda o un altro dispositivo ha salvato) non si sovrascrive niente
                try:
                    with db.tx():
                        cur = db.get_settings().get("widgets") or {}
                        base = b.get("widgets_base")
                        if isinstance(base, dict) and isinstance(b["widgets"], dict) and any(
                                base.get(k) is not None and base[k] != db.widgets_rev(cur.get(k))
                                for k in ("mac", "telefono") if k in b["widgets"]):
                            return self.err(409, "Il layout è stato cambiato da un'altra scheda o da un altro dispositivo: "
                                                 "ho caricato quello nuovo, rifai la modifica", {"codice": "layout_cambiato"})
                        db.set_setting("widgets", db.clean_widgets(b["widgets"], cur))
                except ValueError as e:
                    return self.err(400, str(e))
            # tipi controllati prima di scrivere (S3): un valore sbagliato risponde 400 e non tocca niente
            # (per security si cambia una voce alla volta: blocco automatico, accesso dalla rete; le altre restano)
            nuove = {k: db.clean_general(k, b[k], db.get_settings().get(k))
                     for k in ("name", "city", "theme", "categories", "security") if k in b}
            try:
                with db.tx():          # categorie e righe che le usano cambiano insieme (U10): tutto o niente
                    for k, v in nuove.items():
                        db.set_setting(k, v)
                    if "categorie_cambio" in b:
                        db.cambia_categorie(b["categorie_cambio"])
            except ValueError as e:
                return self.err(400, str(e))
            if isinstance(b.get("code"), dict):
                db.set_setting("code", coderun.limiti(b["code"]))
            if isinstance(b.get("borsa"), dict):
                try:
                    db.set_setting("borsa", borsa.pulisci_impostazioni(b["borsa"], db.get_settings().get("borsa")))
                except ValueError as e:
                    return self.err(400, str(e))
            if isinstance(b.get("studio"), dict):      # Impostazioni → Studio: si cambia una voce alla volta
                db.set_setting("studio", agenda_ai.pulisci_studio({**db.get_settings()["studio"], **b["studio"]}))
            if isinstance(b.get("memoria"), dict):
                db.set_setting("memoria", memoria.clean_settings({**memoria.settings(), **b["memoria"]}))
            if isinstance(b.get("indici"), dict):      # solo «Migliora gli indici con l'AI»: la pausa ha le sue rotte
                cur = db.get_settings()["indici"]
                db.set_setting("indici", db.clean_indici({**cur, "migliora_ai": b["indici"].get("migliora_ai", cur.get("migliora_ai"))}, cur))
                indici.sveglia()
            if isinstance(b.get("ai"), dict):
                cur = db.get_settings()["ai"]
                new = dict(b["ai"])
                new.pop("has_api_key", None)
                if not new.get("api_key"):
                    new.pop("api_key", None)  # campo vuoto = non cambiare
                if b["ai"].get("clear_api_key"):
                    new["api_key"] = ""
                new.pop("clear_api_key", None)
                # Gemini: la chiave (vuota = non cambiare), il modello, «piano a pagamento». Mai rimandata alla pagina
                for k in ("has_gemini_key", "gemini_key_fine"):
                    new.pop(k, None)
                if new.get("gemini_key"):
                    try:
                        new["gemini_key"] = gemini.pulisci_chiave(new["gemini_key"])
                    except ValueError as e:
                        return self.err(400, str(e))
                else:
                    new.pop("gemini_key", None)
                if b["ai"].get("clear_gemini_key"):
                    new["gemini_key"] = ""
                new.pop("clear_gemini_key", None)
                if "gemini_model" in new:
                    g = new["gemini_model"]
                    new["gemini_model"] = g if isinstance(g, str) and db.GEMINI_NOME.fullmatch(g) else ""
                for k in ("gemini_pagamento", "gemini_avviso_visto"):
                    if k in new:
                        new[k] = new[k] is True
                if "tasks" in new:
                    new["tasks"] = db.clean_ai_tasks(new["tasks"])
                if "riserva" in new:            # il modello di Ollama se Claude non è disponibile ("" = non passare)
                    r = new["riserva"]
                    new["riserva"] = r if isinstance(r, str) and db.OLLAMA_NOME.fullmatch(r) else ""
                    new.setdefault("riserve", [{"provider": "ollama", "model": new["riserva"]}] if new["riserva"] else [])
                if "riserve" in new:            # i modelli di riserva in ordine (Gemini o Ollama, al massimo due)
                    new["riserve"] = ai.pulisci_riserve(new["riserve"])
                if "ollama_keep_alive" in new and new["ollama_keep_alive"] not in ai.KEEP_ALIVE:
                    new["ollama_keep_alive"] = "5m"
                if "agenda_giorni" in new:      # l'orizzonte dell'agenda per tutor e assistente: 14-365 giorni
                    new["agenda_giorni"] = agenda_ai.orizzonte(new)
                cur.update(new)
                db.set_setting("ai", cur)
            return self.send_json(200, db.public_settings())

        if head == "daylog":
            date = parts[1] if len(parts) > 1 else time.strftime("%Y-%m-%d")
            if method == "GET":
                return self.send_json(200, db.get_daylog(date))
            if method == "PUT":
                return self.send_json(200, db.set_daylog(date, self.body_json()))

        # widget «Utilizzo»: il browser segna i minuti in cui usi l'app (POST, senza corpo), il widget legge i giorni
        if head == "uso" and len(parts) == 1:
            if method == "POST":
                return self.send_json(200, db.uso_segna())
            if method == "GET":
                try:
                    n = int(q.get("giorni", "280"))
                except ValueError:
                    return self.err(400, "Numero di giorni non valido")
                return self.send_json(200, db.uso_giorni(n))

        if head == "weather" and method == "GET":
            if "refresh" in q and not LIM_METEO_FORZATO.prendi():
                return self.err(429, "Troppi aggiornamenti del meteo: riprova tra un minuto")
            try:
                if "lat" in q or "lon" in q:
                    return self.send_json(200, weather_at(q.get("lat"), q.get("lon"), force="refresh" in q))
                return self.send_json(200, weather(force="refresh" in q))
            except ValueError as e:
                return self.err(400, str(e))
            except Exception as e:
                return self.err(502, f"Meteo non disponibile: {e}")

        if head == "geocode" and method == "GET":
            if not LIM_GEOCODE.prendi():
                return self.err(429, "Troppe ricerche di città: riprova tra un minuto")
            try:
                return self.send_json(200, geocode(q.get("q", "")))
            except Exception as e:
                return self.err(502, f"Ricerca città non riuscita: {e}")

        if head == "export" and method == "GET" and q.get("formato") == "zip":
            # l'esportazione delle Impostazioni: il JSON di sempre più le immagini della Memoria, in un .zip
            return self.send_zip(db.export_zip, f"life-suite-{time.strftime('%Y-%m-%d')}.zip")

        if head == "export" and method == "GET":
            data = json.dumps(db.export_all(), ensure_ascii=False, indent=2).encode()
            # B10: lo stesso tetto dell'importazione, così ogni file esportato si può rimettere
            if len(data) > db.MAX_ZIP_JSON:
                return self.err(413, "I dati sono troppi per un file .json: usa l'esportazione .zip")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Disposition",
                             f"attachment; filename=life-suite-{time.strftime('%Y-%m-%d')}.json")
            self.end_headers()
            self.wfile.write(data)
            return

        if head == "import" and method == "POST" and (self.headers.get("Content-Type") or "").lower().startswith("application/zip"):
            mode = q.get("mode", "merge")
            if mode not in ("merge", "replace"):
                self.drain()
                return self.err(400, "Modalità di importazione non valida")
            n = self.length()
            if n <= 0 or n > MAX_IMPORT_ZIP:
                self.close_connection = True
                return self.err(413, "Archivio vuoto o troppo grande")
            with tempfile.TemporaryFile() as f:
                left = n
                while left > 0 and (chunk := self.rfile.read(min(left, 1024 * 1024))):
                    f.write(chunk)
                    left -= len(chunk)
                if left:
                    self.close_connection = True
                    raise Interrupted("Caricamento interrotto: l'archivio non è arrivato completo, riprova")
                f.seek(0)
                counts = db.import_zip(f, mode)
            return self.send_json(200, {"ok": True, "counts": counts})

        if head == "import" and method == "POST":
            # B10: un .json esportato entra fino al tetto del JSON dentro lo .zip (prima 20 MB, mentre l'esportazione
            # non aveva limiti: un file esportato poteva non tornare indietro)
            b = self.body_json(limit=db.MAX_ZIP_JSON + 1024 * 1024)
            mode = b.get("mode", "merge")
            if mode not in ("merge", "replace"):
                return self.err(400, "Modalità di importazione non valida")
            counts = db.import_all(b.get("data"), mode)
            return self.send_json(200, {"ok": True, "counts": counts})

        if head == "upload" and method == "POST":
            return self.upload(q)

        # doppioni al caricamento: le impronte dei materiali di un esame con certe dimensioni (quelle dei file che stai
        # per caricare), calcolate ora se mancano. Il browser confronta l'impronta dei suoi file solo con questi
        if head == "impronte" and method == "POST":
            b = self.body_json()
            cid, sizes = b.get("course_id"), b.get("sizes")
            if not isinstance(cid, str) or not db.get_row("courses", cid):
                return self.err(400, "Corso mancante")
            if not isinstance(sizes, list):
                return self.err(400, "Dimensioni mancanti")
            return self.send_json(200, db.hashes_for(cid, sizes))

        # il Laboratorio codice salva di nuovo un programma: contenuto nuovo, la versione di prima va nel cestino
        if head == "files" and method == "PUT" and len(parts) > 1:
            n = self.length()
            if n > db.MAX_REPLACE:
                # si legge (e butta) quello che arriva, così il messaggio giunge al browser invece di una connessione chiusa
                left = min(n, 64 * 1024 * 1024)
                while left > 0 and (chunk := self.rfile.read(min(left, 1024 * 1024))):
                    left -= len(chunk)
                return self.err(413, "File troppo grande per il laboratorio (al massimo 2 MB)")
            data = self.read_all(n)
            mime = (self.headers.get("X-Mime") or "").strip()[:80]
            if not db.get_row("materials", parts[1]):
                return self.err(404, "Materiale non trovato")
            row, tid = db.replace_file(parts[1], data, mime if re.fullmatch(r"[\w.+-]+/[\w.+-]+", mime) else None)
            return self.send_json(200, {"material": row, "trash_id": tid})

        if head == "files" and method == "GET" and len(parts) > 1:
            m = db.get_row("materials", parts[1])
            if not m:
                return self.err(404, "Materiale non trovato")
            try:
                path = db.upload_path(m.get("stored"))   # solo file dentro data/uploads
            except ValueError:
                return self.err(404, "File non trovato")
            self.cornice = "self"   # il visore dell'app li mostra in un suo iframe
            return self.send_file(path, m.get("filename"), untrusted=True)

        # lo sfondo attivo (rotta di prima, per compatibilità): l'immagine scelta nella galleria
        if head == "background" and method == "GET":
            bid = db.get_settings()["theme"].get("bg_image")
            b = db.get_row("backgrounds", bid) if bid else None
            return self.send_file(db.bg_path(b["stored"]), cache=False) if b else self.err(404, "Nessuno sfondo")

        if head == "backgrounds":
            return self.backgrounds_api(method, parts[1:])

        if head == "ai":
            return self.ai_api(method, parts[1:], q)

        if head == "code":
            return self.code_api(method, parts[1:], q)

        if head == "trash":
            return self.trash_api(method, parts[1:])

        if head == "memoria":
            return self.memoria_api(method, parts[1:], q)

        # widget di borsa: solo lettura, solo simboli e periodi validi, verso due indirizzi fissi (borsa.py)
        if head == "borsa" and method == "GET" and len(parts) == 2:
            if not borsa.entrata_ok():
                return self.err(429, "Troppe richieste: riprova tra un minuto")
            try:
                forza = q.get("aggiorna") == "1"
                if parts[1] == "prezzi":
                    return self.send_json(200, {"titoli": borsa.prezzi(borsa.simboli(q.get("s")), forza)})
                if parts[1] == "storico":
                    return self.send_json(200, borsa.storico(borsa.simbolo(q.get("s")), borsa.periodo(q.get("periodo")), forza))
                if parts[1] == "cerca":
                    return self.send_json(200, borsa.cerca(q.get("q", "")))
            except ValueError as e:
                return self.err(400, str(e))
            except borsa.Errore as e:
                return self.err(502, str(e))

        if head == "backups":
            return self.backups_api(method, parts[1:])

        if head in COLLECTIONS:
            return self.crud(method, head, parts[1] if len(parts) > 1 else None, q)

        return self.err(404, "Non trovato")

    # campi che decide solo il server: l'id (diventa anche il nome di una cartella) e, per i materiali, il file sul disco,
    # la dimensione e da dove viene. Arrivando dal browser potrebbero puntare a un file qualsiasi del Mac
    SERVER_FIELDS = ("id", "stored", "size", "origin", "source_key", "sha256", "conversation_id")

    def crud(self, method, table, rid, q):
        if method == "GET":
            if rid:
                r = db.get_row(table, rid)
                return self.send_json(200, r) if r else self.err(404, "Non trovato")
            return self.send_json(200, db.list_rows(table))
        if method == "POST":
            b = self.body_json()
            for k in self.SERVER_FIELDS:
                b.pop(k, None)
            problem = db.folder_problem(table, None, b) if table == "folders" else None
            if problem:
                return self.err(400, problem)
            if table == "folders":
                b["name"] = str(b["name"]).strip()[:120]
            return self.send_json(201, db.insert(table, b))
        if not rid or not db.get_row(table, rid):
            return self.err(404, "Non trovato")
        if method == "PUT":
            b = self.body_json()
            for k in self.SERVER_FIELDS:
                b.pop(k, None)
            problem = db.folder_problem(table, rid, b) if table in ("folders", "materials") else None
            if problem:
                return self.err(400, problem)
            if table == "folders" and "name" in b:
                b["name"] = str(b["name"]).strip()[:120]
            return self.send_json(200, db.update(table, rid, b))
        if method == "DELETE":
            # niente sparisce davvero: va nel cestino, da cui si può ripristinare
            return self.send_json(200, {"ok": True, "trash_id": db.soft_delete(table, rid)})
        return self.err(405, "Metodo non consentito")

    # ---- galleria degli sfondi: ogni immagine caricata resta (data/backgrounds); eliminarne una passa dal cestino
    def backgrounds_api(self, method, parts):
        bid = parts[0] if parts else None
        if method == "GET" and not bid:
            return self.send_json(200, db.list_backgrounds())
        if method == "POST" and not bid:
            n = self.length()
            if n <= 0:
                return self.err(400, "Il file è vuoto")
            if n > db.MAX_BACKGROUND:
                # si legge (e butta) quello che arriva, così il messaggio giunge al browser invece di una connessione chiusa
                left = min(n, 64 * 1024 * 1024)
                while left > 0 and (chunk := self.rfile.read(min(left, 1024 * 1024))):
                    left -= len(chunk)
                return self.err(413, f"Immagine troppo grande ({n / 1048576:.1f} MB): al massimo 15 MB")
            data = self.read_all(n)
            kind = db.image_kind(data[:32])
            if not kind:
                return self.err(415, "Formato non supportato: usa un'immagine JPG, PNG, WebP, GIF o AVIF "
                                     "(le foto HEIC dell'iPhone vanno prima convertite in JPG)")
            name = urllib.parse.unquote(self.headers.get("X-Filename") or "sfondo")[:200]
            tmp = os.path.join(db.BACKGROUNDS, f".in-{db.new_id()}")
            with open(tmp, "wb") as f:
                f.write(data)
            row = db.add_background(tmp, name, kind, n)
            dims = {k: self.headers.get(h) for k, h in (("width", "X-Width"), ("height", "X-Height")) if self.headers.get(h)}
            if dims:
                row = db.update("backgrounds", row["id"], dims)
            row["has_thumb"] = False
            return self.send_json(201, row)
        b = db.get_row("backgrounds", bid) if bid else None
        if not b:
            return self.err(404, "Sfondo non trovato")
        sub = parts[1] if len(parts) > 1 else None
        if method == "GET" and sub == "file":
            return self.send_file(db.bg_path(b["stored"]))
        if method == "GET" and sub == "thumb":
            t = db.bg_path(f"{bid}.thumb.jpg")
            return self.send_file(t) if os.path.isfile(t) else self.send_file(db.bg_path(b["stored"]))
        if method == "PUT" and sub == "thumb":
            # la miniatura (JPG piccolo) la fa il browser; insieme arrivano le misure vere dell'immagine
            n = self.length()
            if n <= 0 or n > 600 * 1024:
                return self.err(413, "Miniatura non valida")
            data = self.read_all(n)
            if db.image_kind(data[:32]) != ("jpg", "image/jpeg"):
                return self.err(415, "La miniatura deve essere un JPG")
            with open(db.bg_path(f"{bid}.thumb.jpg"), "wb") as f:
                f.write(data)
            dims = {k: self.headers.get(h) for k, h in (("width", "X-Width"), ("height", "X-Height")) if self.headers.get(h)}
            row = db.update("backgrounds", bid, dims) if dims else b
            row["has_thumb"] = True
            return self.send_json(200, row)
        if method == "DELETE" and not sub:
            return self.send_json(200, {"ok": True, "trash_id": db.soft_delete("backgrounds", bid)})
        return self.err(405, "Metodo non consentito")

    # ---- il secondo cervello (memoria.py): schede, ripasso, immagini delle schede
    def memoria_api(self, method, parts, q):
        try:
            return self._memoria(method, parts, q)
        except KeyError as e:
            return self.err(404, str(e.args[0]) if e.args else "Non trovato")
        except ValueError as e:
            return self.err(400, str(e))

    def _memoria(self, method, parts, q):
        head = parts[0] if parts else ""
        if head == "oggi" and method == "GET":
            return self.send_json(200, memoria.summary())
        if head == "stats" and method == "GET":
            return self.send_json(200, memoria.stats(q.get("course_id") or None))
        if head == "tags" and method == "GET":
            return self.send_json(200, memoria.tags(q.get("course_id") or None))
        if head == "titoli" and method == "GET":
            return self.send_json(200, memoria.titles(q.get("course_id"), q.get("q", ""), q.get("limit", 30)))
        if head == "suggerisci" and method == "POST":
            # «Suggerisci collegamenti»: il tutor sceglie tra le schede dello stesso esame (anche per una scheda non
            # ancora salvata). Si escludono la scheda stessa, quelle già collegate e quelle indicate dalla pagina
            b = self.body_json()
            cid = str(b.get("course_id") or "")
            if not db.get_row("courses", cid):
                return self.err(400, "Esame non trovato")
            card = {k: str(b.get(k) or "")[:20000] for k in ("title", "front", "back", "essence", "content")}
            esclusi = [str(x) for x in (b.get("escludi") or []) if isinstance(x, str)][:500]
            if b.get("card_id") and db.get_row("cards", str(b["card_id"])):
                L = memoria.links_of(str(b["card_id"]))
                esclusi += [str(b["card_id"])] + [x["id"] for x in L["uscenti"] + L["entranti"]]
            cand = memoria.link_candidates(cid, esclusi)
            if not cand:        # nessuna domanda all'AI: nessun limite da consumare
                return self.send_json(200, {"proposte": [], "candidati": 0})
            return self._ai_memoria(lambda: {"proposte": ai.suggest_links(cid, card, cand), "candidati": len(cand)})
        if head == "sessione" and method == "GET":
            return self.send_json(200, memoria.session(q.get("course_id") or None))
        if head == "reviews" and len(parts) == 3 and parts[2] == "undo" and method == "POST":
            return self.send_json(200, {"card": memoria.undo(parts[1])})
        if head == "img" and method == "GET" and len(parts) > 1:
            return self.send_file(db.mem_path("/".join(parts[1:])), untrusted=True)   # nosniff: mai interpretata come pagina
        if head in ("palazzi", "stanze", "postazioni", "vivido"):
            return self._palazzi(method, parts, q)
        if head != "cards":
            return self.err(404, "Non trovato")
        cid = parts[1] if len(parts) > 1 else None
        sub = parts[2] if len(parts) > 2 else None
        if not cid:
            if method == "GET":
                return self.send_json(200, memoria.list_cards(q))
            if method == "POST":
                return self.send_json(201, memoria.create_card(self.body_json()))
            return self.err(405, "Metodo non consentito")
        if cid == "batch" and method == "POST":
            b = self.body_json()
            made, skipped = memoria.create_batch(b.get("course_id"), b.get("cards") or [], str(b.get("source") or "")[:200],
                                                 b.get("topic_id"))
            return self.send_json(201, {"cards": made, "skipped": skipped})
        if not db.get_row("cards", cid):
            self.drain()   # il corpo non letto rovinerebbe la richiesta dopo sulla stessa connessione
            return self.err(404, "Scheda non trovata")
        if sub == "review" and method == "POST":
            b = self.body_json()
            return self.send_json(200, memoria.review(cid, b.get("rating"), b.get("mode") or "schede"))
        if sub == "grafo" and method == "GET":
            return self.send_json(200, memoria.graph(cid, q.get("livelli", 1)))
        if sub == "links":
            # «Collega» a mano (POST {dst_id}) e togli (DELETE …/links/<dst>: va nel cestino)
            if method == "POST" and len(parts) == 3:
                return self.send_json(200, {"links": memoria.add_link(cid, str(self.body_json().get("dst_id") or ""))})
            if method == "DELETE" and len(parts) == 4:
                tid = memoria.remove_link(cid, parts[3])
                return self.send_json(200, {"links": memoria.links_of(cid), "trash_id": tid})
            return self.err(405, "Metodo non consentito")
        if sub == "image":
            if method == "DELETE":
                card, tid = memoria.remove_image(cid)
                return self.send_json(200, {"card": card, "trash_id": tid})
            if method == "POST":
                n = self.length()
                if n <= 0:
                    return self.err(400, "Il file è vuoto")
                if n > memoria.MAX_IMAGE:
                    left = min(n, 64 * 1024 * 1024)
                    while left > 0 and (chunk := self.rfile.read(min(left, 1024 * 1024))):
                        left -= len(chunk)
                    return self.err(413, f"Immagine troppo grande ({n / 1048576:.1f} MB): al massimo 15 MB")
                data = self.read_all(n)
                kind = db.image_kind(data[:32])
                if not kind:
                    return self.err(415, "Formato non supportato: usa un'immagine JPG, PNG, WebP, GIF o AVIF "
                                         "(le foto HEIC dell'iPhone vanno prima convertite in JPG)")
                card, tid = memoria.set_image(cid, data, kind)
                return self.send_json(200, {"card": card, "trash_id": tid})
            return self.err(405, "Metodo non consentito")
        if sub:
            return self.err(404, "Non trovato")
        if method == "GET":
            return self.send_json(200, memoria.get_card(cid))
        if method == "PUT":
            return self.send_json(200, memoria.update_card(cid, self.body_json()))
        if method == "DELETE":
            # niente sparisce davvero: la scheda (con la sua immagine) va nel cestino
            return self.send_json(200, {"ok": True, "trash_id": db.soft_delete("cards", cid)})
        return self.err(405, "Metodo non consentito")

    def _image_body(self):
        """Il corpo di un caricamento d'immagine (sfondo di una stanza, immagine vivida). (dati, tipo) oppure None, dopo
        aver già risposto con l'errore."""
        n = self.length()
        if n <= 0:
            self.err(400, "Il file è vuoto")
            return None
        if n > palazzi.MAX_IMAGE:
            self.drain()
            self.err(413, f"Immagine troppo grande ({n / 1048576:.1f} MB): al massimo 15 MB")
            return None
        data = self.read_all(n)
        kind = db.image_kind(data[:32])
        if not kind:
            self.err(415, "Formato non supportato: usa un'immagine JPG, PNG, WebP, GIF o AVIF "
                          "(le foto HEIC dell'iPhone vanno prima convertite in JPG)")
            return None
        return data, kind

    def _ai_memoria(self, fai):
        """Una chiamata all'AI dalla Memoria (suggerimenti, immagine vivida): al massimo due insieme e 12 al minuto,
        oltre risponde 429 con un messaggio chiaro (un doppio clic non paga due volte)."""
        if not AI_MEMORIA_INSIEME.acquire(blocking=False):
            return self.err(429, "Il tutor sta già lavorando a due richieste: aspetta che finiscano")
        try:
            if not LIM_AI_MEMORIA.prendi():
                return self.err(429, "Troppe richieste al tutor: riprova tra un minuto")
            risultato = fai()
        finally:
            AI_MEMORIA_INSIEME.release()
        return self.send_json(200, risultato)

    def _palazzi(self, method, parts, q):
        """I palazzi della memoria (palazzi.py): /api/memoria/palazzi[/<id>[/stanze|ordine|passeggiata]],
        /stanze/<id>[/foto|postazioni|ordine], /postazioni/<id>[/foto], /vivido. Le eliminazioni vanno nel cestino."""
        head, rid = parts[0], (parts[1] if len(parts) > 1 else None)
        sub = parts[2] if len(parts) > 2 else None
        if head == "vivido" and method == "POST":
            b = self.body_json()
            ctx = palazzi.vivid_context(str(b.get("locus_id") or ""))
            return self._ai_memoria(lambda: ai.vivid_image(ctx))
        if head == "palazzi":
            if not rid:
                if method == "GET":
                    return self.send_json(200, palazzi.list_palaces(q.get("course_id") or None))
                if method == "POST":
                    return self.send_json(201, palazzi.create_palace(self.body_json()))
                return self.err(405, "Metodo non consentito")
            if not db.get_row("palaces", rid):
                self.drain()
                return self.err(404, "Palazzo non trovato")
            if sub == "stanze" and method == "POST":
                palazzi.add_room(rid, self.body_json())
                return self.send_json(201, palazzi.get_palace(rid))
            if sub == "ordine" and method == "POST":
                return self.send_json(200, palazzi.reorder_rooms(rid, self.body_json().get("ids")))
            if sub == "passeggiata" and method == "GET":
                return self.send_json(200, palazzi.walk(rid, solo_da_fare=q.get("solo") == "1"))
            if sub:
                return self.err(404, "Non trovato")
            if method == "GET":
                return self.send_json(200, palazzi.get_palace(rid))
            if method == "PUT":
                return self.send_json(200, palazzi.update_palace(rid, self.body_json()))
            if method == "DELETE":
                return self.send_json(200, {"ok": True, "trash_id": db.soft_delete("palaces", rid)})
            return self.err(405, "Metodo non consentito")
        table = "palace_rooms" if head == "stanze" else "palace_loci"
        if not rid or not db.get_row(table, rid):
            self.drain()
            return self.err(404, "Stanza non trovata" if head == "stanze" else "Postazione non trovata")
        if head == "stanze":
            if sub == "foto" and method == "POST":
                got = self._image_body()
                if not got:
                    return
                room, tid = palazzi.set_room_photo(rid, *got, self.headers.get("X-Width"), self.headers.get("X-Height"))
                return self.send_json(200, {"room": room, "trash_id": tid})
            if sub == "postazioni" and method == "POST":
                return self.send_json(201, palazzi.add_locus(rid, self.body_json()))
            if sub == "ordine" and method == "POST":
                return self.send_json(200, palazzi.reorder_loci(rid, self.body_json().get("ids")))
            if sub:
                return self.err(404, "Non trovato")
            if method == "PUT":
                room, tid = palazzi.update_room(rid, self.body_json())
                return self.send_json(200, {"room": room, "trash_id": tid})
            if method == "DELETE":
                return self.send_json(200, {"ok": True, "trash_id": db.soft_delete("palace_rooms", rid)})
            return self.err(405, "Metodo non consentito")
        if sub == "foto":
            if method == "POST":
                got = self._image_body()
                if not got:
                    return
                locus, tid = palazzi.set_locus_photo(rid, *got)
                return self.send_json(200, {"locus": locus, "trash_id": tid})
            if method == "DELETE":
                locus, tid = palazzi.remove_locus_photo(rid)
                return self.send_json(200, {"locus": locus, "trash_id": tid})
            return self.err(405, "Metodo non consentito")
        if sub:
            return self.err(404, "Non trovato")
        if method == "PUT":
            return self.send_json(200, palazzi.update_locus(rid, self.body_json()))
        if method == "DELETE":
            return self.send_json(200, {"ok": True, "trash_id": db.soft_delete("palace_loci", rid)})
        return self.err(405, "Metodo non consentito")

    def trash_api(self, method, parts):
        # solo DELETE /api/trash (senza nient'altro) svuota tutto il cestino; un id sbagliato («undefined», 0) è un errore
        if parts and not (parts[0].isdigit() and int(parts[0]) > 0):
            return self.err(400, "Elemento del cestino non valido")
        tid = int(parts[0]) if parts else None
        if method == "GET" and tid is None:
            return self.send_json(200, db.list_trash())
        if method == "POST" and tid and len(parts) > 1 and parts[1] == "restore":
            try:
                return self.send_json(200, {"ok": True, **db.restore_trash(tid)})
            except KeyError as e:
                return self.err(404, str(e.args[0]))
            except ValueError as e:      # es. l'esame di questo elemento è nel cestino: va ripristinato prima
                return self.err(409, str(e))
        if method == "DELETE" and len(parts) <= 1:
            return self.send_json(200, {"ok": True, "removed": db.purge_trash(tid)})
        return self.err(404, "Non trovato")

    def backups_api(self, method, parts):
        name = parts[0] if parts else None
        if method == "GET" and not name:
            return self.send_json(200, db.list_backups())
        if method == "POST" and not name:
            return self.send_json(201, {"ok": True, "name": db.backup("manuale")})
        try:
            path = db.backup_path(name)
        except (ValueError, KeyError) as e:
            return self.err(404, str(e.args[0]))
        if method == "GET":
            # la copia che esce dal Mac: un .zip con il database senza chiavi, PIN e sessioni e le immagini della Memoria
            return self.send_zip(lambda f: db.backup_zip(name, f), name[:-3] + ".zip")
        if method == "POST" and len(parts) > 1 and parts[1] == "restore":
            esito = {}
            safety = db.restore_backup(name, esito)
            return self.send_json(200, {"ok": True, "safety_backup": safety, **esito})
        return self.err(404, "Non trovato")

    def upload(self, q):
        course_id = q.get("course_id")
        if not course_id or not db.get_row("courses", course_id):
            return self.err(400, "Corso mancante")
        n = self.length()
        if n <= 0 or n > MAX_UPLOAD:
            return self.err(413, "File vuoto o troppo grande (max 200 MB)")
        name = urllib.parse.unquote(self.headers.get("X-Filename") or "file")
        safe = re.sub(r"[^\w.\- ]+", "_", os.path.basename(name))[:120].rstrip(" .") or "file"
        # «Sostituisci» (doppioni al caricamento): il file nuovo prende il posto di un materiale dello stesso esame
        old = db.get_row("materials", q.get("replace")) if q.get("replace") else None
        if q.get("replace") and (not old or old["course_id"] != course_id):
            self.close_connection = True
            return self.err(404, "Il materiale da sostituire non c'è più")
        stored = f"{course_id}/{db.new_id()}_{safe}"
        try:
            dest = db.upload_path(stored)     # la cartella dell'esame deve stare dentro data/uploads
        except ValueError:
            self.close_connection = True
            return self.err(400, "Esame non valido")
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        # il file arriva in «<nome>.part» e prende il suo nome solo se è arrivato tutto: un caricamento interrotto
        # (telefono che perde il Wi-Fi, pagina chiusa) non diventa un materiale rovinato
        part, left, h = dest + ".part", n, hashlib.sha256()
        try:
            with open(part, "wb") as f:
                while left > 0:
                    chunk = self.rfile.read(min(left, 256 * 1024))
                    if not chunk:
                        break
                    f.write(chunk)
                    h.update(chunk)
                    left -= len(chunk)
            if left > 0:
                raise Interrupted
            os.replace(part, dest)
        except (Interrupted, OSError):
            if os.path.exists(part):
                os.remove(part)
            self.close_connection = True
            return self.err(400, "Caricamento interrotto: il file non è arrivato completo, riprova")
        mime = self.headers.get("X-Mime") or mimetypes.guess_type(safe)[0] or "application/octet-stream"
        if old:
            # la versione di prima va nel cestino (si ripristina); il materiale resta dov'era, con il suo titolo
            row, tid = db.replace_stored(old["id"], stored, n, mime[:80], h.hexdigest(), name)
            return self.send_json(200, {"material": row, "trash_id": tid})
        # ogni materiale appartiene a un solo esame: l'argomento deve essere di quello stesso esame
        topic = db.get_row("topics", q.get("topic_id")) if q.get("topic_id") else None
        topic_id = topic["id"] if topic and topic["course_id"] == course_id else None
        # e la cartella, se c'è, deve essere dello stesso esame
        fold = db.get_row("folders", q.get("folder_id")) if q.get("folder_id") else None
        folder_id = fold["id"] if fold and fold["course_id"] == course_id else None
        m = db.insert("materials", {"course_id": course_id, "topic_id": topic_id, "folder_id": folder_id,
                                    "title": q.get("title") or os.path.splitext(name)[0], "filename": name,
                                    "stored": stored, "mime": mime, "size": n, "sha256": h.hexdigest(),
                                    # i grafici e i disegni salvati dalla chat del tutor (con la conversazione da cui vengono)
                                    "origin": "tutor" if q.get("origin") == "tutor" else None,
                                    "conversation_id": self.tutor_conv(course_id, q.get("conversation_id")) if q.get("origin") == "tutor" else None})
        return self.send_json(201, m)

    # ---- Laboratorio codice (coderun.py)
    def code_api(self, method, parts, q=None):
        q = q or {}
        if not self.same_origin():
            return self.err(403, "Richiesta non permessa")
        # input di Python: il browser esegue, il server passa solo il testo tra la console e il worker. La pagina apre il
        # canale (id segreto) e ci scrive; il worker aspetta le righe da un'altra rotta, senza sessione (route, L1)
        if parts == ["stdin"] and method == "POST":
            self.body_json(limit=1024)
            return self.send_json(200, {"id": coderun.stdin_open()})
        if parts[:1] == ["stdin"] and len(parts) == 2 and method == "POST":
            body = self.body_json(limit=coderun.MAX_LINE * 4 + 1024)   # va letto sempre (la connessione resta pulita)
            try:
                coderun.stdin_send(parts[1], body)
            except LookupError:
                return self.err(404, "Il programma è già finito")
            return self.send_json(200, {"ok": True})
        # Windows: la conferma (una volta) che C e C++ girano senza isolamento di file e rete
        if parts == ["windows-consenso"] and method == "POST":
            problema = self.code_gate()
            if problema:
                self.drain()
                return self.err(403, problema)
            b = self.body_json()
            db.set_setting("codice_windows", {"ok": b.get("ok") is True, "quando": time.strftime("%Y-%m-%d %H:%M") if b.get("ok") is True else None})
            return self.send_json(200, db.get_settings()["codice_windows"])
        # i compilatori trovati (refresh=1: «Controlla di nuovo», solo da questo computer)
        if parts == ["status"] and method == "GET":
            return self.send_json(200, coderun.stato(forza=bool(q.get("refresh")) and self.code_local()))
        # C e C++: compila ed esegue, con l'output in streaming; l'input e Ferma arrivano con altre richieste
        if parts[:1] == ["run"] and method == "POST":
            problema = self.code_gate()
            if problema:
                self.drain()          # il corpo si legge sempre, anche quando si rifiuta (la connessione resta pulita)
                return self.err(403, problema)
            body = self.body_json()
            if len(parts) == 3 and parts[2] in ("input", "stop", "ping"):
                corsa = coderun.corsa(parts[1])
                if not corsa:
                    return self.err(404, "Il programma non è più in esecuzione")
                corsa.ping = time.monotonic()
                if parts[2] == "stop":
                    return self.send_json(200, {"ok": coderun.ferma(parts[1])})
                if parts[2] == "ping":
                    return self.send_json(200, {"ok": True})
                return self.send_json(200, {"ok": corsa.scrivi(body)})
            if len(parts) != 1:
                return self.err(404, "Non trovato")
            return self.code_run(body)
        return self.err(404, "Non trovato")

    def code_run(self, body):
        c = db.get_row("courses", str(body.get("course_id") or ""))
        f = ((c or {}).get("features") or {}).get("codice") or {}
        if not c or not f.get("on"):
            return self.err(403, "Il Laboratorio codice è spento per questo esame")
        if not f.get("cpp"):
            return self.err(403, "C e C++ non sono accesi per questo esame")
        if not f.get("avvertenze"):
            return self.err(403, "Prima leggi le avvertenze e spunta «Ho letto le avvertenze» nel riquadro del laboratorio")
        if coderun.IS_WIN and not (db.get_settings().get("codice_windows") or {}).get("ok"):
            return self.err(403, "Su Windows i programmi C e C++ possono leggere i tuoi file e usare la rete: per accenderli "
                                 "conferma una volta in Impostazioni → Laboratorio codice")
        try:
            spec = coderun.valida(body)
        except coderun.Errore as e:
            return self.err(400, str(e))
        if coderun.occupato():
            return self.err(409, "C'è già un programma in esecuzione: fermalo prima di avviarne un altro")
        lim = coderun.limiti(db.get_settings().get("code"))
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True

        def emit(o):
            # un battito ogni secondo: se la pagina si è chiusa la scrittura fallisce e il programma viene chiuso
            self.wfile.write(b": .\n\n" if o.get("t") == "beat" else f"data: {json.dumps(o, ensure_ascii=False)}\n\n".encode())
            self.wfile.flush()
        try:
            coderun.esegui(spec, emit, lim, db.DATA_DIR)
        except coderun.Occupato:
            emit({"t": "exit", "motivo": "occupato"})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:
            try:
                emit({"t": "exit", "motivo": "errore", "msg": str(e)[:300]})
            except Exception:
                pass

    # ---- AI
    def ai_api(self, method, parts, q):
        action = parts[0] if parts else ""
        if action == "status":
            return self.send_json(200, ai.status())
        if action == "models" and method == "GET":
            return self.send_json(200, ai.models())
        if action == "conversations":
            return self.conversations_api(method, parts[1:], q)
        if action == "allegati":
            return self.allegati_api(method, parts[1:], q)
        if action == "chat" and method == "POST":
            return self.ai_chat(self.body_json())
        if action == "generate" and method == "POST":
            b = self.body_json()
            data = ai.generate(b.get("kind"), b.get("course_id"), b.get("topic_id"), b.get("extra", ""),
                               b.get("material_ids") or [], int(b.get("n") or 8),
                               override=b.get("model") if isinstance(b.get("model"), dict) else None)
            if b.get("kind") == "map":
                topic = db.get_row("topics", b["topic_id"]) if b.get("topic_id") else None
                title = data.get("title") or (topic["title"] if topic else "Mappa del corso")
                saved = db.insert("maps", {"course_id": b["course_id"], "topic_id": b.get("topic_id"),
                                           "title": title, "data": data})
                return self.send_json(200, {"map": saved})
            return self.send_json(200, {"data": data})
        if action == "pdf" and method == "POST":
            return self.ai_pdf(self.body_json())
        if action == "gemini":
            return self.gemini_api(method, parts[1:])
        if action == "riprova" and method == "POST":       # «Riprova Claude adesso»: la pausa dopo un fallimento finisce
            ai.riprova_claude()
            return self.send_json(200, ai.status())
        if action == "test" and method == "POST":
            text = ai.complete("Rispondi in modo brevissimo.", "Scrivi solo: 'Connessione riuscita' e una emoji.")
            return self.send_json(200, {"ok": True, "reply": text.strip(), "status": ai.status()})
        return self.err(404, "Non trovato")

    def gemini_api(self, method, parts):
        """La chiave di Gemini: «Prova la chiave» (quella scritta adesso o quella salvata; se va, quella nuova si salva)
        e «Rimuovi la chiave». La chiave non torna mai indietro: solo se funziona e gli ultimi 4 caratteri."""
        what = parts[0] if parts else ""
        if what == "prova" and method == "POST":
            b = self.body_json()
            nuova = b.get("chiave") if isinstance(b.get("chiave"), str) and b["chiave"].strip() else None
            if nuova:
                try:
                    nuova = gemini.pulisci_chiave(nuova)
                except ValueError as e:
                    return self.send_json(200, {"ok": False, "motivo": str(e), "salvata": False})
            cur = db.get_settings()["ai"]
            chiave = nuova or cur.get("gemini_key")
            if not chiave:
                return self.send_json(200, {"ok": False, "motivo": "Non c'è nessuna chiave da provare: incollala nel campo.",
                                            "salvata": False})
            r = gemini.prova(chiave)
            salvata = False
            if r["ok"] and nuova and nuova != cur.get("gemini_key"):
                cur = {**cur, "gemini_key": nuova}
                if not cur.get("gemini_model"):
                    cur["gemini_model"] = r.get("predefinito") or ""
                db.set_setting("ai", cur)
                salvata = True
            return self.send_json(200, {"ok": r["ok"], "motivo": gemini.senza_chiave(r.get("motivo"), chiave),
                                        "modelli": r.get("modelli", 0), "predefinito": r.get("predefinito", ""),
                                        "salvata": salvata, "fine": gemini.fine_chiave(chiave) if r["ok"] else "",
                                        "status": ai.status()})
        if what == "chiave" and method == "DELETE":
            db.set_setting("ai", {**db.get_settings()["ai"], "gemini_key": ""})
            gemini.dimentica()
            return self.send_json(200, {"ok": True, "status": ai.status()})
        return self.err(404, "Non trovato")

    def conversations_api(self, method, parts, q):
        """La cronologia delle conversazioni: elenco e ricerca di uno scope, una conversazione con i suoi messaggi,
        rinomina e fissa, elimina (va nel cestino, da cui torna intera)."""
        if not parts:
            scope = q.get("scope", "global")
            if method != "GET":
                return self.err(405, "Metodo non consentito")
            if not db.SCOPE_RE.fullmatch(scope):
                return self.err(400, "Ambito non valido")
            return self.send_json(200, db.conv_list(scope, q.get("q", "")))
        conv = db.conv_get(parts[0])
        if not conv or len(parts) > 1:
            return self.err(404, "La conversazione non c'è più (forse è nel cestino)")
        if method == "GET":
            return self.send_json(200, {**conv, "messages": db.conv_messages(conv["id"], 200)})
        if method == "PUT":
            return self.send_json(200, db.conv_update(conv["id"], self.body_json()))
        if method == "DELETE":
            return self.send_json(200, {"ok": True, "trash_id": db.soft_delete("conversations", conv["id"])})
        return self.err(405, "Metodo non consentito")

    def allegati_api(self, method, parts, q):
        """Gli allegati della chat: caricamento (prima di inviare il messaggio), lettura, «Salva nei materiali»."""
        if not parts and method == "POST":
            scope = q.get("scope", "global")
            if not db.SCOPE_RE.fullmatch(scope) or (scope.startswith("course:") and not db.get_row("courses", scope[7:])):
                self.drain()
                return self.err(400, "Ambito non valido")
            n = self.length()
            if n <= 0 or n > db.ALLEGATO_MAX["pdf"]:
                self.drain()
                return self.err(413, "File vuoto o troppo grande (immagini fino a 10 MB, PDF fino a 30 MB)")
            data = self.read_all(n)
            # il tipo dai primi byte: il nome del file e il tipo dichiarato dal browser non contano
            kind = db.allegato_kind(data[:32])
            if not kind:
                return self.err(415, "Si possono allegare solo immagini (PNG, JPEG, WebP, GIF) e PDF")
            if kind[0] != "pdf" and n > db.ALLEGATO_MAX["image"]:
                return self.err(413, "Immagine troppo grande (al massimo 10 MB)")
            name = db.allegato_nome(urllib.parse.unquote(self.headers.get("X-Filename") or ""))
            if os.path.splitext(name)[1].lower().lstrip(".") not in (kind[0], "jpeg" if kind[0] == "jpg" else kind[0]):
                name = os.path.splitext(name)[0][:70] + "." + kind[0]      # il nome dice il tipo vero
            fid = db.new_id()
            stored = f"{time.strftime('%Y-%m')}/{fid}.{kind[0]}"
            dest = db.allegato_path(stored)
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest + ".part", "wb") as f:
                f.write(data)
            os.replace(dest + ".part", dest)
            r = db.insert("chat_files", {"scope": scope, "filename": name, "stored": stored, "mime": kind[1], "size": n,
                                         "sha256": hashlib.sha256(data).hexdigest()}, rid=fid)
            return self.send_json(201, {"id": r["id"], "name": r["filename"], "mime": r["mime"], "size": r["size"]})
        r = db.get_row("chat_files", parts[0]) if parts else None
        if not r:
            return self.err(404, "Allegato non trovato (forse la sua conversazione è nel cestino)")
        if len(parts) == 1 and method == "GET":
            try:
                return self.send_file(db.allegato_path(r["stored"]), r["filename"], untrusted=True)
            except ValueError:
                return self.err(404, "File non trovato")
        if parts[1:] == ["materiale"] and method == "POST":
            # «Salva nei materiali»: una copia nel materiale dell'esame scelto (cartella dello stesso esame)
            b = self.body_json()
            course = db.get_row("courses", str(b.get("course_id") or ""))
            if not course:
                return self.err(400, "Scegli l'esame")
            fold = db.get_row("folders", str(b.get("folder_id") or "")) if b.get("folder_id") else None
            if b.get("folder_id") and (not fold or fold["course_id"] != course["id"]):
                return self.err(400, "La cartella non è di questo esame")
            try:
                src = db.allegato_path(r["stored"])
            except ValueError:
                return self.err(404, "File non trovato")
            if not os.path.isfile(src):
                return self.err(404, "File non trovato")
            safe = re.sub(r"[^\w.\- ]+", "_", r["filename"])[:120].rstrip(" .") or "allegato"
            stored = f"{course['id']}/{db.new_id()}_{safe}"
            dest = db.upload_path(stored)
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            shutil.copyfile(src, dest)
            m = db.insert("materials", {"course_id": course["id"], "folder_id": fold["id"] if fold else None,
                                        "title": os.path.splitext(r["filename"])[0] or "Allegato", "filename": r["filename"],
                                        "stored": stored, "mime": r["mime"], "size": r["size"], "sha256": r.get("sha256")})
            return self.send_json(201, m)
        return self.err(405, "Metodo non consentito")

    def tutor_conv(self, course_id, conv_id):
        """La conversazione da ricordare in un file «Creato dal tutor»: solo se c'è ed è di quell'esame."""
        conv = db.conv_get(str(conv_id or ""))
        return conv["id"] if conv and conv["scope"] == f"course:{course_id}" else None

    def ai_pdf(self, b):
        """Stampa in PDF una dispensa del tutor e la salva tra i materiali dell'esame (riquadro "Creati dal tutor")."""
        course = db.get_row("courses", str(b.get("course_id") or ""))
        if not course:
            return self.err(400, "Esame non trovato")
        title = re.sub(r"\s+", " ", str(b.get("title") or "")).strip()[:140] or "Dispensa"
        fragment, key = str(b.get("html") or ""), str(b.get("key") or "")[:64] or None
        if not fragment.strip():
            return self.err(400, "La dispensa è vuota")
        # la stessa dispensa (stesso messaggio della chat) non viene salvata due volte
        if key:
            same = db.list_rows("materials", "course_id=? AND source_key=?", (course["id"], key))
            if same:
                return self.send_json(200, same[0])
        try:
            data = pdf.render(pdf.page(course, title, fragment), PORT)
        except pdf.PdfError as e:
            return self.err(502, str(e))
        safe = re.sub(r"[^\w.\- ]+", "_", title).strip(" ._")[:100] or "Dispensa"
        stored = f"{course['id']}/{db.new_id()}_{safe}.pdf"
        dest = db.upload_path(stored)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "wb") as f:
            f.write(data)
        m = db.insert("materials", {"course_id": course["id"], "title": title, "filename": f"{safe}.pdf",
                                    "stored": stored, "mime": "application/pdf", "size": len(data),
                                    "sha256": hashlib.sha256(data).hexdigest(), "origin": "tutor", "source_key": key,
                                    "conversation_id": self.tutor_conv(course["id"], b.get("conversation_id"))})
        return self.send_json(201, m)

    def ai_chat(self, b):
        scope = str(b.get("scope") or "global")
        message = str(b.get("message") or "").strip()
        if not message:
            return self.err(400, "Messaggio vuoto")
        if not db.SCOPE_RE.fullmatch(scope):
            return self.err(400, "Ambito non valido")
        # gli allegati di QUESTO messaggio: caricati appena prima, dello stesso scope, mai usati da un altro messaggio
        try:
            allegati = db.allegati_da_usare(b.get("attachments") or [], scope)
        except ValueError as e:
            return self.err(400, str(e))
        # la conversazione aperta (deve essere di questo esame, o dell'assistente); senza, ne nasce una nuova con questo
        # primo messaggio, ma solo se arriva una risposta: niente conversazioni vuote
        conv = None
        if b.get("conversation_id"):
            conv = db.conv_get(str(b["conversation_id"]))
            if not conv:
                return self.err(404, "La conversazione non c'è più (forse è nel cestino): aprine un'altra o iniziane una nuova")
            if conv["scope"] != scope:
                return self.err(400, "La conversazione non è di questo tutor")
        # l'attività si riconosce dal percorso: la chat dell'assistente, quella del tutor, e per il tutor le richieste che
        # la pagina segna come «dispensa» o «argomenti» (pulsante Dispensa PDF, Suggerisci gli argomenti). Si decide prima del
        # contesto: la grandezza del blocco degli esami dell'Assistente dipende dal modello (un modello locale ha meno spazio)
        task = "assistente" if scope == "global" else b.get("task") if b.get("task") in ("dispensa", "argomenti") else "tutor"
        res = ai.resolve(task, b.get("model") if isinstance(b.get("model"), dict) else None)
        nota_esami, dati_indici = "", None
        if scope.startswith("course:"):
            system, mats = ai.course_context(scope.split(":", 1)[1], b.get("material_ids") or [], message=message)
            snapshot = ""
        else:
            # lo stato di oggi riletto adesso dal database: prevale su ciò che dice la conversazione salvata
            esami = indici.testo_esami(ai.budget_assistente(res))
            # gli indici dei materiali (fase 3) solo per piani e domande su più esami o sui materiali: il tutor di un esame non li usa
            dati_indici = indici.testo_indici(ai.budget_indici(res), message) if indici.vuole_indici(message) else None
            system, mats, snapshot = ai.global_context(message, esami=esami, dati_indici=dati_indici), [], ai.today_snapshot()
            nota_esami = indici.nota_taglio(esami) if indici.riguarda_esami(message) else ""
        # il contesto: solo i messaggi di QUESTA conversazione, con il tetto di caratteri di trim_history. Gli allegati dei
        # messaggi di prima non tornano: l'AI legge solo che c'erano
        vecchi = [{**h, "content": h["content"] + ("\n" + ai.nota_allegati(h["attachments"]) if h.get("attachments") else "")}
                  for h in (db.conv_messages(conv["id"], 20) if conv else [])]
        history = ai.trim_history(vecchi)
        mats = list(mats) + [ai.allegato_come_materiale(r) for r in allegati]
        # un modello di Ollama: le immagini solo se le legge, i PDF se se ne estrae il testo; Gemini: niente GIF, PDF
        # protetti o oltre le 1000 pagine, e tutti insieme entro il limite della richiesta. Meglio dirlo prima che
        # ignorarli in silenzio (o ricevere un errore di Google)
        problema = ai.problema_allegati(res["provider"], allegati, {**db.get_settings()["ai"], "ollama_model": res["model"]})
        if problema:
            return self.err(400, problema)
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True

        def emit(obj):
            self.wfile.write(f"data: {json.dumps(obj, ensure_ascii=False)}\n\n".encode())
            self.wfile.flush()

        parts = []
        cambio = {}     # il modello di riserva, se Claude non era disponibile (ai.stream lo dice prima del primo pezzo)

        def avvisa(info):
            cambio.update(info)
            emit({"t": "riserva", "model": info["label"], "motivo": info["motivo"]})
        pensato = []    # il ragionamento di un modello locale: alla pagina mentre arriva, e salvato con la risposta

        def pensiero(t):
            pensato.append(t)
            emit({"t": "thinking", "text": t})
        gen = ai.stream(system, history, message, mats, snapshot, res=res, avvisa=avvisa, pensiero=pensiero)

        def salva(risposta):
            """Domanda e risposta nella conversazione (creata adesso, se è la prima domanda). L'id della conversazione."""
            nonlocal conv
            if conv is None:
                conv = db.conv_create(scope, message)
            db.conv_add(conv["id"], "user", message, attachments=[{"id": r["id"], "name": r["filename"], "mime": r["mime"],
                                                                     "size": r["size"]} for r in allegati])
            db.allegati_lega(allegati, conv["id"])
            db.conv_add(conv["id"], "assistant", risposta, cambio.get("label") or res["label"],
                        thinking="".join(pensato).strip() or None)
            return conv["id"]

        try:
            emit({"t": "start", "conversation_id": conv["id"] if conv else None, "model": res["label"], "task": res["task"]})
            if dati_indici and dati_indici["mancanti"]:     # mancano indici: la pagina offre «Prepara gli indici» (mai da sola)
                emit({"t": "indici", "mancanti": dati_indici["mancanti"], "esami": dati_indici["mancanti_corsi"]})
            for piece in gen:
                parts.append(piece)
                emit({"t": "delta", "text": piece})
            nota_indici = indici.nota_indici(dati_indici) if dati_indici else ""
            for nota in (nota_esami, nota_indici):    # cosa è stato tagliato e quali indici sono stati usati: lo dice anche l'app
                if nota and parts:
                    piece = f"\n\n_({nota})_"
                    parts.append(piece)
                    emit({"t": "delta", "text": piece})
            full = "".join(parts).strip()
            cid = salva(full)
            emit({"t": "done", "status": ai.status(), "conversation_id": cid, "title": conv["title"],
                  "model": cambio.get("label") or res["label"]})
        except ai.AIError as e:
            # un errore a metà risposta (es. il limite delle 5 ore): domanda e testo già arrivato restano nella
            # conversazione, con una nota, invece di sparire
            cid = None
            if "".join(parts).strip():
                cid = salva("".join(parts).strip() + f"\n\n⚠️ *Risposta interrotta: {e}*")
            # a metà risposta con il fornitore non disponibile: la pagina offre «Rifai con» la prima riserva che può
            rifai = (ai.prima_riserva(db.get_settings()["ai"], escludi=res["provider"], task=res["task"])
                     if isinstance(e, ai.NonDisponibile) and parts and not cambio else None)
            try:
                emit({"t": "error", "msg": str(e), "conversation_id": cid, "title": conv["title"] if conv else None,
                      "status": ai.status(), "rifai": rifai})
            except OSError:
                pass
        except (BrokenPipeError, ConnectionResetError):
            if parts:
                salva("".join(parts).strip() + " …")
        except Exception as e:
            try:
                emit({"t": "error", "msg": gemini.senza_chiave(f"Errore inatteso: {e}")})
            except Exception:
                pass
        finally:
            gen.close()   # pagina chiusa o Ferma: il fornitore (es. il processo claude) si chiude subito

    # B6: si contano i byte del corpo letti durante la richiesta. Se una risposta parte prima di averlo letto tutto
    # (un errore anticipato, un rifiuto), la connessione si chiude: altrimenti il resto del corpo verrebbe preso per
    # l'inizio della richiesta successiva sulla stessa connessione
    def setup(self):
        super().setup()
        self.rfile = _Contatore(self.rfile)

    def _gestisci(self, metodo):
        self.rfile.n = 0
        try:
            self.route(metodo)
        finally:
            try:
                n = int((self.headers.get("Content-Length") or "0").strip() or 0)
            except ValueError:
                n = 1
            if n and self.rfile.n < n:
                self.close_connection = True

    def do_GET(self): self._gestisci("GET")
    def do_POST(self): self._gestisci("POST")
    def do_PUT(self): self._gestisci("PUT")
    def do_DELETE(self): self._gestisci("DELETE")


class Server(ThreadingHTTPServer):
    """Su Windows SO_REUSEADDR lascia aprire la stessa porta a due server insieme (e il secondo non dà errore): lì si
    chiede la porta in esclusiva. Su macOS e Linux resta com'è."""
    if piattaforma.IS_WIN:
        allow_reuse_address = False
    # la coda delle connessioni in attesa di essere accettate: di base 5. Con una pagina che apre una decina di richieste
    # insieme (o una raffica) le ultime ricevevano «Connection reset by peer»
    request_queue_size = 128

    def server_bind(self):
        if piattaforma.IS_WIN and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        # HTTPServer.server_bind chiama socket.getfqdn(): una ricerca DNS inversa che su un computer appena configurato
        # (o senza rete) può durare decine di secondi, con il server fermo prima ancora di rispondere. Il nome non serve
        # a nessuno (server_name non è usato): si apre la porta e basta
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[0], self.server_address[1]

    def process_request_thread(self, request, client_address):
        """Ogni connessione del browser ha un thread suo, e ogni thread la sua connessione al database: a fine
        connessione la si chiude, altrimenti restava aperta per sempre (tre file ciascuna) e dopo qualche giorno i file
        aperti finivano (Too many open files). Il server smetteva di rispondere senza chiudersi."""
        try:
            super().process_request_thread(request, client_address)
        finally:
            db.rilascia_connessione()

    def get_request(self):
        try:
            return super().get_request()
        except OSError as e:
            # accept() senza file liberi: per il server di base basta tornare a girare a vuoto, per sempre, senza
            # rispondere a nessuno. Meglio fermarsi con un errore chiaro: launchd (KeepAlive) lo riaccende subito
            if e.errno in (errno.EMFILE, errno.ENFILE):
                descrittori_finiti(f"accept: {e}")
            raise

    def handle_error(self, request, client_address):
        e = sys.exc_info()[1]
        if isinstance(e, OSError) and e.errno in (errno.EMFILE, errno.ENFILE):
            descrittori_finiti(f"richiesta da {client_address[0]}: {e}")
        super().handle_error(request, client_address)


# ---- rete di sicurezza: file aperti che finiscono (Errno 24)
SOGLIA_FILE = 0.9          # oltre il 90% del limite, dopo una pulizia, il server si ferma
CONTROLLO_FILE_S = 30


def descrittori_finiti(dove):
    """Il server non ha più file da aprire: da qui non riesce più a rispondere a nessuno (né a leggere il database).
    Se è un picco passeggero (dopo una pulizia i file aperti sono pochi) non fa niente; se i file restano quasi tutti
    occupati scrive l'errore nel registro e si chiude: con launchd (KeepAlive) riparte da solo in pochi secondi."""
    gc.collect()
    aperti, limite = piattaforma.file_aperti(), piattaforma.limite_file()
    if aperti is not None and limite and aperti < limite * 0.5:
        return
    chiudi_per_descrittori(f"{dove} ({aperti if aperti is not None else '?'} file aperti su {limite or '?'})")


def chiudi_per_descrittori(dove):
    print(f"\n  ✖ ERRORE: i file aperti dalla Life SuiteU sono finiti (Too many open files) - {dove}.\n"
          "    Non potrebbe più rispondere: si chiude, e launchd la riaccende da sola (se è accesa con l'avvio automatico);\n"
          "    altrimenti riaprila con avvia.command o avvia.bat. I dati non sono toccati.", file=sys.stderr, flush=True)
    try:
        coderun.chiudi_tutto()
    except Exception:
        pass
    os._exit(75)


def controllo_file_loop():
    """Ogni 30 secondi conta i file aperti. Se salgono vicino al limite fa prima una pulizia
    (garbage collector); se restano alti si chiude con un errore chiaro, prima che il server smetta di rispondere."""
    while True:
        time.sleep(CONTROLLO_FILE_S)
        try:
            aperti, limite = piattaforma.file_aperti(), piattaforma.limite_file()
            if aperti is None or not limite or aperti < limite * SOGLIA_FILE:
                continue
            gc.collect()
            aperti = piattaforma.file_aperti()
            if aperti is not None and aperti >= limite * SOGLIA_FILE:
                chiudi_per_descrittori(f"controllo periodico: {aperti} file aperti su {limite}")
        except Exception:
            pass


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return None


BACKUP_ATTESA_S = 4


def backup_loop():
    """Un backup completo del database ogni giorno (controlla ogni ora). Il primo controllo parte qualche secondo dopo
    l'avvio: all'avvio la pagina deve avere la precedenza sul disco."""
    time.sleep(BACKUP_ATTESA_S)
    while True:
        try:
            name = db.auto_backup_if_needed()
            if name:
                print(f"    Backup automatico salvato: {name}", flush=True)
        except Exception as e:
            print(f"    Backup automatico non riuscito: {e}", flush=True)
        time.sleep(3600)


def hash_loop():
    """Una volta, all'avvio: l'impronta dei materiali di prima (per riconoscere i doppioni), in sottofondo, un file alla
    volta con una piccola sosta: l'app resta pronta. Se un caricamento ne chiede alcune prima, le calcola lui."""
    time.sleep(5)
    try:
        n = db.fill_hashes(pause=0.02)
        if n:
            print(f"    Impronte dei materiali calcolate: {n}", flush=True)
    except Exception as e:
        print(f"    Impronte dei materiali non calcolate: {e}", flush=True)


def dopo_l_avvio():
    """Le pulizie e i controlli che non servono per rispondere alla prima richiesta, in sottofondo: il server è già
    in ascolto. Nessuno di questi passi può rallentare o bloccare l'avvio (Ollama che non risponde, un disco lento)."""
    # gli allegati mai partiti con un messaggio (più di 24 ore) e le cartelle delle richieste rimaste a metà (A2)
    try:
        n = db.allegati_orfani()
        if n:
            print(f"    Allegati mai inviati tolti: {n}", flush=True)
        ai.pulisci_richieste()
    except Exception as e:
        print(f"    Pulizia degli allegati non riuscita: {e}", flush=True)
    try:
        ai.migra_riserva()          # il modello di riserva (qwen3.5:9b se c'è), una volta sola: chiede a Ollama
    except Exception as e:
        print(f"    Modello di riserva non impostato: {e}", flush=True)


def main():
    global HOST
    t_avvio = time.time()
    os.makedirs(db.DATA_DIR, exist_ok=True)
    piattaforma.alza_limite_file()    # launchd parte con 256 file aperti al massimo: troppo pochi
    piattaforma.avvia(os.path.join(db.DATA_DIR, "server.log"))   # Windows: console UTF-8, log su file senza console, niente finestre nere
    db.init()
    if not HOST_ENV:
        HOST = "0.0.0.0" if db.get_settings()["security"].get("lan") is True else "127.0.0.1"
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    srv = Server((HOST, PORT), Handler)       # prima la porta: da qui in poi la pagina può già collegarsi
    srv.daemon_threads = True
    # Laboratorio codice: cerca i compilatori C e C++ (qualche secondo, in sottofondo) e chiude i programmi rimasti da prima;
    # quando il server si ferma, chiude quelli che stanno girando
    coderun.rileva_in_sottofondo(PORT)
    atexit.register(coderun.chiudi_tutto)
    threading.Thread(target=backup_loop, daemon=True).start()
    threading.Thread(target=controllo_file_loop, daemon=True).start()
    threading.Thread(target=hash_loop, daemon=True).start()
    indici.avvia_lavoratore()          # gli indici dei materiali, un file alla volta, in sottofondo (parte dopo qualche secondo)
    threading.Thread(target=dopo_l_avvio, daemon=True).start()
    ip = lan_ip()
    print("\n  ✦ Life SuiteU è attiva", flush=True)
    print(f"    Su questo {piattaforma.nome_dispositivo()}:".ljust(21) + f"http://localhost:{PORT}", flush=True)
    if ip and HOST == "0.0.0.0":
        print(f"    In rete locale:  http://{ip}:{PORT}  (richiede un PIN impostato)", flush=True)
    elif HOST == "127.0.0.1":
        print(f"    Accesso dalla rete spento: si apre solo da questo {piattaforma.nome_dispositivo()} (Impostazioni → PIN e sicurezza)", flush=True)
    print(f"    Database:        {db.DB_PATH}", flush=True)
    print(f"    Pronta in {time.time() - t_avvio:.1f} s", flush=True)
    print("    Per fermarla premi Ctrl+C\n", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n  Life SuiteU fermata.")


if __name__ == "__main__":
    main()
