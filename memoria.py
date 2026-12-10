"""Il secondo cervello della Life SuiteU: schede di studio e ripasso dilazionato.

Una scheda appartiene sempre a un esame. Può essere un «concetto» (titolo, poi essenza e contenuto) o una «domanda»
(fronte e retro). Il ripasso usa FSRS semplificato (lo stesso modello di Anki, con i pesi di base e senza ottimizzatore):
per ogni scheda stima stabilità (quanti giorni il ricordo resta sopra la ritenzione obiettivo) e difficoltà, e la
ripropone quando la probabilità di ricordarla scende alla ritenzione scelta (di base 90%).

Il calcolo sta solo qui: il browser (sessione di ripasso, palazzi della memoria) chiede al server le date e l'anteprima
degli intervalli da scrivere sui quattro pulsanti. Il giorno di studio cambia alle 4 di notte, così una sessione dopo
mezzanotte conta ancora per il giorno prima.
"""
import datetime, hashlib, json, math, os, re, time

import db

# ---------------------------------------------------------------- impostazioni
DEFAULTS = {"nuove_al_giorno": 20, "ritenzione": 0.9, "max_intervallo": 365}
ROLLOVER_H = 4          # il giorno di studio comincia alle 4
MATURE = 21             # «padroneggiata»: intervallo di almeno 21 giorni
KINDS = ("concetto", "domanda")
STATI = {"nuove", "da_ripassare", "in_corso", "padroneggiate", "sospese"}
MAX_IMAGE = 15 * 1024 * 1024
RATINGS = {1: "Di nuovo", 2: "Difficile", 3: "Bene", 4: "Facile"}


def clean_settings(v):
    v = v if isinstance(v, dict) else {}
    out = dict(DEFAULTS)

    def num(k, lo, hi, cast):
        try:
            out[k] = cast(min(hi, max(lo, cast(v[k]))))
        except (KeyError, TypeError, ValueError):
            pass
    num("nuove_al_giorno", 0, 500, int)
    num("ritenzione", 0.70, 0.97, float)
    num("max_intervallo", 7, 3650, int)
    out["ritenzione"] = round(out["ritenzione"], 2)
    return out


def settings():
    return clean_settings(db.get_settings().get("memoria"))


def study_day(now=None):
    """Il giorno di studio (AAAA-MM-GG): fino alle 4 di notte vale ancora il giorno prima."""
    now = now or datetime.datetime.now()
    return (now - datetime.timedelta(hours=ROLLOVER_H)).date().isoformat()


def _days(a, b):
    """Giorni da a a b (date ISO)."""
    return (datetime.date.fromisoformat(b) - datetime.date.fromisoformat(a)).days


def _add(day, n):
    return (datetime.date.fromisoformat(day) + datetime.timedelta(days=n)).isoformat()


# ---------------------------------------------------------------- FSRS semplificato
# Pesi di base di FSRS-5 (quelli che usa Anki prima di ottimizzarli sui ripassi di chi studia)
W = (0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925,
     1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621)
DECAY, FACTOR = -0.5, 19 / 81


def _clamp_d(d):
    return min(10.0, max(1.0, d))


def _init_s(g):
    return max(W[g - 1], 0.1)


def _init_d(g):
    return _clamp_d(W[4] - math.exp(W[5] * (g - 1)) + 1)


def _next_d(d, g):
    d2 = d - W[6] * (g - 3) * (10 - d) / 9            # più facile la risposta, più scende (frenata vicino agli estremi)
    return _clamp_d(W[7] * _init_d(4) + (1 - W[7]) * d2)   # e torna piano verso la difficoltà media


def retrievability(elapsed, s):
    """La probabilità di ricordare dopo «elapsed» giorni con stabilità s."""
    return (1 + FACTOR * max(0, elapsed) / s) ** DECAY


def _s_recall(d, s, r, g):
    hard = W[15] if g == 2 else 1
    easy = W[16] if g == 4 else 1
    return s * (1 + math.exp(W[8]) * (11 - d) * s ** -W[9] * (math.exp(W[10] * (1 - r)) - 1) * hard * easy)


def _s_forget(d, s, r):
    sf = W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * math.exp(W[14] * (1 - r))
    return min(sf, s / math.exp(W[17] * W[18]))


def _s_short(s, g):
    """Un altro ripasso nello stesso giorno: la stabilità cambia poco."""
    return s * math.exp(W[17] * (g - 3 + W[18]))


def _interval(s, cfg):
    ivl = s / FACTOR * (cfg["ritenzione"] ** (1 / DECAY) - 1)
    return max(1, min(cfg["max_intervallo"], round(ivl)))


def _fuzz(ivl, card_id, reps, g, cfg):
    """Un piccolo scarto (±5%, sempre uguale per la stessa scheda e lo stesso ripasso): le schede imparate insieme
    non tornano tutte lo stesso giorno. L'anteprima sui pulsanti e la data vera coincidono."""
    if ivl < 3 or ivl >= cfg["max_intervallo"]:
        return ivl
    h = int(hashlib.sha1(f"{card_id}:{reps}:{g}".encode()).hexdigest()[:8], 16)
    f = 1 + ((h % 1001) / 1000 - 0.5) * 0.1
    return max(1, min(cfg["max_intervallo"], round(ivl * f)))


