"""I palazzi della memoria (fase 3 del secondo cervello).

Un palazzo appartiene a un esame (o è generale) ed è fatto di stanze in ordine. Ogni stanza ha uno sfondo: una stanza
illustrata inclusa nell'app (static/img/stanze/<chiave>.svg) oppure una foto caricata (data/memoria/palazzi/<palazzo>/).
Sulla stanza stanno le postazioni numerate, in ordine, nel punto x, y (da 0 a 1 sull'immagine). A ogni postazione si
collega una scheda e un'immagine vivida: una foto, un disegno SVG del tutor o solo il testo.

Il ripasso dei palazzi usa lo stato della scheda collegata (memoria.review con mode="palazzo"): nessun secondo calendario.
Tutte le eliminazioni passano dal cestino (db.soft_delete); una foto sostituita va nel cestino e, ripristinata, torna.
"""
import os, re

import db
import memoria

# le stanze illustrate (file in static/img/stanze/): nome e misure del disegno
STANZE = {"camera": ("Camera da letto", 1600, 1000), "cucina": ("Cucina", 1600, 1000), "soggiorno": ("Soggiorno", 1600, 1000),
          "aula": ("Aula", 1600, 1000), "bagno": ("Bagno", 1600, 1000)}
VIVID_KINDS = ("", "foto", "svg", "testo")
MAX_IMAGE = 15 * 1024 * 1024
MAX_SVG = 200_000


def _text(v, n):
    return re.sub(r"\s+", " ", str(v or "")).strip()[:n]


def _course(course_id):
    """None (palazzo generale) o un esame che esiste."""
    if not course_id:
        return None
    if not db.get_row("courses", str(course_id)):
        raise ValueError("Esame non trovato")
    return str(course_id)


def clean_svg(s):
    """Il disegno del tutor: solo il primo <svg>…</svg>, senza script, gestori di eventi e link esterni. Si mostra
    comunque dentro un <img> (lì niente codice parte), ma così resta pulito anche se viene scaricato."""
    m = re.search(r"<svg[\s\S]*?</svg>", str(s or ""), re.I)
    if not m:
        return ""
    t = m.group(0)[:MAX_SVG]
    t = re.sub(r"<script[\s\S]*?</script>", "", t, flags=re.I)
    t = re.sub(r"<(foreignObject|iframe|object|embed)[\s\S]*?</\1>", "", t, flags=re.I)
    t = re.sub(r"\son[a-z]+\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", "", t, flags=re.I)
    t = re.sub(r"(href\s*=\s*[\"'])(?!#)[^\"']*([\"'])", r"\1#\2", t, flags=re.I)
    return t


# ---------------------------------------------------------------- lettura
def _due_sql():
    """Una postazione «da fare» oggi: la sua scheda è da ripassare oppure nuova (non sospesa)."""
    return "c.suspended = 0 AND (c.srs_state = 'nuova' OR c.due <= ?)"


def list_palaces(course_id=None):
    day = memoria.study_day()
    where, params = ("WHERE p.course_id = ?", [course_id]) if course_id else ("", [])
    rows = db.conn().execute(
        "SELECT p.*, (SELECT COUNT(*) FROM palace_rooms r WHERE r.palace_id = p.id) AS n_stanze, "
        "(SELECT COUNT(*) FROM palace_loci l JOIN palace_rooms r ON r.id = l.room_id WHERE r.palace_id = p.id) AS n_postazioni, "
        "(SELECT COUNT(*) FROM palace_loci l JOIN palace_rooms r ON r.id = l.room_id JOIN cards c ON c.id = l.card_id "
        " WHERE r.palace_id = p.id) AS n_schede, "
        "(SELECT COUNT(*) FROM palace_loci l JOIN palace_rooms r ON r.id = l.room_id JOIN cards c ON c.id = l.card_id "
        f" WHERE r.palace_id = p.id AND {_due_sql()}) AS da_fare, "
        "(SELECT r.bg FROM palace_rooms r WHERE r.palace_id = p.id ORDER BY r.position, r.created_at LIMIT 1) AS copertina "
        f"FROM palaces p {where} ORDER BY p.position, p.created_at", [day] + params).fetchall()
    return [dict(r) for r in rows]


