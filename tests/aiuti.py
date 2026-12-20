"""Aiuti comuni delle prove della Life SuiteU.

Regole che valgono per TUTTE le prove:
- i dati veri (life-suite/data/) non si toccano mai: ogni prova lavora in una cartella temporanea nuova, che viene
  cancellata alla fine. LS_DATA_DIR viene impostata qui PRIMA che qualunque prova importi db.py;
- il server vero (porta 8790) non si usa: le prove avviano una copia sulla porta 8799 con dati vuoti;
- nessuna chiamata vera all'AI: nel PATH della copia di prova c'è un «claude» finto (vedi FINTO_CLAUDE) e la chiave
  dell'API Anthropic viene tolta dall'ambiente.
"""
import atexit, http.client, json, os, re, shutil, socket, sqlite3, subprocess, sys, tempfile, threading, time, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

QUI = os.path.dirname(os.path.abspath(__file__))
RADICE = os.path.dirname(QUI)                                  # la cartella life-suite
DATI_VERI = os.path.realpath(os.path.join(RADICE, "data"))
PORTA = int(os.environ.get("LS_PROVE_PORTA", "8799"))


def _secondi(nome, base):
    try:
        return max(1.0, float(os.environ.get(nome) or base))
    except ValueError:
        return float(base)


# quanto aspettare che la copia di prova risponda (su un computer appena avviato, come le macchine di GitHub, può servire di più)
ATTESA = _secondi("LS_PROVE_ATTESA", 20)
LAVORO = os.path.realpath(tempfile.mkdtemp(prefix="ls-prove-"))
atexit.register(shutil.rmtree, LAVORO, True)

# prima di tutto: i moduli della Life SuiteU leggono LS_DATA_DIR quando vengono importati
os.environ["LS_DATA_DIR"] = os.path.join(LAVORO, "dati-iniziali")
for _k in [k for k in os.environ if k == "ANTHROPIC_API_KEY" or k.startswith("CLAUDE")]:
    os.environ.pop(_k, None)
# niente Ollama vero: di base un indirizzo che non risponde (le prove dei modelli locali passano il loro Ollama finto)
SPENTO = "http://127.0.0.1:9"
os.environ["LS_OLLAMA_URL"] = SPENTO
# niente Gemini vero: di base un indirizzo che non risponde (le prove di Gemini passano il loro Gemini finto)
os.environ["LS_GEMINI_URL"] = SPENTO
if RADICE not in sys.path:
    sys.path.insert(0, RADICE)


def fuori_dai_dati_veri(p):
    """Ferma tutto se un percorso cade dentro i dati veri."""
    r = os.path.realpath(p)
    if r == DATI_VERI or r.startswith(DATI_VERI + os.sep):
        raise RuntimeError(f"PROVA FERMATA: il percorso {p} è dentro i dati veri")
    return p


def nuova_cartella(nome="prova"):
    return fuori_dai_dati_veri(tempfile.mkdtemp(prefix=nome + "-", dir=LAVORO))


import db  # noqa: E402  (dopo LS_DATA_DIR)

fuori_dai_dati_veri(db.DATA_DIR)


def db_nuovo(nome="db"):
    """Un database vuoto in una cartella nuova (per le prove che chiamano db.py direttamente)."""
    d = nuova_cartella(nome)
    c = getattr(db._local, "conn", None)
    if c is not None:
        c.close()
        db._local.conn = None
    with db._LIBERE_LOCK:                       # le connessioni libere sono del database di prima
        for c in db._LIBERE:
            db._chiudi(c)
        db._LIBERE.clear()
    db.DATA_DIR, db.DB_PATH = d, os.path.join(d, "life-suite.db")
    db.UPLOADS, db.BACKUPS = os.path.join(d, "uploads"), os.path.join(d, "backups")
    db.TRASH_FILES, db.BACKGROUNDS = os.path.join(d, "trash-files"), os.path.join(d, "backgrounds")
    db.MEMORIA = os.path.join(d, "memoria")
    if "ai" in sys.modules:
        sys.modules["ai"].WORKDIR = os.path.join(d, "ai-workdir")
    db.init()
    return d