def _outcomes(card, day, cfg):
    """I quattro risultati possibili {voto: (stabilità, difficoltà, intervallo, stato)} per una scheda, oggi."""
    st = card.get("srs_state") or "nuova"
    s, d = card.get("stability"), card.get("difficulty")
    out = {}
    if st == "nuova" or not s or not d:
        for g in (1, 2, 3, 4):
            s2, d2 = _init_s(g), _init_d(g)
            out[g] = [s2, d2, 0 if g == 1 else _interval(s2, cfg), "imparo" if g == 1 else "ripasso"]
    else:
        last = card.get("last_review") or day
        elapsed = max(0, _days(last, day))
        r = retrievability(elapsed, s)
        for g in (1, 2, 3, 4):
            d2 = _next_d(d, g)
            if elapsed == 0:                            # già vista oggi
                s2 = _s_short(s, g)
            elif g == 1:
                s2 = _s_forget(d, s, r)
            else:
                s2 = _s_recall(d, s, r, g)
            if g == 1:
                out[g] = [s2, d2, 0, "reimparo" if st in ("ripasso", "reimparo") else "imparo"]
            else:
                out[g] = [s2, d2, _interval(s2, cfg), "ripasso"]
    # Difficile ≤ Bene < Facile (come negli altri programmi FSRS), poi lo scarto
    for g in (2, 3, 4):
        out[g][2] = _fuzz(out[g][2], card.get("id", ""), card.get("reps") or 0, g, cfg)
    out[3][2] = max(out[3][2], out[2][2])
    out[4][2] = max(out[4][2], out[3][2] + 1)
    out[4][2] = min(out[4][2], cfg["max_intervallo"])
    return out


def preview(card, day=None, cfg=None):
    """Gli intervalli in giorni dei quattro pulsanti (0 = di nuovo oggi)."""
    o = _outcomes(card, day or study_day(), cfg or settings())
    return {str(g): o[g][2] for g in (1, 2, 3, 4)}


SRS_FIELDS = ("srs_state", "due", "stability", "difficulty", "ivl", "reps", "lapses", "last_review")


def schedule(card, rating, day=None, cfg=None):
    """Lo stato nuovo della scheda dopo il voto (1 Di nuovo, 2 Difficile, 3 Bene, 4 Facile)."""
    day, cfg = day or study_day(), cfg or settings()
    s, d, ivl, st = _outcomes(card, day, cfg)[rating]
    lapse = rating == 1 and card.get("srs_state") in ("ripasso", "reimparo") and card.get("last_review") != day
    return {"srs_state": st, "due": _add(day, ivl), "stability": round(s, 4), "difficulty": round(d, 4), "ivl": ivl,
            "reps": (card.get("reps") or 0) + 1, "lapses": (card.get("lapses") or 0) + (1 if lapse else 0),
            "last_review": day}


def status(card, day=None):
    day = day or study_day()
    if card.get("suspended"):
        return "sospesa"
    if (card.get("srs_state") or "nuova") == "nuova":
        return "nuova"
    if card.get("due") and card["due"] <= day:
        return "da_ripassare"
    return "padroneggiata" if (card.get("ivl") or 0) >= MATURE else "in_corso"


# ---------------------------------------------------------------- schede
def _text(v, n):
    return str(v or "").strip()[:n]


_MATH = re.compile(r"(\$[^$\n]+?\$|\\\(.+?\\\))")


def _plain(md):
    """Il testo di un markdown per farne un titolo: le formule su una riga a parte diventano «…», i simboli del markdown
    spariscono, ma solo fuori dalle formule $…$ (dentro, _ e * sono LaTeX: \\sum_n)."""
    t = re.sub(r"\$\$[\s\S]*?\$\$", "…", md or "")
    t = "".join(p if i % 2 else re.sub(r"[#*_`>]+", "", p) for i, p in enumerate(_MATH.split(t)))
    return re.sub(r"\s+", " ", t).strip()


def clean_tags(v):
    if isinstance(v, str):
        v = re.split(r"[,;\n]+", v)
    out = []
    for t in v if isinstance(v, list) else []:
        t = re.sub(r"\s+", " ", str(t).strip().lstrip("#"))[:40]
        if t and t.lower() not in {x.lower() for x in out}:
            out.append(t)
    return out[:20]