def today():
    """Per «Ripasso di oggi»: i palazzi con postazioni da ripassare."""
    return [{k: p[k] for k in ("id", "title", "course_id", "da_fare", "n_postazioni")} for p in list_palaces() if p["da_fare"]]


def _card_light(cid, day):
    if not cid:
        return None
    c = db.get_row("cards", cid)
    if not c:
        return None
    return {k: c.get(k) for k in ("id", "course_id", "title", "kind", "front", "image")} | {"status": memoria.status(c, day)}


def get_palace(pid):
    p = db.get_row("palaces", pid)
    if not p:
        raise KeyError("Palazzo non trovato")
    day = memoria.study_day()
    rooms = db.list_rows("palace_rooms", "palace_id=?", (pid,), order="position, created_at")
    for r in rooms:
        r["loci"] = db.list_rows("palace_loci", "room_id=?", (r["id"],), order="position, created_at")
        for l in r["loci"]:
            l["card"] = _card_light(l.get("card_id"), day)
    p["rooms"] = rooms
    return p


# ---------------------------------------------------------------- palazzi
def create_palace(data):
    title = _text(data.get("title"), 120) or "Nuovo palazzo"
    course_id = _course(data.get("course_id"))
    n = db.conn().execute("SELECT COUNT(*) FROM palaces").fetchone()[0]
    with db.tx():
        p = db.insert("palaces", {"course_id": course_id, "title": title, "notes": _text(data.get("notes"), 2000) or None, "position": n})
        stanza = data.get("stanza", "camera")
        if stanza:   # di base nasce con una stanza illustrata, così si può cominciare subito a mettere le postazioni
            add_room(p["id"], {"bg": f"stanza:{stanza}"})
    return get_palace(p["id"])


def update_palace(pid, data):
    if not db.get_row("palaces", pid):
        raise KeyError("Palazzo non trovato")
    d = {}
    if "title" in data:
        d["title"] = _text(data["title"], 120) or "Palazzo"
    if "notes" in data:
        d["notes"] = _text(data["notes"], 2000) or None
    if "course_id" in data:
        d["course_id"] = _course(data["course_id"])
    db.update("palaces", pid, d)
    return get_palace(pid)


def _reorder(table, ids, where_col, owner):
    have = [r[0] for r in db.conn().execute(f"SELECT id FROM {table} WHERE {where_col}=? ORDER BY position, created_at", (owner,))]
    order = [i for i in ids if i in have] + [i for i in have if i not in ids]
    with db.tx() as c:
        for i, rid in enumerate(order):
            c.execute(f"UPDATE {table} SET position=? WHERE id=?", (i, rid))


def reorder_rooms(pid, ids):
    if not db.get_row("palaces", pid):
        raise KeyError("Palazzo non trovato")
    _reorder("palace_rooms", [str(i) for i in ids or []], "palace_id", pid)
    return get_palace(pid)


# ---------------------------------------------------------------- stanze
def _bg_stanza(bg):
    key = str(bg or "")[7:] if str(bg or "").startswith("stanza:") else ""
    if key not in STANZE:
        raise ValueError("Stanza illustrata non valida")
    return key


def add_room(pid, data):
    if not db.get_row("palaces", pid):
        raise KeyError("Palazzo non trovato")
    key = _bg_stanza(data.get("bg") or "stanza:camera")
    nome, w, h = STANZE[key]
    n = db.conn().execute("SELECT COUNT(*) FROM palace_rooms WHERE palace_id=?", (pid,)).fetchone()[0]
    return db.insert("palace_rooms", {"palace_id": pid, "title": _text(data.get("title"), 80) or nome, "position": n,
                                      "bg": f"stanza:{key}", "width": w, "height": h})