# ------------------------------------------------------------------------------------------------ il «claude» finto
FINTO_CLAUDE = r'''#!{python}
# «claude» FINTO per le prove della Life SuiteU: non chiama nessuna AI e non usa la rete.
# Scrive in LS_FINTO_LOG gli argomenti e il prompt ricevuti, poi risponde nel formato stream-json di Claude Code
# con il testo del file LS_FINTO_RISPOSTA (o una frase fissa). «!!ERRORE …» = risposta di errore, «!!PARZIALE…» = un
# pezzo di risposta e poi un errore, «!!LIMITE <reset>» = il limite del piano raggiunto,
# «!!LENTO» = un pezzo al secondo (per provare l'interruzione).
import json, os, sys, time
args = sys.argv[1:]
prompt = sys.stdin.read()
log = os.environ.get("LS_FINTO_LOG")
if log:
    with open(log, "a", encoding="utf-8") as f:
        # cosa c'è nelle cartelle che può leggere (A2: solo i file scelti) e la cartella di lavoro
        cartelle = {{d: sorted(os.listdir(d)) for d in (args[i + 1] for i, a in enumerate(args) if a == "--add-dir") if os.path.isdir(d)}}
        f.write(json.dumps({{"argv": args, "prompt": prompt, "pid": os.getpid(), "cartelle": cartelle, "cwd": os.getcwd()}}) + "\n")
testo = "Risposta finta: nessuna AI vera è stata chiamata."
p = os.environ.get("LS_FINTO_RISPOSTA")
if p and os.path.exists(p):
    with open(p, encoding="utf-8") as f:
        testo = f.read()
def out(o):
    print(json.dumps(o), flush=True)
out({{"type": "rate_limit_event", "rate_limit_info": {{"status": "allowed",
     "unifiedWindows": {{"five_hour": {{"utilization": 0.12, "resetsAt": 1700000000}}}}}}}})
if testo.startswith("!!LIMITE"):                # il limite del piano: rate_limit_event «rejected» con l'ora di reset
    reset = int(testo[8:].strip() or time.time() + 3600)
    out({{"type": "rate_limit_event", "rate_limit_info": {{"status": "rejected",
         "unifiedWindows": {{"five_hour": {{"utilization": 1.0, "resetsAt": reset}}}}}}}})
    out({{"type": "result", "is_error": True, "result": "You've hit your limit (finto)"}})
    sys.exit(1)
if testo.startswith("!!ERRORE"):
    out({{"type": "result", "is_error": True, "result": testo[8:].strip() or "errore finto"}})
    sys.exit(1)
parziale = testo.startswith("!!PARZIALE")       # un pezzo di risposta, poi un errore (es. il limite delle 5 ore)
if parziale:
    testo = testo[10:]
lento = testo.startswith("!!LENTO")
if lento:
    testo = testo[7:]
for i in range(0, len(testo), 40):
    out({{"type": "stream_event", "event": {{"type": "content_block_delta",
         "delta": {{"type": "text_delta", "text": testo[i:i + 40]}}}}}})
    if lento:
        time.sleep(1)
if parziale:
    out({{"type": "result", "is_error": True, "result": "Limite di utilizzo raggiunto (finto)"}})
    sys.exit(1)
out({{"type": "result", "is_error": False, "result": testo}})
'''