def clean_card(data, old=None):
    """I campi di una scheda, controllati. Solleva ValueError con un messaggio in italiano."""
    old = old or {}
    get = lambda k: data[k] if k in data else old.get(k)
    course_id = get("course_id")
    course = db.get_row("courses", course_id or "")
    if not course:
        raise ValueError("Esame non trovato: ogni scheda appartiene a un esame")
    kind = get("kind") if get("kind") in KINDS else "concetto"
    out = {"course_id": course["id"], "kind": kind}
    for k, n in (("essence", 600), ("content", 50000), ("front", 8000), ("back", 20000), ("source", 200),
                 ("source_ref", 64)):
        if k in data or not old:
            out[k] = _text(data.get(k), n) or None
    # M11: «[» e «]» in un titolo romperebbero i collegamenti scritti [[Titolo]] (il collegamento non si chiude): nei titoli
    # nuovi o cambiati diventano parentesi tonde e gli spazi doppi uno solo. I titoli che esistono già non si riscrivono:
    # i collegamenti li trovano lo stesso (`resolve` confronta con `_key`)
    nuovo_titolo = bool(not old or ("title" in data and _text(data.get("title"), 200) != (old.get("title") or "")))
    title = _text(get("title"), 200)
    if not title and kind == "domanda":
        title = _plain(get("front"))[:120]
        nuovo_titolo = True
    if nuovo_titolo:
        title = re.sub(r"\s+", " ", title.replace("[", "(").replace("]", ")")).strip()
    if not title:
        raise ValueError("Dai un titolo alla scheda")
    out["title"] = title
    if kind == "domanda" and not _text(get("front"), 10):
        out["front"] = title   # una domanda senza fronte: il titolo fa da domanda
    if "tags" in data or not old:
        out["tags"] = clean_tags(data.get("tags"))
    topic_id = get("topic_id")
    topic = db.get_row("topics", topic_id) if topic_id else None
    out["topic_id"] = topic["id"] if topic and topic["course_id"] == course["id"] else None
    if "suspended" in data:
        out["suspended"] = 1 if data.get("suspended") else 0
    return out


def full(card, day=None, cfg=None):
    """La scheda come la vede il browser: con stato e anteprima degli intervalli."""
    if not card:
        return None
    day = day or study_day()
    card["status"] = status(card, day)
    card["preview"] = preview(card, day, cfg)
    return card


def get_card(cid):
    """La scheda intera, con i suoi collegamenti (vista della scheda)."""
    c = full(db.get_row("cards", cid))
    if c:
        c["links"] = links_of(cid)
    return c


def create_card(data):
    c = clean_card(data)
    c.update({"srs_state": "nuova", "due": None, "ivl": 0, "reps": 0, "lapses": 0, "suspended": c.get("suspended", 0)})
    with db.tx():
        new = db.insert("cards", c)
        sync_links(new["id"])            # i suoi [[Titolo]]
        sync_mentions(new["title"])      # e le schede che la citavano prima che esistesse
    return full(db.get_row("cards", new["id"]))


def update_card(cid, data):
    old = db.get_row("cards", cid)
    if not old:
        raise KeyError("Scheda non trovata")
    data = {k: v for k, v in data.items() if k not in SRS_FIELDS and k not in ("image", "id")}
    with db.tx():
        new = db.update("cards", cid, clean_card(data, old))
        if new["course_id"] != old["course_id"]:
            # M14: le valutazioni seguono la scheda nel nuovo esame (limite delle nuove di oggi, statistiche, serie)
            db.conn().execute("UPDATE card_reviews SET course_id=? WHERE card_id=?", (new["course_id"], cid))
        if new["title"] != old["title"]:
            _rename_mentions(cid, old["title"], new["title"])
            sync_mentions(new["title"])
        sync_links(cid)
    return full(db.get_row("cards", cid))


def _norm(s):
    return re.sub(r"\s+", " ", _plain(s).lower())


def create_batch(course_id, cards, source="", topic_id=None):
    """Molte schede insieme (flashcard, domande sbagliate di un quiz). Salta quelle già presenti nell'esame
    (stesso fronte, o stesso titolo per i concetti). Restituisce (create, saltate)."""
    if not db.get_row("courses", course_id or ""):
        raise ValueError("Esame non trovato")
    seen = set()
    for r in db.conn().execute("SELECT kind, title, front FROM cards WHERE course_id=?", (course_id,)):
        seen.add(_norm(r["front"] if r["kind"] == "domanda" and r["front"] else r["title"]))
    made, skipped = [], 0
    for c in (cards or [])[:200]:
        if not isinstance(c, dict):
            continue
        c = {**c, "course_id": course_id, "topic_id": c.get("topic_id") or topic_id,
             "source": c.get("source") or source}
        if not c.get("kind"):
            c["kind"] = "domanda" if c.get("front") else "concetto"
        key = _norm(c.get("front") if c["kind"] == "domanda" and c.get("front") else c.get("title") or c.get("front"))
        if not key or key in seen:
            skipped += 1
            continue
        try:
            made.append(create_card(c))
        except ValueError:
            skipped += 1
            continue
        seen.add(key)
    return made, skipped


LIGHT = ("id", "course_id", "topic_id", "kind", "title", "essence", "front", "image", "tags", "source", "srs_state",
         "due", "ivl", "reps", "lapses", "suspended", "created_at", "updated_at")
# quanti collegamenti ha una scheda, nei due versi (nell'elenco)
N_LINKS = "(SELECT COUNT(*) FROM card_links l WHERE l.src_id = cards.id OR l.dst_id = cards.id) AS n_links"