def _old_photo_to_trash(kind_label, rel, table, rid, cols):
    """Una foto sostituita (o tolta) va nel cestino; ripristinata, torna al suo posto (cols = {colonna: valore})."""
    moved = db._mem_move(rel, to_trash=True)
    with db.tx() as c:
        tid = db._trash_insert(c, "palimg", rid, kind_label, {
            "rows": [], "chats": [], "files": [], "memfiles": [rel] if moved else [],
            "relink": [{"table": table, "col": k, "value": v, "ids": [rid], "forza": True} for k, v in cols.items()]})
    return tid


def update_room(rid, data):
    r = db.get_row("palace_rooms", rid)
    if not r:
        raise KeyError("Stanza non trovata")
    d, tid = {}, None
    if "title" in data:
        d["title"] = _text(data["title"], 80) or "Stanza"
    if data.get("bg"):
        key = _bg_stanza(data["bg"])
        if str(r.get("bg") or "").startswith("foto:"):
            tid = _old_photo_to_trash(f"Foto della stanza «{r['title']}»", r["bg"][5:], "palace_rooms", rid,
                                      {"bg": r["bg"], "width": r.get("width"), "height": r.get("height")})
        d.update(bg=f"stanza:{key}", width=STANZE[key][1], height=STANZE[key][2])
    db.update("palace_rooms", rid, d)
    return db.get_row("palace_rooms", rid), tid


def set_room_photo(rid, data, kind, width=None, height=None):
    r = db.get_row("palace_rooms", rid)
    if not r:
        raise KeyError("Stanza non trovata")
    rel = f"palazzi/{r['palace_id']}/{rid}-{db.new_id()[:6]}.{kind[0]}"
    path = db.mem_path(rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)
    tid = None
    if str(r.get("bg") or "").startswith("foto:"):
        tid = _old_photo_to_trash(f"Foto della stanza «{r['title']}»", r["bg"][5:], "palace_rooms", rid,
                                  {"bg": r["bg"], "width": r.get("width"), "height": r.get("height")})
    dims = {}
    for k, v in (("width", width), ("height", height)):
        try:
            if v is not None and 0 < int(v) < 100000:
                dims[k] = int(v)
        except (TypeError, ValueError):
            pass
    db.update("palace_rooms", rid, {"bg": f"foto:{rel}", "width": dims.get("width"), "height": dims.get("height")})
    return db.get_row("palace_rooms", rid), tid


def reorder_loci(rid, ids):
    if not db.get_row("palace_rooms", rid):
        raise KeyError("Stanza non trovata")
    _reorder("palace_loci", [str(i) for i in ids or []], "room_id", rid)
    return db.list_rows("palace_loci", "room_id=?", (rid,), order="position, created_at")


# ---------------------------------------------------------------- postazioni
def _coord(v):
    try:
        return min(1.0, max(0.0, float(v)))
    except (TypeError, ValueError):
        return 0.5


def add_locus(rid, data):
    if not db.get_row("palace_rooms", rid):
        raise KeyError("Stanza non trovata")
    n = db.conn().execute("SELECT COUNT(*) FROM palace_loci WHERE room_id=?", (rid,)).fetchone()[0]
    return db.insert("palace_loci", {"room_id": rid, "position": n, "x": _coord(data.get("x")), "y": _coord(data.get("y")),
                                     "name": _text(data.get("name"), 80) or f"Postazione {n + 1}", "vivid_kind": ""})


def update_locus(lid, data):
    l = db.get_row("palace_loci", lid)
    if not l:
        raise KeyError("Postazione non trovata")
    d = {}
    if "name" in data:
        d["name"] = _text(data["name"], 80) or "Postazione"
    for k in ("x", "y"):
        if k in data:
            d[k] = _coord(data[k])
    if "card_id" in data:
        cid = data["card_id"] or None
        if cid and not db.get_row("cards", str(cid)):
            raise ValueError("Scheda non trovata")
        d["card_id"] = cid
    if "vivid_text" in data:
        d["vivid_text"] = str(data["vivid_text"] or "").strip()[:4000] or None
    if "vivid_svg" in data:
        d["vivid_svg"] = clean_svg(data["vivid_svg"]) or None
    if "vivid_kind" in data:
        k = data["vivid_kind"] or ""
        if k not in VIVID_KINDS:
            raise ValueError("Tipo di immagine vivida non valido")
        d["vivid_kind"] = k
    db.update("palace_loci", lid, d)
    return db.get_row("palace_loci", lid)


