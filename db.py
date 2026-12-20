"""Database locale SQLite della Life SuiteU.

Niente si perde: le eliminazioni passano dal cestino (tabella `trash`, file in `data/trash-files`)
e ogni giorno viene salvata una copia completa del database in `data/backups`.
"""
import contextlib, datetime, hashlib, json, math, os, re, shutil, sqlite3, tempfile, threading, time, urllib.request, uuid, zipfile

BASE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("LS_DATA_DIR") or os.path.join(BASE, "data")
DB_PATH = os.path.join(DATA_DIR, "life-suite.db")
UPLOADS = os.path.join(DATA_DIR, "uploads")
BACKUPS = os.path.join(DATA_DIR, "backups")
TRASH_FILES = os.path.join(DATA_DIR, "trash-files")
# la galleria degli sfondi: <id>.<estensione> e la miniatura <id>.thumb.jpg (fatta dal browser)
BACKGROUNDS = os.path.join(DATA_DIR, "backgrounds")
# il secondo cervello (memoria.py): le immagini delle schede, in una cartella per esame (data/memoria/<esame>/)
MEMORIA = os.path.join(DATA_DIR, "memoria")
KEEP_AUTO_BACKUPS = 30     # un backup automatico al giorno, ultimi 30 giorni
KEEP_OTHER_BACKUPS = 30    # backup manuali e di sicurezza (prima di import/ripristino)

# Colonne per tabella. Quelle in JSON_COLS sono salvate come JSON.
TABLES = {
    "events":    ["title", "date", "start", "end", "all_day", "category", "priority", "location", "notes", "links",
                  "done", "course_id", "group_id"],
    "tasks":     ["title", "notes", "due", "priority", "done", "done_at", "goal_id", "course_id"],
    "goals":     ["title", "description", "deadline", "category", "progress", "status"],
    "courses":   ["name", "code", "professor", "cfu", "color", "semester", "exam_date", "notes", "passed", "grade",
                  "features"],
    "topics":    ["course_id", "title", "notes", "status", "position"],
    "materials": ["course_id", "topic_id", "title", "filename", "stored", "mime", "size", "folder_id", "origin",
                  "source_key", "sha256", "conversation_id"],
    "folders":   ["course_id", "parent_id", "name"],
    "links":     ["course_id", "topic_id", "title", "url"],
    "maps":      ["course_id", "topic_id", "title", "data"],
    # sfondi salvati (non è una raccolta del CRUD generico: ha le sue rotte in server.py)
    "backgrounds": ["filename", "stored", "mime", "size", "width", "height"],
    # il secondo cervello (memoria.py, rotte /api/memoria, non il CRUD generico). Una scheda appartiene sempre a un esame;
    # kind = "concetto" (titolo, poi essenza e contenuto) o "domanda" (fronte e retro). Lo stato del ripasso (FSRS) sta
    # sulla scheda: srs_state nuova|imparo|ripasso|reimparo, due = giorno del prossimo ripasso, ivl = intervallo in giorni,
    # last_review = giorno dell'ultimo ripasso
    "cards":     ["course_id", "topic_id", "kind", "title", "essence", "content", "front", "back", "image", "tags",
                  "source", "source_ref", "srs_state", "due", "stability", "difficulty", "ivl", "reps", "lapses",
                  "last_review", "suspended"],
    # il diario dei ripassi: prev = lo stato della scheda prima della valutazione (per «Annulla»), is_new = era nuova
    "card_reviews": ["card_id", "course_id", "rated_at", "day", "rating", "mode", "is_new", "ivl", "prev"],
    # i collegamenti tra schede (fase 2): src_id → dst_id; how = "testo" (scritto [[Titolo]], ricalcolato a ogni
    # salvataggio) o "manuale" (pulsante «Collega»). Anche tra esami diversi
    "card_links": ["src_id", "dst_id", "how"],
    # i palazzi della memoria (fase 3, palazzi.py): un palazzo (di un esame, o generale con course_id vuoto) ha stanze in
    # ordine; ogni stanza ha uno sfondo bg = "stanza:<chiave>" (illustrata, static/img/stanze) o "foto:<percorso in
    # data/memoria>"; ogni postazione sta in x, y (da 0 a 1 sull'immagine), mostra una scheda e un'immagine vivida
    # (vivid_kind: foto | svg | testo; vivid_file in data/memoria, vivid_svg = il disegno del tutor, vivid_text)
    "palaces": ["course_id", "title", "notes", "position"],
    "palace_rooms": ["palace_id", "title", "position", "bg", "width", "height"],
    "palace_loci": ["room_id", "position", "x", "y", "name", "card_id", "vivid_kind", "vivid_file", "vivid_svg", "vivid_text"],
    # le conversazioni con l'AI (rotte /api/ai/conversations, non il CRUD generico): scope = "global" (Assistente AI) o
    # "course:<id>" (il tutor di un esame); pinned = fissata in cima alla cronologia. I messaggi stanno in chats
    # (conversation_id)
    "conversations": ["scope", "title", "pinned"],
    # gli allegati della chat (immagini e PDF incollati, trascinati o scelti): il file è in data/allegati/<stored>; finché
    # il messaggio non è partito conversation_id è vuoto. Il messaggio li elenca in chats.attachments
    "chat_files": ["conversation_id", "scope", "filename", "stored", "mime", "size", "sha256"],
}
JSON_COLS = {"links", "data", "features", "tags", "prev"}
LIST_COLS = {"links", "tags"}   # le colonne JSON che, vuote o rovinate, valgono [] (le altre {})
INT_COLS = {"all_day", "done", "progress", "cfu", "position", "size", "passed", "width", "height",
            "ivl", "reps", "lapses", "suspended", "rating", "is_new", "pinned"}
FLOAT_COLS = {"stability", "difficulty", "x", "y"}
BOOL_COLS = {"all_day", "done", "passed", "pinned"}
# le tabelle del secondo cervello hanno le loro rotte (server.py → memoria_api)
MEMORIA_TABLES = {"cards", "card_reviews", "card_links", "palaces", "palace_rooms", "palace_loci"}
# le conversazioni con l'AI hanno le loro rotte (server.py → ai_api)
AI_TABLES = {"conversations", "chat_files"}

# Colonne aggiunte dopo la prima versione: vengono create se mancano, senza toccare i dati esistenti.
MIGRATIONS = {
    # group_id = chi ha creato insieme più eventi (piano di studio dell'AI, «Aggiungi tutto», un'importazione)
    "events": [("done", "INTEGER DEFAULT 0"), ("course_id", "TEXT"), ("group_id", "TEXT")],
    # features = funzioni facoltative dell'esame (vedi FEATURES): gli esami di prima la leggono vuota, cioè tutto spento
    "courses": [("passed", "INTEGER DEFAULT 0"), ("grade", "TEXT"), ("features", "TEXT")],
    # origin = "tutor" per i file creati dal tutor (dispense PDF, grafici salvati); source_key collega una
    # dispensa al messaggio della chat da cui è nata, così il PDF non viene rifatto ogni volta
    # sha256 = l'impronta del contenuto del file (per riconoscere i doppioni al caricamento): la calcola il server quando
    # il file arriva; per i materiali di prima la calcola in sottofondo (fill_hashes), vuota finché non c'è
    # conversation_id = la conversazione del tutor da cui è nato un file «Creato dal tutor» (dispensa, grafico salvato)
    "materials": [("folder_id", "TEXT"), ("origin", "TEXT"), ("source_key", "TEXT"), ("sha256", "TEXT"),
                  ("conversation_id", "TEXT")],
    # la conversazione a cui appartiene il messaggio (prima ce n'era una sola per scope: vedi migra_conversazioni)
    # model = con quale modello e sforzo è stata scritta la risposta («Sonnet · medio»), mostrato sotto la risposta
    "chats": [("conversation_id", "TEXT"), ("model", "TEXT"),
              # attachments = gli allegati del messaggio dell'utente: JSON [{id, name, mime, size}] (vedi chat_files)
              ("attachments", "TEXT"),
              # thinking = il ragionamento di un modello locale per questa risposta (riquadro «Ragionamento», chiuso di base)
              ("thinking", "TEXT")],
}

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, title TEXT NOT NULL, date TEXT NOT NULL, start TEXT, end TEXT,
  all_day INTEGER DEFAULT 0, category TEXT, priority TEXT DEFAULT 'media', location TEXT, notes TEXT, links TEXT DEFAULT '[]',
  created_at TEXT, updated_at TEXT);