def crea_finto_claude(cartella):
    os.makedirs(cartella, exist_ok=True)
    p = os.path.join(cartella, "claude")
    py = os.path.realpath(sys.executable)
    if os.name == "nt":
        # su Windows non c'è lo shebang: un .cmd avvia lo script con Python. Basta per le prove che non guardano gli
        # argomenti (un .cmd non passa bene quelli su più righe): le prove dell'AI si fanno sul Mac
        with open(p + ".py", "w", encoding="utf-8") as f:
            f.write(FINTO_CLAUDE.format(python=py).split("\n", 1)[1])
        with open(p + ".cmd", "w") as f:
            f.write(f'@echo off\r\n"{py}" "{p}.py" %*\r\n')
        return p + ".cmd"
    # lo shebang non sopporta gli spazi («cartella con spazi nel nome»): si usa il percorso vero dell'interprete
    with open(p, "w") as f:
        f.write(FINTO_CLAUDE.format(python=py if " " not in py else "/usr/bin/env python3"))
    os.chmod(p, 0o755)
    return p


# ------------------------------------------------------------------------------------------------ rete
def ip_lan():
    """L'indirizzo del Mac nella rete di casa (None se non c'è rete)."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return None if ip.startswith("127.") else ip
    except OSError:
        return None


def porta_occupata(porta, host="127.0.0.1"):
    with socket.socket() as s:
        s.settimeout(0.3)
        return s.connect_ex((host, porta)) == 0


class Risposta:
    def __init__(self, stato, intestazioni, corpo):
        self.stato, self.intestazioni, self.corpo = stato, intestazioni, corpo

    @property
    def testo(self):
        return self.corpo.decode("utf-8", "replace")

    @property
    def json(self):
        return json.loads(self.corpo or b"null")

    def h(self, nome):
        return next((v for k, v in self.intestazioni.items() if k.lower() == nome.lower()), None)

    def __repr__(self):
        return f"<Risposta {self.stato} {self.testo[:200]!r}>"


# ------------------------------------------------------------------------------------------------ la copia di prova
class Server:
    """Una copia della Life SuiteU avviata con PORT=8799, LS_DATA_DIR in una cartella temporanea e il claude finto.
    host="0.0.0.0" la rende raggiungibile anche dall'indirizzo di rete del Mac (per le prove «dalla rete»);
    host=None non passa HOST, come il server vero: decide l'impostazione «Accesso dalla rete».
    dati = la cartella dei dati di una copia di prima (per provare un riavvio)."""

    def __init__(self, host="127.0.0.1", nome="server", dati=None, ambiente=None):
        if porta_occupata(PORTA):
            raise RuntimeError(f"La porta {PORTA} è già occupata: chiudi l'altra copia di prova e riprova.")
        self.cartella = nuova_cartella(nome)
        self.dati = fuori_dai_dati_veri(dati or os.path.join(self.cartella, "dati"))
        self.bin = os.path.join(self.cartella, "bin")
        crea_finto_claude(self.bin)
        self.log_ai = os.path.join(self.cartella, "finto-claude.jsonl")
        self.file_risposta = os.path.join(self.cartella, "risposta.txt")
        self.host, self.porta = host, PORTA
        if os.name == "nt":      # Windows: il sistema ha bisogno delle sue variabili (SystemRoot…) per far partire Python e le prese di rete
            base = {k: v for k, v in os.environ.items() if not (k == "ANTHROPIC_API_KEY" or k.startswith("CLAUDE"))}
            base["PATH"] = self.bin + os.pathsep + os.environ.get("PATH", "")
            base["PYTHONUTF8"] = "1"
        else:
            base = {"PATH": self.bin + ":/usr/bin:/bin:/usr/sbin:/sbin", "HOME": os.environ.get("HOME", "/tmp"),
                    "LANG": "it_IT.UTF-8", "TMPDIR": os.environ.get("TMPDIR", "/tmp")}
        env = {**base, "PORT": str(PORTA),
               "LS_DATA_DIR": self.dati, "LS_FINTO_LOG": self.log_ai, "LS_FINTO_RISPOSTA": self.file_risposta,
               "PYTHONDONTWRITEBYTECODE": "1"}
        if host:
            env["HOST"] = host
        # di base la borsa non esce su internet: un indirizzo che non risponde (le prove della borsa passano il loro finto)
        env["LS_BORSA_YAHOO"] = env["LS_BORSA_TWELVE"] = "http://127.0.0.1:9"
        env["LS_OLLAMA_URL"] = SPENTO          # e niente Ollama vero (FintoOllama per le prove dei modelli locali)
        env["LS_GEMINI_URL"] = SPENTO          # e niente Gemini vero (FintoGemini per le prove di Gemini)
        env.update(ambiente or {})
        self.log = open(os.path.join(self.cartella, "server.log"), "wb")
        self.proc = subprocess.Popen([sys.executable, "server.py"], cwd=RADICE, env=env, stdout=self.log,
                                     stderr=subprocess.STDOUT)
        fine = time.time() + ATTESA
        while time.time() < fine:
            if self.proc.poll() is not None:
                raise RuntimeError("La copia di prova non è partita:\n" + self.registro())
            try:
                if self.chiedi("GET", "/api/auth/status", timeout=2).stato == 200:
                    return
            except OSError:
                time.sleep(0.15)
        log = self.registro()
        self.ferma()
        raise RuntimeError(f"La copia di prova non risponde (aspettato {ATTESA:g} s; LS_PROVE_ATTESA la cambia). "
                           "Ultime righe del server.log:\n" + log)

    def registro(self):
        self.log.flush()
        with open(os.path.join(self.cartella, "server.log"), "rb") as f:
            return f.read().decode("utf-8", "replace")[-3000:]

    def ferma(self):
        if self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(8)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait(5)
        self.log.close()

    @property
    def db_path(self):
        return os.path.join(self.dati, "life-suite.db")

    def sql(self, query, params=()):
        """Legge o scrive direttamente il database DELLA COPIA DI PROVA (es. per invecchiare una sessione)."""
        c = sqlite3.connect(fuori_dai_dati_veri(self.db_path), timeout=10)
        try:
            rows = c.execute(query, params).fetchall()
            c.commit()
            return rows
        finally:
            c.close()

    def risposta_ai(self, testo):
        """Il testo che il claude finto darà alle prossime domande."""
        with open(self.file_risposta, "w", encoding="utf-8") as f:
            f.write(testo)

    def chiamate_ai(self):
        if not os.path.exists(self.log_ai):
            return []
        with open(self.log_ai, encoding="utf-8") as f:
            return [json.loads(r) for r in f if r.strip()]

    def chiedi(self, metodo, percorso, json_=None, dati=None, intestazioni=None, host=None, via=None,
               cookie=None, timeout=60):
        """Una richiesta HTTP alla copia di prova. via = l'indirizzo da cui collegarsi (es. l'IP di rete del Mac,
        così il server vede una richiesta «dalla rete»); host = l'intestazione Host (di base quella vera)."""
        dove = via or "127.0.0.1"
        conn = http.client.HTTPConnection(dove, self.porta, timeout=timeout)
        h = {"Host": host or f"{dove}:{self.porta}"}
        corpo = dati
        if json_ is not None:
            corpo = json.dumps(json_).encode()
            h["Content-Type"] = "application/json"
        if cookie:
            h["Cookie"] = cookie
        h.update(intestazioni or {})
        try:
            conn.request(metodo, percorso, body=corpo, headers=h)
            r = conn.getresponse()
            return Risposta(r.status, dict(r.getheaders()), r.read())
        finally:
            conn.close()

    # scorciatoie
    def get(self, p, **kw):
        return self.chiedi("GET", p, **kw)

    def post(self, p, j=None, **kw):
        return self.chiedi("POST", p, json_=j if j is not None else ({} if "dati" not in kw else None), **kw)

    def put(self, p, j=None, **kw):
        return self.chiedi("PUT", p, json_=j, **kw)

    def delete(self, p, **kw):
        return self.chiedi("DELETE", p, **kw)

    def carica(self, course_id, nome, contenuto, **query):
        q = "&".join(f"{k}={v}" for k, v in {"course_id": course_id, **query}.items())
        return self.chiedi("POST", f"/api/upload?{q}", dati=contenuto,
                           intestazioni={"X-Filename": nome, "Content-Type": "application/octet-stream"})


