"""Database locale SQLite della Life Suite.

Niente si perde: le eliminazioni passano dal cestino (tabella `trash`, file in `data/trash-files`)
e ogni giorno viene salvata una copia completa del database in `data/backups`.
"""
import json, os, re, shutil, sqlite3, threading, time, uuid

BASE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("LS_DATA_DIR") or os.path.join(BASE, "data")
DB_PATH = os.path.join(DATA_DIR, "life-suite.db")
UPLOADS = os.path.join(DATA_DIR, "uploads")
BACKUPS = os.path.join(DATA_DIR, "backups")
TRASH_FILES = os.path.join(DATA_DIR, "trash-files")
KEEP_AUTO_BACKUPS = 30     # un backup automatico al giorno, ultimi 30 giorni
KEEP_OTHER_BACKUPS = 30    # backup manuali e di sicurezza (prima di import/ripristino)

# Colonne per tabella. Quelle in JSON_COLS sono salvate come JSON.
TABLES = {
    "events":    ["title", "date", "start", "end", "all_day", "category", "priority", "location", "notes", "links",
                  "done", "course_id"],
    "tasks":     ["title", "notes", "due", "priority", "done", "done_at", "goal_id", "course_id"],
    "goals":     ["title", "description", "deadline", "category", "progress", "status"],
    "courses":   ["name", "code", "professor", "cfu", "color", "semester", "exam_date", "notes", "passed", "grade"],
    "topics":    ["course_id", "title", "notes", "status", "position"],
    "materials": ["course_id", "topic_id", "title", "filename", "stored", "mime", "size", "folder_id", "origin",
                  "source_key"],
    "folders":   ["course_id", "parent_id", "name"],
    "links":     ["course_id", "topic_id", "title", "url"],
    "maps":      ["course_id", "topic_id", "title", "data"],
}
JSON_COLS = {"links", "data"}
INT_COLS = {"all_day", "done", "progress", "cfu", "position", "size", "passed"}
BOOL_COLS = {"all_day", "done", "passed"}