def set_locus_photo(lid, data, kind):
    l = db.get_row("palace_loci", lid)
    if not l:
        raise KeyError("Postazione non trovata")
    room = db.get_row("palace_rooms", l["room_id"]) or {}
    rel = f"palazzi/{room.get('palace_id') or 'senza-palazzo'}/{lid}-{db.new_id()[:6]}.{kind[0]}"
    path = db.mem_path(rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)
    tid = None
    if l.get("vivid_file"):
        tid = _old_photo_to_trash(f"Immagine della postazione «{l['name']}»", l["vivid_file"], "palace_loci", lid,
                                  {"vivid_file": l["vivid_file"], "vivid_kind": "foto"})
    db.update("palace_loci", lid, {"vivid_file": rel, "vivid_kind": "foto"})
    return db.get_row("palace_loci", lid), tid


def remove_locus_photo(lid):
    l = db.get_row("palace_loci", lid)
    if not l:
        raise KeyError("Postazione non trovata")
    tid = None
    if l.get("vivid_file"):
        tid = _old_photo_to_trash(f"Immagine della postazione «{l['name']}»", l["vivid_file"], "palace_loci", lid,
                                  {"vivid_file": l["vivid_file"], "vivid_kind": "foto"})
    db.update("palace_loci", lid, {"vivid_file": None, "vivid_kind": "testo" if l.get("vivid_kind") == "foto" else l.get("vivid_kind")})
    return db.get_row("palace_loci", lid), tid


# ---------------------------------------------------------------- ripasso nel palazzo
def walk(pid, solo_da_fare=False):
    """Le postazioni in ordine (stanza dopo stanza) per la Passeggiata e il Richiamo. Nel Richiamo servono quelle con una
    scheda (solo_da_fare: solo quelle da ripassare oggi o nuove); ogni scheda è intera, con l'anteprima degli intervalli."""
    p = get_palace(pid)
    day, cfg = memoria.study_day(), memoria.settings()
    out = []
    for r in p["rooms"]:
        for n, l in enumerate(r["loci"], 1):
            l["n"] = n                        # il numero che si vede sulla stanza (dopo un'eliminazione le posizioni hanno buchi)
            card = db.get_row("cards", l["card_id"]) if l.get("card_id") else None
            if solo_da_fare and not (card and not card.get("suspended") and
                                      ((card.get("srs_state") or "nuova") == "nuova" or (card.get("due") and card["due"] <= day))):
                continue
            out.append({"locus": {k: l.get(k) for k in ("id", "n", "name", "x", "y", "position", "vivid_kind", "vivid_file", "vivid_svg", "vivid_text")},
                        "room": {k: r.get(k) for k in ("id", "title", "bg", "width", "height", "position")},
                        "card": memoria.full(card, day, cfg) if card else None})
    return {"palace": {k: p.get(k) for k in ("id", "title", "course_id")}, "steps": out}


def vivid_context(lid):
    """Quello che serve al tutor per proporre l'immagine vivida di una postazione."""
    l = db.get_row("palace_loci", lid)
    if not l:
        raise KeyError("Postazione non trovata")
    room = db.get_row("palace_rooms", l["room_id"]) or {}
    palace = db.get_row("palaces", room.get("palace_id") or "") or {}
    card = db.get_row("cards", l["card_id"]) if l.get("card_id") else None
    if not card:
        raise ValueError("Collega prima una scheda alla postazione: l'immagine vivida deve ricordare quella")
    stanza = room.get("title") or "stanza"
    if str(room.get("bg") or "").startswith("stanza:"):
        stanza += f" ({STANZE.get(room['bg'][7:], ('',))[0].lower()} disegnata)"
    return {"course_id": card["course_id"] or palace.get("course_id"), "stanza": stanza, "postazione": l.get("name") or "postazione",
            "card": card}