def leggi_sse(corpo):
    """Gli eventi data: … di una risposta in streaming."""
    out = []
    for blocco in corpo.decode("utf-8", "replace").split("\n\n"):
        for riga in blocco.splitlines():
            if riga.startswith("data: "):
                out.append(json.loads(riga[6:]))
    return out


# ------------------------------------------------------------------------------------------------ l'Ollama finto
class FintoOllama:
    """Un Ollama FINTO su una porta libera: /api/tags, /api/show e /api/chat come quello vero, senza modelli veri.
    modelli: {nome: [capacità]}. Ricorda i corpi delle richieste a /api/chat (richieste) e risponde con «risposta» (e
    con «pensiero» se la richiesta chiede il ragionamento); «errore» = una risposta di errore di Ollama.
    capacita_nei_tag=False: /api/tags senza capacità (come le versioni vecchie), che allora si chiedono a /api/show."""

    def __init__(self, modelli=None, contesto=32768, capacita_nei_tag=True):
        self.modelli = dict(modelli or {"qwen3.5:9b": ["completion", "vision", "tools", "thinking"],
                                        "qwen3.5:4b": ["completion", "vision", "thinking", "tools"]})
        self.contesto, self.capacita_nei_tag = contesto, capacita_nei_tag
        self.richieste, self.mostrati = [], []
        self.risposta, self.pensiero, self.errore = "Risposta locale finta.", "", None
        finto = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def manda(self, obj, stato=200):
                b = json.dumps(obj).encode()
                self.send_response(stato)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)

            def do_GET(self):
                if self.path == "/api/tags":
                    return self.manda({"models": [{"name": n, "model": n, **({"capabilities": c} if finto.capacita_nei_tag else {})}
                                                  for n, c in finto.modelli.items()]})
                if self.path == "/api/version":
                    return self.manda({"version": "0.0.0-finto"})
                self.manda({"error": "non trovato"}, 404)

            def do_POST(self):
                corpo = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
                if self.path == "/api/show":
                    finto.mostrati.append(corpo.get("model"))
                    if corpo.get("model") not in finto.modelli:
                        return self.manda({"error": f"model '{corpo.get('model')}' not found"}, 404)
                    return self.manda({"capabilities": finto.modelli[corpo["model"]],
                                       "model_info": {"qwen3_5.context_length": finto.contesto}})
                if self.path != "/api/chat":
                    return self.manda({"error": "non trovato"}, 404)
                finto.richieste.append(corpo)
                if corpo.get("model") not in finto.modelli:
                    return self.manda({"error": f"model '{corpo.get('model')}' not found"}, 404)
                self.send_response(200)
                self.send_header("Content-Type", "application/x-ndjson")
                self.end_headers()
                righe = []
                if finto.errore:
                    righe.append({"error": finto.errore})
                else:
                    if corpo.get("think") and finto.pensiero:
                        righe += [{"message": {"role": "assistant", "content": "", "thinking": finto.pensiero[i:i + 20]}, "done": False}
                                  for i in range(0, len(finto.pensiero), 20)]
                    righe += [{"message": {"role": "assistant", "content": finto.risposta[i:i + 20]}, "done": False}
                              for i in range(0, len(finto.risposta), 20)]
                    righe.append({"message": {"role": "assistant", "content": ""}, "done": True, "prompt_eval_count": 10, "eval_count": 5})
                for r in righe:
                    self.wfile.write((json.dumps(r) + "\n").encode())
                    self.wfile.flush()

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}"
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def ultima(self):
        return self.richieste[-1] if self.richieste else None

    def ferma(self):
        self.srv.shutdown()
        self.srv.server_close()


