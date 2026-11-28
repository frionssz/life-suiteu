#!/usr/bin/env python3
"""Life Suite - server locale.

Avvio:  ./avvia.command   (oppure: .venv/bin/python server.py)
Apri:   http://localhost:8790
"""
import hashlib, hmac, ipaddress, json, mimetypes, os, re, secrets, socket, sys, threading, time, urllib.parse, urllib.request
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from http.cookies import SimpleCookie

import ai
import db
import pdf

PORT = int(os.environ.get("PORT", 8790))
HOST = os.environ.get("HOST", "0.0.0.0")
STATIC = os.path.join(db.BASE, "static")
MAX_UPLOAD = 200 * 1024 * 1024
COOKIE = "ls_session"
FAILS = {}  # ip -> [count, until]
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")


# ---------------------------------------------------------------- sicurezza
def hash_pin(pin, salt):
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), 240_000).hex()


def pin_set():
    return bool(db.get_raw("pin_hash"))


def session_ttl():
    m = int(db.get_settings()["security"].get("autolock_min") or 0)
    return m * 60 if m > 0 else 12 * 3600


def valid_session(token):
    if not token:
        return False
    r = db.conn().execute("SELECT last_seen FROM sessions WHERE token=?", (token,)).fetchone()
    if not r:
        return False
    if time.time() - r["last_seen"] > session_ttl():
        with db.WRITE_LOCK:
            db.conn().execute("DELETE FROM sessions WHERE token=?", (token,))
            db.conn().commit()
        return False
    with db.WRITE_LOCK:
        db.conn().execute("UPDATE sessions SET last_seen=? WHERE token=?", (time.time(), token))
        db.conn().commit()
    return True


def is_local(ip):
    try:
        return ipaddress.ip_address(ip).is_loopback
    except ValueError:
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
COLLECTIONS = set(db.TABLES)