# Colonne aggiunte dopo la prima versione: vengono create se mancano, senza toccare i dati esistenti.
MIGRATIONS = {
    "events": [("done", "INTEGER DEFAULT 0"), ("course_id", "TEXT")],
    "courses": [("passed", "INTEGER DEFAULT 0"), ("grade", "TEXT")],
    # origin = "tutor" per i file creati dal tutor (dispense PDF, grafici salvati); source_key collega una
    # dispensa al messaggio della chat da cui è nata, così il PDF non viene rifatto ogni volta
    "materials": [("folder_id", "TEXT"), ("origin", "TEXT"), ("source_key", "TEXT")],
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
CREATE TABLE IF NOT EXISTS daylog (date TEXT PRIMARY KEY, mood INTEGER, energy INTEGER, focus TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, created_at REAL, last_seen REAL);
CREATE TABLE IF NOT EXISTS trash (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, item_id TEXT, label TEXT,
  payload TEXT NOT NULL, deleted_at TEXT);
"""

_local = threading.local()
WRITE_LOCK = threading.RLock()


def now_iso():
    return time.strftime("%Y-%m-%dT%H:%M:%S")


def new_id():
    return uuid.uuid4().hex[:12]


def conn():
    c = getattr(_local, "conn", None)
    if c is None:
        c = sqlite3.connect(DB_PATH, timeout=15)
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA journal_mode=WAL")
        c.execute("PRAGMA foreign_keys=ON")
        _local.conn = c
    return c


def init():
    for d in (DATA_DIR, UPLOADS, BACKUPS, TRASH_FILES):
        os.makedirs(d, exist_ok=True)
    with WRITE_LOCK:
        conn().executescript(SCHEMA)
        for table, cols in MIGRATIONS.items():
            have = {r["name"] for r in conn().execute(f"PRAGMA table_info({table})")}
            for name, decl in cols:
                if name not in have:
                    conn().execute(f"ALTER TABLE {table} ADD COLUMN {name} {decl}")
        conn().commit()


def row_to_dict(table, row):
    d = dict(row)
    for k in list(d):
        if k in JSON_COLS and isinstance(d[k], str):
            try:
                d[k] = json.loads(d[k])
            except Exception:
                d[k] = [] if k == "links" else {}
        if k in BOOL_COLS:
            d[k] = bool(d[k])
    return d


def _clean(table, data):
    out = {}
    for col in TABLES[table]:
        if col in data:
            v = data[col]
            if col in JSON_COLS:
                v = json.dumps(v if v is not None else ([] if col == "links" else {}), ensure_ascii=False)
            elif col in INT_COLS:
                try:
                    v = int(v) if v not in (None, "") else None
                except (TypeError, ValueError):
                    v = None
            elif v is not None:
                v = str(v)[:50000]
            out[col] = v
    return out


def list_rows(table, where="", params=(), order="created_at"):
    q = f"SELECT * FROM {table}" + (f" WHERE {where}" if where else "") + f" ORDER BY {order}"
    return [row_to_dict(table, r) for r in conn().execute(q, params)]


def get_row(table, rid):
    r = conn().execute(f"SELECT * FROM {table} WHERE id=?", (rid,)).fetchone()
    return row_to_dict(table, r) if r else None


def insert(table, data, rid=None):
    d = _clean(table, data)
    d["id"] = rid or data.get("id") or new_id()
    ts = now_iso()
    d.setdefault("created_at", data.get("created_at") or ts)
    d["updated_at"] = ts
    cols = ",".join(d)
    with WRITE_LOCK:
        conn().execute(f"INSERT OR REPLACE INTO {table} ({cols}) VALUES ({','.join('?' * len(d))})", list(d.values()))
        conn().commit()
    return get_row(table, d["id"])


def update(table, rid, data):
    d = _clean(table, data)
    if table == "tasks" and "done" in data:
        d["done_at"] = now_iso() if data["done"] else None
    if not d:
        return get_row(table, rid)
    d["updated_at"] = now_iso()
    sets = ",".join(f"{k}=?" for k in d)
    with WRITE_LOCK:
        conn().execute(f"UPDATE {table} SET {sets} WHERE id=?", list(d.values()) + [rid])
        conn().commit()
    return get_row(table, rid)


def delete(table, rid):
    with WRITE_LOCK:
        conn().execute(f"DELETE FROM {table} WHERE id=?", (rid,))
        conn().commit()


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
    "ai": {"provider": "claude_code", "claude_code_model": "opus", "api_model": "claude-opus-5-5", "effort": "medium",
           "api_key": "", "ollama_url": "http://localhost:11434", "ollama_model": "llama3.1"},
    "security": {"autolock_min": 15},
}


def get_settings():
    s = json.loads(json.dumps(DEFAULT_SETTINGS))
    for r in conn().execute("SELECT key, value FROM settings"):
        try:
            v = json.loads(r["value"])
        except Exception:
            continue
        if isinstance(s.get(r["key"]), dict) and isinstance(v, dict):
            s[r["key"]].update(v)
        else:
            s[r["key"]] = v
    return s


def set_setting(key, value):
    with WRITE_LOCK:
        conn().execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                       (key, json.dumps(value, ensure_ascii=False)))
        conn().commit()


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
    for k in [k for k in s if k.startswith("_") or k in ("pin_hash", "pin_salt")]:
        s.pop(k, None)
    s["pin_set"] = bool(get_raw("pin_hash"))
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
    with WRITE_LOCK:
        conn().execute("INSERT OR REPLACE INTO daylog (date, mood, energy, focus, note) VALUES (?,?,?,?,?)",
                       (date, cur["mood"], cur["energy"], cur["focus"], cur["note"]))
        conn().commit()
    return cur


# ---------- chat AI ----------
def chat_history(scope, limit=30):
    rows = conn().execute("SELECT role, content, created_at FROM chats WHERE scope=? ORDER BY id DESC LIMIT ?",
                          (scope, limit)).fetchall()
    return [dict(r) for r in reversed(rows)]


def chat_add(scope, role, content):
    with WRITE_LOCK:
        conn().execute("INSERT INTO chats (scope, role, content, created_at) VALUES (?,?,?,?)",
                       (scope, role, content, now_iso()))
        conn().commit()


# ---------- cestino: nessuna eliminazione è definitiva finché non svuoti il cestino ----------
KIND_LABEL = {"events": "Evento", "tasks": "Attività", "goals": "Obiettivo", "courses": "Esame", "topics": "Argomento",
              "materials": "Materiale", "links": "Link", "maps": "Mappa concettuale", "chat": "Conversazione AI",
              "folders": "Cartella"}


def _trash_insert(c, kind, item_id, label, payload):
    cur = c.execute("INSERT INTO trash (kind, item_id, label, payload, deleted_at) VALUES (?,?,?,?,?)",
                    (kind, item_id, str(label or "")[:200], json.dumps(payload, ensure_ascii=False), now_iso()))
    return cur.lastrowid


def soft_delete(table, rid):
    """Sposta un elemento (e ciò che dipende da lui) nel cestino. Restituisce l'id del cestino."""
    row = get_row(table, rid)
    if not row:
        return None
    c = conn()
    rows, relink, chats = [(table, row)], [], []
    ids_of = lambda t, col, val: [r[0] for r in c.execute(f"SELECT id FROM {t} WHERE {col}=?", (val,))]
    if table == "courses":
        for t in ("topics", "links", "maps", "materials", "folders"):
            rows += [(t, r) for r in list_rows(t, "course_id=?", (rid,))]
        for t in ("tasks", "events"):
            ids = ids_of(t, "course_id", rid)
            if ids:
                relink.append({"table": t, "col": "course_id", "value": rid, "ids": ids})
        chats = [dict(r) for r in c.execute("SELECT scope, role, content, created_at FROM chats WHERE scope=? ORDER BY id",
                                            (f"course:{rid}",))]
    elif table == "topics":
        for t in ("materials", "links", "maps"):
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
    # i file caricati vengono spostati, non cancellati
    files = []
    for t, r in rows:
        if t == "materials" and r.get("stored"):
            src, dst = os.path.join(UPLOADS, r["stored"]), os.path.join(TRASH_FILES, r["stored"])
            if os.path.isfile(src):
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                shutil.move(src, dst)
                files.append(r["stored"])
    label = row.get("title") or row.get("name") or row.get("filename") or row.get("url") or rid
    payload = {"rows": [{"table": t, "data": r} for t, r in rows], "relink": relink, "chats": chats, "files": files}
    with WRITE_LOCK:
        tid = _trash_insert(c, table, rid, label, payload)
        for t, r in rows:
            c.execute(f"DELETE FROM {t} WHERE id=?", (r["id"],))
        for rl in relink:
            c.execute(f"UPDATE {rl['table']} SET {rl['col']}=NULL WHERE {rl['col']}=?", (rl["value"],))
        if table == "courses":
            c.execute("DELETE FROM chats WHERE scope=?", (f"course:{rid}",))
        c.commit()
    return tid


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


def trash_chat(scope, label):
    """'Nuova conversazione': la conversazione precedente va nel cestino invece di sparire."""
    c = conn()
    chats = [dict(r) for r in c.execute("SELECT scope, role, content, created_at FROM chats WHERE scope=? ORDER BY id", (scope,))]
    if not chats:
        return None
    with WRITE_LOCK:
        tid = _trash_insert(c, "chat", scope, label, {"rows": [], "relink": [], "chats": chats, "files": []})
        c.execute("DELETE FROM chats WHERE scope=?", (scope,))
        c.commit()
    return tid


def list_trash():
    out = []
    for r in conn().execute("SELECT * FROM trash ORDER BY id DESC"):
        p = json.loads(r["payload"])
        extra = {}
        for item in p.get("rows", [])[1:]:
            extra[item["table"]] = extra.get(item["table"], 0) + 1
        out.append({"id": r["id"], "kind": r["kind"], "kind_label": KIND_LABEL.get(r["kind"], r["kind"]),
                    "label": r["label"], "deleted_at": r["deleted_at"], "extra": extra,
                    "messages": len(p.get("chats", [])), "files": len(p.get("files", []))})
    return out


def restore_trash(tid):
    r = conn().execute("SELECT * FROM trash WHERE id=?", (tid,)).fetchone()
    if not r:
        raise KeyError("Elemento non presente nel cestino")
    p = json.loads(r["payload"])
    for stored in p.get("files", []):
        src, dst = os.path.join(TRASH_FILES, stored), os.path.join(UPLOADS, stored)
        if os.path.isfile(src):
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.move(src, dst)
    with WRITE_LOCK:
        c = conn()
        for item in p.get("rows", []):
            insert(item["table"], item["data"], rid=item["data"]["id"])
        for rl in p.get("relink", []):
            ids = rl["ids"]
            c.execute(f"UPDATE {rl['table']} SET {rl['col']}=? WHERE {rl['col']} IS NULL AND id IN ({','.join('?' * len(ids))})",
                      [rl["value"], *ids])
        for ch in p.get("chats", []):
            c.execute("INSERT INTO chats (scope, role, content, created_at) VALUES (?,?,?,?)",
                      (ch["scope"], ch["role"], ch["content"], ch.get("created_at")))
        c.execute("DELETE FROM trash WHERE id=?", (tid,))
        c.commit()
    return {"kind": r["kind"], "item_id": r["item_id"]}


def purge_trash(tid=None):
    """Eliminazione definitiva: solo quando svuoti il cestino tu."""
    rows = conn().execute("SELECT * FROM trash" + (" WHERE id=?" if tid else ""), (tid,) if tid else ()).fetchall()
    for r in rows:
        for stored in json.loads(r["payload"]).get("files", []):
            f = os.path.join(TRASH_FILES, stored)
            if os.path.isfile(f):
                os.remove(f)
    with WRITE_LOCK:
        conn().execute("DELETE FROM trash" + (" WHERE id=?" if tid else ""), (tid,) if tid else ())
        conn().commit()
    return len(rows)


# ---------- export / import ----------
EXPORT_TABLES = ["events", "tasks", "goals", "courses", "topics", "links", "folders", "materials", "maps"]


def export_all():
    s = public_settings()
    s.pop("pin_set", None)
    out = {"app": "life-suite", "version": 1, "exported_at": now_iso(), "settings": s}
    for t in EXPORT_TABLES:
        out[t] = list_rows(t)
    out["daylog"] = [dict(r) for r in conn().execute("SELECT * FROM daylog")]
    out["chats"] = [dict(r) for r in conn().execute("SELECT scope, role, content, created_at FROM chats ORDER BY id")]
    return out


# ---------- backup: una copia completa del database ----------
BACKUP_KINDS = {"auto": "automatico", "manuale": "manuale", "prima-di-importare": "prima di un'importazione",
                "prima-di-ripristinare": "prima di un ripristino", "life-suite": "di sicurezza"}
BACKUP_RE = re.compile(r"^[a-z\-]+-\d{8}-\d{6}\.db$")


def backup(reason="manuale"):
    """Copia coerente del database (anche mentre il server lavora) grazie all'API di backup di SQLite."""
    dst = os.path.join(BACKUPS, f"{reason}-{time.strftime('%Y%m%d-%H%M%S')}.db")
    with WRITE_LOCK:
        conn().commit()
        b = sqlite3.connect(dst)
        conn().backup(b)
        b.close()
    files = sorted(f for f in os.listdir(BACKUPS) if f.endswith(".db"))
    auto = [f for f in files if f.startswith("auto-")]
    other = [f for f in files if not f.startswith("auto-")]
    for f in auto[:-KEEP_AUTO_BACKUPS] + other[:-KEEP_OTHER_BACKUPS]:
        os.remove(os.path.join(BACKUPS, f))
    return os.path.basename(dst)


def auto_backup_if_needed():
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


def restore_backup(name):
    """Riporta il database allo stato del backup. Prima salva lo stato attuale, e mantiene PIN, sessioni e chiavi AI."""
    path = backup_path(name)
    keep = {k: get_raw(k) for k in ("pin_hash", "pin_salt", "ai")}
    sessions = [tuple(r) for r in conn().execute("SELECT token, created_at, last_seen FROM sessions")]
    safety = backup("prima-di-ripristinare")
    with WRITE_LOCK:
        src = sqlite3.connect(path)
        src.backup(conn())
        src.close()
        conn().execute("PRAGMA journal_mode=WAL")
        conn().commit()
    init()  # ricrea eventuali tabelle/colonne più recenti del backup
    with WRITE_LOCK:
        for k, v in keep.items():
            if v is None:
                conn().execute("DELETE FROM settings WHERE key=?", (k,))
            else:
                conn().execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (k, json.dumps(v, ensure_ascii=False)))
        conn().execute("DELETE FROM sessions")
        conn().executemany("INSERT INTO sessions VALUES (?,?,?)", sessions)
        conn().commit()
    return safety