def _filters(f, day):
    where, params = [], []
    if f.get("course_id"):
        where.append("course_id=?"); params.append(f["course_id"])
    if f.get("topic_id"):
        where.append("topic_id=?"); params.append(f["topic_id"])
    if f.get("tag"):
        where.append("EXISTS (SELECT 1 FROM json_each(cards.tags) WHERE lower(value)=lower(?))"); params.append(f["tag"])
    if f.get("q"):
        like = "%" + str(f["q"]).strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        where.append("(" + " OR ".join(f"{c} LIKE ? ESCAPE '\\'" for c in ("title", "essence", "front", "back", "content", "tags")) + ")")
        params += [like] * 6
    st = f.get("stato")
    if st == "nuove":
        where.append("suspended=0 AND srs_state='nuova'")
    elif st == "da_ripassare":
        where.append("suspended=0 AND srs_state!='nuova' AND due<=?"); params.append(day)
    elif st == "in_corso":
        where.append("suspended=0 AND srs_state!='nuova' AND due>? AND ivl<?"); params += [day, MATURE]
    elif st == "padroneggiate":
        where.append("suspended=0 AND srs_state!='nuova' AND due>? AND ivl>=?"); params += [day, MATURE]
    elif st == "sospese":
        where.append("suspended=1")
    return (" WHERE " + " AND ".join(where)) if where else "", params


ORDERS = {"recenti": "updated_at DESC", "titolo": "title COLLATE NOCASE", "ripasso": "due IS NULL, due, ivl",
          "create": "created_at DESC"}


def list_cards(f):
    """Elenco leggero (senza contenuto, retro e stato FSRS completo), con il totale per la paginazione."""
    day = study_day()
    where, params = _filters(f, day)
    total = db.conn().execute(f"SELECT COUNT(*) FROM cards{where}", params).fetchone()[0]
    try:
        off, lim = max(0, int(f.get("offset") or 0)), min(500, max(1, int(f.get("limit") or 100)))
    except ValueError:
        off, lim = 0, 100
    order = ORDERS.get(f.get("ordine"), ORDERS["recenti"])
    rows = db.conn().execute(f"SELECT {','.join(LIGHT)}, {N_LINKS} FROM cards{where} ORDER BY {order} LIMIT ? OFFSET ?",
                             params + [lim, off]).fetchall()
    items = []
    for r in rows:
        d = db.row_to_dict("cards", r)
        if d.get("front") and len(d["front"]) > 240:
            d["front"] = d["front"][:240] + "…"
        d["status"] = status(d, day)
        items.append(d)
    return {"items": items, "total": total, "offset": off, "limit": lim}


def tags(course_id=None):
    q = "SELECT value AS t, COUNT(*) AS n FROM cards, json_each(cards.tags)"
    rows = db.conn().execute(q + (" WHERE course_id=?" if course_id else "") + " GROUP BY lower(value) ORDER BY n DESC, t",
                             (course_id,) if course_id else ()).fetchall()
    return [{"tag": r["t"], "n": r["n"]} for r in rows]


def titles(course_id=None, q="", limit=30):
    """Titoli per il completamento di [[ e per «Collega»: prima l'esame indicato, poi gli altri; prima quelli che
    cominciano con quello che hai scritto."""
    try:
        limit = min(100, max(1, int(limit)))
    except (TypeError, ValueError):
        limit = 30
    q = str(q or "").strip()
    rows = db.conn().execute("SELECT id, course_id, title FROM cards WHERE title LIKE ? ESCAPE '\\' "
                             "ORDER BY (course_id=?) DESC, (title LIKE ? ESCAPE '\\') DESC, length(title), title LIMIT ?",
                             (_like(q), course_id or "", _like(q)[1:], limit)).fetchall()
    return [dict(r) for r in rows]


# ---------------------------------------------------------------- immagini delle schede
def set_image(cid, data, kind):
    """Salva l'immagine di una scheda in data/memoria/<esame>/. Quella di prima va nel cestino."""
    c = db.get_row("cards", cid)
    if not c:
        raise KeyError("Scheda non trovata")
    rel = f"{c['course_id']}/{cid}-{db.new_id()[:6]}.{kind[0]}"
    path = db.mem_path(rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)
    tid = _trash_image(c) if c.get("image") else None
    return full(db.update("cards", cid, {"image": rel})), tid


def remove_image(cid):
    c = db.get_row("cards", cid)
    if not c:
        raise KeyError("Scheda non trovata")
    tid = _trash_image(c) if c.get("image") else None
    db.update("cards", cid, {"image": None})
    return full(db.get_row("cards", cid)), tid


def _trash_image(c):
    """L'immagine tolta o sostituita va nel cestino. Ripristinata, torna sulla scheda (e quella che c'è adesso va nel
    cestino al suo posto, come le foto dei palazzi)."""
    rel = c["image"]
    moved = db._mem_move(rel, to_trash=True)
    with db.tx():
        tid = db._trash_insert(db.conn(), "memimg", c["id"], f"Immagine di «{c['title']}»",
                               {"rows": [], "chats": [], "files": [], "memfiles": [rel] if moved else [],
                                "relink": [{"table": "cards", "col": "image", "value": rel, "ids": [c["id"]], "forza": True}]})
    return tid