class Handler(BaseHTTPRequestHandler):
    server_version = "LifeSuite/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        if os.environ.get("LS_DEBUG"):
            sys.stderr.write("%s - %s\n" % (self.client_address[0], fmt % args))

    # ---- helpers
    @property
    def ip(self):
        return self.client_address[0]

    def cookie_token(self):
        c = SimpleCookie(self.headers.get("Cookie") or "")
        return c[COOKIE].value if COOKIE in c else None

    def send_json(self, code, obj, headers=None):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def err(self, code, msg, extra=None):
        self.send_json(code, {"error": msg, **(extra or {})})

    def body_json(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 20 * 1024 * 1024:
            raise ValueError("Richiesta troppo grande")
        raw = self.rfile.read(n) if n else b""
        return json.loads(raw or b"{}")

    def send_file(self, path, download_name=None, cache=True):
        if not os.path.isfile(path):
            return self.err(404, "File non trovato")
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        size = os.path.getsize(path)
        self.send_response(200)
        self.send_header("Content-Type", ctype + ("; charset=utf-8" if ctype.startswith("text/") else ""))
        self.send_header("Content-Length", str(size))
        self.send_header("Cache-Control", "no-cache" if cache else "no-store")
        if download_name:
            q = urllib.parse.quote(download_name)
            self.send_header("Content-Disposition", f"inline; filename*=UTF-8''{q}")
        self.end_headers()
        with open(path, "rb") as f:
            while chunk := f.read(256 * 1024):
                self.wfile.write(chunk)

    def authorized(self):
        if not pin_set():
            return is_local(self.ip)
        return valid_session(self.cookie_token())

    def deny(self):
        if not pin_set() and not is_local(self.ip):
            return self.err(403, "Per usare la Life Suite da un altro dispositivo imposta prima un PIN dal Mac.",
                            {"code": "pin_required_for_lan"})
        return self.err(401, "Bloccata", {"code": "locked"})

    # ---- routing
    def route(self, method):
        u = urllib.parse.urlparse(self.path)
        path, qs = u.path, urllib.parse.parse_qs(u.query)
        q = {k: v[0] for k, v in qs.items()}
        if path.startswith("/_print/") and method == "GET":
            return self.print_page(path[len("/_print/"):])
        if not path.startswith("/api/"):
            if method != "GET":
                return self.err(405, "Metodo non consentito")
            return self.static(path)
        parts = [p for p in path[5:].split("/") if p]
        try:
            if parts and parts[0] == "auth":
                return self.auth(method, parts[1:] if len(parts) > 1 else [""])
            if not self.authorized():
                return self.deny()
            return self.api(method, parts, q)
        except ai.AIError as e:
            return self.err(502, str(e))
        except (ValueError, KeyError, TypeError) as e:
            return self.err(400, f"Richiesta non valida: {e}")
        except BrokenPipeError:
            pass

    def static(self, path):
        if path in ("/", ""):
            path = "/index.html"
        full = os.path.normpath(os.path.join(STATIC, path.lstrip("/")))
        if not full.startswith(STATIC) or not os.path.isfile(full):
            full = os.path.join(STATIC, "index.html")
        return self.send_file(full)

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
        self.send_header("Content-Security-Policy", pdf.PRINT_CSP)
        self.end_headers()
        self.wfile.write(body)

    # ---- autenticazione
    def auth(self, method, parts):
        action = parts[0]
        if action == "status" and method == "GET":
            return self.send_json(200, {"pin_set": pin_set(), "unlocked": self.authorized(),
                                        "local": is_local(self.ip)})
        if action == "unlock" and method == "POST":
            f = FAILS.get(self.ip, [0, 0])
            if f[1] > time.time():
                return self.err(429, f"Troppi tentativi. Riprova tra {int(f[1] - time.time())} secondi.")
            pin = str(self.body_json().get("pin", ""))
            h, salt = db.get_raw("pin_hash"), db.get_raw("pin_salt")
            if not h:
                return self.send_json(200, {"ok": True})
            if not hmac.compare_digest(hash_pin(pin, salt), h):
                f[0] += 1
                if f[0] >= 5:
                    f[0], f[1] = 0, time.time() + 60
                FAILS[self.ip] = f
                return self.err(403, "PIN errato")
            FAILS.pop(self.ip, None)
            token = secrets.token_urlsafe(32)
            with db.WRITE_LOCK:
                db.conn().execute("INSERT INTO sessions VALUES (?,?,?)", (token, time.time(), time.time()))
                db.conn().execute("DELETE FROM sessions WHERE last_seen < ?", (time.time() - 7 * 86400,))
                db.conn().commit()
            return self.send_json(200, {"ok": True},
                                  {"Set-Cookie": f"{COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict"})
        if action == "lock" and method == "POST":
            t = self.cookie_token()
            if t:
                with db.WRITE_LOCK:
                    db.conn().execute("DELETE FROM sessions WHERE token=?", (t,))
                    db.conn().commit()
            return self.send_json(200, {"ok": True}, {"Set-Cookie": f"{COOKIE}=; Path=/; Max-Age=0"})
        if action == "pin" and method == "POST":
            if not self.authorized():
                return self.deny()
            b = self.body_json()
            if pin_set():
                cur = str(b.get("current", ""))
                if not hmac.compare_digest(hash_pin(cur, db.get_raw("pin_salt")), db.get_raw("pin_hash")):
                    return self.err(403, "PIN attuale errato")
            new = str(b.get("new", ""))
            if new == "":
                with db.WRITE_LOCK:
                    db.conn().execute("DELETE FROM settings WHERE key IN ('pin_hash','pin_salt')")
                    db.conn().execute("DELETE FROM sessions")
                    db.conn().commit()
                return self.send_json(200, {"ok": True, "pin_set": False})
            if not re.fullmatch(r"\d{4,8}", new):
                return self.err(400, "Il PIN deve avere da 4 a 8 cifre")
            salt = secrets.token_hex(16)
            db.set_setting("pin_salt", salt)
            db.set_setting("pin_hash", hash_pin(new, salt))
            token = secrets.token_urlsafe(32)
            with db.WRITE_LOCK:
                db.conn().execute("DELETE FROM sessions")
                db.conn().execute("INSERT INTO sessions VALUES (?,?,?)", (token, time.time(), time.time()))
                db.conn().commit()
            return self.send_json(200, {"ok": True, "pin_set": True},
                                  {"Set-Cookie": f"{COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict"})
        return self.err(404, "Non trovato")

    # ---- API
    def api(self, method, parts, q):
        head = parts[0] if parts else ""

        if head == "bootstrap" and method == "GET":
            today = time.strftime("%Y-%m-%d")
            out = {"settings": db.public_settings(), "today": db.get_daylog(today), "ai": ai.status(),
                   "server": {"lan_ip": lan_ip() if HOST == "0.0.0.0" else None, "port": PORT}}
            for t in ("events", "tasks", "goals", "courses", "topics", "links", "folders", "materials"):
                out[t] = db.list_rows(t)
            out["maps"] = db.list_rows("maps", order="created_at DESC")
            return self.send_json(200, out)

        if head == "settings" and method == "PUT":
            b = self.body_json()
            for k in ("name", "city", "theme", "categories", "security"):
                if k in b:
                    db.set_setting(k, b[k])
            if isinstance(b.get("ai"), dict):
                cur = db.get_settings()["ai"]
                new = dict(b["ai"])
                new.pop("has_api_key", None)
                if not new.get("api_key"):
                    new.pop("api_key", None)  # campo vuoto = non cambiare
                if b["ai"].get("clear_api_key"):
                    new["api_key"] = ""
                new.pop("clear_api_key", None)
                cur.update(new)
                db.set_setting("ai", cur)
            return self.send_json(200, db.public_settings())

        if head == "daylog":
            date = parts[1] if len(parts) > 1 else time.strftime("%Y-%m-%d")
            if method == "GET":
                return self.send_json(200, db.get_daylog(date))
            if method == "PUT":
                return self.send_json(200, db.set_daylog(date, self.body_json()))

        if head == "weather" and method == "GET":
            try:
                return self.send_json(200, weather(force="refresh" in q))
            except Exception as e:
                return self.err(502, f"Meteo non disponibile: {e}")

        if head == "geocode" and method == "GET":
            try:
                return self.send_json(200, geocode(q.get("q", "")))
            except Exception as e:
                return self.err(502, f"Ricerca città non riuscita: {e}")

        if head == "export" and method == "GET":
            data = json.dumps(db.export_all(), ensure_ascii=False, indent=2).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Content-Disposition",
                             f"attachment; filename=life-suite-{time.strftime('%Y-%m-%d')}.json")
            self.end_headers()
            self.wfile.write(data)
            return

        if head == "import" and method == "POST":
            b = self.body_json()
            mode = b.get("mode", "merge")
            if mode not in ("merge", "replace"):
                return self.err(400, "Modalità di importazione non valida")
            counts = db.import_all(b.get("data"), mode)
            return self.send_json(200, {"ok": True, "counts": counts})

        if head == "upload" and method == "POST":
            return self.upload(q)

        if head == "files" and method == "GET" and len(parts) > 1:
            m = db.get_row("materials", parts[1])
            if not m:
                return self.err(404, "Materiale non trovato")
            return self.send_file(os.path.join(db.UPLOADS, m["stored"]), m.get("filename"))

        if head == "background":
            bg = os.path.join(db.UPLOADS, "_background")
            if method == "GET":
                return self.send_file(bg, cache=False) if os.path.exists(bg) else self.err(404, "Nessuno sfondo")
            if method == "POST":
                n = int(self.headers.get("Content-Length") or 0)
                if n > 15 * 1024 * 1024:
                    return self.err(413, "Immagine troppo grande (max 15 MB)")
                with open(bg, "wb") as f:
                    f.write(self.rfile.read(n))
                return self.send_json(200, {"ok": True})
            if method == "DELETE":
                if os.path.exists(bg):
                    os.remove(bg)
                return self.send_json(200, {"ok": True})

        if head == "ai":
            return self.ai_api(method, parts[1:], q)

        if head == "trash":
            return self.trash_api(method, parts[1:])

        if head == "backups":
            return self.backups_api(method, parts[1:])

        if head in COLLECTIONS:
            return self.crud(method, head, parts[1] if len(parts) > 1 else None, q)

        return self.err(404, "Non trovato")

    def crud(self, method, table, rid, q):
        if method == "GET":
            if rid:
                r = db.get_row(table, rid)
                return self.send_json(200, r) if r else self.err(404, "Non trovato")
            return self.send_json(200, db.list_rows(table))
        if method == "POST":
            b = self.body_json()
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

    def trash_api(self, method, parts):
        tid = int(parts[0]) if parts and parts[0].isdigit() else None
        if method == "GET" and tid is None:
            return self.send_json(200, db.list_trash())
        if method == "POST" and tid and len(parts) > 1 and parts[1] == "restore":
            try:
                return self.send_json(200, {"ok": True, **db.restore_trash(tid)})
            except KeyError as e:
                return self.err(404, str(e.args[0]))
        if method == "DELETE":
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
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(os.path.getsize(path)))
            self.send_header("Content-Disposition", f"attachment; filename={name}")
            self.end_headers()
            with open(path, "rb") as f:
                self.wfile.write(f.read())
            return
        if method == "POST" and len(parts) > 1 and parts[1] == "restore":
            return self.send_json(200, {"ok": True, "safety_backup": db.restore_backup(name)})
        return self.err(404, "Non trovato")

    def upload(self, q):
        course_id = q.get("course_id")
        if not course_id or not db.get_row("courses", course_id):
            return self.err(400, "Corso mancante")
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > MAX_UPLOAD:
            return self.err(413, "File vuoto o troppo grande (max 200 MB)")
        name = urllib.parse.unquote(self.headers.get("X-Filename") or "file")
        safe = re.sub(r"[^\w.\- ]+", "_", os.path.basename(name))[:120] or "file"
        folder = os.path.join(db.UPLOADS, course_id)
        os.makedirs(folder, exist_ok=True)
        stored = f"{course_id}/{db.new_id()}_{safe}"
        dest = os.path.join(db.UPLOADS, stored)
        left = n
        with open(dest, "wb") as f:
            while left > 0:
                chunk = self.rfile.read(min(left, 256 * 1024))
                if not chunk:
                    break
                f.write(chunk)
                left -= len(chunk)
        mime = self.headers.get("X-Mime") or mimetypes.guess_type(safe)[0] or "application/octet-stream"
        # ogni materiale appartiene a un solo esame: l'argomento deve essere di quello stesso esame
        topic = db.get_row("topics", q.get("topic_id")) if q.get("topic_id") else None
        topic_id = topic["id"] if topic and topic["course_id"] == course_id else None
        # e la cartella, se c'è, deve essere dello stesso esame
        fold = db.get_row("folders", q.get("folder_id")) if q.get("folder_id") else None
        folder_id = fold["id"] if fold and fold["course_id"] == course_id else None
        m = db.insert("materials", {"course_id": course_id, "topic_id": topic_id, "folder_id": folder_id,
                                    "title": q.get("title") or os.path.splitext(name)[0], "filename": name,
                                    "stored": stored, "mime": mime, "size": n - left,
                                    # i grafici e i disegni salvati dalla chat del tutor
                                    "origin": "tutor" if q.get("origin") == "tutor" else None})
        return self.send_json(201, m)

    # ---- AI
    def ai_api(self, method, parts, q):
        action = parts[0] if parts else ""
        if action == "status":
            return self.send_json(200, ai.status())
        if action == "models" and method == "GET":
            return self.send_json(200, ai.models())
        if action == "history":
            scope = q.get("scope", "global")
            if method == "GET":
                return self.send_json(200, db.chat_history(scope, 200))
            if method == "DELETE":
                label = "Assistente AI"
                if scope.startswith("course:"):
                    c = db.get_row("courses", scope.split(":", 1)[1])
                    label = f"Tutor di {c['name']}" if c else "Tutor"
                return self.send_json(200, {"ok": True, "trash_id": db.trash_chat(scope, label)})
        if action == "chat" and method == "POST":
            return self.ai_chat(self.body_json())
        if action == "generate" and method == "POST":
            b = self.body_json()
            data = ai.generate(b.get("kind"), b.get("course_id"), b.get("topic_id"), b.get("extra", ""),
                               b.get("material_ids") or [], int(b.get("n") or 8))
            if b.get("kind") == "map":
                topic = db.get_row("topics", b["topic_id"]) if b.get("topic_id") else None
                title = data.get("title") or (topic["title"] if topic else "Mappa del corso")
                saved = db.insert("maps", {"course_id": b["course_id"], "topic_id": b.get("topic_id"),
                                           "title": title, "data": data})
                return self.send_json(200, {"map": saved})
            return self.send_json(200, {"data": data})
        if action == "pdf" and method == "POST":
            return self.ai_pdf(self.body_json())
        if action == "test" and method == "POST":
            text = ai.complete("Rispondi in modo brevissimo.", "Scrivi solo: 'Connessione riuscita' e una emoji.")
            return self.send_json(200, {"ok": True, "reply": text.strip(), "status": ai.status()})
        return self.err(404, "Non trovato")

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
        os.makedirs(os.path.join(db.UPLOADS, course["id"]), exist_ok=True)
        stored = f"{course['id']}/{db.new_id()}_{safe}.pdf"
        with open(os.path.join(db.UPLOADS, stored), "wb") as f:
            f.write(data)
        m = db.insert("materials", {"course_id": course["id"], "title": title, "filename": f"{safe}.pdf",
                                    "stored": stored, "mime": "application/pdf", "size": len(data),
                                    "origin": "tutor", "source_key": key})
        return self.send_json(201, m)

    def ai_chat(self, b):
        scope = b.get("scope") or "global"
        message = str(b.get("message") or "").strip()
        if not message:
            return self.err(400, "Messaggio vuoto")
        if scope.startswith("course:"):
            system, mats = ai.course_context(scope.split(":", 1)[1], b.get("material_ids") or [])
            snapshot = ""
        else:
            # lo stato di oggi riletto adesso dal database: prevale su ciò che dice la conversazione salvata
            system, mats, snapshot = ai.global_context(), [], ai.today_snapshot()
        history = db.chat_history(scope, 20)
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
        try:
            emit({"t": "start"})
            for piece in ai.stream(system, history, message, mats, snapshot):
                parts.append(piece)
                emit({"t": "delta", "text": piece})
            full = "".join(parts).strip()
            db.chat_add(scope, "user", message)
            db.chat_add(scope, "assistant", full)
            emit({"t": "done", "status": ai.status()})
        except ai.AIError as e:
            emit({"t": "error", "msg": str(e)})
        except (BrokenPipeError, ConnectionResetError):
            if parts:
                db.chat_add(scope, "user", message)
                db.chat_add(scope, "assistant", "".join(parts).strip() + " …")
        except Exception as e:
            try:
                emit({"t": "error", "msg": f"Errore inatteso: {e}"})
            except Exception:
                pass

    def do_GET(self): self.route("GET")
    def do_POST(self): self.route("POST")
    def do_PUT(self): self.route("PUT")
    def do_DELETE(self): self.route("DELETE")


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return None


def backup_loop():
    """Un backup completo del database ogni giorno (controlla ogni ora)."""
    while True:
        try:
            name = db.auto_backup_if_needed()
            if name:
                print(f"    Backup automatico salvato: {name}", flush=True)
        except Exception as e:
            print(f"    Backup automatico non riuscito: {e}", flush=True)
        time.sleep(3600)


def main():
    db.init()
    threading.Thread(target=backup_loop, daemon=True).start()
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    ip = lan_ip()
    print("\n  ✦ Life Suite è attiva", flush=True)
    print(f"    Su questo Mac:   http://localhost:{PORT}", flush=True)
    if ip and HOST == "0.0.0.0":
        print(f"    In rete locale:  http://{ip}:{PORT}  (richiede un PIN impostato)", flush=True)
    print(f"    Database:        {db.DB_PATH}", flush=True)
    print("    Per fermarla premi Ctrl+C\n", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n  Life Suite fermata.")


if __name__ == "__main__":
    main()