# ------------------------------------------------------------------------------------------------ il Gemini finto
CHIAVE_GEMINI = "AIzaFintaChiaveDiProva_0123456789abcd"


def _modello_gemini(nome, label, entrata=1048576, uscita=65536, pensa=True, metodi=("generateContent", "countTokens")):
    return {"name": f"models/{nome}", "displayName": label, "inputTokenLimit": entrata, "outputTokenLimit": uscita,
            "supportedGenerationMethods": list(metodi), "thinking": pensa}


class FintoGemini:
    """Un Gemini FINTO su una porta libera, con l'API nativa: GET /v1beta/models (a pagine) e
    POST /v1beta/models/{m}:streamGenerateContent?alt=sse. Solo CHIAVE_GEMINI è giusta (le altre: 400 API_KEY_INVALID).
    Si ricorda le richieste (percorso, intestazioni, corpo). Scenari: risposta, pensiero (le parti «thought»),
    errore = (stato, corpo) per la generazione, blocco_domanda / blocco_risposta (un motivo dei filtri di sicurezza),
    fine (finishReason), rifiuta_pensiero (400 se arriva thinkingConfig), lento = secondi tra un pezzo e l'altro
    (chiusa diventa vera se il client chiude prima della fine: «Ferma»)."""

    def __init__(self, modelli=None):
        self.modelli = list(modelli or [
            _modello_gemini("gemini-3.8-flash", "Gemini 3.8 Flash"),
            _modello_gemini("gemini-3.5-flash-lite", "Gemini 3.5 Flash-Lite", pensa=True),
            _modello_gemini("gemini-2.5-flash", "Gemini 2.5 Flash", entrata=20000, uscita=8192),
            _modello_gemini("gemini-4-neon", "Gemini 4 Neon"),
            _modello_gemini("gemini-3.8-flash-preview-tts", "Gemini 3.8 Flash TTS"),
            _modello_gemini("gemini-embedding-001", "Gemini Embedding", metodi=("embedContent",)),
            _modello_gemini("gemma-4-27b-it", "Gemma 4 27B")])
        self.richieste, self.elenchi = [], 0
        self.chiusa = threading.Event()
        self.ripristina()
        finto = self

        class H(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *a):
                pass

            def manda(self, obj, stato=200):
                b = json.dumps(obj).encode()
                self.send_response(stato)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)

            def chiave_ok(self):
                if self.headers.get("x-goog-api-key") == CHIAVE_GEMINI:
                    return True
                self.manda({"error": {"code": 400, "message": "API key not valid. Please pass a valid API key.",
                                      "status": "INVALID_ARGUMENT",
                                      "details": [{"@type": "type.googleapis.com/google.rpc.ErrorInfo",
                                                   "reason": "API_KEY_INVALID", "domain": "googleapis.com"}]}}, 400)
                return False

            def do_GET(self):
                u = urllib.parse.urlsplit(self.path)
                finto.richieste.append({"metodo": "GET", "percorso": self.path, "intestazioni": dict(self.headers), "corpo": None})
                if u.path != "/v1beta/models":
                    return self.manda({"error": {"code": 404, "message": "Not found", "status": "NOT_FOUND"}}, 404)
                if not self.chiave_ok():
                    return
                finto.elenchi += 1
                q = urllib.parse.parse_qs(u.query)
                inizio = int((q.get("pageToken") or ["0"])[0])
                pagina = finto.modelli[inizio:inizio + 4]          # a pagine di 4, per provare nextPageToken
                fuori = {"models": pagina}
                if inizio + 4 < len(finto.modelli):
                    fuori["nextPageToken"] = str(inizio + 4)
                self.manda(fuori)

            def do_POST(self):
                corpo = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
                finto.richieste.append({"metodo": "POST", "percorso": self.path, "intestazioni": dict(self.headers), "corpo": corpo})
                m = re.fullmatch(r"/v1beta/models/([^/:?]+):streamGenerateContent\?alt=sse", self.path)
                if not m:
                    return self.manda({"error": {"code": 404, "message": "Not found", "status": "NOT_FOUND"}}, 404)
                if not self.chiave_ok():
                    return
                if not any(x["name"] == "models/" + m.group(1) for x in finto.modelli):
                    return self.manda({"error": {"code": 404, "message": f"models/{m.group(1)} is not found", "status": "NOT_FOUND"}}, 404)
                if finto.errore:
                    return self.manda(finto.errore[1], finto.errore[0])
                if finto.rifiuta_pensiero and "thinkingConfig" in (corpo.get("generationConfig") or {}):
                    return self.manda({"error": {"code": 400, "message": "Thinking level is not supported for this model.",
                                                 "status": "INVALID_ARGUMENT"}}, 400)
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Connection", "close")
                self.end_headers()
                self.close_connection = True
                eventi = []
                if finto.blocco_domanda:
                    eventi.append({"promptFeedback": {"blockReason": finto.blocco_domanda}})
                else:
                    pensa = (corpo.get("generationConfig") or {}).get("thinkingConfig", {}).get("includeThoughts")
                    if pensa and finto.pensiero:
                        eventi += [{"candidates": [{"content": {"role": "model", "parts": [{"text": finto.pensiero[i:i + 20], "thought": True}]}}]}
                                   for i in range(0, len(finto.pensiero), 20)]
                    eventi += [{"candidates": [{"content": {"role": "model", "parts": [{"text": finto.risposta[i:i + 20]}]}}]}
                               for i in range(0, len(finto.risposta), 20)]
                    ultimo = {"candidates": [{"content": {"role": "model", "parts": []},
                                              "finishReason": finto.blocco_risposta or finto.fine}],
                              "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15}}
                    eventi.append(ultimo)
                try:
                    for ev in eventi:
                        self.wfile.write(("data: " + json.dumps(ev) + "\r\n\r\n").encode())
                        self.wfile.flush()
                        if finto.lento:
                            time.sleep(finto.lento)
                except (BrokenPipeError, ConnectionResetError):
                    finto.chiusa.set()

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}"
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def ripristina(self):
        self.risposta, self.pensiero, self.errore, self.fine = "Risposta di Gemini finta.", "", None, "STOP"
        self.blocco_domanda = self.blocco_risposta = None
        self.rifiuta_pensiero, self.lento = False, 0
        self.chiusa.clear()
        self.richieste.clear()

    def generazioni(self):
        return [r for r in self.richieste if r["metodo"] == "POST"]

    def ultima(self):
        g = self.generazioni()
        return g[-1] if g else None

    def ferma(self):
        self.srv.shutdown()
        self.srv.server_close()