# ---------------------------------------------------------------- ripasso
def _introduced_today(day):
    rows = db.conn().execute("SELECT course_id, COUNT(*) AS n FROM card_reviews WHERE day=? AND is_new=1 GROUP BY course_id",
                             (day,)).fetchall()
    return {r["course_id"]: r["n"] for r in rows}


def summary():
    """Il riassunto per il bootstrap e per «Ripasso di oggi»: per esame quante da ripassare e quante nuove oggi."""
    day, cfg = study_day(), settings()
    intro = _introduced_today(day)
    per = {}
    rows = db.conn().execute(
        "SELECT course_id, COUNT(*) AS tot, SUM(suspended=0 AND srs_state='nuova') AS nuove, "
        "SUM(suspended=0 AND srs_state!='nuova' AND due<=?) AS dovute, "
        "SUM(suspended=0 AND srs_state!='nuova' AND ivl>=?) AS padroneggiate FROM cards GROUP BY course_id",
        (day, MATURE)).fetchall()
    for r in rows:
        nuove_oggi = min(r["nuove"] or 0, max(0, cfg["nuove_al_giorno"] - intro.get(r["course_id"], 0)))
        per[r["course_id"]] = {"totale": r["tot"], "dovute": r["dovute"] or 0, "nuove": r["nuove"] or 0,
                               "nuove_oggi": nuove_oggi, "padroneggiate": r["padroneggiate"] or 0}
    done = db.conn().execute("SELECT COUNT(*) FROM card_reviews WHERE day=?", (day,)).fetchone()[0]
    import palazzi   # qui e non in cima: palazzi.py usa questo modulo
    return {"giorno": day, "esami": per, "fatti_oggi": done, "serie": streak(), "impostazioni": cfg,
            "da_fare": sum(v["dovute"] + v["nuove_oggi"] for v in per.values()), "palazzi": palazzi.today()}


def session(course_id=None, limit=400):
    """La coda di una sessione: le schede da ripassare (le più in ritardo prima) e, mescolate tra loro, le nuove di oggi
    entro il limite giornaliero di ogni esame. Schede intere, con l'anteprima degli intervalli."""
    day, cfg = study_day(), settings()
    where, params = "suspended=0", []
    if course_id:
        where += " AND course_id=?"; params.append(course_id)
    due = db.list_rows("cards", where + " AND srs_state!='nuova' AND due<=?", tuple(params + [day]),
                       order="due, ivl, id")[:limit]
    intro, news = _introduced_today(day), []
    left = {}
    for c in db.list_rows("cards", where + " AND srs_state='nuova'", tuple(params), order="created_at, id"):
        k = c["course_id"]
        left.setdefault(k, max(0, cfg["nuove_al_giorno"] - intro.get(k, 0)))
        if left[k] > 0:
            left[k] -= 1
            news.append(c)
    queue, n = [], 0
    for c in due:                      # una nuova ogni quattro da ripassare, le altre in fondo
        queue.append(c); n += 1
        if n % 4 == 0 and news:
            queue.append(news.pop(0))
    queue += news
    return {"giorno": day, "cards": [full(c, day, cfg) for c in queue[:limit]]}


def review(cid, rating, mode="schede"):
    try:
        rating = int(rating)
    except (TypeError, ValueError):
        rating = 0
    if rating not in RATINGS:
        raise ValueError("Voto non valido: 1 Di nuovo, 2 Difficile, 3 Bene, 4 Facile")
    c = db.get_row("cards", cid)
    if not c:
        raise KeyError("Scheda non trovata")
    if c.get("suspended"):
        raise ValueError("La scheda è sospesa: riattivala per ripassarla")   # M13
    day, cfg = study_day(), settings()
    new = schedule(c, rating, day, cfg)
    prev = {k: c.get(k) for k in SRS_FIELDS}
    rid = db.new_id()
    with db.tx():
        db.update("cards", cid, new)
        db.insert("card_reviews", {"card_id": cid, "course_id": c["course_id"], "rated_at": db.now_iso(), "day": day,
                                   "rating": rating, "mode": mode if mode in ("schede", "palazzo") else "schede",
                                   "is_new": 1 if (c.get("srs_state") or "nuova") == "nuova" else 0,
                                   "ivl": new["ivl"], "prev": prev}, rid=rid)
    return {"card": get_card(cid), "review_id": rid, "again": new["ivl"] == 0}