CREATE INDEX IF NOT EXISTS ix_events_date ON events(date);
CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, notes TEXT, due TEXT, priority TEXT DEFAULT 'media',
  done INTEGER DEFAULT 0, done_at TEXT, goal_id TEXT, course_id TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS goals (id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT, deadline TEXT, category TEXT,
  progress INTEGER DEFAULT 0, status TEXT DEFAULT 'attivo', created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS courses (id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT, professor TEXT, cfu INTEGER,
  color TEXT, semester TEXT, exam_date TEXT, notes TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS topics (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, title TEXT NOT NULL, notes TEXT,
  status TEXT DEFAULT 'da_studiare', position INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS materials (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, topic_id TEXT, title TEXT, filename TEXT,
  stored TEXT, mime TEXT, size INTEGER, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS folders (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, parent_id TEXT, name TEXT NOT NULL,
  created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS links (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, topic_id TEXT, title TEXT, url TEXT NOT NULL,
  created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS maps (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, topic_id TEXT, title TEXT, data TEXT,
  created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS chats (id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, role TEXT NOT NULL,
  content TEXT NOT NULL, created_at TEXT);
CREATE INDEX IF NOT EXISTS ix_chats_scope ON chats(scope);
CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, scope TEXT NOT NULL, title TEXT, pinned INTEGER DEFAULT 0,
  created_at TEXT, updated_at TEXT);
CREATE INDEX IF NOT EXISTS ix_conversations_scope ON conversations(scope);
CREATE TABLE IF NOT EXISTS chat_files (id TEXT PRIMARY KEY, conversation_id TEXT, scope TEXT NOT NULL, filename TEXT,
  stored TEXT NOT NULL, mime TEXT, size INTEGER, sha256 TEXT, created_at TEXT, updated_at TEXT);
CREATE INDEX IF NOT EXISTS ix_chat_files_conv ON chat_files(conversation_id);
CREATE TABLE IF NOT EXISTS daylog (date TEXT PRIMARY KEY, mood INTEGER, energy INTEGER, focus TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, created_at REAL, last_seen REAL);
CREATE TABLE IF NOT EXISTS backgrounds (id TEXT PRIMARY KEY, filename TEXT, stored TEXT, mime TEXT, size INTEGER,
  width INTEGER, height INTEGER, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS trash (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, item_id TEXT, label TEXT,
  payload TEXT NOT NULL, deleted_at TEXT);
CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, topic_id TEXT, kind TEXT DEFAULT 'concetto',
  title TEXT NOT NULL, essence TEXT, content TEXT, front TEXT, back TEXT, image TEXT, tags TEXT DEFAULT '[]', source TEXT,
  source_ref TEXT, srs_state TEXT DEFAULT 'nuova', due TEXT, stability REAL, difficulty REAL, ivl INTEGER DEFAULT 0,
  reps INTEGER DEFAULT 0, lapses INTEGER DEFAULT 0, last_review TEXT, suspended INTEGER DEFAULT 0,
  created_at TEXT, updated_at TEXT);
CREATE INDEX IF NOT EXISTS ix_cards_course ON cards(course_id);
CREATE INDEX IF NOT EXISTS ix_cards_due ON cards(due);
CREATE INDEX IF NOT EXISTS ix_cards_title ON cards(title);
CREATE TABLE IF NOT EXISTS card_reviews (id TEXT PRIMARY KEY, card_id TEXT NOT NULL, course_id TEXT, rated_at TEXT,
  day TEXT, rating INTEGER, mode TEXT, is_new INTEGER DEFAULT 0, ivl INTEGER, prev TEXT, created_at TEXT, updated_at TEXT);
CREATE INDEX IF NOT EXISTS ix_reviews_day ON card_reviews(day);
CREATE INDEX IF NOT EXISTS ix_reviews_card ON card_reviews(card_id);
CREATE TABLE IF NOT EXISTS card_links (id TEXT PRIMARY KEY, src_id TEXT NOT NULL, dst_id TEXT NOT NULL, how TEXT DEFAULT 'testo',
  created_at TEXT, updated_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS ux_card_links ON card_links(src_id, dst_id, how);
CREATE INDEX IF NOT EXISTS ix_card_links_dst ON card_links(dst_id);
CREATE TABLE IF NOT EXISTS palaces (id TEXT PRIMARY KEY, course_id TEXT, title TEXT NOT NULL, notes TEXT, position INTEGER DEFAULT 0,
  created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS palace_rooms (id TEXT PRIMARY KEY, palace_id TEXT NOT NULL, title TEXT, position INTEGER DEFAULT 0,
  bg TEXT, width INTEGER, height INTEGER, created_at TEXT, updated_at TEXT);
CREATE INDEX IF NOT EXISTS ix_rooms_palace ON palace_rooms(palace_id);
CREATE TABLE IF NOT EXISTS palace_loci (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, position INTEGER DEFAULT 0, x REAL, y REAL,
  name TEXT, card_id TEXT, vivid_kind TEXT, vivid_file TEXT, vivid_svg TEXT, vivid_text TEXT, created_at TEXT, updated_at TEXT);
CREATE INDEX IF NOT EXISTS ix_loci_room ON palace_loci(room_id);
CREATE INDEX IF NOT EXISTS ix_loci_card ON palace_loci(card_id);
-- borsa (borsa.py): gli ultimi dati scaricati per i widget Titoli e Grafico titolo, per mostrarli anche senza internet.
-- È solo una cache: non entra nell'esportazione e si può svuotare senza perdere niente
CREATE TABLE IF NOT EXISTS borsa_cache (chiave TEXT PRIMARY KEY, aggiornato REAL, dati TEXT);
-- utilizzo (widget «Utilizzo» della Suite): i minuti al giorno con la Life SuiteU aperta e usata. ultimo = l'ultimo minuto
-- contato (minuti dal 1970, ora del server): ogni minuto dell'orologio vale una volta sola, anche con più schede o dispositivi
CREATE TABLE IF NOT EXISTS uso_giorni (giorno TEXT PRIMARY KEY, minuti INTEGER NOT NULL DEFAULT 0, ultimo INTEGER);
-- indici dei materiali (indici.py): dati RICAVATI dai file (pagine, sezioni, argomenti, ore stimate), per l'Assistente. Non
-- entrano nell'esportazione né nei backup scaricati e si rifanno dai file: stato «attesa» = da fare (è la coda del lavoro in
-- sottofondo), poi pronto | senza_testo | protetto | troppo_grande | errore. stored e sha dicono a quale versione del file
-- si riferiscono: se il materiale cambia, l'indice non vale più
CREATE TABLE IF NOT EXISTS materiali_indice (material_id TEXT PRIMARY KEY, stato TEXT NOT NULL DEFAULT 'attesa', stored TEXT,
  sha TEXT, pagine INTEGER, sezioni TEXT, argomenti TEXT, riassunto TEXT, ore_stima REAL, metodo TEXT, modello TEXT,
  dettaglio TEXT, aggiornato TEXT);
CREATE INDEX IF NOT EXISTS ix_indice_stato ON materiali_indice(stato);
"""

# Funzioni facoltative di un esame, salvate nella colonna courses.features. Restano solo queste chiavi, con valori
# vero/falso: un esame senza la funzione (o creato prima che esistesse) resta identico a com'era.
#   circuiti: il Laboratorio circuiti del tutor (schemi 2D con i flussi di corrente e scheda in 3D).
#   molecole: il Laboratorio molecole del tutor (strutture di Lewis e a scheletro, modello 3D, scheda informazioni).
#     tavola = la tavola periodica interattiva al posto della struttura 2D e del modello 3D (spenta di base)
#   codice: il Laboratorio codice del tutor (editor e console). python = Python nel browser; cpp = C e C++ compilati sul
#     computer dove gira il server; octave = Octave (MATLAB); avvertenze = «Ho letto le avvertenze» spuntato (senza, C,
#     C++ e Octave non partono)
#   fisica: il Laboratorio fisica del tutor (scene di Fisica 1 e Fisica 2 animate in 2D e 3D, diagramma delle forze,
#     grafici). meccanica / elettromagnetismo = quali scene il tutor conosce (Fisica 1, Fisica 2; almeno una)
#   In tutti: abilitato = attivato in Modifica esame: da lì in poi il suo interruttore resta nel pannello del tutor;
#     on = acceso adesso: si accende e si spegne da quell'interruttore, senza tornare nelle impostazioni dell'esame
FEATURES = {"circuiti": {"abilitato": False, "on": False, "schemi2d": True, "flussi": True, "vista3d": True},
            "molecole": {"abilitato": False, "on": False, "struttura2d": True, "modello3d": True, "scheda": True, "tavola": False},
            "codice": {"abilitato": False, "on": False, "python": True, "cpp": True, "octave": False, "avvertenze": False},
            "fisica": {"abilitato": False, "on": False, "scena2d": True, "scena3d": True, "forze": True, "grafici": True,
                       "meccanica": True, "elettromagnetismo": True}}
# le viste di ogni laboratorio (per il codice: i linguaggi): almeno una resta accesa, altrimenti si accende la prima
VISTE = {"circuiti": ("schemi2d", "vista3d"), "molecole": ("struttura2d", "modello3d"), "codice": ("python", "cpp", "octave"),
         "fisica": ("scena2d", "scena3d")}
# altri gruppi di spunte con almeno una accesa: le parti del corso del Laboratorio fisica
ALMENO_UNA = {"fisica": ("meccanica", "elettromagnetismo")}


def clean_features(v):
    if isinstance(v, str):
        try:
            v = json.loads(v)
        except ValueError:
            v = {}
    out = {}
    for name, defaults in FEATURES.items():
        f = v.get(name) if isinstance(v, dict) else None
        if isinstance(f, dict):
            out[name] = {k: f[k] if isinstance(f.get(k), bool) else d for k, d in defaults.items()}
    for name, c in out.items():
        if not isinstance(v[name].get("abilitato"), bool):
            c["abilitato"] = c["on"]  # salvato prima che l'interruttore restasse nel tutor: acceso vuol dire attivato
        c["on"] = c["on"] and c["abilitato"]  # disattivato nelle impostazioni dell'esame: spento anche nel tutor
        for gruppo in (VISTE[name], ALMENO_UNA.get(name)):
            if gruppo and not any(c[k] for k in gruppo):
                c[gruppo[0]] = True  # senza nessuna vista (o nessun linguaggio) non ci sarebbe niente da mostrare
    return out


_local = threading.local()
WRITE_LOCK = threading.RLock()


@contextlib.contextmanager
def tx():
    """Una scrittura nel database: tutto o niente. Se qualcosa fallisce (es. un campo obbligatorio mancante) viene
    annullato tutto e il database resta libero: prima la transazione restava aperta e bloccava ogni salvataggio
    successivo fino al riavvio. Le scritture dentro un'altra (es. le righe di un'importazione) fanno parte di quella."""
    with WRITE_LOCK:
        c = conn()
        depth = getattr(_local, "tx", 0)
        _local.tx = depth + 1
        try:
            yield c
            if depth == 0:
                c.commit()
        except BaseException:
            if depth == 0:
                c.rollback()
            raise
        finally:
            _local.tx = depth


def now_iso():
    return time.strftime("%Y-%m-%dT%H:%M:%S")


def new_id():
    return uuid.uuid4().hex[:12]


GROUP_RE = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
MAX_ELIMINA = 500        # eventi eliminabili con una sola richiesta (selezione manuale)


def new_group_id():
    """L'identificativo di un gruppo di eventi creati insieme."""
    return "g" + uuid.uuid4().hex[:11]


_LIBERE = []                       # connessioni non usate da nessun thread, pronte a essere riprese
_LIBERE_LOCK = threading.Lock()
LIBERE_MAX = 256                   # oltre, una connessione in più si chiude davvero (succede solo con centinaia di richieste insieme)


class _Connessione(sqlite3.Connection):
    percorso = None                    # il database a cui è collegata: se DB_PATH cambia (le prove) non si riusa


def _nuova_connessione():
    c = sqlite3.connect(DB_PATH, timeout=15, check_same_thread=False, factory=_Connessione)   # passa da un thread all'altro, ma una alla volta
    c.percorso = DB_PATH
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL")
    c.execute("PRAGMA foreign_keys=ON")
    return c


def conn():
    c = getattr(_local, "conn", None)
    if c is None:
        with _LIBERE_LOCK:
            c = _LIBERE.pop() if _LIBERE else None
        if c is not None and c.percorso != DB_PATH:
            _chiudi(c)
            c = None
        if c is None:
            c = _nuova_connessione()
        _local.conn = c
    return c


def rilascia_connessione():
    """Da chiamare quando un thread ha finito con il database (il server lo fa a fine di ogni connessione del browser).

    Ogni connessione del browser ha un thread suo e ogni thread si faceva la sua connessione SQLite (tre file aperti:
    database, -wal, -shm) senza mai chiuderla: dopo qualche giorno i file aperti arrivavano al limite di launchd (256)
    e il server smetteva di rispondere (Too many open files). Chiuderla non basta: SQLite, se una connessione si chiude
    mentre un'altra dello stesso programma ha un blocco, tiene aperto il file fino a quando i blocchi finiscono, e con
    le richieste che si sovrappongono qualche file restava aperto per sempre. Quindi la connessione non si chiude: va
    tra quelle libere, e il prossimo thread la riprende. Ne esistono al massimo quante sono le richieste insieme."""
    c = getattr(_local, "conn", None)
    _local.conn = None
    _local.tx = 0
    if c is None:
        return
    try:
        if c.in_transaction:
            c.rollback()
    except Exception:
        _chiudi(c)
        return
    with _LIBERE_LOCK:
        if len(_LIBERE) < LIBERE_MAX:
            _LIBERE.append(c)
            return
    _chiudi(c)


def _chiudi(c):
    try:
        c.close()
    except Exception:
        pass


def init():
    for d in (DATA_DIR, UPLOADS, BACKUPS, TRASH_FILES, BACKGROUNDS, MEMORIA, allegati_dir()):
        os.makedirs(d, exist_ok=True)
    with WRITE_LOCK:
        conn().executescript(SCHEMA)
        for table, cols in MIGRATIONS.items():
            have = {r["name"] for r in conn().execute(f"PRAGMA table_info({table})")}
            for name, decl in cols:
                if name not in have:
                    conn().execute(f"ALTER TABLE {table} ADD COLUMN {name} {decl}")
        # gli indici sulle colonne aggiunte: solo adesso esistono anche nei database di prima
        conn().execute("CREATE INDEX IF NOT EXISTS ix_chats_conv ON chats(conversation_id)")
        conn().commit()
    migrate_background()
    try:
        migra_modelli()
    except Exception as e:
        print(f"    Modelli per attività non migrati: {e}", flush=True)
    try:
        migra_conversazioni()
    except Exception as e:   # un dato inatteso non deve fermare l'avvio: i messaggi restano dove sono, si riprova al prossimo
        print(f"    Cronologia delle chat non sistemata: {e}", flush=True)
    try:
        migra_borsa()
    except Exception as e:
        print(f"    Fonte della borsa non sistemata: {e}", flush=True)


# ---------- galleria degli sfondi ----------
# I formati che i browser mostrano, riconosciuti dai primi byte del file (non dal nome)
IMAGE_KINDS = (("jpg", "image/jpeg", lambda b: b[:3] == b"\xff\xd8\xff"),
               ("png", "image/png", lambda b: b[:8] == b"\x89PNG\r\n\x1a\n"),
               ("gif", "image/gif", lambda b: b[:6] in (b"GIF87a", b"GIF89a")),
               ("webp", "image/webp", lambda b: b[:4] == b"RIFF" and b[8:12] == b"WEBP"),
               ("avif", "image/avif", lambda b: b[4:8] == b"ftyp" and b[8:12] in (b"avif", b"avis")))
MAX_BACKGROUND = 15 * 1024 * 1024


def image_kind(head):
    """(estensione, tipo) di un'immagine dai suoi primi byte, oppure None."""
    return next(((ext, mime) for ext, mime, ok in IMAGE_KINDS if ok(head)), None)


# gli id delle righe: quelli dell'app (new_id) e, per i dati importati, lettere, cifre, «-» e «_». Niente «/» o «..»:
# l'id di un esame diventa il nome della sua cartella in data/uploads
ID_RE = re.compile(r"[A-Za-z0-9_-]{1,64}")


_WIN = os.name == "nt"


def inside(base, rel):
    """Il percorso di un file dentro una cartella dei dati. Solo percorsi relativi che restano dentro la cartella
    (niente «..», niente percorsi assoluti, niente collegamenti che portano fuori): altrimenti ValueError.
    Windows: maiuscole e minuscole non contano, i «:» (flussi alternativi «file:flusso», lettere di unità) e i nomi fatti
    solo di punti e spazi («...») non sono ammessi, perché Windows li legge in modo diverso da come sono scritti."""
    rel = str(rel or "")
    if _WIN and (":" in rel or any(p and not p.strip(" .") for p in re.split(r"[\\/]", rel))):
        raise ValueError("Percorso non valido")
    root = os.path.realpath(base)
    full = os.path.realpath(os.path.join(root, rel))
    if not rel or os.path.isabs(rel) or not os.path.normcase(full).startswith(os.path.normcase(root + os.sep)):
        raise ValueError("Percorso non valido")
    return full


def _sposta(src, dst):
    """shutil.move. Su Windows un file può essere occupato per un attimo (un lettore, l'antivirus): si riprova."""
    for tentativo in range(6 if _WIN else 1):
        try:
            return shutil.move(src, dst)
        except PermissionError:
            if tentativo == 5 or not _WIN:
                raise
            time.sleep(0.3)


def upload_path(stored):
    """Il file di un materiale (colonna stored, «<esame>/<file>»): sempre dentro data/uploads."""
    return inside(UPLOADS, stored)


def trash_path(stored):
    """Il file di un materiale nel cestino: sempre dentro data/trash-files."""
    return inside(TRASH_FILES, stored)


def _move_file(src_base, dst_base, stored):
    """Sposta il file di un materiale tra uploads e cestino. Vero se c'era (percorsi fuori dai dati: ignorati)."""
    try:
        src, dst = inside(src_base, stored), inside(dst_base, stored)
    except ValueError:
        return False
    if not os.path.isfile(src):
        return False
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    _sposta(src, dst)
    return True


def bg_path(name):
    return os.path.join(BACKGROUNDS, os.path.basename(name or ""))


def list_backgrounds():
    """Gli sfondi salvati di cui c'è davvero il file, con has_thumb (la miniatura la fa il browser)."""
    out = []
    for b in list_rows("backgrounds"):
        if b.get("stored") and os.path.isfile(bg_path(b["stored"])):
            b["has_thumb"] = os.path.isfile(bg_path(f"{b['id']}.thumb.jpg"))
            out.append(b)
    return out


def add_background(path_tmp, filename, kind, size):
    """Mette nella galleria un file già scritto in path_tmp (che viene spostato, non copiato)."""
    rid = new_id()
    stored = f"{rid}.{kind[0]}"
    _sposta(path_tmp, bg_path(stored))
    return insert("backgrounds", {"filename": filename, "stored": stored, "mime": kind[1], "size": size}, rid=rid)


def migrate_background():
    """Una volta sola: lo sfondo di prima (data/uploads/_background, unico file) passa nella galleria e resta attivo.
    Il file viene spostato, non copiato né cancellato."""
    old = os.path.join(UPLOADS, "_background")
    if not os.path.isfile(old):
        return None
    with open(old, "rb") as f:
        kind = image_kind(f.read(32)) or ("jpg", "image/jpeg")
    size = os.path.getsize(old)
    row = add_background(old, "Sfondo di prima", kind, size)
    theme = get_settings()["theme"]
    theme["bg_image"] = row["id"]
    set_setting("theme", theme)
    return row


def row_to_dict(table, row):
    d = dict(row)
    for k in list(d):
        if k in JSON_COLS and isinstance(d[k], str):
            try:
                d[k] = json.loads(d[k])
            except Exception:
                d[k] = [] if k in LIST_COLS else {}
        if k in BOOL_COLS:
            d[k] = bool(d[k])
    if "features" in d:
        d["features"] = clean_features(d["features"])
    return d


MAX_TEXT = 2_000_000   # caratteri di un campo di testo (note, appunti, contenuto di una scheda)
MAX_INT = 2 ** 53      # gli interi oltre non arrivano esatti al browser (e oltre 2^63 SQLite non li tiene)


def _no_costante(x):
    raise ValueError(f"valore non ammesso nei dati: {x}")


def _float_finito(x):
    v = float(x)
    if not math.isfinite(v):
        raise ValueError(f"numero non ammesso nei dati: {x[:20]}")
    return v


def _int_sicuro(x):
    v = int(x)
    if abs(v) > MAX_INT:
        raise ValueError("numero troppo grande nei dati")
    return v


def json_rigoroso(raw):
    """JSON letto senza NaN, Infinity, 1e999 e interi oltre 2^53: Python li accetta, il browser no, e una volta salvati
    (es. nelle opzioni di un widget) rendevano le risposte del server illeggibili e l'app inutilizzabile."""
    return json.loads(raw, parse_constant=_no_costante, parse_float=_float_finito, parse_int=_int_sicuro)


def _clean(table, data):
    out = {}
    for col in TABLES[table]:
        if col in data:
            v = data[col]
            if col in JSON_COLS:
                if col == "features":
                    v = clean_features(v)
                v = json.dumps(v if v is not None else ([] if col in LIST_COLS else {}), ensure_ascii=False)
            elif col in INT_COLS:
                try:
                    v = int(v) if v not in (None, "") else None
                except (TypeError, ValueError, OverflowError):
                    v = None
                if v is not None and abs(v) > MAX_INT:      # SQLite non li tiene, il browser non li legge esatti
                    v = None
            elif col in FLOAT_COLS:
                try:
                    v = float(v) if v not in (None, "") else None
                except (TypeError, ValueError, OverflowError):
                    v = None
                if v is not None and not math.isfinite(v):   # NaN e infinito: JSON non valido per il browser
                    v = None
            elif v is not None:
                v = str(v)
                if len(v) > MAX_TEXT:     # mai tagliare in silenzio: meglio un errore che dice cosa succede
                    raise ValueError(f"Testo troppo lungo nel campo «{col}» ({len(v):,} caratteri, al massimo {MAX_TEXT:,})".replace(",", "."))
            out[col] = v
    if table == "events" and "group_id" in out and not (isinstance(out["group_id"], str) and GROUP_RE.fullmatch(out["group_id"])):
        out["group_id"] = None      # un identificativo di gruppo è una sigla breve (lettere, cifre, - e _), niente altro
    return out


def list_rows(table, where="", params=(), order="created_at"):
    q = f"SELECT * FROM {table}" + (f" WHERE {where}" if where else "") + f" ORDER BY {order}"
    return [row_to_dict(table, r) for r in conn().execute(q, params)]


def get_row(table, rid):
    r = conn().execute(f"SELECT * FROM {table} WHERE id=?", (rid,)).fetchone()
    return row_to_dict(table, r) if r else None


def insert(table, data, rid=None, keep_ts=False):
    """keep_ts: la riga torna com'era (importazione, ripristino dal cestino), con la sua data di ultima modifica."""
    d = _clean(table, data)
    d["id"] = rid or data.get("id") or new_id()
    ts = now_iso()
    d.setdefault("created_at", data.get("created_at") or ts)
    d["updated_at"] = (keep_ts and isinstance(data.get("updated_at"), str) and data["updated_at"][:19]) or ts
    cols = ",".join(d)
    with tx():
        conn().execute(f"INSERT OR REPLACE INTO {table} ({cols}) VALUES ({','.join('?' * len(d))})", list(d.values()))
        if table == "materials" and not keep_ts:       # un materiale nuovo: l'indice si prepara in sottofondo (indici.py)
            conn().execute("INSERT OR IGNORE INTO materiali_indice (material_id, stato) VALUES (?, 'attesa')", (d["id"],))
    return get_row(table, d["id"])


def update(table, rid, data):
    d = _clean(table, data)
    if table == "tasks" and "done" in data:
        d["done_at"] = now_iso() if data["done"] else None
    if not d:
        return get_row(table, rid)
    d["updated_at"] = now_iso()
    sets = ",".join(f"{k}=?" for k in d)
    with tx():
        conn().execute(f"UPDATE {table} SET {sets} WHERE id=?", list(d.values()) + [rid])
    return get_row(table, rid)


def elimina_eventi(ids, massimo=MAX_ELIMINA):
    """Più eventi nel cestino in una volta sola (tutto o niente). ids = id degli eventi; quelli che non esistono più si
    saltano. Restituisce (eliminati, mancanti): ogni eliminato porta l'id del cestino, per «Annulla»."""
    if not isinstance(ids, list) or not ids or not all(isinstance(i, str) and i for i in ids):
        raise ValueError("Servono gli eventi da eliminare")
    ids = list(dict.fromkeys(ids))
    if len(ids) > massimo:
        raise ValueError(f"Si possono eliminare al massimo {massimo} eventi alla volta (ne hai scelti {len(ids)})")
    eliminati, mancanti = [], []
    with tx():
        for i in ids:
            e = get_row("events", i)
            if not e:
                mancanti.append(i)
                continue
            tid = soft_delete("events", i)
            eliminati.append({"id": i, "title": e["title"], "date": e["date"], "start": e.get("start") or "", "trash_id": tid})
    return eliminati, mancanti


def ripristina_molti(trash_ids):
    """«Annulla» di un'eliminazione multipla: ogni elemento torna per conto suo, quello che non si può rimettere
    (es. non è più nel cestino) si segnala senza fermare gli altri. Restituisce (ripristinati, errori)."""
    if not isinstance(trash_ids, list) or not trash_ids or len(trash_ids) > MAX_ELIMINA or \
            not all(isinstance(i, int) and not isinstance(i, bool) for i in trash_ids):
        raise ValueError("Servono gli elementi del cestino da rimettere")
    n, errori = 0, []
    for t in trash_ids:
        try:
            restore_trash(t)
            n += 1
        except (KeyError, ValueError) as e:
            errori.append(str(e.args[0] if e.args else e))
    return n, errori


def eventi_del_gruppo(gid):
    """Gli eventi creati insieme (stesso group_id), per data e ora."""
    if not isinstance(gid, str) or not GROUP_RE.fullmatch(gid):
        return []
    return sorted(list_rows("events", "group_id=?", (gid,)), key=lambda e: (e["date"], e.get("start") or "", e["id"]))


def delete(table, rid):
    with tx():
        conn().execute(f"DELETE FROM {table} WHERE id=?", (rid,))


# ---------- impostazioni ----------
DEFAULT_SETTINGS = {
    "name": "",
    "city": {"name": "", "label": "", "lat": None, "lon": None},
    "theme": {"preset": "terracotta", "mode": "auto", "blur": 26, "opacity": 55, "motion": True, "grain": True,
              "bg_image": ""},
    "categories": [
        {"name": "Università", "color": "#8b5cf6"},
        {"name": "Studio", "color": "#14b8a6"},
        {"name": "Lavoro", "color": "#3b82f6"},
        {"name": "Personale", "color": "#22c55e"},
        {"name": "Salute", "color": "#f59e0b"},
        {"name": "Svago", "color": "#ec4899"},
        {"name": "Altro", "color": "#94a3b8"},
    ],
    # tasks = «Modello per attività» (vedi AI_ATTIVITA): {attività: {model, effort}}; le attività non scelte usano AI_PREDEFINITI.
    # claude_code_model, api_model ed effort sono i campi di prima: restano, ma contano solo per migrare (migra_modelli)
    "ai": {"provider": "claude_code", "claude_code_model": "opus", "api_model": "claude-opus-5-5", "effort": "medium",
           "tasks": {}, "api_key": "",
           # LS_OLLAMA_URL: solo per le copie di prova (un Ollama finto o spento al posto di quello vero)
           "ollama_url": os.environ.get("LS_OLLAMA_URL") or "http://localhost:11434", "ollama_model": "llama3.1",
           # riserva: il modello di Ollama se Claude non è disponibile ("" = non passare; ai.stream, ai.migra_riserva)
           "riserva": "",
           # «Tieni il modello in memoria» dopo una risposta: "5m" (come Ollama), "30m" o "0" (toglilo subito)
           "ollama_keep_alive": "5m",
           # Google Gemini con la chiave API dell'utente (gemini.py): mai mandata alla pagina (solo has_gemini_key e gli
           # ultimi 4 caratteri), tolta dai backup scaricati. gemini_model "" = il Flash proposto dall'elenco;
           # gemini_pagamento = «La mia chiave è del piano a pagamento» (toglie l'avviso ripetuto sulla privacy)
           "gemini_key": "", "gemini_model": "", "gemini_pagamento": False, "gemini_avviso_visto": False,
           # agenda_giorni: fin dove tutor e assistente vedono l'agenda (agenda_ai.orizzonte, 14-365)
           "agenda_giorni": 90},
    # lan = «Accesso dalla rete»: il server ascolta anche sulla rete di casa (dal riavvio successivo); di base spento
    "security": {"autolock_min": 15, "lan": False},
    # Laboratorio codice, C e C++: secondi di CPU, minuti di attesa dell'input, MB di output, MB di memoria (coderun.limiti)
    "code": {"cpu_s": 10, "input_min": 10, "out_mb": 2, "mem_mb": 512},
    # Windows: C e C++ girano senza isolamento di file e rete (vedi SECURITY.md), quindi partono solo dopo una conferma
    # esplicita, data una volta in Impostazioni → Laboratorio codice. È di questo computer: non entra nei backup scaricati
    # né nei ripristini (SEGRETI_INTERI). Su macOS e Linux non serve.
    "codice_windows": {"ok": False, "quando": None},
    # il ripasso delle schede (memoria.clean_settings): schede nuove al giorno per esame, ritenzione obiettivo, intervallo massimo
    "memoria": {"nuove_al_giorno": 20, "ritenzione": 0.9, "max_intervallo": 365},
    # la Suite a widget (clean_widgets): un elenco per il Mac e uno per il telefono; None = il layout predefinito
    "widgets": {"mac": None, "telefono": None},
    # gli indici dei materiali (indici.py): migliora_ai = riassunti e argomenti scritti dall'AI (spento di base: il testo dei
    # materiali va al fornitore scelto per l'attività «Indici dei materiali»); pausa = «Ferma» (resta anche dopo il riavvio)
    "indici": {"migliora_ai": False, "pausa": False},
    # widget di borsa (borsa.py): la chiave di Twelve Data (mai mandata alla pagina) e Yahoo Finance, interfaccia non
    # ufficiale: spenta di base, accesa solo dall'utente (o da migra_borsa per chi la usava già)
    "borsa": {"twelvedata_key": "", "yahoo": False},
    # Impostazioni → Studio (agenda_ai.pulisci_studio): fasce di studio per giorno (0 = lunedì), periodi liberi,
    # massimo di ore al giorno, pausa tra due impegni. Servono a calcolare gli spazi liberi per i piani di studio
    "studio": {"fasce": {"0": [["09:00", "13:00"], ["15:00", "19:00"]], "1": [["09:00", "13:00"], ["15:00", "19:00"]],
                         "2": [["09:00", "13:00"], ["15:00", "19:00"]], "3": [["09:00", "13:00"], ["15:00", "19:00"]],
                         "4": [["09:00", "13:00"], ["15:00", "19:00"]], "5": [["09:00", "12:00"]], "6": []},
               "liberi": [], "max_ore": 6, "pausa_min": 15},
}


# ---------- la Suite a widget ----------
# Ogni widget: id, tipo, misura (s 1×1, m 2×1, l 2×2, xl 4×2 solo sul Mac) e le sue opzioni. Il server controlla solo
# la forma: un tipo che la pagina non conosce (tolto in una versione futura) resta salvato e la pagina lo salta.
WIDGET_MISURE = ("s", "m", "l", "xl")
WIDGET_MAX = 40


def _clean_widget_list(v):
    if v is None:
        return None
    if not isinstance(v, list):
        raise ValueError("Il layout dei widget deve essere un elenco")
    out, ids = [], set()
    for w in v[:WIDGET_MAX]:
        if not isinstance(w, dict):
            continue
        wid, tipo, mis = w.get("id"), w.get("tipo"), w.get("misura")
        if not (isinstance(wid, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,40}", wid) and wid not in ids):
            continue
        if not (isinstance(tipo, str) and re.fullmatch(r"[a-z0-9_-]{1,40}", tipo)) or mis not in WIDGET_MISURE:
            continue
        opz = w.get("opzioni")
        if not isinstance(opz, dict) or len(json.dumps(opz, ensure_ascii=False)) > 4000:
            opz = {}
        ids.add(wid)
        out.append({"id": wid, "tipo": tipo, "misura": mis, "opzioni": opz})
    return out


def widgets_rev(lista):
    """W5: la «revisione» del layout di un dispositivo (impronta del suo elenco): cambia a ogni modifica. La pagina la
    rimanda col salvataggio (widgets_base): se nel frattempo un'altra scheda o un altro dispositivo ha salvato, il server
    risponde 409 invece di sovrascrivere il loro layout con uno vecchio."""
    return hashlib.sha1(json.dumps(lista, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:12]


def widgets_revs(w=None):
    w = get_settings().get("widgets") if w is None else w
    return {k: widgets_rev((w or {}).get(k)) for k in ("mac", "telefono")}


def clean_widgets(v, cur=None):
    """Il layout dei widget da salvare: si cambia un dispositivo alla volta (le chiavi che mancano restano come sono)."""
    if not isinstance(v, dict):
        raise ValueError("Layout dei widget non valido")
    cur = dict(cur or {"mac": None, "telefono": None})
    for k in ("mac", "telefono"):
        if k in v:
            cur[k] = _clean_widget_list(v[k])
    return {"mac": cur.get("mac"), "telefono": cur.get("telefono")}


# ---------- modello per attività (ai.py → resolve) ----------
# Ogni tipo di richiesta all'AI ha il suo modello e il suo sforzo. I modelli si scrivono con il nome corto (valgono per
# Claude Code e, con il nome completo, per l'API Anthropic): ai.py li traduce in base al fornitore
AI_MODELLI = ("opus", "sonnet", "haiku", "fable")
AI_SFORZI = ("low", "medium", "high")
AI_ATTIVITA = {"tutor": "Chat del tutor", "dispensa": "Dispensa PDF", "quiz": "Quiz", "flashcards": "Flashcard",
               "mappe": "Mappe concettuali", "assistente": "Assistente AI",
               "argomenti": "Argomenti suggeriti e altre generazioni", "indici": "Indici dei materiali"}
AI_PREDEFINITI = {"dispensa": ("sonnet", "high"), "tutor": ("sonnet", "medium"), "quiz": ("sonnet", "medium"),
                  "mappe": ("sonnet", "low"), "flashcards": ("haiku", "low"), "assistente": ("haiku", "low"),
                  "argomenti": ("haiku", "low"), "indici": ("haiku", "low")}


# il fornitore di ogni attività (dal 7 dicembre 2026): Claude Code, API Anthropic o un modello di Ollama. Una scelta senza
# «provider» (quelle salvate prima) usa il fornitore predefinito, come allora: niente da convertire
AI_FORNITORI = ("claude_code", "anthropic", "ollama", "gemini")
# il ragionamento dei modelli locali che lo sanno fare («thinking» di Ollama): acceso dove serve pensare (spiegazioni,
# esercizi di matematica e fisica, quiz, dispense), spento dove conta la velocità. Ogni riga locale lo può cambiare («think»)
AI_RAGIONA = {"tutor": True, "dispensa": True, "quiz": True, "flashcards": False, "mappe": False, "assistente": False,
              "argomenti": False, "indici": False}
OLLAMA_NOME = re.compile(r"[A-Za-z0-9][\w.\-:/]{0,99}")
GEMINI_NOME = re.compile(r"[a-z0-9][a-z0-9.\-]{0,79}")      # come gemini.NOME_RE: «gemini-3.8-flash»


def clean_ai_tasks(v):
    """Le scelte «Modello per attività» ripulite: solo attività, fornitori, modelli e sforzi che esistono (il resto si
    scarta). Con Ollama il modello è il suo nome (es. qwen3.5:9b) e non c'è lo sforzo."""
    out = {}
    for t, x in (v.items() if isinstance(v, dict) else ()):
        if t not in AI_ATTIVITA or not isinstance(x, dict):
            continue
        p = x.get("provider") if x.get("provider") in AI_FORNITORI else None
        if p == "ollama":
            if isinstance(x.get("model"), str) and OLLAMA_NOME.fullmatch(x["model"]):
                out[t] = {"provider": p, "model": x["model"], **({"think": x["think"]} if isinstance(x.get("think"), bool) else {})}
            continue
        if p == "gemini":
            # Gemini: il nome del modello (dall'elenco di Google) e lo sforzo, che diventa il livello di ragionamento
            if isinstance(x.get("model"), str) and GEMINI_NOME.fullmatch(x["model"]):
                out[t] = {"provider": p, "model": x["model"], **({"effort": x["effort"]} if x.get("effort") in AI_SFORZI else {})}
            continue
        e = {k: x[k] for k, ok in (("model", AI_MODELLI), ("effort", AI_SFORZI)) if isinstance(x.get(k), str) and x[k] in ok}
        if e:
            out[t] = {"provider": p, **e} if p else e
    return out


def _alias_modello(nome):
    n = str(nome or "").lower()
    return next((a for a in AI_MODELLI if a in n), None)


def migra_modelli():
    """Le impostazioni di prima (un solo modello per fornitore e un solo sforzo) diventano la scelta della «Chat del
    tutor»; le altre attività prendono i predefiniti. I campi vecchi restano dov'erano. Una volta sola."""
    raw = get_raw("ai")
    if not isinstance(raw, dict) or "tasks" in raw:
        return
    vecchio = raw.get("api_model" if raw.get("provider") == "anthropic" else "claude_code_model")
    # il modello di prima, senza scelta esplicita, era Opus
    tutor = {"model": _alias_modello(vecchio or "opus") or AI_PREDEFINITI["tutor"][0],
             "effort": raw.get("effort") if raw.get("effort") in AI_SFORZI else "medium"}
    set_setting("ai", {**raw, "tasks": {"tutor": tutor}})


def migra_borsa():
    """Yahoo Finance è diventato una scelta, spenta di base. Chi lo usava già (un widget Titoli o Grafico titolo salvato
    nella Suite, o dati di borsa già scaricati) lo trova acceso, così i suoi widget continuano a funzionare. Una volta
    sola: dopo, la voce «yahoo» c'è e decide l'utente."""
    raw = get_raw("borsa")
    if isinstance(raw, dict) and "yahoo" in raw:
        return
    wid = get_raw("widgets")
    widget_borsa = isinstance(wid, dict) and any(
        isinstance(w, dict) and w.get("tipo") in ("titoli", "grafico")
        for lista in wid.values() if isinstance(lista, list) for w in lista)
    try:
        con_cache = conn().execute("SELECT 1 FROM borsa_cache LIMIT 1").fetchone() is not None
    except sqlite3.Error:
        con_cache = False
    set_setting("borsa", {**(raw if isinstance(raw, dict) else {}), "yahoo": bool(widget_borsa or con_cache)})


def get_settings():
    s = json.loads(json.dumps(DEFAULT_SETTINGS))
    for r in conn().execute("SELECT key, value FROM settings"):
        try:
            v = json.loads(r["value"])
        except Exception:
            continue
        d = s.get(r["key"])
        if isinstance(d, dict) and isinstance(v, dict):
            s[r["key"]].update(v)
        elif r["key"] in DEFAULT_SETTINGS and d is not None and type(d) is not type(v):
            continue   # un valore del tipo sbagliato (da un vecchio file): vale quello di base, l'app non si blocca (S3)
        else:
            s[r["key"]] = v
    return s


# ---- le impostazioni generali (S3): dalla pagina (PUT /settings) e dalle importazioni arrivano solo con i tipi giusti.
# Un tipo sbagliato (es. «autolock_min»: "x") rendeva inutilizzabile l'app con il PIN: ogni richiesta dava errore
def _testo(v, n, campo):
    if not isinstance(v, str):
        raise ValueError(f"{campo}: serve un testo")
    return v.strip()[:n]


def _numero(v, campo, lo, hi, intero=False):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v or v in (float("inf"), float("-inf")):
        raise ValueError(f"{campo}: serve un numero")
    if intero:
        v = int(v)
    return min(hi, max(lo, v))


def cambia_categorie(cambio):
    """U10: rinominando o togliendo una categoria, gli eventi e gli obiettivi che la usavano passano a quella nuova (altrimenti
    restano orfani e al primo salvataggio finiscono nella prima categoria). `cambio` = {nome vecchio: nome nuovo}.
    Da chiamare dentro `tx()`. Restituisce quante righe sono cambiate."""
    if not isinstance(cambio, dict) or len(cambio) > 100:
        raise ValueError("Cambio di categorie non valido")
    n = 0
    ts = now_iso()
    for vecchia, nuova in cambio.items():
        if not (isinstance(vecchia, str) and isinstance(nuova, str) and nuova.strip() and len(vecchia) <= 60 and len(nuova) <= 60):
            raise ValueError("Cambio di categorie non valido")
        if vecchia == nuova:
            continue
        for tab in ("events", "goals"):
            n += conn().execute(f"UPDATE {tab} SET category=?, updated_at=? WHERE category=?", (nuova, ts, vecchia)).rowcount
    return n


def clean_general(key, v, cur=None):
    """Controlla e ripulisce una delle impostazioni generali (name, city, theme, categories, security).
    cur = il valore attuale (per security: si cambia una voce alla volta). ValueError se il tipo è sbagliato."""
    if key == "name":
        return _testo(v, 80, "Nome")
    if key == "city":
        if not isinstance(v, dict):
            raise ValueError("Città non valida")
        out = {"name": _testo(v.get("name") or "", 120, "Città"), "label": _testo(v.get("label") or "", 200, "Città")}
        for k, lim in (("lat", 90), ("lon", 180)):
            x = v.get(k)
            out[k] = None if x is None else _numero(x, "Coordinate", -lim, lim)
            if x is not None and abs(x) > lim:
                raise ValueError("Coordinate non valide")
        return out
    if key == "theme":
        if not isinstance(v, dict):
            raise ValueError("Tema non valido")
        out = {}
        for k, x in list(v.items())[:40]:
            if not isinstance(k, str) or len(k) > 40:
                continue
            if isinstance(x, str):
                out[k] = x[:300]
            elif isinstance(x, (bool, int, float)) and x == x and x not in (float("inf"), float("-inf")):
                out[k] = x
            elif x is None:
                out[k] = None
        return out
    if key == "categories":
        if not isinstance(v, list):
            raise ValueError("Categorie non valide")
        out = []
        # solo i tipi: un nome vuoto o doppio resta (la pagina salva a ogni tasto mentre rinomini una categoria)
        for c in v[:100]:
            if not isinstance(c, dict) or not isinstance(c.get("name"), str):
                continue
            col = c.get("color")
            out.append({"name": c["name"][:60], "color": col.strip()[:30] if isinstance(col, str) and col.strip() else "#94a3b8"})
        if not out:
            raise ValueError("Serve almeno una categoria")
        return out
    if key == "security":
        if not isinstance(v, dict):
            raise ValueError("Impostazioni di sicurezza non valide")
        base = cur if isinstance(cur, dict) else DEFAULT_SETTINGS["security"]
        out = {"autolock_min": base.get("autolock_min", 15), "lan": base.get("lan") is True}
        if "autolock_min" in v:
            out["autolock_min"] = _numero(v["autolock_min"], "Blocco automatico", 0, 1440, intero=True)
        if "lan" in v:
            out["lan"] = v["lan"] is True
        return out
    raise ValueError("Impostazione sconosciuta")


def clean_indici(v, cur=None):
    """Le impostazioni degli indici dei materiali: solo due interruttori. Dal file di un'esportazione non arrivano mai
    (migliora_ai manda il testo dei materiali al fornitore: si accende solo qui)."""
    if not isinstance(v, dict):
        raise ValueError("Impostazioni degli indici non valide")
    base = cur if isinstance(cur, dict) else DEFAULT_SETTINGS["indici"]
    return {k: (v[k] if isinstance(v.get(k), bool) else base.get(k) is True) for k in ("migliora_ai", "pausa")}


def set_setting(key, value):
    with tx():
        conn().execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                       (key, json.dumps(value, ensure_ascii=False)))


def get_raw(key, default=None):
    r = conn().execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    if not r:
        return default
    try:
        return json.loads(r["value"])
    except Exception:
        return default


def public_settings():
    s = get_settings()
    s["ai"] = dict(s["ai"])
    s["ai"]["has_api_key"] = bool(s["ai"].get("api_key"))
    s["ai"]["api_key"] = ""
    import gemini
    s["ai"]["has_gemini_key"] = bool(s["ai"].get("gemini_key"))
    s["ai"]["gemini_key_fine"] = gemini.fine_chiave(s["ai"].get("gemini_key"))
    s["ai"]["gemini_key"] = ""
    import borsa
    s["borsa"] = borsa.pubblico(s.get("borsa"))
    for k in [k for k in s if k.startswith("_") or k in ("pin_hash", "pin_salt")]:
        s.pop(k, None)
    s["pin_set"] = bool(get_raw("pin_hash"))
    s["widgets_rev"] = widgets_revs(s.get("widgets"))
    return s


# ---------- diario della giornata ----------
def get_daylog(date):
    r = conn().execute("SELECT * FROM daylog WHERE date=?", (date,)).fetchone()
    return dict(r) if r else {"date": date, "mood": None, "energy": None, "focus": "", "note": ""}


def set_daylog(date, data):
    cur = get_daylog(date)
    for k in ("mood", "energy", "focus", "note"):
        if k in data:
            cur[k] = data[k]
    with tx():
        conn().execute("INSERT OR REPLACE INTO daylog (date, mood, energy, focus, note) VALUES (?,?,?,?,?)",
                       (date, cur["mood"], cur["energy"], cur["focus"], cur["note"]))
    return cur


# ---------- allegati della chat ----------
# Immagini e PDF allegati a un messaggio (incollati, trascinati o scelti). Il tipo si riconosce dai primi byte, mai dal
# nome; il nome sul disco lo decide il server; i file stanno sempre dentro data/allegati (in trash-files/allegati nel
# cestino). All'AI vanno solo con il messaggio a cui sono allegati
ALLEGATO_MAX = {"image": 10 * 1024 * 1024, "pdf": 30 * 1024 * 1024}
ALLEGATI_PER_MESSAGGIO = 5
ALLEGATO_STORED_RE = re.compile(r"\d{4}-\d{2}/[A-Za-z0-9_-]{1,64}\.(?:jpg|png|gif|webp|pdf)")


def allegati_dir(trash=False):
    return os.path.join(TRASH_FILES, "allegati") if trash else os.path.join(DATA_DIR, "allegati")


def allegato_path(stored, trash=False):
    """Il file di un allegato: solo «AAAA-MM/<id>.<ext>» e sempre dentro data/allegati (ValueError altrimenti)."""
    if not ALLEGATO_STORED_RE.fullmatch(str(stored or "")):
        raise ValueError("Percorso non valido")
    return inside(allegati_dir(trash), stored)


def allegato_kind(head):
    """(estensione, tipo) di un allegato dai primi byte: le immagini che i browser mostrano e i PDF. None per il resto."""
    k = image_kind(head)
    if k and k[0] != "avif":
        return k
    return ("pdf", "application/pdf") if head[:5] == b"%PDF-" else None


def allegato_nome(name):
    """Il nome da mostrare: solo l'ultima parte, senza caratteri di controllo, al massimo 80 caratteri."""
    n = os.path.basename(str(name or "").replace("\\", "/")).strip()
    n = re.sub(r"[\x00-\x1f\x7f]+", "", n)[:80].strip()
    return n or "allegato"


def _all_move(stored, to_trash):
    """Sposta il file di un allegato verso il cestino (o indietro). Vero se c'era."""
    try:
        src, dst = allegato_path(stored, trash=not to_trash), allegato_path(stored, trash=to_trash)
    except ValueError:
        return False
    if not os.path.isfile(src):
        return False
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    _sposta(src, dst)
    return True


def allegati_da_usare(ids, scope):
    """Gli allegati di un messaggio che sta partendo: al massimo 5, dello stesso scope, mai già usati. ValueError con il
    motivo se qualcosa non va."""
    if not isinstance(ids, list) or not all(isinstance(i, str) and ID_RE.fullmatch(i) for i in ids):
        raise ValueError("Allegati non validi")
    ids = list(dict.fromkeys(ids))
    if len(ids) > ALLEGATI_PER_MESSAGGIO:
        raise ValueError(f"Al massimo {ALLEGATI_PER_MESSAGGIO} allegati per messaggio")
    out = []
    for i in ids:
        r = get_row("chat_files", i)
        if not r or r["scope"] != scope:
            raise ValueError("Un allegato non c'è più: allegalo di nuovo")
        if r.get("conversation_id"):
            raise ValueError("Un allegato è già in un altro messaggio: allegalo di nuovo")
        out.append(r)
    return out


def allegati_lega(rows, cid):
    with tx():
        for r in rows:
            conn().execute("UPDATE chat_files SET conversation_id=? WHERE id=?", (cid, r["id"]))


def allegati_orfani(ore=24):
    """Gli allegati caricati ma mai partiti con un messaggio (risposta fallita, pagina chiusa) da più di `ore`: non sono
    mai entrati in una conversazione, quindi si tolgono davvero. Restituisce quanti."""
    limite = time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(time.time() - ore * 3600))
    rows = conn().execute("SELECT id, stored FROM chat_files WHERE conversation_id IS NULL AND created_at < ?", (limite,)).fetchall()
    for r in rows:
        try:
            p = allegato_path(r["stored"])
            if os.path.isfile(p):
                os.remove(p)
        except (ValueError, OSError):
            pass
    with tx():
        for r in rows:
            conn().execute("DELETE FROM chat_files WHERE id=?", (r["id"],))
    return len(rows)


def _allegato_importabile(r):
    """Una riga di chat_files che arriva da un'importazione: file dentro data/allegati, con la sua conversazione (senza,
    sembrerebbe un allegato «da inviare» e si potrebbe riusare per un altro messaggio) e uno scope valido."""
    return (isinstance(r, dict) and ID_RE.fullmatch(str(r.get("id") or "")) and ALLEGATO_STORED_RE.fullmatch(str(r.get("stored") or ""))
            and isinstance(r.get("conversation_id"), str) and SCOPE_RE.fullmatch(str(r.get("scope") or "")))


def _att_json(v):
    """La colonna chats.attachments ripulita (da importazioni e dal cestino): solo id validi, nome e tipo come testo."""
    if isinstance(v, str):
        try:
            v = json.loads(v)
        except ValueError:
            return None
    if not isinstance(v, list):
        return None
    out = [{"id": x["id"], "name": allegato_nome(x.get("name")), "mime": str(x.get("mime") or "")[:40],
            "size": x.get("size") if isinstance(x.get("size"), int) else 0}
           for x in v[:ALLEGATI_PER_MESSAGGIO] if isinstance(x, dict) and isinstance(x.get("id"), str) and ID_RE.fullmatch(x["id"])]
    return json.dumps(out, ensure_ascii=False) if out else None


def _att_lista(v):
    v = _att_json(v)
    return json.loads(v) if v else []


# ---------- conversazioni con l'AI ----------
# Ogni scope ("global" = Assistente AI, "course:<id>" = tutor di un esame) ha la sua cronologia di conversazioni
# (tabella conversations); i messaggi stanno in chats con il loro conversation_id. Una conversazione nasce con il primo
# messaggio (niente conversazioni vuote), con il titolo preso dalla domanda; «Nuova chat» non tocca le altre.
SCOPE_RE = re.compile(r"global|course:[A-Za-z0-9_-]{1,64}")
TITOLO_MAX = 60
_ALLEGATI = re.compile(r"<(laboratorio-codice|laboratorio-fisica|dispensa)\b[^>]*>[\s\S]*?(?:</\1\s*>|$)", re.I)


def titolo_da_domanda(testo):
    """Il titolo automatico di una conversazione: la prima domanda senza allegati (codice, scena di fisica), codice e
    segni del markdown, accorciata sulla parola. Niente AI."""
    t = _ALLEGATI.sub(" ", str(testo or ""))
    t = re.sub(r"```[\s\S]*?(?:```|$)", " ", t)
    t = re.sub(r"[*_`#>$\\]+", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    if len(t) > TITOLO_MAX:
        cut = t[:TITOLO_MAX + 1].rsplit(" ", 1)[0]
        if len(cut) < TITOLO_MAX // 2:          # una parola lunghissima: si taglia lì
            cut = t[:TITOLO_MAX]
        t = cut.rstrip(" ,.;:!?-–(") + "…"
    return t or "Conversazione"


def pulisci_titolo(t):
    """Un titolo scritto a mano: una riga, al massimo 120 caratteri."""
    return re.sub(r"\s+", " ", str(t or "")).strip()[:120]


def conv_get(cid):
    return get_row("conversations", str(cid or "")) if cid else None


def conv_create(scope, primo=""):
    return insert("conversations", {"scope": scope, "title": titolo_da_domanda(primo), "pinned": False})


def conv_latest(scope):
    """La conversazione usata per ultima in uno scope (quella che si riapre), oppure None."""
    # a parità di secondo conta l'ultimo messaggio scritto
    r = conn().execute("SELECT * FROM conversations c WHERE scope=? ORDER BY updated_at DESC, "
                       "(SELECT MAX(id) FROM chats WHERE conversation_id = c.id) DESC, created_at DESC LIMIT 1",
                       (scope,)).fetchone()
    return row_to_dict("conversations", r) if r else None


def conv_update(cid, data):
    """Rinomina o fissa una conversazione. Non cambia updated_at: la cronologia resta in ordine di ultimo messaggio."""
    d = {}
    if "title" in data:
        d["title"] = pulisci_titolo(data["title"]) or "Conversazione"
    if "pinned" in data:
        d["pinned"] = 1 if data["pinned"] is True else 0
    if d:
        with tx():
            conn().execute(f"UPDATE conversations SET {','.join(f'{k}=?' for k in d)} WHERE id=?", [*d.values(), cid])
    return conv_get(cid)


def _estratto(testo, i, n):
    """Un pezzo di testo attorno al punto trovato dalla ricerca, su una riga."""
    a, b = max(0, i - 40), min(len(testo), i + n + 80)
    pezzo = re.sub(r"\s+", " ", testo[a:b]).strip()
    return ("…" if a else "") + pezzo + ("…" if b < len(testo) else "")


def conv_list(scope, q=""):
    """La cronologia di uno scope: fissate in cima, poi dalla più recente, con il numero di messaggi. Con q, solo le
    conversazioni di questo scope che lo contengono (nel titolo o nei messaggi), con un estratto del primo punto."""
    rows = conn().execute("""SELECT c.*, COUNT(m.id) AS messages, MAX(m.id) AS last_msg FROM conversations c
        LEFT JOIN chats m ON m.conversation_id = c.id WHERE c.scope=? GROUP BY c.id
        ORDER BY c.pinned DESC, c.updated_at DESC, MAX(m.id) DESC, c.created_at DESC""", (scope,)).fetchall()
    out = [row_to_dict("conversations", r) for r in rows]
    q = re.sub(r"\s+", " ", str(q or "")).strip()[:200]
    if not q:
        return out
    k = q.casefold()
    trovati = {}
    for r in conn().execute("SELECT m.conversation_id, m.content FROM chats m JOIN conversations c ON c.id = m.conversation_id "
                            "WHERE c.scope=? ORDER BY m.id", (scope,)):
        if r[0] in trovati:
            continue
        testo = r[1] or ""
        i = testo.casefold().find(k)
        if i >= 0:
            trovati[r[0]] = _estratto(testo, i, len(q))
    res = []
    for c in out:
        if c["id"] in trovati:
            res.append({**c, "snippet": trovati[c["id"]]})
        elif k in (c.get("title") or "").casefold():
            res.append(c)
    return res


def conv_messages(cid, limit=30):
    rows = conn().execute("SELECT role, content, created_at, model, attachments, thinking FROM chats WHERE conversation_id=? ORDER BY id DESC LIMIT ?",
                          (cid, limit)).fetchall()
    return [{**dict(r), "attachments": _att_lista(r["attachments"])} for r in reversed(rows)]


PENSIERO_MAX = 20_000     # il ragionamento salvato di una risposta: i primi 20.000 caratteri


def conv_add(cid, role, content, model=None, attachments=None, thinking=None):
    """Un messaggio in una conversazione (che diventa la più recente del suo scope)."""
    conv = conv_get(cid)
    if not conv:
        raise KeyError("Conversazione non trovata")
    ts = now_iso()
    with tx():
        conn().execute("INSERT INTO chats (scope, role, content, created_at, conversation_id, model, attachments, thinking) "
                       "VALUES (?,?,?,?,?,?,?,?)",
                       (conv["scope"], role, content, ts, cid, str(model)[:200] if model else None, _att_json(attachments),
                        str(thinking)[:PENSIERO_MAX] if thinking else None))
        conn().execute("UPDATE conversations SET updated_at=? WHERE id=?", (ts, cid))


def chat_history(scope, limit=30):
    """I messaggi della conversazione più recente di uno scope (quella che si riapre)."""
    conv = conv_latest(scope)
    return conv_messages(conv["id"], limit) if conv else []


def chat_add(scope, role, content):
    """Un messaggio nella conversazione più recente di uno scope (ne crea una se non ce n'è)."""
    conv = conv_latest(scope) or conv_create(scope, content if role == "user" else "")
    conv_add(conv["id"], role, content)
    return conv["id"]


def _chats_tornano(c, chats):
    """Rimette dei messaggi (cestino, importazione). Quelli con la loro conversazione tornano lì; quelli di prima della
    cronologia (senza conversation_id) diventano una conversazione nuova per scope: mai mescolati a quella aperta.
    Restituisce gli id delle conversazioni create."""
    nuove, create = {}, []
    for ch in chats:
        cid = ch.get("conversation_id")
        if not (isinstance(cid, str) and ID_RE.fullmatch(cid) and conv_get(cid)):
            scope = str(ch.get("scope") or "global")
            if scope not in nuove:
                primo = next((x.get("content") for x in chats if str(x.get("scope") or "global") == scope
                              and x.get("role") == "user"), "")
                quando = [x.get("created_at") for x in chats if str(x.get("scope") or "global") == scope and x.get("created_at")]
                conv = insert("conversations", {"scope": scope, "title": titolo_da_domanda(primo), "pinned": False,
                                                "created_at": min(quando) if quando else None,
                                                "updated_at": max(quando) if quando else None}, keep_ts=True)
                nuove[scope] = conv["id"]
                create.append(conv["id"])
            cid = nuove[scope]
        c.execute("INSERT INTO chats (scope, role, content, created_at, conversation_id, model, attachments, thinking) "
                  "VALUES (?,?,?,?,?,?,?,?)",
                  (ch.get("scope") or "global", ch.get("role"), str(ch.get("content") or ""), ch.get("created_at") or now_iso(), cid,
                   str(ch["model"])[:200] if ch.get("model") else None, _att_json(ch.get("attachments")),
                   str(ch["thinking"])[:PENSIERO_MAX] if ch.get("thinking") else None))
    return create


def _scope_c_e(scope):
    scope = str(scope or "")
    return scope == "global" or (scope.startswith("course:") and get_row("courses", scope[7:]) is not None)


def _collega_dispense(c):
    """I file «Creati dal tutor» di prima della cronologia: una dispensa si collega alla conversazione in cui è stata
    scritta (stesso titolo in <dispensa titolo="…">), se è una sola. I grafici salvati restano senza collegamento."""
    n = 0
    for m in c.execute("SELECT id, course_id, title FROM materials WHERE origin='tutor' AND conversation_id IS NULL "
                       "AND title IS NOT NULL AND mime='application/pdf'").fetchall():
        segno = f'titolo="{m["title"]}"'
        convs = {r[0] for r in c.execute("SELECT DISTINCT conversation_id FROM chats WHERE scope=? AND role='assistant' "
                                         "AND conversation_id IS NOT NULL AND instr(content, ?) > 0",
                                         (f"course:{m['course_id']}", segno))}
        if len(convs) == 1:
            c.execute("UPDATE materials SET conversation_id=? WHERE id=?", (convs.pop(), m["id"]))
            n += 1
    return n


def migra_conversazioni(fai_backup=True):
    """Dalla conversazione unica per scope alla cronologia, senza perdere niente (all'avvio, dopo un ripristino o
    un'importazione; non fa niente se non c'è niente da sistemare):
    - i messaggi senza conversazione diventano la prima conversazione del loro scope (titolo dalla prima domanda);
    - le vecchie «Conversazione AI» nel cestino (le chat chiuse con «Nuova chat») diventano conversazioni della
      cronologia ed escono dal cestino; quelle di un esame che non c'è restano nel cestino;
    - le dispense già create si collegano alla conversazione da cui vengono.
    Prima di cambiare qualcosa fa un backup del database. Restituisce quante conversazioni ha creato."""
    c = conn()
    scopes = [r[0] for r in c.execute("SELECT DISTINCT scope FROM chats WHERE conversation_id IS NULL")]
    vecchie = []
    for t in c.execute("SELECT id, payload FROM trash WHERE kind='chat' ORDER BY id").fetchall():
        try:
            chats = json.loads(t["payload"]).get("chats") or []
        except ValueError:
            continue
        if chats and all(isinstance(ch, dict) and ch.get("role") and _scope_c_e(ch.get("scope")) for ch in chats):
            vecchie.append((t["id"], chats))
    if not scopes and not vecchie:
        return 0
    if fai_backup:
        backup("prima-delle-conversazioni")
    create = 0
    with tx():
        for scope in scopes:
            msgs = c.execute("SELECT id, role, content, created_at FROM chats WHERE scope=? AND conversation_id IS NULL "
                             "ORDER BY id", (scope,)).fetchall()
            primo = next((m["content"] for m in msgs if m["role"] == "user"), "")
            quando = [m["created_at"] for m in msgs if m["created_at"]]
            conv = insert("conversations", {"scope": scope, "title": titolo_da_domanda(primo), "pinned": False,
                                            "created_at": min(quando) if quando else None,
                                            "updated_at": max(quando) if quando else None}, keep_ts=True)
            c.execute("UPDATE chats SET conversation_id=? WHERE scope=? AND conversation_id IS NULL", (conv["id"], scope))
            create += 1
        for tid, chats in vecchie:
            create += len(_chats_tornano(c, chats))
            c.execute("DELETE FROM trash WHERE id=?", (tid,))
        _collega_dispense(c)
    return create


# ---------- cestino: nessuna eliminazione è definitiva finché non svuoti il cestino ----------
KIND_LABEL = {"events": "Evento", "tasks": "Attività", "goals": "Obiettivo", "courses": "Esame", "topics": "Argomento",
              "materials": "Materiale", "links": "Link", "maps": "Mappa concettuale", "chat": "Conversazione AI",
              "conversations": "Conversazione AI",
              "folders": "Cartella", "backgrounds": "Sfondo", "versione": "Versione precedente", "cards": "Scheda", "card_links": "Collegamento tra schede",
              "palaces": "Palazzo della memoria", "palace_rooms": "Stanza di un palazzo", "palace_loci": "Postazione",
              "palimg": "Immagine di un palazzo",
              "memimg": "Immagine di una scheda"}


def _trash_insert(c, kind, item_id, label, payload):
    cur = c.execute("INSERT INTO trash (kind, item_id, label, payload, deleted_at) VALUES (?,?,?,?,?)",
                    (kind, item_id, str(label or "")[:200], json.dumps(payload, ensure_ascii=False), now_iso()))
    return cur.lastrowid


def mem_path(rel, trash=False):
    """Il percorso di un file del secondo cervello (es. «<esame>/<file>.jpg») dentro data/memoria, o nel cestino.
    Solo percorsi relativi che restano dentro la cartella (niente «..»)."""
    base = os.path.join(TRASH_FILES, "memoria") if trash else MEMORIA
    full = os.path.normpath(os.path.join(base, str(rel or "")))
    if not rel or not full.startswith(base + os.sep):
        raise ValueError("Percorso non valido")
    inside(base, rel)   # anche con i collegamenti simbolici risolti resta dentro la cartella (X6)
    return full


def _mem_move(rel, to_trash):
    """Sposta un'immagine del secondo cervello verso il cestino (o indietro). Vero se il file c'era."""
    try:
        src, dst = mem_path(rel, trash=not to_trash), mem_path(rel, trash=to_trash)
    except ValueError:
        return False
    if not os.path.isfile(src):
        return False
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    _sposta(src, dst)
    return True


def soft_delete(table, rid):
    """Sposta un elemento (e ciò che dipende da lui) nel cestino. Restituisce l'id del cestino."""
    row = get_row(table, rid)
    if not row:
        return None
    c = conn()
    rows, relink, chats = [(table, row)], [], []
    ids_of = lambda t, col, val: [r[0] for r in c.execute(f"SELECT id FROM {t} WHERE {col}=?", (val,))]
    if table == "courses":
        for t in ("topics", "links", "maps", "materials", "folders", "cards"):
            rows += [(t, r) for r in list_rows(t, "course_id=?", (rid,))]
        for t in ("tasks", "events"):
            ids = ids_of(t, "course_id", rid)
            if ids:
                relink.append({"table": t, "col": "course_id", "value": rid, "ids": ids})
        # le conversazioni del tutor dell'esame, con i loro messaggi
        rows += [("conversations", r) for r in list_rows("conversations", "scope=?", (f"course:{rid}",))]
        chats = [dict(r) for r in c.execute("SELECT scope, role, content, created_at, conversation_id, model, attachments, thinking FROM chats "
                                            "WHERE scope=? ORDER BY id", (f"course:{rid}",))]
    elif table == "conversations":
        chats = [dict(r) for r in c.execute("SELECT scope, role, content, created_at, conversation_id, model, attachments, thinking FROM chats "
                                            "WHERE conversation_id=? ORDER BY id", (rid,))]
    elif table == "topics":
        for t in ("materials", "links", "maps", "cards"):
            ids = ids_of(t, "topic_id", rid)
            if ids:
                relink.append({"table": t, "col": "topic_id", "value": rid, "ids": ids})
    elif table == "folders":
        # una cartella va nel cestino con le sue sottocartelle e tutti i file che contengono
        sub = folder_descendants(rid)
        rows += [("folders", get_row("folders", f)) for f in sub]
        for f in [rid, *sub]:
            rows += [("materials", r) for r in list_rows("materials", "folder_id=?", (f,))]
    elif table == "goals":
        ids = ids_of("tasks", "goal_id", rid)
        if ids:
            relink.append({"table": "tasks", "col": "goal_id", "value": rid, "ids": ids})
    # una scheda (anche con il suo esame) porta nel cestino i suoi collegamenti, nei due versi: ripristinata li ritrova
    card_ids = [r["id"] for t, r in rows if t == "cards"]
    for i in range(0, len(card_ids), 400):
        part = card_ids[i:i + 400]
        ph = ",".join("?" * len(part))
        have = {r["id"] for t, r in rows if t == "card_links"}
        rows += [("card_links", r) for r in list_rows("card_links", f"src_id IN ({ph}) OR dst_id IN ({ph})", part + part)
                 if r["id"] not in have]
    # palazzi della memoria: un esame porta con sé i suoi palazzi, un palazzo le sue stanze, una stanza le sue postazioni
    if table == "courses":
        rows += [("palaces", r) for r in list_rows("palaces", "course_id=?", (rid,))]
    for pid in [r["id"] for t, r in rows if t == "palaces"]:
        have = {r["id"] for t, r in rows if t == "palace_rooms"}
        rows += [("palace_rooms", r) for r in list_rows("palace_rooms", "palace_id=?", (pid,)) if r["id"] not in have]
    for rmid in [r["id"] for t, r in rows if t == "palace_rooms"]:
        have = {r["id"] for t, r in rows if t == "palace_loci"}
        rows += [("palace_loci", r) for r in list_rows("palace_loci", "room_id=?", (rmid,)) if r["id"] not in have]
    # le postazioni (anche di altri palazzi) che mostravano una scheda che va nel cestino restano, senza scheda: se la
    # scheda torna, tornano anche lì
    gone_loci = {r["id"] for t, r in rows if t == "palace_loci"}
    for cid in card_ids:
        ids = [i for i in ids_of("palace_loci", "card_id", cid) if i not in gone_loci]
        if ids:
            relink.append({"table": "palace_loci", "col": "card_id", "value": cid, "ids": ids})
    # gli allegati delle conversazioni che vanno nel cestino (una conversazione, o tutte quelle di un esame)
    conv_ids = [r["id"] for t, r in rows if t == "conversations"]
    for i in range(0, len(conv_ids), 400):
        part = conv_ids[i:i + 400]
        rows += [("chat_files", r) for r in list_rows("chat_files", f"conversation_id IN ({','.join('?' * len(part))})", part)]
    allegati = [r["stored"] for t, r in rows if t == "chat_files" and _all_move(r["stored"], to_trash=True)]
    # i file caricati vengono spostati, non cancellati
    files = [r["stored"] for t, r in rows if t == "materials" and r.get("stored") and _move_file(UPLOADS, TRASH_FILES, r["stored"])]
    # le immagini delle schede (data/memoria/…) vanno in trash-files/memoria/…, con lo stesso percorso
    memfiles = [r["image"] for t, r in rows if t == "cards" and r.get("image") and _mem_move(r["image"], to_trash=True)]
    # e le foto dei palazzi: lo sfondo delle stanze e le immagini vivide delle postazioni
    memfiles += [r["bg"][5:] for t, r in rows if t == "palace_rooms" and str(r.get("bg") or "").startswith("foto:")
                 and _mem_move(r["bg"][5:], to_trash=True)]
    memfiles += [r["vivid_file"] for t, r in rows if t == "palace_loci" and r.get("vivid_file") and _mem_move(r["vivid_file"], to_trash=True)]
    # uno sfondo: immagine e miniatura vanno in trash-files/backgrounds; se era quello attivo si torna al colore del tema
    bgfiles = []
    if table == "backgrounds":
        os.makedirs(os.path.join(TRASH_FILES, "backgrounds"), exist_ok=True)
        for name in (row.get("stored"), f"{rid}.thumb.jpg"):
            if name and os.path.isfile(bg_path(name)):
                _sposta(bg_path(name), os.path.join(TRASH_FILES, "backgrounds", os.path.basename(name)))
                bgfiles.append(os.path.basename(name))
        theme = get_settings()["theme"]
        if theme.get("bg_image") == rid:
            theme["bg_image"] = ""
            set_setting("theme", theme)
    label = row.get("title") or row.get("name") or row.get("filename") or row.get("url") or rid
    if table == "conversations":
        sc = str(row.get("scope") or "")
        corso = get_row("courses", sc[7:]) if sc.startswith("course:") else None
        label = f"{row.get('title') or 'Conversazione'} · " + (f"Tutor di {corso['name']}" if corso else "Tutor" if sc.startswith("course:") else "Assistente AI")
    if table == "card_links":
        nome = lambda i: (get_row("cards", i) or {}).get("title") or "?"
        label = f"«{nome(row['src_id'])}» → «{nome(row['dst_id'])}»"
    payload = {"rows": [{"table": t, "data": r} for t, r in rows], "relink": relink, "chats": chats, "files": files}
    if bgfiles:
        payload["bgfiles"] = bgfiles
    if memfiles:
        payload["memfiles"] = memfiles
    if allegati:
        payload["allegati"] = allegati
    with tx():
        tid = _trash_insert(c, table, rid, label, payload)
        for t, r in rows:
            c.execute(f"DELETE FROM {t} WHERE id=?", (r["id"],))
        for rl in relink:
            c.execute(f"UPDATE {rl['table']} SET {rl['col']}=NULL WHERE {rl['col']}=?", (rl["value"],))
        togli_indici([r["id"] for t, r in rows if t == "materials"])
        if table == "courses":
            c.execute("DELETE FROM chats WHERE scope=?", (f"course:{rid}",))
        if table == "conversations":
            c.execute("DELETE FROM chats WHERE conversation_id=?", (rid,))
            # i file «Creati dal tutor» restano e ricordano ancora la conversazione: se torna, il collegamento c'è ancora
    # schede eliminate: chi scriveva [[il loro titolo]] si ricollega a un'altra scheda con lo stesso titolo, se c'è
    if card_ids:
        import memoria
        memoria.sync_mentions(*[r["title"] for t, r in rows if t == "cards"])
    return tid


def togli_indici(ids):
    """L'indice (dato ricavato) dei materiali indicati sparisce: eliminati o con un file nuovo non vale più. Dentro tx()."""
    ids = list(ids)
    for i in range(0, len(ids), 400):
        parte = ids[i:i + 400]
        conn().execute(f"DELETE FROM materiali_indice WHERE material_id IN ({','.join('?' * len(parte))})", parte)


def accoda_indici(ids):
    """I materiali indicati (es. tornati dal cestino) si indicizzano di nuovo in sottofondo. Dentro tx()."""
    for i in ids:
        conn().execute("INSERT OR IGNORE INTO materiali_indice (material_id, stato) VALUES (?, 'attesa')", (i,))


_MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"]
MAX_REPLACE = 2 * 1024 * 1024   # un file di codice salvato di nuovo dal Laboratorio codice


def replace_file(mid, data, mime=None):
    """Il contenuto nuovo di un materiale (il Laboratorio codice che salva di nuovo un programma). La versione di prima
    non si perde: va nel cestino come «Versione precedente» e, se la ripristini, torna come file a parte, fuori dalle
    cartelle (così non si mescola con i file del progetto). Restituisce (materiale aggiornato, id nel cestino o None)."""
    m = get_row("materials", mid)
    if not m:
        raise KeyError("Materiale non trovato")
    safe = re.sub(r"[^\w.\- ]+", "_", os.path.basename(m.get("filename") or "file"))[:120].rstrip(" .") or "file"
    stored = f"{m['course_id']}/{new_id()}_{safe}"
    dest = upload_path(stored)          # ValueError se l'esame del materiale porterebbe fuori da data/uploads
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "wb") as f:
        f.write(data)
    return replace_stored(mid, stored, len(data), mime, hashlib.sha256(data).hexdigest())


def replace_stored(mid, stored, size, mime=None, sha=None, filename=None):
    """Il materiale mid prende il file già scritto in data/uploads/<stored> (nuova versione o «Sostituisci» al
    caricamento). La versione di prima va nel cestino come «versione» e si può ripristinare (torna come file a parte,
    fuori dalle cartelle). Restituisce (materiale aggiornato, id nel cestino o None)."""
    # L13: tutto sotto il blocco delle scritture (annidabile): due salvataggi contemporanei dello stesso programma prima
    # leggevano lo stesso file «di prima» e una versione andava persa; ora il secondo trova il file del primo e lo manda
    # nel cestino come versione
    with WRITE_LOCK:
        m = get_row("materials", mid)
        if not m:
            raise KeyError("Materiale non trovato")
        tid, old = None, m.get("stored")
        if old and _move_file(UPLOADS, TRASH_FILES, old):
            t = time.localtime()
            label = f"{m.get('title') or m.get('filename')} (versione del {t.tm_mday} {_MESI[t.tm_mon - 1]}, {t.tm_hour:02d}:{t.tm_min:02d})"
            ver = {**m, "id": new_id(), "title": label, "stored": old, "folder_id": None, "source_key": None}
            with tx():
                tid = _trash_insert(conn(), "versione", mid, label, {"rows": [{"table": "materials", "data": ver}],
                                                                        "relink": [], "chats": [], "files": [old]})
        upd = {"stored": stored, "size": size, "sha256": sha}
        if mime:
            upd["mime"] = mime
        if filename:
            upd["filename"] = filename
        riga = update("materials", mid, upd)
        with tx():                    # il file è un altro: l'indice di prima non vale più, se ne prepara uno nuovo
            togli_indici([mid])
            accoda_indici([mid])
        return riga, tid


# ---------- impronte dei file (doppioni al caricamento) ----------
def file_sha256(path):
    """L'impronta sha256 di un file, letta a pezzi (anche i PDF da 200 MB), oppure None se non si può leggere."""
    h = hashlib.sha256()
    try:
        with open(path, "rb") as f:
            while chunk := f.read(1024 * 1024):
                h.update(chunk)
    except OSError:
        return None
    return h.hexdigest()


def fill_hashes(course_id=None, sizes=None, pause=0.0):
    """Calcola l'impronta dei materiali che non l'hanno ancora (quelli di prima di questa funzione). Solo di un esame e
    delle dimensioni date, se indicati. Il file si legge fuori dal blocco delle scritture; la riga si aggiorna solo se
    nel frattempo nessuno ha cambiato il file (stored uguale) né scritto l'impronta, e updated_at non cambia.
    pause: una piccola sosta tra un file e l'altro (in sottofondo il server resta pronto). Restituisce quanti ne ha fatti."""
    where, args = ["sha256 IS NULL"], []
    if course_id:
        where.append("course_id=?")
        args.append(course_id)
    if sizes is not None:
        sizes = sorted({int(x) for x in sizes if isinstance(x, (int, float)) and not isinstance(x, bool)})[:500]
        if not sizes:
            return 0
        where.append(f"size IN ({','.join('?' * len(sizes))})")
        args += sizes
    rows = [dict(r) for r in conn().execute(f"SELECT id, stored FROM materials WHERE {' AND '.join(where)}", args)]
    done = 0
    for r in rows:
        try:
            path = upload_path(r["stored"])
        except ValueError:
            continue
        if not os.path.isfile(path):
            continue
        sha = file_sha256(path)
        if not sha:
            continue
        with tx():
            done += conn().execute("UPDATE materials SET sha256=? WHERE id=? AND stored=? AND sha256 IS NULL",
                                   (sha, r["id"], r["stored"])).rowcount
        if pause:
            time.sleep(pause)
    return done


def hashes_for(course_id, sizes):
    """Le impronte dei materiali di un esame con le dimensioni date (calcolando quelle che mancano): {id: sha256}."""
    fill_hashes(course_id, sizes)
    sizes = sorted({int(x) for x in sizes if isinstance(x, (int, float)) and not isinstance(x, bool)})[:500]
    if not sizes:
        return {}
    q = f"SELECT id, sha256 FROM materials WHERE course_id=? AND size IN ({','.join('?' * len(sizes))})"
    return {r["id"]: r["sha256"] for r in conn().execute(q, [course_id, *sizes])}


def folder_descendants(fid):
    """Tutte le sottocartelle (a ogni livello) di una cartella."""
    out, todo = [], [fid]
    while todo:
        kids = [r[0] for r in conn().execute("SELECT id FROM folders WHERE parent_id=?", (todo.pop(),))]
        kids = [k for k in kids if k != fid and k not in out]
        out += kids
        todo += kids
    return out


def folder_problem(table, rid, data):
    """Controlla cartelle e spostamenti prima di salvarli. Restituisce un messaggio d'errore o None."""
    old = get_row(table, rid) if rid else None
    course_id = (old or {}).get("course_id") or data.get("course_id")
    if table == "folders":
        if (not old or "name" in data) and not str(data.get("name") or "").strip():
            return "Dai un nome alla cartella"
        if not old and not get_row("courses", course_id or ""):
            return "Esame non trovato"
        parent = data.get("parent_id")
        if parent:
            p = get_row("folders", parent)
            if not p or p["course_id"] != course_id:
                return "La cartella di destinazione non è di questo esame"
            if rid and (parent == rid or parent in folder_descendants(rid)):
                return "Non puoi mettere una cartella dentro se stessa"
    if table == "materials" and data.get("folder_id"):
        f = get_row("folders", data["folder_id"])
        if not f or f["course_id"] != course_id:
            return "La cartella di destinazione non è di questo esame"
    return None


def list_trash():
    out = []
    for r in conn().execute("SELECT * FROM trash ORDER BY id DESC"):
        p = json.loads(r["payload"])
        extra = {}
        for item in p.get("rows", [])[1:]:
            extra[item["table"]] = extra.get(item["table"], 0) + 1
        out.append({"id": r["id"], "kind": r["kind"], "kind_label": KIND_LABEL.get(r["kind"], r["kind"]),
                    "label": r["label"], "deleted_at": r["deleted_at"], "extra": extra,
                    "messages": len(p.get("chats", [])),
                    "files": len(p.get("files", [])) + len(p.get("bgfiles", [])) + len(p.get("memfiles", [])) + len(p.get("allegati", []))})
    return out


# le righe che appartengono sempre a un esame: senza il loro esame non si vedono da nessuna parte
COURSE_TABLES = {"topics", "materials", "folders", "links", "maps", "cards", "card_reviews", "palaces"}


def _missing_course(p):
    """Se un elemento del cestino appartiene a un esame che adesso non c'è (è nel cestino anche lui, o è stato
    eliminato per sempre): il messaggio per chi lo vuole ripristinare. None se è tutto a posto."""
    rows = p.get("rows", [])
    back = {item["data"].get("id") for item in rows if item["table"] == "courses"}
    ids = {item["data"].get("course_id") for item in rows if item["table"] in COURSE_TABLES}
    ids |= {str(ch.get("scope"))[7:] for ch in p.get("chats", []) if str(ch.get("scope", "")).startswith("course:")}
    ids |= {str(item["data"].get("scope"))[7:] for item in rows
            if item["table"] == "conversations" and str(item["data"].get("scope") or "").startswith("course:")}
    for cid in sorted(i for i in ids - back if i):
        if get_row("courses", cid):
            continue
        t = conn().execute("SELECT label FROM trash WHERE kind='courses' AND item_id=? ORDER BY id DESC", (cid,)).fetchone()
        if t:
            return f"Ripristina prima l'esame «{t['label']}»: è nel cestino, e questo elemento ne fa parte"
        return "Ripristina prima l'esame: questo elemento ne faceva parte, ma l'esame è stato eliminato definitivamente"
    return None


# le righe che stanno dentro un'altra riga (oltre all'esame): (colonna, tabella, nome, «eliminata/o», chi la ripristina)
GENITORI = {"palace_loci": ("room_id", "palace_rooms", "la stanza", "eliminata", "questa postazione"),
            "palace_rooms": ("palace_id", "palaces", "il palazzo", "eliminato", "questa stanza")}
# le colonne che indicano un file della Memoria: (prefisso del valore, tipo della voce del cestino, nome della riga)
FILE_MEMORIA = {("cards", "image"): ("", "memimg", "la scheda", "eliminata"),
                ("palace_rooms", "bg"): ("foto:", "palimg", "la stanza", "eliminata"),
                ("palace_loci", "vivid_file"): ("", "palimg", "la postazione", "eliminata")}


def _nel_cestino(table, rid):
    """(etichetta, propria) della voce del cestino che contiene la riga: propria = è la voce di quella riga (non, per
    esempio, il palazzo che contiene la stanza). None se non è nel cestino."""
    for r in conn().execute("SELECT kind, item_id, label, payload FROM trash WHERE payload LIKE ? ORDER BY id DESC", (f"%{rid}%",)):
        if r["kind"] == table and r["item_id"] == rid:
            return r["label"], True
        try:
            rows = json.loads(r["payload"]).get("rows", [])
        except ValueError:
            continue
        if any(it.get("table") == table and (it.get("data") or {}).get("id") == rid for it in rows):
            return r["label"], False
    return None


def _riga_nel_cestino(table, rid):
    """I dati di una riga che sta nel cestino (anche dentro la voce di un'altra, es. una scheda con il suo esame)."""
    for r in conn().execute("SELECT payload FROM trash WHERE payload LIKE ? ORDER BY id DESC", (f"%{rid}%",)):
        try:
            rows = json.loads(r["payload"]).get("rows", [])
        except ValueError:
            continue
        for it in rows:
            if it.get("table") == table and (it.get("data") or {}).get("id") == rid:
                return it["data"]
    return None


def _manca(table, rid, nome, el, chi):
    """Il messaggio per chi ripristina un elemento che sta dentro una riga che adesso non c'è (None se c'è)."""
    if get_row(table, rid):
        return None
    dove = _nel_cestino(table, rid)
    if dove is None:
        return f"{chi[0].upper()}{chi[1:]} non si può ripristinare: {nome} di cui faceva parte è stat{el[-1]} {el} definitivamente"
    etichetta, propria = dove
    if propria:
        return f"Ripristina prima {nome} «{etichetta}»: è nel cestino, e {chi} ne fa parte"
    return f"Ripristina prima «{etichetta}» dal cestino: contiene {nome} di cui fa parte {chi}"


def _missing_parent(p):
    """Come _missing_course per stanze e postazioni dei palazzi, e per le immagini e le foto sostituite (la scheda, la
    stanza o la postazione a cui tornano deve esserci). Prima tornavano invisibili, o il file tornava senza nessuno."""
    rows = p.get("rows", [])
    qui = {(it["table"], (it.get("data") or {}).get("id")) for it in rows}
    for it in rows:
        g = GENITORI.get(it["table"])
        if not g:
            continue
        col, tab, nome, el, chi = g
        pid = it["data"].get(col)
        if pid and (tab, pid) not in qui:
            m = _manca(tab, pid, nome, el, chi)
            if m:
                return m
    for rl in p.get("relink", []):
        f = FILE_MEMORIA.get((rl.get("table"), rl.get("col")))
        if f and rl.get("forza"):
            for rid in rl["ids"]:
                m = _manca(rl["table"], rid, f[2], f[3], "questa immagine")
                if m:
                    return m
    return None


def _file_spostati(p):
    """Ripristinando una foto o un'immagine sostituita (relink con forza), quella che c'è adesso va nel cestino con la
    sua voce, così non resta un file che nessuno usa. [(tabella, id, colonne di adesso, file, tipo, etichetta)]"""
    gruppi = {}
    for rl in p.get("relink", []):
        if rl.get("forza"):
            for rid in rl["ids"]:
                gruppi.setdefault((rl["table"], rid), {})[rl["col"]] = rl["value"]
    out = []
    for (table, rid), valori in gruppi.items():
        row = get_row(table, rid)
        if not row:
            continue
        for col, nuovo in valori.items():
            f = FILE_MEMORIA.get((table, col))
            cur = row.get(col)
            if f and cur and str(cur).startswith(f[0]) and cur != nuovo:
                etichetta = ("Immagine di «{}»" if table == "cards" else "Foto della stanza «{}»" if table == "palace_rooms"
                             else "Immagine della postazione «{}»").format(row.get("title") or row.get("name") or "")
                out.append((table, rid, {c: row.get(c) for c in valori}, str(cur)[len(f[0]):], f[1], etichetta))
    return out


def _collegamenti_in_attesa(c):
    """I collegamenti tra schede rimasti nel cestino perché mancava una delle due schede: tornano appena ci sono tutte e
    due (es. A e B nel cestino: si ripristina A, poi B; prima il collegamento andava perso)."""
    for t in c.execute("SELECT id, payload FROM trash WHERE kind='card_links' AND payload LIKE '%\"attesa\": true%'").fetchall():
        rows = json.loads(t["payload"]).get("rows", [])
        if rows and all(get_row("cards", it["data"].get("src_id")) and get_row("cards", it["data"].get("dst_id")) for it in rows):
            for it in rows:
                insert("card_links", it["data"], rid=it["data"]["id"], keep_ts=True)
            c.execute("DELETE FROM trash WHERE id=?", (t["id"],))


def restore_trash(tid):
    """Rimette un elemento del cestino: tutto o niente. Se il database non riesce, anche i file tornano nel cestino."""
    r = conn().execute("SELECT * FROM trash WHERE id=?", (tid,)).fetchone()
    if not r:
        raise KeyError("Elemento non presente nel cestino")
    p = json.loads(r["payload"])
    problema = _missing_course(p) or _missing_parent(p)
    if problema:
        raise ValueError(problema)   # resta nel cestino, invece di tornare invisibile
    moved = []
    spostati = _file_spostati(p)
    try:
        for *_, rel, _k, _l in spostati:
            if _mem_move(rel, to_trash=True):
                moved.append(lambda x=rel: _mem_move(x, to_trash=False))
        for stored in p.get("files", []):
            if _move_file(TRASH_FILES, UPLOADS, stored):
                moved.append(lambda s=stored: _move_file(UPLOADS, TRASH_FILES, s))
        for name in p.get("bgfiles", []):
            src = os.path.join(TRASH_FILES, "backgrounds", os.path.basename(name))
            if os.path.isfile(src):
                os.makedirs(BACKGROUNDS, exist_ok=True)
                _sposta(src, bg_path(name))
                moved.append(lambda s=src, n=name: _sposta(bg_path(n), s))
        for rel in p.get("memfiles", []):
            if _mem_move(rel, to_trash=False):
                moved.append(lambda x=rel: _mem_move(x, to_trash=True))
        for rel in p.get("allegati", []):
            if _all_move(rel, to_trash=False):
                moved.append(lambda x=rel: _all_move(x, to_trash=True))
        with tx():
            c = conn()
            attesa = []
            for item in p.get("rows", []):
                d = item["data"]
                # un collegamento torna solo se ci sono tutte e due le schede che collega; se ne manca una resta nel
                # cestino («in attesa») e torna da solo con lei
                if item["table"] == "card_links" and not (get_row("cards", d.get("src_id")) and get_row("cards", d.get("dst_id"))):
                    attesa.append(d)
                    continue
                insert(item["table"], d, rid=d["id"], keep_ts=True)
            titolo = {it["data"]["id"]: it["data"].get("title") for it in p.get("rows", []) if it["table"] == "cards"}
            nome = lambda i: (get_row("cards", i) or {}).get("title") or titolo.get(i) or (_riga_nel_cestino("cards", i) or {}).get("title") or "?"
            for d in attesa:
                _trash_insert(c, "card_links", d["id"], f"«{nome(d.get('src_id'))}» → «{nome(d.get('dst_id'))}» (torna con l'altra scheda)",
                              {"rows": [{"table": "card_links", "data": d}], "relink": [], "chats": [], "files": [], "attesa": True})
            for table, rid, cols, rel, kind, etichetta in spostati:
                _trash_insert(c, kind, rid, etichetta, {"rows": [], "chats": [], "files": [], "memfiles": [rel],
                                                        "relink": [{"table": table, "col": k, "value": v, "ids": [rid], "forza": True} for k, v in cols.items()]})
            for rl in p.get("relink", []):
                ids = rl["ids"]
                # forza: il valore torna anche se nel frattempo ce n'è un altro (la foto di prima di una stanza)
                cond = "" if rl.get("forza") else f" AND {rl['col']} IS NULL"
                c.execute(f"UPDATE {rl['table']} SET {rl['col']}=? WHERE id IN ({','.join('?' * len(ids))}){cond}",
                          [rl["value"], *ids])
            # i messaggi tornano nella loro conversazione (quelli di prima della cronologia: in una conversazione nuova)
            _chats_tornano(c, p.get("chats", []))
            c.execute("DELETE FROM trash WHERE id=?", (tid,))
            accoda_indici([item["data"]["id"] for item in p.get("rows", []) if item["table"] == "materials"])
            # schede tornate: i loro [[Titolo]] e quelli delle schede che le citano si ricollegano, e tornano i
            # collegamenti fatti a mano che aspettavano proprio loro
            back = [item["data"]["id"] for item in p.get("rows", []) if item["table"] == "cards"]
            if back:
                import memoria
                memoria.after_restore(back)
                _collegamenti_in_attesa(c)
    except Exception:
        for undo in reversed(moved):
            try:
                undo()
            except OSError:
                pass
        raise
    return {"kind": r["kind"], "item_id": r["item_id"]}


# Svuotando il cestino i file non spariscono subito: vanno in trash-files/.eliminati/<AAAA-MM-GG>/ e restano 30 giorni,
# come i backup automatici del database (che contengono le righe ma non i file). Poi vengono cancellati davvero
ELIMINATI = ".eliminati"
KEEP_DELETED_DAYS = 30


def _keep_deleted(src, rel):
    dst = os.path.join(TRASH_FILES, ELIMINATI, time.strftime("%Y-%m-%d"), rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    _sposta(src, dst)


def clean_deleted(days=KEEP_DELETED_DAYS):
    """Cancella i file dei cestini svuotati da più di `days` giorni. Restituisce quante cartelle (giorni) ha tolto."""
    base = os.path.join(TRASH_FILES, ELIMINATI)
    if not os.path.isdir(base):
        return 0
    limite = time.strftime("%Y-%m-%d", time.localtime(time.time() - days * 86400))
    n = 0
    for d in os.listdir(base):
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", d) and d < limite:
            shutil.rmtree(os.path.join(base, d), ignore_errors=True)
            n += 1
    return n


def _file_delle_righe_vive(c):
    """I file che le righe di adesso dicono di avere: (percorso dove devono stare, dove si cerca nel cestino, relativo a
    trash-files). Materiali, immagini e foto della Memoria, allegati della chat, sfondi. Percorsi non validi: saltati."""
    def dove(tipo, rel):
        try:
            if tipo == "up":
                return upload_path(rel), rel
            if tipo == "mem":
                return mem_path(rel), "memoria/" + rel
            if tipo == "all":
                return allegato_path(rel), "allegati/" + rel
            nome = os.path.basename(str(rel or ""))
            return (bg_path(nome), "backgrounds/" + nome) if nome else None
        except ValueError:
            return None
    voci = [("up", r[0]) for r in c.execute("SELECT stored FROM materials WHERE stored IS NOT NULL AND stored<>''")]
    voci += [("all", r[0]) for r in c.execute("SELECT stored FROM chat_files WHERE stored IS NOT NULL AND stored<>''")]
    voci += [("bg", r[0]) for r in c.execute("SELECT stored FROM backgrounds WHERE stored IS NOT NULL AND stored<>''")]
    for (table, col), (prefisso, *_r) in FILE_MEMORIA.items():
        for r in c.execute(f"SELECT {col} FROM {table} WHERE {col} IS NOT NULL AND {col} LIKE ?", (prefisso + "%",)):
            if len(str(r[0])) > len(prefisso):
                voci.append(("mem", str(r[0])[len(prefisso):]))
    for tipo, rel in voci:
        d = dove(tipo, rel)
        if d:
            yield d


def recupera_file_mancanti(anche_eliminati=True):
    """D5/D6: per ogni riga viva il cui file non c'è, lo rimette a posto da data/trash-files (e, se serve, da
    trash-files/.eliminati/<data>, dal giorno più recente). Serve dopo il ripristino di un backup (le righe tornano, i file
    erano stati eliminati nel frattempo) e prima di «Elimina definitivamente» (un file che una riga viva usa non deve
    sparire dal suo posto). Restituisce (file rimessi a posto, file che non si trovano da nessuna parte)."""
    base_el = os.path.join(TRASH_FILES, ELIMINATI)
    giorni = []
    if anche_eliminati and os.path.isdir(base_el):
        giorni = sorted((d for d in os.listdir(base_el) if re.fullmatch(r"\d{4}-\d{2}-\d{2}", d)), reverse=True)
    basi = [TRASH_FILES] + [os.path.join(base_el, g) for g in giorni]
    rimessi = mancanti = 0
    for live, rel in list(_file_delle_righe_vive(conn())):
        if os.path.isfile(live):
            continue
        for base in basi:
            try:
                src = inside(base, rel)
            except ValueError:
                break
            if os.path.isfile(src):
                os.makedirs(os.path.dirname(live), exist_ok=True)
                _sposta(src, live)
                rimessi += 1
                break
        else:
            mancanti += 1
    return rimessi, mancanti


def purge_trash(tid=None):
    """Eliminazione definitiva: solo quando svuoti il cestino tu. Le righe escono dal database (restano nei backup);
    i file restano ancora 30 giorni in trash-files/.eliminati (vedi _keep_deleted). Un file che una riga viva usa (es. un
    materiale tornato con un'importazione mentre il suo file era nel cestino) non si elimina: torna al suo posto (D6)."""
    recupera_file_mancanti(anche_eliminati=False)
    rows = conn().execute("SELECT * FROM trash" + (" WHERE id=?" if tid else ""), (tid,) if tid else ()).fetchall()
    for r in rows:
        p = json.loads(r["payload"])
        for stored in p.get("files", []):
            try:
                f = trash_path(stored)       # solo file dentro data/trash-files
            except ValueError:
                continue
            if os.path.isfile(f):
                _keep_deleted(f, stored)
        for name in p.get("bgfiles", []):
            f = os.path.join(TRASH_FILES, "backgrounds", os.path.basename(name))
            if os.path.isfile(f):
                _keep_deleted(f, os.path.join("backgrounds", os.path.basename(name)))
        for rel in p.get("memfiles", []):
            try:
                f = mem_path(rel, trash=True)
            except ValueError:
                continue
            if os.path.isfile(f):
                _keep_deleted(f, os.path.relpath(f, TRASH_FILES))
        for rel in p.get("allegati", []):
            try:
                f = allegato_path(rel, trash=True)
            except ValueError:
                continue
            if os.path.isfile(f):
                _keep_deleted(f, os.path.relpath(f, TRASH_FILES))
    with tx():
        conn().execute("DELETE FROM trash" + (" WHERE id=?" if tid else ""), (tid,) if tid else ())
    clean_deleted()
    return len(rows)


# ---------- utilizzo: i minuti al giorno con l'app aperta e usata (widget «Utilizzo» della Suite) ----------
USO_MAX_GIORNI = 400
GIORNO_RE = re.compile(r"\d{4}-\d{2}-\d{2}")


def uso_segna(t=None):
    """Un segnale del browser (ogni 30 secondi mentre usi l'app): conta il minuto dell'orologio del server, al massimo
    una volta, qualunque sia il numero di schede o dispositivi aperti insieme. Il giorno è quello del server."""
    t = time.time() if t is None else t
    giorno, minuto = time.strftime("%Y-%m-%d", time.localtime(t)), int(t // 60)
    with tx() as c:
        c.execute("INSERT OR IGNORE INTO uso_giorni (giorno, minuti, ultimo) VALUES (?, 0, NULL)", (giorno,))
        c.execute("UPDATE uso_giorni SET minuti = minuti + 1, ultimo = ? "
                  "WHERE giorno = ? AND (ultimo IS NULL OR ultimo < ?) AND minuti < 1440", (minuto, giorno, minuto))
    r = conn().execute("SELECT minuti FROM uso_giorni WHERE giorno=?", (giorno,)).fetchone()
    return {"giorno": giorno, "minuti": r["minuti"]}


def uso_giorni(n=280, oggi=None):
    """Gli ultimi n giorni (oggi compreso) con almeno un minuto: {"oggi": …, "giorni": {"AAAA-MM-GG": minuti}}."""
    n = max(1, min(int(n), USO_MAX_GIORNI))
    oggi = oggi or time.strftime("%Y-%m-%d")
    dal = (datetime.date.fromisoformat(oggi) - datetime.timedelta(days=n - 1)).isoformat()
    rows = conn().execute("SELECT giorno, minuti FROM uso_giorni WHERE giorno >= ? AND giorno <= ? AND minuti > 0",
                          (dal, oggi))
    return {"oggi": oggi, "giorni": {r["giorno"]: r["minuti"] for r in rows}}


def _uso_importa(c, righe):
    """Le righe di un'esportazione: solo date e minuti validi; un giorno già presente tiene il valore più alto."""
    for r in righe if isinstance(righe, list) else []:
        if not isinstance(r, dict) or not GIORNO_RE.fullmatch(str(r.get("giorno") or "")):
            continue
        m = r.get("minuti")
        if isinstance(m, bool) or not isinstance(m, int) or not 0 < m <= 1440:
            continue
        c.execute("INSERT INTO uso_giorni (giorno, minuti) VALUES (?, ?) "
                  "ON CONFLICT(giorno) DO UPDATE SET minuti = MAX(minuti, excluded.minuti)", (r["giorno"], m))


# ---------- export / import ----------
EXPORT_TABLES = ["events", "tasks", "goals", "courses", "conversations", "chat_files", "topics", "links", "folders", "materials", "maps",
                 "cards", "card_reviews", "card_links", "palaces", "palace_rooms", "palace_loci"]


def export_all():
    s = public_settings()
    s.pop("pin_set", None)
    for k in ("gemini_key", "has_gemini_key", "gemini_key_fine"):   # della chiave di Gemini niente, nemmeno la fine
        s["ai"].pop(k, None)
    out = {"app": "life-suite", "version": 1, "exported_at": now_iso(), "settings": s}
    for t in EXPORT_TABLES:
        out[t] = list_rows(t)
    # gli allegati di messaggi mai partiti non sono dati di nessuno
    out["chat_files"] = [r for r in out["chat_files"] if r.get("conversation_id")]
    out["daylog"] = [dict(r) for r in conn().execute("SELECT * FROM daylog")]
    out["chats"] = [dict(r) for r in conn().execute("SELECT scope, role, content, created_at, conversation_id, model, attachments, thinking FROM chats ORDER BY id")]
    out["uso"] = [dict(r) for r in conn().execute("SELECT giorno, minuti FROM uso_giorni WHERE minuti > 0 ORDER BY giorno")]
    return out


# ---------- backup: una copia completa del database ----------
BACKUP_KINDS = {"auto": "automatico", "manuale": "manuale", "prima-di-importare": "prima di un'importazione",
                "prima-delle-conversazioni": "prima della cronologia delle chat",
                "prima-di-ripristinare": "prima di un ripristino", "life-suite": "di sicurezza"}
BACKUP_RE = re.compile(r"^[a-z\-]+-\d{8}-\d{6}\.db$")


def _backup_when(f):
    """Quando è stato fatto un backup: dalla data nel nome (AAAAMMGG-HHMMSS), altrimenti dalla data del file."""
    m = re.match(r"^.*-(\d{8})-(\d{6})\.db$", f)
    if m:
        return m.group(1) + m.group(2)
    return time.strftime("%Y%m%d%H%M%S", time.localtime(os.path.getmtime(os.path.join(BACKUPS, f))))


def backup(reason="manuale", keep=()):
    """Copia coerente del database (anche mentre il server lavora) grazie all'API di backup di SQLite.
    Poi la pulizia: restano gli ultimi 30 automatici e gli ultimi 30 degli altri, in ordine di data (non di nome).
    Il backup appena fatto e quelli in keep (es. quello che si sta ripristinando) non vengono mai cancellati."""
    dst = os.path.join(BACKUPS, f"{reason}-{time.strftime('%Y%m%d-%H%M%S')}.db")
    with WRITE_LOCK:
        conn().commit()
        b = sqlite3.connect(dst)
        conn().backup(b)
        b.close()
    _ripulisci(dst)              # le sessioni non finiscono mai in un backup
    keep = {os.path.basename(dst), *keep}
    files = sorted((f for f in os.listdir(BACKUPS) if f.endswith(".db")), key=_backup_when)
    auto = [f for f in files if f.startswith("auto-")]
    other = [f for f in files if not f.startswith("auto-")]
    for f in auto[:-KEEP_AUTO_BACKUPS] + other[:-KEEP_OTHER_BACKUPS]:
        if f not in keep:
            os.remove(os.path.join(BACKUPS, f))
    return os.path.basename(dst)


# le chiavi e il PIN che non devono uscire dal Mac: tolti dai backup scaricati (nell'esportazione non ci sono mai stati)
SEGRETI = {"ai": ("api_key", "gemini_key"), "borsa": ("twelvedata_key",)}
SEGRETI_INTERI = ("pin_hash", "pin_salt", "codice_windows")


def _ripulisci(path, chiavi=False):
    """Una copia del database senza le sessioni aperte (con un token si entra senza PIN) e, con chiavi=True (la copia
    che si scarica), senza le chiavi delle API e il PIN. secure_delete + VACUUM: i dati tolti non restano nel file."""
    b = sqlite3.connect(path)
    try:
        b.execute("PRAGMA secure_delete=ON")
        b.execute("DELETE FROM sessions")
        if chiavi:
            try:                                              # dati ricavati: si rifanno dai file, non viaggiano nei backup scaricati
                b.execute("DELETE FROM materiali_indice")
            except sqlite3.OperationalError:                   # un backup di prima di questa tabella non ce l'ha
                pass
            b.executemany("DELETE FROM settings WHERE key=?", [(k,) for k in SEGRETI_INTERI])
            for k, campi in SEGRETI.items():
                r = b.execute("SELECT value FROM settings WHERE key=?", (k,)).fetchone()
                try:
                    v = json.loads(r[0]) if r else None
                except ValueError:
                    v = None
                if isinstance(v, dict):
                    b.execute("UPDATE settings SET value=? WHERE key=?", (json.dumps({**v, **{c: "" for c in campi}}, ensure_ascii=False), k))
                elif r:
                    b.execute("DELETE FROM settings WHERE key=?", (k,))
        b.commit()
        b.execute("VACUUM")
    finally:
        b.close()


def _zip_memoria(z):
    """Le immagini della Memoria (data/memoria: schede, stanze, postazioni) dentro un archivio, sotto memoria/."""
    if not os.path.isdir(MEMORIA):
        return 0
    n = 0
    for root, dirs, files in os.walk(MEMORIA):
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        for name in sorted(files):
            full = os.path.join(root, name)
            if name.startswith(".") or os.path.islink(full) or not os.path.isfile(full):
                continue
            z.write(full, "memoria/" + os.path.relpath(full, MEMORIA).replace(os.sep, "/"), compress_type=zipfile.ZIP_STORED)
            n += 1
    return n


def _zip_allegati(z):
    """Gli allegati della chat (data/allegati) dentro un archivio, sotto allegati/. Solo quelli che hanno una riga."""
    n = 0
    for r in conn().execute("SELECT stored FROM chat_files WHERE conversation_id IS NOT NULL ORDER BY stored"):
        try:
            full = allegato_path(r["stored"])
        except ValueError:
            continue
        if os.path.isfile(full) and not os.path.islink(full):
            z.write(full, "allegati/" + r["stored"], compress_type=zipfile.ZIP_STORED)
            n += 1
    return n


def export_zip(f):
    """L'esportazione completa in un archivio .zip: life-suite.json (lo stesso JSON di sempre, senza chiavi) e le
    immagini della Memoria. f: un file aperto in scrittura binaria."""
    with zipfile.ZipFile(f, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("life-suite.json", json.dumps(export_all(), ensure_ascii=False, indent=1))
        _zip_memoria(z)
        _zip_allegati(z)


def backup_zip(name, f):
    """Il backup da scaricare: un archivio .zip con una copia del database (senza chiavi, PIN e sessioni) e le immagini
    della Memoria di adesso. I backup in data/backups restano database interi (solo senza sessioni)."""
    src = backup_path(name)
    fd, tmp = tempfile.mkstemp(prefix="ls-backup-", suffix=".db")
    os.close(fd)
    try:
        a, b = sqlite3.connect(src), sqlite3.connect(tmp)
        a.backup(b)
        a.close()
        b.close()
        _ripulisci(tmp, chiavi=True)
        with zipfile.ZipFile(f, "w", zipfile.ZIP_DEFLATED) as z:
            z.write(tmp, "life-suite.db")
            _zip_memoria(z)
            _zip_allegati(z)
    finally:
        os.remove(tmp)


MAX_ZIP_JSON = 300 * 1024 * 1024
MAX_ZIP_IMMAGINE = 15 * 1024 * 1024
MAX_ZIP_VOCI = 100_000


def import_zip(path, mode="merge"):
    """(Vedi _import_zip.) Un archivio rovinato, cifrato o con una compressione strana è un errore chiaro, non un 500."""
    try:
        return _import_zip(path, mode)
    except (zipfile.BadZipFile, zipfile.LargeZipFile, NotImplementedError, RuntimeError, EOFError) as e:
        raise ValueError(f"L'archivio .zip è rovinato o non si può leggere ({e})")


def _import_zip(path, mode="merge"):
    """Importa un'esportazione .zip: life-suite.json come import_all e le immagini di memoria/ che mancano in
    data/memoria (solo immagini vere, solo dentro data/memoria; quelle che ci sono già restano). Tutto o niente: se
    l'importazione dei dati fallisce, le immagini appena scritte si tolgono."""
    try:
        z = zipfile.ZipFile(path)
    except zipfile.BadZipFile:
        raise ValueError("Il file non è un archivio .zip valido")
    with z:
        voci = z.infolist()
        if len(voci) > MAX_ZIP_VOCI:
            raise ValueError("L'archivio contiene troppi file")
        try:
            info = z.getinfo("life-suite.json")
        except KeyError:
            raise ValueError("L'archivio non contiene life-suite.json: non è un'esportazione della Life SuiteU")
        if info.file_size > MAX_ZIP_JSON:
            raise ValueError("life-suite.json è troppo grande")
        dati = json_rigoroso(z.read(info))
        if not isinstance(dati, dict) or dati.get("app") != "life-suite":
            raise ValueError("Il file non è un export valido della Life SuiteU")
        nuove = []
        try:
            for i in voci:
                if i.is_dir() or not i.filename.startswith("memoria/") or i.file_size > MAX_ZIP_IMMAGINE:
                    continue
                try:
                    dest = mem_path(i.filename[len("memoria/"):])
                except ValueError:
                    continue
                if os.path.lexists(dest):
                    continue
                corpo = z.read(i)
                if not image_kind(corpo[:32]):
                    continue
                os.makedirs(os.path.dirname(dest), exist_ok=True)
                with open(dest, "xb") as f:
                    f.write(corpo)
                nuove.append(dest)
            # gli allegati della chat: solo quelli elencati nel file (chat_files), solo immagini e PDF veri, solo dentro
            # data/allegati, quelli che ci sono già restano
            elencati = {r["stored"] for r in dati.get("chat_files") or [] if _allegato_importabile(r)}
            for i in voci:
                rel = i.filename[len("allegati/"):] if i.filename.startswith("allegati/") else None
                if i.is_dir() or rel not in elencati or i.file_size > ALLEGATO_MAX["pdf"]:
                    continue
                try:
                    dest = allegato_path(rel)
                except ValueError:
                    continue
                if os.path.lexists(dest):
                    continue
                corpo = z.read(i)
                k = allegato_kind(corpo[:32])
                if not k or (k[0] != "pdf" and len(corpo) > ALLEGATO_MAX["image"]):
                    continue
                os.makedirs(os.path.dirname(dest), exist_ok=True)
                with open(dest, "xb") as f:
                    f.write(corpo)
                nuove.append(dest)
            counts = import_all(dati, mode)
        except Exception:
            for f in nuove:
                try:
                    os.remove(f)
                except OSError:
                    pass
            raise
    counts["immagini"] = len(nuove)
    return counts


def auto_backup_if_needed():
    clean_deleted()   # una volta al giorno (il controllo è ogni ora): i file dei cestini svuotati da più di 30 giorni
    today = time.strftime("%Y%m%d")
    if not any(f.startswith(f"auto-{today}") for f in os.listdir(BACKUPS)):
        return backup("auto")
    return None


def list_backups():
    out = []
    for f in sorted(os.listdir(BACKUPS), reverse=True):
        if not f.endswith(".db"):
            continue
        p = os.path.join(BACKUPS, f)
        m = re.match(r"^(.*)-(\d{8})-(\d{6})\.db$", f)
        kind = m.group(1) if m else "altro"
        when = f"{m.group(2)[:4]}-{m.group(2)[4:6]}-{m.group(2)[6:]}T{m.group(3)[:2]}:{m.group(3)[2:4]}" if m else ""
        out.append({"name": f, "kind": BACKUP_KINDS.get(kind, kind), "auto": kind == "auto", "when": when,
                    "size": os.path.getsize(p)})
    out.sort(key=lambda b: b["when"], reverse=True)
    return out


def backup_path(name):
    if not BACKUP_RE.match(name or ""):
        raise ValueError("Nome del backup non valido")
    p = os.path.join(BACKUPS, name)
    if not os.path.isfile(p):
        raise KeyError("Backup non trovato")
    return p


def _read_backup(path):
    """Il contenuto di un backup, copiato in memoria dopo averlo controllato. ValueError se è vuoto, rovinato o non è
    un database della Life SuiteU: in quel caso non si ripristina niente."""
    try:
        src = sqlite3.connect(path)
        try:
            ok = src.execute("PRAGMA quick_check").fetchone()[0]
            tables = {r[0] for r in src.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if ok != "ok" or not {"settings", "events", "courses"} <= tables:
                raise ValueError
            mem = sqlite3.connect(":memory:")
            src.backup(mem)
            return mem
        finally:
            src.close()
    except (sqlite3.Error, ValueError):
        raise ValueError("Il backup è vuoto o rovinato: non è stato ripristinato niente") from None


def restore_backup(name, esito=None):
    """Riporta il database allo stato del backup. Prima salva lo stato attuale, e mantiene PIN, sessioni e chiavi AI.
    Poi rimette a posto i file che le righe tornate indicano e che nel frattempo erano stati eliminati (D5): da
    trash-files e da trash-files/.eliminati. Se esito è un dizionario, ci scrive file_rimessi e file_mancanti.
    Il backup viene letto e controllato prima del backup di sicurezza, così la pulizia dei backup vecchi non può
    cancellare proprio il file da ripristinare (al suo posto prima veniva copiato un database vuoto)."""
    path = backup_path(name)
    mem = _read_backup(path)
    keep = {k: get_raw(k) for k in ("pin_hash", "pin_salt", "ai", "borsa", "codice_windows")}   # le chiavi di adesso restano
    sessions = [tuple(r) for r in conn().execute("SELECT token, created_at, last_seen FROM sessions")]
    safety = backup("prima-di-ripristinare", keep={name})
    with WRITE_LOCK:
        mem.backup(conn())
        mem.close()
        conn().execute("PRAGMA journal_mode=WAL")
        conn().commit()
    init()  # ricrea eventuali tabelle/colonne più recenti del backup
    with tx():
        # gli indici del backup si riferiscono ai materiali di quel momento: quelli che non ci sono più si tolgono (il resto
        # si controlla da solo, con l'impronta del file, quando serve)
        conn().execute("DELETE FROM materiali_indice WHERE material_id NOT IN (SELECT id FROM materials)")
        for k, v in keep.items():
            if v is None:
                conn().execute("DELETE FROM settings WHERE key=?", (k,))
            else:
                conn().execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (k, json.dumps(v, ensure_ascii=False)))
        conn().execute("DELETE FROM sessions")
        conn().executemany("INSERT INTO sessions VALUES (?,?,?)", sessions)
    rimessi, mancanti = recupera_file_mancanti()
    if esito is not None:
        esito.update({"file_rimessi": rimessi, "file_mancanti": mancanti})
    return safety


def _immagine_scheda_libera(c, r):
    """Vero se l'immagine indicata da una scheda importata è un percorso valido di data/memoria e nessun'altra scheda la
    usa. Un file che non c'è (importazione senza le immagini, su un altro Mac) resta indicato: è solo da ricaricare. Quello
    che non va mai accettato è il file di un'altra scheda, perché eliminando la scheda importata finirebbe nel cestino."""
    try:
        mem_path(r["image"])
    except (ValueError, TypeError):
        return False
    return c.execute("SELECT 1 FROM cards WHERE image=? AND id<>? LIMIT 1", (r["image"], str(r["id"]))).fetchone() is None


# «Unisci» (D7): vince il più recente. Una riga che qui non c'è si aggiunge; una che c'è già si sostituisce solo se quella
# del file ha una data di modifica più recente (a parità o senza data resta la tua). I registri non cambiano mai: si
# aggiunge solo quello che manca (così l'ordine delle valutazioni resta quello di prima)
SOLO_AGGIUNTE = ("card_reviews", "card_links")


def _esito_unione(c, table, r):
    """«aggiunti», «aggiornati» o «tenuti»: cosa succede alla riga r del file con «Unisci»."""
    cur = c.execute(f"SELECT updated_at FROM {table} WHERE id=?", (str(r["id"]),)).fetchone()
    if cur is None:
        return "aggiunti"
    if table in SOLO_AGGIUNTE:
        return "tenuti"
    nuovo = r.get("updated_at")
    if isinstance(nuovo, str) and nuovo[:19] > (cur["updated_at"] or "")[:19]:
        return "aggiornati"
    return "tenuti"


def _unisci_giorno(c, r):
    """Il diario di un giorno con «Unisci»: un giorno che manca si aggiunge; in uno che c'è si riempiono solo i campi
    ancora vuoti, senza cambiare quelli scritti qui."""
    vuoto = lambda v: v is None or v == ""
    cur = c.execute("SELECT * FROM daylog WHERE date=?", (r["date"],)).fetchone()
    if cur is None:
        set_daylog(r["date"], r)
        return "aggiunti"
    da_dare = {k: r[k] for k in ("mood", "energy", "focus", "note") if k in r and vuoto(cur[k]) and not vuoto(r[k])}
    if da_dare:
        set_daylog(r["date"], da_dare)
        return "aggiornati"
    return "tenuti"


def _categorie_mancanti(viste, del_file):
    """Gli eventi importati con «Unisci» portano la loro categoria: se qui non esiste si aggiunge all'elenco (con il
    colore del file, se c'è), altrimenti quegli eventi resterebbero senza colore e senza filtro."""
    attuali = get_settings()["categories"]
    nomi = {x.get("name") for x in attuali if isinstance(x, dict)}
    colori = {x.get("name"): x.get("color") for x in del_file or [] if isinstance(x, dict) and isinstance(x.get("name"), str)}
    nuove = []
    for n in dict.fromkeys(viste):
        if n not in nomi:
            nuove.append({"name": n, "color": colori.get(n) or "#94a3b8"})
    if nuove:
        try:
            set_setting("categories", clean_general("categories", [*attuali, *nuove]))
        except ValueError:
            pass


def import_all(data, mode="merge"):
    if not isinstance(data, dict) or data.get("app") != "life-suite":
        raise ValueError("Il file non è un export valido della Life SuiteU")
    backup("prima-di-importare")
    counts = {}
    # tutta l'importazione è una sola scrittura: se una riga è rotta non cambia niente (prima «Sostituisci» aveva già
    # cancellato tutto e l'app restava vuota)
    with tx() as c:
        # «Unisci»: dal file arrivano solo i messaggi delle conversazioni che qui non ci sono ancora (niente doppioni)
        gia = {r[0] for r in c.execute("SELECT id FROM conversations")} if mode != "replace" else set()
        if mode == "replace":
            for t in EXPORT_TABLES + ["daylog", "chats", "materiali_indice"]:
                c.execute(f"DELETE FROM {t}")
            # l'utilizzo si sostituisce solo se il file lo contiene: un'esportazione di prima non lo cancella
            if isinstance(data.get("uso"), list):
                c.execute("DELETE FROM uso_giorni")
        unione = {"aggiunti": 0, "aggiornati": 0, "tenuti": 0}    # il riepilogo di «Unisci» (D7)
        cat_viste = []                                              # le categorie degli eventi che entrano
        gruppo_imp, in_gruppo = new_group_id(), 0     # «Unisci»: gli eventi nuovi senza gruppo ne formano uno solo
        for t in EXPORT_TABLES:
            rows = data.get(t) or []
            for r in rows:
                # solo id dell'app: un id con «/» o «..» porterebbe i file di un esame fuori da data/uploads
                if isinstance(r, dict) and ID_RE.fullmatch(str(r.get("id") or "")):
                    # un allegato importato deve indicare un file dentro data/allegati e la sua conversazione: senza,
                    # sembrerebbe un allegato «da inviare» e si potrebbe riusare per un altro messaggio
                    if t == "chat_files" and not _allegato_importabile(r):
                        continue
                    # l'immagine di una scheda importata deve essere un percorso valido e non di un'altra scheda: se no,
                    # eliminando la scheda importata il file dell'altra finirebbe nel cestino
                    if t == "cards" and r.get("image") and not _immagine_scheda_libera(c, r):
                        r = {**r, "image": ""}
                    if mode != "replace":
                        esito = _esito_unione(c, t, r)
                        unione[esito] += 1
                        if esito == "tenuti":
                            continue
                        if t == "events" and isinstance(r.get("category"), str) and r["category"]:
                            cat_viste.append(r["category"])
                        if t == "events" and esito == "aggiunti" and not r.get("group_id"):
                            r = {**r, "group_id": gruppo_imp}
                            in_gruppo += 1
                        elif t == "events" and esito == "aggiornati" and not r.get("group_id"):
                            vecchio = c.execute("SELECT group_id FROM events WHERE id=?", (str(r["id"]),)).fetchone()
                            if vecchio and vecchio[0]:       # il file di un'altra epoca non fa perdere il gruppo di prima
                                r = {**r, "group_id": vecchio[0]}
                    insert(t, r, rid=str(r["id"]), keep_ts=True)
            counts[t] = len(rows)
        if in_gruppo == 1:      # un evento da solo non è un gruppo
            c.execute("UPDATE events SET group_id=NULL WHERE group_id=?", (gruppo_imp,))
        for r in data.get("daylog") or []:
            if isinstance(r, dict) and r.get("date"):
                if mode == "replace":
                    set_daylog(r["date"], r)
                else:
                    unione[_unisci_giorno(c, r)] += 1
        _uso_importa(c, data.get("uso"))
        # i messaggi: con «Sostituisci» tutti; con «Unisci» solo quelli delle conversazioni nuove (un file di prima
        # della cronologia, senza conversazioni, con «Unisci» non porta messaggi, come prima)
        msgs = [r for r in data.get("chats") or [] if isinstance(r, dict) and SCOPE_RE.fullmatch(str(r.get("scope") or ""))
                and r.get("role") in ("user", "assistant")]
        if mode != "replace":
            msgs = [r for r in msgs if isinstance(r.get("conversation_id"), str) and r["conversation_id"] not in gia
                    and conv_get(r["conversation_id"])]
        for r in msgs:
            cid = r.get("conversation_id")
            cid = cid if isinstance(cid, str) and ID_RE.fullmatch(cid) and conv_get(cid) else None
            c.execute("INSERT INTO chats (scope, role, content, created_at, conversation_id, model, attachments, thinking) VALUES (?,?,?,?,?,?,?,?)",
                      (r["scope"], r["role"], str(r.get("content", "")), r.get("created_at") or now_iso(), cid,
                       str(r["model"])[:60] if r.get("model") else None, _att_json(r.get("attachments")),
                       str(r["thinking"])[:PENSIERO_MAX] if r.get("thinking") else None))
        # un file di prima della cronologia: i suoi messaggi diventano una conversazione per scope
        migra_conversazioni(fai_backup=False)
        st = data.get("settings") or {}
        if not isinstance(st, dict):
            st = {}
        # «Unisci»: delle impostazioni arrivano solo le voci che qui non ci sono ancora; quelle che hai già restano
        # (prima tornavano tutte a quelle del file). «Sostituisci» le prende tutte
        nuova = lambda k: mode == "replace" or get_raw(k) is None
        for k in ("name", "city", "theme", "categories", "security"):
            if k in st and nuova(k):
                v = st[k]
                if k == "security" and isinstance(v, dict):
                    # «Accesso dalla rete» non arriva da un file: resta com'è su questo Mac
                    v = {**v, "lan": get_settings()["security"].get("lan") is True}
                try:
                    set_setting(k, clean_general(k, v, get_settings().get(k)))
                except ValueError:
                    pass   # un valore del tipo sbagliato non entra: resta quello di prima (S3)
        if mode != "replace":
            _categorie_mancanti(cat_viste, st.get("categories"))
        if isinstance(st.get("widgets"), dict) and nuova("widgets"):
            try:
                set_setting("widgets", clean_widgets(st["widgets"]))
            except ValueError:
                pass
        if isinstance(st.get("studio"), dict) and nuova("studio"):
            import agenda_ai
            set_setting("studio", agenda_ai.pulisci_studio(st["studio"]))
        if isinstance(st.get("memoria"), dict) and nuova("memoria"):
            import memoria
            set_setting("memoria", memoria.clean_settings(st["memoria"]))
        if isinstance(st.get("ai"), dict) and nuova("ai"):
            ai = get_settings()["ai"]
            # né la chiave né dove mandare i dati (fornitore, indirizzo di Ollama): quelli si scelgono solo qui
            ai.update({k: v for k, v in st["ai"].items() if k not in ("api_key", "has_api_key", "provider", "ollama_url", "tasks",
                                                                      "riserva", "riserve", "gemini_key", "has_gemini_key",
                                                                      "gemini_key_fine", "gemini_pagamento", "gemini_avviso_visto")})
            if "tasks" in st["ai"]:
                # i modelli sì, il fornitore no: dove vanno i dati si sceglie solo qui
                ai["tasks"] = {t: {k: v for k, v in x.items() if k != "provider"}
                               for t, x in clean_ai_tasks(st["ai"]["tasks"]).items() if x.get("provider") not in ("ollama", "gemini")}
            set_setting("ai", ai)
    if mode != "replace":
        counts.update(unione)
    return counts
