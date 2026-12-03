"""Aiuti comuni delle prove della Life Suite.

Regole che valgono per TUTTE le prove:
- i dati veri (life-suite/data/) non si toccano mai: ogni prova lavora in una cartella temporanea nuova, che viene
  cancellata alla fine. LS_DATA_DIR viene impostata qui PRIMA che qualunque prova importi db.py;
- il server vero (porta 8790) non si usa: le prove avviano una copia sulla porta 8799 con dati vuoti;
- nessuna chiamata vera all'AI: nel PATH della copia di prova c'è un «claude» finto (vedi FINTO_CLAUDE) e la chiave
  dell'API Anthropic viene tolta dall'ambiente.
"""
import atexit, http.client, json, os, shutil, socket, sqlite3, subprocess, sys, tempfile, time

QUI = os.path.dirname(os.path.abspath(__file__))
RADICE = os.path.dirname(QUI)                                  # la cartella life-suite
DATI_VERI = os.path.realpath(os.path.join(RADICE, "data"))
PORTA = int(os.environ.get("LS_PROVE_PORTA", "8799"))
LAVORO = os.path.realpath(tempfile.mkdtemp(prefix="ls-prove-"))
atexit.register(shutil.rmtree, LAVORO, True)

# prima di tutto: i moduli della Life Suite leggono LS_DATA_DIR quando vengono importati
os.environ["LS_DATA_DIR"] = os.path.join(LAVORO, "dati-iniziali")
for _k in [k for k in os.environ if k == "ANTHROPIC_API_KEY" or k.startswith("CLAUDE")]:
    os.environ.pop(_k, None)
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
# «claude» FINTO per le prove della Life Suite: non chiama nessuna AI e non usa la rete.
# Scrive in LS_FINTO_LOG gli argomenti e il prompt ricevuti, poi risponde nel formato stream-json di Claude Code
# con il testo del file LS_FINTO_RISPOSTA (o una frase fissa). «!!ERRORE …» = risposta di errore, «!!PARZIALE…» = un
# pezzo di risposta e poi un errore,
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
    # lo shebang non sopporta gli spazi («claude workspace»): si usa il percorso vero dell'interprete
    py = os.path.realpath(sys.executable)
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
    """Una copia della Life Suite avviata con PORT=8799, LS_DATA_DIR in una cartella temporanea e il claude finto.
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
        env = {"PATH": self.bin + ":/usr/bin:/bin:/usr/sbin:/sbin", "HOME": os.environ.get("HOME", "/tmp"),
               "LANG": "it_IT.UTF-8", "TMPDIR": os.environ.get("TMPDIR", "/tmp"), "PORT": str(PORTA),
               "LS_DATA_DIR": self.dati, "LS_FINTO_LOG": self.log_ai, "LS_FINTO_RISPOSTA": self.file_risposta,
               "PYTHONDONTWRITEBYTECODE": "1"}
        if host:
            env["HOST"] = host
        # di base la borsa non esce su internet: un indirizzo che non risponde (le prove della borsa passano il loro finto)
        env["LS_BORSA_YAHOO"] = env["LS_BORSA_TWELVE"] = "http://127.0.0.1:9"
        env.update(ambiente or {})
        self.log = open(os.path.join(self.cartella, "server.log"), "wb")
        self.proc = subprocess.Popen([sys.executable, "server.py"], cwd=RADICE, env=env, stdout=self.log,
                                     stderr=subprocess.STDOUT)
        fine = time.time() + 20
        while time.time() < fine:
            if self.proc.poll() is not None:
                raise RuntimeError("La copia di prova non è partita:\n" + self.registro())
            try:
                if self.chiedi("GET", "/api/auth/status", timeout=2).stato == 200:
                    return
            except OSError:
                time.sleep(0.15)
        self.ferma()
        raise RuntimeError("La copia di prova non risponde")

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