def undo(review_id):
    """Annulla una valutazione: la scheda torna esattamente com'era. Solo l'ultima di quella scheda: l'ultima inserita
    (rowid), non quella con l'orario più grande, perché nella notte del cambio dell'ora (25 ottobre, le 2-3 si ripetono)
    un voto dato dopo può avere un orario più basso."""
    r = db.get_row("card_reviews", review_id)
    if not r:
        raise KeyError("Valutazione non trovata")
    last = db.conn().execute("SELECT id FROM card_reviews WHERE card_id=? ORDER BY rowid DESC LIMIT 1",
                             (r["card_id"],)).fetchone()
    if not last or last["id"] != review_id:
        raise ValueError("Si può annullare solo l'ultima valutazione di una scheda")
    if not db.get_row("cards", r["card_id"]):
        raise KeyError("La scheda non c'è più")
    prev = r.get("prev") or {}
    with db.tx():
        db.update("cards", r["card_id"], {k: prev.get(k) for k in SRS_FIELDS})
        db.conn().execute("DELETE FROM card_reviews WHERE id=?", (review_id,))
    return get_card(r["card_id"])


def streak(course_id=None):
    """Giorni di fila con almeno un ripasso, fino a oggi (se oggi non hai ancora ripassato, la serie di ieri vale ancora)."""
    q = "SELECT DISTINCT day FROM card_reviews" + (" WHERE course_id=?" if course_id else "") + " ORDER BY day DESC LIMIT 4000"
    days = [r[0] for r in db.conn().execute(q, (course_id,) if course_id else ())]
    today = study_day()
    if not days:
        return {"giorni": 0, "oggi": False}
    start = today if days[0] == today else _add(today, -1)
    if days[0] != start:
        return {"giorni": 0, "oggi": False}
    n, expect = 0, start
    for d in days:
        if d != expect:
            break
        n += 1
        expect = _add(expect, -1)
    return {"giorni": n, "oggi": days[0] == today}


def stats(course_id=None):
    day = study_day()
    where, params = (" WHERE course_id=?", [course_id]) if course_id else ("", [])
    r = db.conn().execute(
        "SELECT COUNT(*) AS totale, SUM(suspended=1) AS sospese, SUM(suspended=0 AND srs_state='nuova') AS nuove, "
        "SUM(suspended=0 AND srs_state!='nuova' AND due<=?) AS da_ripassare, "
        "SUM(suspended=0 AND srs_state!='nuova' AND due>? AND ivl<?) AS in_corso, "
        "SUM(suspended=0 AND srs_state!='nuova' AND due>? AND ivl>=?) AS padroneggiate FROM cards" + where,
        [day, day, MATURE, day, MATURE] + params).fetchone()
    out = {k: r[k] or 0 for k in r.keys()}
    since = _add(day, -29)
    rw = " AND course_id=?" if course_id else ""
    per_day = {row["day"]: row["n"] for row in db.conn().execute(
        "SELECT day, COUNT(*) AS n FROM card_reviews WHERE day>=?" + rw + " GROUP BY day", [since] + params)}
    out["ultimi_30"] = [{"giorno": _add(since, i), "n": per_day.get(_add(since, i), 0)} for i in range(30)]
    # ritenzione vera: tra i ripassi (non le schede nuove) degli ultimi 30 giorni, quante volte non hai premuto «Di nuovo»
    rr = db.conn().execute("SELECT COUNT(*) AS n, SUM(rating>1) AS ok FROM card_reviews WHERE day>=? AND is_new=0" + rw,
                           [since] + params).fetchone()
    out["ritenzione_30"] = round(rr["ok"] / rr["n"], 3) if rr["n"] else None
    out["fatti_oggi"] = per_day.get(day, 0)
    out["serie"] = streak(course_id)
    return out


# ---------------------------------------------------------------- collegamenti tra schede (fase 2)
# Due modi di collegare: scrivere [[Titolo]] nel testo (fronte, retro, essenza, contenuto) oppure il pulsante «Collega».
# Tabella card_links: src_id → dst_id, how = "testo" (ricalcolati a ogni salvataggio) o "manuale" (da «Collega»).
# [[Titolo]] cerca la scheda con quel titolo (maiuscole e spazi non contano), prima nello stesso esame, poi negli altri.
# Un [[Titolo]] che non trova nessuna scheda resta «da creare»: si collega da solo quando la scheda nasce. Rinominando
# una scheda, i [[Vecchio titolo]] delle schede che la citano diventano [[Nuovo titolo]].
WIKI = re.compile(r"\[\[([^\[\]\n]{1,200}?)\]\]")
TEXT_FIELDS = ("front", "back", "essence", "content")
GRAPH_LIMIT = 60     # nodi al massimo nel grafo locale


def _key(t):
    return re.sub(r"\s+", " ", str(t or "")).strip().lower()


def wiki_titles(card):
    """I titoli scritti tra [[ ]] nei testi della scheda, senza doppioni, nell'ordine in cui compaiono."""
    out, seen = [], set()
    for f in TEXT_FIELDS:
        for m in WIKI.finditer(card.get(f) or ""):
            t = re.sub(r"\s+", " ", m.group(1)).strip()
            if t and _key(t) not in seen:
                seen.add(_key(t))
                out.append(t)
    return out