def import_all(data, mode="merge"):
    if not isinstance(data, dict) or data.get("app") != "life-suite":
        raise ValueError("Il file non è un export valido della Life Suite")
    backup("prima-di-importare")
    counts = {}
    with WRITE_LOCK:
        c = conn()
        if mode == "replace":
            for t in EXPORT_TABLES + ["daylog", "chats"]:
                c.execute(f"DELETE FROM {t}")
            c.commit()
        for t in EXPORT_TABLES:
            rows = data.get(t) or []
            for r in rows:
                if isinstance(r, dict) and r.get("id"):
                    insert(t, r, rid=str(r["id"]))
            counts[t] = len(rows)
        for r in data.get("daylog") or []:
            if isinstance(r, dict) and r.get("date"):
                set_daylog(r["date"], r)
        if mode == "replace":
            for r in data.get("chats") or []:
                if isinstance(r, dict) and r.get("scope") and r.get("role") in ("user", "assistant"):
                    c.execute("INSERT INTO chats (scope, role, content, created_at) VALUES (?,?,?,?)",
                              (r["scope"], r["role"], str(r.get("content", "")), r.get("created_at") or now_iso()))
            c.commit()
        st = data.get("settings") or {}
        for k in ("name", "city", "theme", "categories", "security"):
            if k in st:
                set_setting(k, st[k])
        if isinstance(st.get("ai"), dict):
            ai = get_settings()["ai"]
            ai.update({k: v for k, v in st["ai"].items() if k not in ("api_key", "has_api_key")})
            set_setting("ai", ai)
    return counts