# Una risposta con tutto quello che l'app trasforma (formule nei quattro modi, i blocchi del tutor, codice, azioni
# dell'agenda): per provare che la risposta di un fornitore diverso da Claude arriva e si disegna uguale
RISPOSTA_CON_TUTTO = (
    "Ecco tutto: la legge di Ohm $V = RI$, poi\n$$\\int_0^1 x\\,dx = \\frac{1}{2}$$\n"
    "e anche \\(e^{i\\pi}+1=0\\) e \\[\\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}\\].\n\n"
    '```circuito\n{"titolo": "Partitore", "componenti": [{"id": "V1", "tipo": "V", "valore": "12 V", "nodi": ["in", "0"]},'
    ' {"id": "R1", "tipo": "R", "valore": "10k", "nodi": ["in", "out"]}, {"id": "R2", "tipo": "R", "valore": "4,7k", "nodi": ["out", "0"]}]}\n```\n'
    '```molecola\n{"nome": "Acqua", "formula": "H2O", "tipo": "molecola", "atomi": [{"id": "O", "el": "O", "doppietti": 2},'
    ' {"id": "H1", "el": "H"}, {"id": "H2", "el": "H"}], "legami": [["O", "H1"], ["O", "H2"]]}\n```\n'
    '```grafico\n{"tipo": "2d", "funzioni": [{"f": "x^2 - 1"}]}\n```\n'
    '```svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><rect x="10" y="10" width="80" height="40" fill="none" stroke="black"/></svg>\n```\n'
    '```fisica\n{"scena": "piano_inclinato", "parametri": {"theta": "30°", "mu_s": 0.4, "mu_d": 0.25}}\n```\n'
    '```python\nprint("ciao")\n```\n'
    'Ti propongo di ripassare.\n```azioni\n[{"type": "task", "title": "Ripassa la legge di Ohm", "due": "2026-12-20", "priority": "alta"}]\n```')