def resolve(title, course_id=None):
    """La scheda che un [[Titolo]] indica: stesso titolo (senza badare a maiuscole e spazi), prima nell'esame dato."""
    t = re.sub(r"\s+", " ", str(title or "")).strip()
    if not t:
        return None
    r = db.conn().execute("SELECT id, course_id, title FROM cards WHERE title = ? COLLATE NOCASE "
                          "ORDER BY (course_id = ?) DESC, created_at, id LIMIT 1", (t, course_id or "")).fetchone()
    if r:
        return dict(r)
    # M11: SQLite non confronta le maiuscole accentate (È ≠ è) e non toglie gli spazi doppi: se non c'è una corrispondenza
    # diretta si confrontano i titoli con `_key`, come fa la pagina
    k = _key(t)
    trovate = [dict(x) for x in db.conn().execute("SELECT id, course_id, title FROM cards ORDER BY created_at, id")
               if _key(x["title"]) == k]
    return next((x for x in trovate if x["course_id"] == (course_id or "")), trovate[0] if trovate else None)


def _like(s):
    return "%" + str(s).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def sync_links(cid):
    """Ricalcola i collegamenti scritti nel testo di una scheda ([[Titolo]] → scheda)."""
    c = db.get_row("cards", cid)
    with db.tx() as con:
        con.execute("DELETE FROM card_links WHERE src_id=? AND how='testo'", (cid,))
        if not c:
            return
        ts = db.now_iso()
        for t in wiki_titles(c):
            r = resolve(t, c["course_id"])
            if r and r["id"] != cid:
                con.execute("INSERT OR IGNORE INTO card_links (id, src_id, dst_id, how, created_at, updated_at) "
                            "VALUES (?,?,?,'testo',?,?)", (db.new_id(), cid, r["id"], ts, ts))


def sync_mentions(*titles):
    """Le schede che scrivono [[uno di questi titoli]]: ricalcola i loro collegamenti (es. una scheda appena nata, o
    ripristinata dal cestino, adesso c'è e il collegamento si chiude da solo; o una scheda eliminata: chi la citava si
    ricollega a un'altra con lo stesso titolo). Con molti titoli (un esame intero) si legge una volta sola."""
    ids = set()
    ts = [re.sub(r"\s+", " ", str(t or "")).strip() for t in titles]
    ts = [t for t in dict.fromkeys(ts) if t]
    chiavi = {_key(t) for t in ts}
    if len(ts) > 20 or any(not t.isascii() for t in ts):
        # tanti titoli, o lettere accentate (il LIKE di SQLite non confronta È con è): si leggono le schede con [[ e si
        # confrontano con `_key`
        q = " OR ".join(f"{f} LIKE '%[[%'" for f in TEXT_FIELDS)
        for r in db.conn().execute(f"SELECT id, {','.join(TEXT_FIELDS)} FROM cards WHERE {q}"):
            if chiavi & {_key(x) for x in wiki_titles(dict(r))}:
                ids.add(r["id"])
    else:
        for t in ts:
            # gli spazi del titolo valgono «qualsiasi spazio» (il testo può averne due), poi si controlla con `_key`
            like = "%[[%" + "%".join(_like(w)[1:-1] for w in t.split()) + "%]]%"
            q = " OR ".join(f"{f} LIKE ? ESCAPE '\\'" for f in TEXT_FIELDS)
            for r in db.conn().execute(f"SELECT id, {','.join(TEXT_FIELDS)} FROM cards WHERE {q}", [like] * len(TEXT_FIELDS)):
                if chiavi & {_key(x) for x in wiki_titles(dict(r))}:
                    ids.add(r["id"])
    for i in ids:
        sync_links(i)


def _rename_mentions(cid, old, new):
    """La scheda cid si chiamava «old» e ora «new»: nelle schede che la citano [[old]] diventa [[new]]."""
    pat = re.compile(r"\[\[\s*" + r"\s+".join(map(re.escape, str(old).split())) + r"\s*\]\]", re.I)
    srcs = [r[0] for r in db.conn().execute("SELECT DISTINCT src_id FROM card_links WHERE dst_id=? AND how='testo'", (cid,))]
    for sid in srcs:
        s = db.get_row("cards", sid)
        if not s:
            continue
        changes = {f: pat.sub(lambda m: "[[" + new + "]]", s[f]) for f in TEXT_FIELDS if s.get(f) and pat.search(s[f])}
        if changes:
            db.update("cards", sid, changes)
    return srcs


def after_restore(ids):
    """Schede tornate dal cestino: i loro collegamenti scritti e quelli delle schede che le citano."""
    for cid in ids:
        c = db.get_row("cards", cid)
        if c:
            sync_links(cid)
            sync_mentions(c["title"])


def _light(rows, day=None):
    day = day or study_day()
    out = []
    for r in rows:
        d = db.row_to_dict("cards", r) if not isinstance(r, dict) else dict(r)
        d["status"] = status(d, day)
        out.append(d)
    return out


def links_of(cid):
    """I collegamenti di una scheda: verso chi punta (uscenti), chi punta a lei (entranti), i [[titoli]] scritti con la
    scheda che indicano (o None se non esiste ancora)."""
    c = db.get_row("cards", cid)
    if not c:
        raise KeyError("Scheda non trovata")
    con, day = db.conn(), study_day()
    cols = "c.id, c.course_id, c.title, c.kind, c.image, c.srs_state, c.due, c.ivl, c.suspended"

    def gather(sql):
        out = {}
        for r in con.execute(sql, (cid,)):
            d = out.setdefault(r["id"], {**{k: r[k] for k in ("id", "course_id", "title", "kind", "image")},
                                         "status": status(dict(r), day), "how": []})
            if r["how"] not in d["how"]:
                d["how"].append(r["how"])
        return sorted(out.values(), key=lambda x: x["title"].lower())
    uscenti = gather(f"SELECT {cols}, l.how FROM card_links l JOIN cards c ON c.id = l.dst_id WHERE l.src_id = ?")
    entranti = gather(f"SELECT {cols}, l.how FROM card_links l JOIN cards c ON c.id = l.src_id WHERE l.dst_id = ?")
    wiki = {}
    for t in wiki_titles(c):
        r = resolve(t, c["course_id"])
        wiki[t] = r["id"] if r and r["id"] != cid else None
    return {"uscenti": uscenti, "entranti": entranti, "wiki": wiki}


def add_link(src, dst):
    """«Collega»: un collegamento scelto a mano (anche tra esami diversi)."""
    if src == dst:
        raise ValueError("Una scheda non si collega a se stessa")
    if not db.get_row("cards", src) or not db.get_row("cards", dst or ""):
        raise KeyError("Scheda non trovata")
    ts = db.now_iso()
    with db.tx() as con:
        con.execute("INSERT OR IGNORE INTO card_links (id, src_id, dst_id, how, created_at, updated_at) VALUES (?,?,?,'manuale',?,?)",
                    (db.new_id(), src, dst, ts, ts))
    return links_of(src)


def remove_link(src, dst):
    """Toglie un collegamento scelto a mano: va nel cestino (da lì si ripristina). Quelli scritti nel testo si tolgono
    cancellando il [[Titolo]] dal testo."""
    r = db.conn().execute("SELECT id FROM card_links WHERE src_id=? AND dst_id=? AND how='manuale'", (src, dst)).fetchone()
    if not r:
        raise KeyError("Collegamento non trovato (quelli scritti con [[Titolo]] si tolgono dal testo)")
    return db.soft_delete("card_links", r["id"])


def graph(cid, depth=1, limit=GRAPH_LIMIT):
    """Il grafo locale: la scheda, i suoi collegamenti diretti (livello 1) e, con depth=2, i loro (livello 2).
    Collegamenti senza verso; al massimo `limit` nodi. Ogni nodo sa da quale del livello prima arriva (parent)."""
    if not db.get_row("cards", cid):
        raise KeyError("Scheda non trovata")
    depth = 2 if str(depth) == "2" else 1
    con = db.conn()
    level, parent, frontier, more = {cid: 0}, {}, [cid], False
    for d in (1, 2)[:depth]:
        if not frontier:
            break
        ph = ",".join("?" * len(frontier))
        nxt = []
        rows = con.execute(f"SELECT l.src_id, l.dst_id FROM card_links l JOIN cards a ON a.id = l.src_id JOIN cards b ON b.id = l.dst_id "
                           f"WHERE l.src_id IN ({ph}) OR l.dst_id IN ({ph}) ORDER BY b.title", frontier + frontier).fetchall()
        for a, b in rows:
            for x, y in ((a, b), (b, a)):
                if x in frontier and y not in level:
                    if len(level) >= limit:
                        more = True
                        continue
                    level[y], parent[y] = d, x
                    nxt.append(y)
        frontier = nxt
    ids = list(level)
    ph = ",".join("?" * len(ids))
    nodes = [dict(n, lvl=level[n["id"]], parent=parent.get(n["id"])) for n in _light(con.execute(
        f"SELECT id, course_id, title, kind, image, srs_state, due, ivl, suspended FROM cards WHERE id IN ({ph})", ids).fetchall())]
    nodes.sort(key=lambda n: (n["lvl"], n["title"].lower()))
    edges, seen = [], set()
    for a, b in con.execute(f"SELECT src_id, dst_id FROM card_links WHERE src_id IN ({ph}) AND dst_id IN ({ph})", ids + ids):
        k = tuple(sorted((a, b)))
        if a != b and k not in seen:
            seen.add(k)
            edges.append([a, b])
    return {"nodes": nodes, "edges": edges, "more": more, "depth": depth}


def link_candidates(course_id, exclude=(), limit=250):
    """Le schede dell'esame tra cui il tutor può proporre collegamenti (le più recenti, senza quelle da escludere)."""
    ex = [e for e in exclude if e]
    q = "SELECT id, course_id, title, essence, kind FROM cards WHERE course_id=?"
    if ex:
        q += f" AND id NOT IN ({','.join('?' * len(ex))})"
    return [dict(r) for r in db.conn().execute(q + " ORDER BY updated_at DESC LIMIT ?", [course_id, *ex, limit])]