def errore_gemini(stato, status, messaggio, dettagli=()):
    """Il corpo di un errore di Google, per FintoGemini.errore."""
    return (stato, {"error": {"code": stato, "message": messaggio, "status": status, "details": list(dettagli)}})


# ------------------------------------------------------------------------------------------------ PDF finti
def pdf_di_prova(pagine, segnalibri=None):
    """Un PDF piccolo e valido, una pagina per elemento: una stringa = una pagina con quel testo (Helvetica), None = una
    pagina con solo un rettangolo disegnato (come una scansione: nessun testo da estrarre). segnalibri = [(titolo, pagina da 1)]:
    l'indice del PDF (livello unico)."""
    oggetti = ["<< /Type /Catalog /Pages 2 0 R >>", None, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    figli = []
    for t in pagine:
        if t is None:
            flusso = "0.5 g 50 50 400 600 re f"
        else:
            righe = [r.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") for r in t.split("\n")]
            flusso = "BT /F1 12 Tf 50 750 Td 14 TL " + " ".join(f"({r}) '" for r in righe) + " ET"
        dati = flusso.encode("latin-1")
        oggetti.append(f"<< /Length {len(dati)} >>\nstream\n{flusso}\nendstream")
        n_flusso = len(oggetti)
        oggetti.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> "
                       f"/Contents {n_flusso} 0 R >>")
        figli.append(f"{len(oggetti)} 0 R")
    oggetti[1] = f"<< /Type /Pages /Kids [{' '.join(figli)}] /Count {len(figli)} >>"
    if segnalibri:
        radice = len(oggetti) + 1
        voci = [radice + 1 + i for i in range(len(segnalibri))]
        oggetti[0] = f"<< /Type /Catalog /Pages 2 0 R /Outlines {radice} 0 R >>"
        oggetti.append(f"<< /Type /Outlines /First {voci[0]} 0 R /Last {voci[-1]} 0 R /Count {len(voci)} >>")
        for i, (titolo, pag) in enumerate(segnalibri):
            t = titolo.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
            ref = figli[min(max(pag, 1), len(figli)) - 1]
            oggetti.append(f"<< /Title ({t}) /Parent {radice} 0 R /Dest [{ref} /Fit]"
                           + (f" /Prev {voci[i - 1]} 0 R" if i else "") + (f" /Next {voci[i + 1]} 0 R" if i + 1 < len(voci) else "") + " >>")
    out, pos = b"%PDF-1.4\n", []
    for i, o in enumerate(oggetti, 1):
        pos.append(len(out))
        out += f"{i} 0 obj\n{o}\nendobj\n".encode("latin-1")
    xref = len(out)
    out += f"xref\n0 {len(oggetti) + 1}\n0000000000 65535 f \n".encode()
    out += "".join(f"{p:010d} 00000 n \n" for p in pos).encode()
    out += f"trailer\n<< /Size {len(oggetti) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return out
