"""Intelligenza artificiale della Life Suite.

Tre fornitori:
- claude_code: usa Claude Code installato sul Mac, quindi il tuo piano Pro/Max (nessuna API key)
- anthropic:   API Anthropic tramite SDK ufficiale (serve una API key, si paga a consumo)
- ollama:      modello locale tramite Ollama (gratis, offline, meno capace)
"""
import base64, datetime, json, os, re, shutil, subprocess, time, urllib.request

import db

WORKDIR = os.path.join(db.DATA_DIR, "ai-workdir")
PLAN_USAGE = {}  # ultimo rate_limit_event di Claude Code
GIORNI = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"]
TEXT_EXT = {".txt", ".md", ".csv", ".json", ".tex", ".py", ".java", ".c", ".cpp", ".js", ".html", ".sql", ".r", ".m"}
IMG_MIME = {"image/png", "image/jpeg", "image/gif", "image/webp"}


class AIError(Exception):
    pass


# ---------------------------------------------------------------- utilità
def claude_bin():
    p = shutil.which("claude")
    if p:
        return p
    for c in (os.path.expanduser("~/.local/bin/claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude"):
        if os.path.exists(c):
            return c
    return None


def fmt_date(iso):
    try:
        d = datetime.date.fromisoformat(iso)
        return f"{GIORNI[d.weekday()]} {d.strftime('%d/%m/%Y')}"
    except Exception:
        return iso or ""


def material_path(m):
    return os.path.join(db.UPLOADS, m["stored"]) if m.get("stored") else None


# ---------------------------------------------------------------- contesto
ACTIONS_PROTOCOL = """
## Azioni nell'app
Quando l'utente ti chiede di creare, aggiungere, organizzare o pianificare eventi, attività, obiettivi o argomenti di studio,
scrivi la tua risposta e poi aggiungi ALLA FINE un blocco di codice con linguaggio `azioni` contenente un array JSON.
L'utente vedrà un pulsante per confermare ogni azione: non dire che le hai già create.
Formati ammessi (date AAAA-MM-GG, orari HH:MM, priorità "alta" | "media" | "bassa"):
```azioni
[
  {"type": "event", "title": "...", "date": "2026-01-31", "start": "09:00", "end": "10:00", "category": "...", "priority": "media", "location": "", "notes": "", "course": "nome del corso (facoltativo, per collegare l'evento a un esame)"},
  {"type": "task", "title": "...", "due": "2026-01-31", "priority": "alta", "notes": ""},
  {"type": "goal", "title": "...", "description": "...", "deadline": "2026-03-01", "category": "..."},
  {"type": "topic", "course": "nome del corso", "title": "..."}
]
```
Usa solo le categorie esistenti. Non inserire il blocco se l'utente non vuole creare nulla.
"""

# L'app trasforma questi blocchi in formule impaginate, grafici veri (calcolati dalle funzioni) e schemi disegnati.
VISUALS_PROTOCOL = """
## Formule, grafici e disegni
L'app trasforma alcuni blocchi della tua risposta in formule impaginate, grafici e disegni veri.
Quindi PUOI mostrare grafici, immagini 2D e 3D e schemi: non dire mai che non puoi. Quando l'utente chiede un grafico,
un'immagine, un disegno o uno schema, o quando un disegno aiuta a capire, usa questi blocchi e spiega sempre anche a parole.
- Formule: LaTeX tra $...$ nel testo e $$...$$ su una riga a parte (es. $z = a + ib$, $$\\iint_D f(x,y)\\,dx\\,dy$$).
- Grafici di funzioni, domini, regioni di integrazione, curve, curve di livello, vettori, superfici 3D: blocco di codice
  con linguaggio `grafico` che contiene SOLO un JSON. Le espressioni sono stringhe con le variabili x, y (t per le curve,
  u e v per le superfici parametriche), operatori + - * / ^, funzioni sin cos tan asin acos atan sinh cosh tanh exp
  ln (log naturale) log10 sqrt cbrt abs sign floor ceil min max, costanti pi ed e; nelle condizioni < <= > >= == != && || !.
  Scrivi sempre la moltiplicazione (2*x, non 2x) e usa abs(x) invece di |x|. Metti solo i campi che servono.
  Grafico 2D (tutti i campi facoltativi tranne "tipo"):
```grafico
{"tipo": "2d", "titolo": "...", "x": [-3, 3], "y": [-2, 4], "assi": ["x", "y"], "stessa_scala": true,
 "funzioni": [{"f": "x^2 - 1", "nome": "f(x)"}],
 "parametriche": [{"x": "2*cos(t)", "y": "sin(t)", "t": [0, 6.2832], "nome": "ellisse"}],
 "implicite": [{"f": "x^2 + y^2 - 4", "nome": "x²+y²=4"}],
 "regioni": [{"condizione": "x^2 + y^2 <= 4 && y >= 0", "nome": "D"}],
 "livelli": [{"f": "x^2 + y^2", "valori": [1, 2, 4]}],
 "rette": [{"x": 2, "nome": "asintoto"}, {"y": 1}],
 "punti": [{"x": 1, "y": 2, "nome": "P"}],
 "vettori": [{"da": [0, 0], "a": [3, 4], "nome": "z"}],
 "segmenti": [{"da": [3, 0], "a": [3, 4], "tratteggiato": true}]}
```
  "implicite" disegna la curva f(x,y) = 0; "regioni" colora la zona dove la condizione è vera (domini di funzioni,
  domini di integrazione, disequazioni); "stessa_scala" tiene le unità uguali sui due assi (cerchi rotondi, piano di Gauss,
  dove puoi usare "assi": ["Re", "Im"]). Colori facoltativi con "colore": "#rrggbb".
  Grafico 3D (si può ruotare con il mouse):
```grafico
{"tipo": "3d", "titolo": "...", "x": [-2, 2], "y": [-2, 2], "z": [0, 8],
 "superfici": [{"z": "x^2 + y^2", "nome": "paraboloide", "dove": "x^2 + y^2 <= 4"}],
 "parametriche": [{"x": "cos(u)*sin(v)", "y": "sin(u)*sin(v)", "z": "cos(v)", "u": [0, 6.2832], "v": [0, 3.1416]}],
 "curve": [{"x": "cos(t)", "y": "sin(t)", "z": "t/4", "t": [0, 12.57]}],
 "punti": [{"x": 0, "y": 0, "z": 1, "nome": "A"}],
 "vettori": [{"da": [0, 0, 0], "a": [1, 1, 2], "nome": "v"}]}
```
  ("dove" limita la superficie a una zona del piano xy). Un grafico per blocco; puoi usare più blocchi.
- Schemi e disegni (diagrammi delle forze, piani inclinati, figure geometriche, circuiti, solidi in prospettiva, schemi dei
  passaggi di un esercizio): blocco di codice con linguaggio `svg` che contiene un unico <svg viewBox="..."> autonomo,
  senza script, immagini o link esterni. Viene mostrato su fondo bianco: usa tratti scuri e colori leggibili,
  font-family sans-serif, testi ed etichette chiari, frecce con <marker>. Metti un <title> con il nome del disegno.
"""


# Solo nel tutor: l'app impagina la dispensa in PDF (static/js/dispensa.js + Chrome sul Mac) e la salva tra i materiali.
DOCS_PROTOCOL = """
## Dispense in PDF
L'app sa trasformare in PDF una dispensa che scrivi tu: la impagina (titoli, formule, grafici, disegni, riquadri),
la salva tra i materiali dell'esame, nel riquadro "Creati dal tutor", e l'utente può aprirla o scaricarla.
Quindi PUOI creare PDF: non dire mai che non puoi. Quando l'utente chiede un PDF, una dispensa, un documento,
degli appunti o un riassunto da scaricare, stampare o conservare, scrivi una sola frase di introduzione e poi
tutta la dispensa dentro questo blocco (il titolo va nell'attributo, non ripeterlo dentro):
<dispensa titolo="Titolo chiaro della dispensa">
# Prima sezione
testo…
## Sottosezione
…
</dispensa>
Dentro il blocco usa il markdown: # per le sezioni, ## per le sottosezioni, paragrafi, elenchi, tabelle, formule LaTeX,
e i blocchi ```grafico e ```svg spiegati sopra per grafici e disegni (mettine dove aiutano a capire: domini, curve di
livello, campi di vettori, superfici, figure geometriche, schemi). Per i riquadri evidenziati scrivi righe che iniziano
con "> " e cominciano con una di queste parole in grassetto: **Definizione**, **Teorema**, **Proposizione**,
**Esempio**, **Esercizio**, **Soluzione**, **Intuizione**, **Osservazione**, **Attenzione**, **Riepilogo**.
Una dispensa deve essere completa e argomentata come un buon capitolo di libro: parti dall'intuizione, poi definizioni
e teoremi in forma rigorosa, esempi svolti passo per passo, disegni e grafici, errori tipici, un riepilogo finale.
Il PDF viene creato quando chiudi il blocco: non dire che è già pronto, e dopo </dispensa> scrivi al massimo una riga.
Usa il blocco solo quando l'utente vuole un documento da conservare, non per le normali spiegazioni in chat.
"""


def _weather_line():
    w = db.get_raw("_weather_cache")
    try:
        cur = w["data"]["current"]
        return f"Meteo attuale a {w['label']}: {cur['temperature_2m']}°C."
    except Exception:
        return ""


# ---------------------------------------------------------------- dati sempre aggiornati
# La conversazione salvata può contenere informazioni superate (es. un evento proposto e poi eliminato):
# l'AI deve fidarsi solo dei dati letti dal database a ogni domanda.
FRESH_DATA_RULES = """
## Come usare i dati (importante)
- I dati qui sotto sono letti dal database dell'app adesso, nel momento di questa domanda: sono l'unica fonte affidabile.
- I messaggi precedenti della conversazione, comprese le tue risposte e le azioni che hai proposto, possono essere superati: nel frattempo l'utente può aver aggiunto, spostato, completato o eliminato qualcosa.
- Un'azione che hai proposto esiste solo se compare nei dati attuali: l'utente deve aver premuto "Aggiungi" e non averla eliminata dopo.
- Se qualcosa citato prima nella conversazione non compare nei dati attuali, non esiste più: non presentarlo come un impegno o un contenuto valido. Se compare tra gli eliminati di recente, dillo chiaramente quando è utile.
"""


def fmt_when(iso):
    """'oggi alle 14:22', 'ieri alle 09:10', 'il 15/11 alle 18:00'."""
    try:
        d = datetime.datetime.fromisoformat(iso)
    except Exception:
        return iso or ""
    days = (datetime.date.today() - d.date()).days
    day = "oggi" if days == 0 else "ieri" if days == 1 else f"il {d.strftime('%d/%m')}"
    return f"{day} alle {d.strftime('%H:%M')}"


def recently_deleted(kinds, days=7, course_id=None):
    """Elementi eliminati di recente (letti dal cestino), da segnalare all'AI come non più esistenti."""
    since = (datetime.datetime.now() - datetime.timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S")
    out = []
    rows = db.conn().execute("SELECT kind, label, payload, deleted_at FROM trash WHERE deleted_at >= ? ORDER BY id DESC",
                             (since,)).fetchall()
    for r in rows:
        k = r["kind"]
        if k not in kinds:
            continue
        try:
            first = json.loads(r["payload"]).get("rows", [{}])[0].get("data", {})
        except Exception:
            first = {}
        if course_id and first.get("course_id") != course_id:
            continue
        gone = f"eliminato {fmt_when(r['deleted_at'])}"
        if k == "events":
            t = "tutto il giorno" if first.get("all_day") or not first.get("start") else \
                f"{first.get('start')}{'-' + first['end'] if first.get('end') else ''}"
            out.append(f"- Evento \"{r['label']}\" di {fmt_date(first.get('date'))}, {t} · {gone}")
        elif k == "tasks":
            due = f", scadenza {fmt_date(first['due'])}" if first.get("due") else ""
            out.append(f"- Attività \"{r['label']}\"{due} · {gone}")
        else:
            out.append(f"- {db.KIND_LABEL.get(k, k)} \"{r['label']}\" · {gone}")
    return out[:40]


def today_snapshot():
    """Promemoria messo subito prima della domanda: lo stato di oggi letto adesso dal database."""
    now = datetime.datetime.now()
    t = now.date().isoformat()
    lines = [f"[Stato attuale letto dal database alle {now.strftime('%H:%M')}: prevale su tutto ciò che è stato detto prima nella conversazione]"]
    evs = db.list_rows("events", "date=?", (t,), order="all_day DESC, start")
    if evs:
        lines.append("Eventi di oggi in agenda:")
        for e in evs:
            when = "tutto il giorno" if e.get("all_day") or not e.get("start") else f"{e['start']}{'-' + e['end'] if e.get('end') else ''}"
            lines.append(f"- {when} {e['title']}{' (fatto)' if e.get('done') else ''}")
    else:
        lines.append("Oggi non c'è nessun evento in agenda.")
    due = db.list_rows("tasks", "done=0 AND due IS NOT NULL AND due <= ?", (t,), order="due")
    if due:
        lines.append("Attività da fare entro oggi: " + "; ".join(x["title"] for x in due[:12]) + ".")
    gone = recently_deleted({"events", "tasks"}, days=2)
    if gone:
        lines.append("Eliminati di recente dall'utente (non esistono più):")
        lines += gone
    return "\n".join(lines)


def global_context():
    s = db.get_settings()
    now = datetime.datetime.now()
    today = now.date().isoformat()
    horizon = (now.date() + datetime.timedelta(days=14)).isoformat()
    past = (now.date() - datetime.timedelta(days=2)).isoformat()
    events = db.list_rows("events", "date BETWEEN ? AND ?", (past, horizon), order="date, start")
    tasks = db.list_rows("tasks", "done=0", order="due IS NULL, due")
    done_today = db.list_rows("tasks", "done=1 AND done_at LIKE ?", (today + "%",))
    goals = db.list_rows("goals", "status!='completato'", order="deadline IS NULL, deadline")
    courses = db.list_rows("courses", order="exam_date IS NULL, exam_date")
    day = db.get_daylog(today)
    cats = ", ".join(c["name"] for c in s["categories"])

    lines = [f"Adesso è {GIORNI[now.weekday()]} {now.strftime('%d/%m/%Y, ore %H:%M')}."]
    if s["city"].get("label"):
        lines.append(f"Città dell'utente: {s['city']['label']}. {_weather_line()}")
    if day.get("focus"):
        lines.append(f"Focus di oggi: {day['focus']}.")
    if day.get("mood"):
        lines.append(f"Umore dichiarato oggi: {day['mood']}/5. Energia: {day.get('energy') or '?'}/5.")
    lines.append(f"Categorie disponibili: {cats}.")
    course_names = {c["id"]: c["name"] for c in courses}
    lines.append("\n## Agenda (da 2 giorni fa ai prossimi 14)")
    if events:
        for e in events:
            t = "tutto il giorno" if e.get("all_day") else f"{e.get('start') or ''}-{e.get('end') or ''}"
            extra = f" @ {e['location']}" if e.get("location") else ""
            if e.get("course_id") in course_names:
                extra += f", esame: {course_names[e['course_id']]}"
            state = " ✓ fatto" if e.get("done") else ""
            lines.append(f"- {fmt_date(e['date'])} {t}: {e['title']} [{e.get('category') or ''}, priorità {e.get('priority')}]{extra}{state}")
    else:
        lines.append("- nessun evento")
    gone = recently_deleted({"events", "tasks", "goals", "courses"})
    if gone:
        lines.append("\n## Eliminati di recente dall'utente (NON esistono più: non citarli come impegni)")
        lines += gone
    lines.append("\n## Attività aperte")
    for t in tasks[:60]:
        lines.append(f"- {t['title']} (scadenza {fmt_date(t['due']) if t.get('due') else 'nessuna'}, priorità {t.get('priority')})")
    if not tasks:
        lines.append("- nessuna")
    lines.append(f"Completate oggi: {len(done_today)}.")
    lines.append("\n## Obiettivi")
    for g in goals[:30]:
        lines.append(f"- {g['title']}: {g.get('progress') or 0}% (scadenza {fmt_date(g['deadline']) if g.get('deadline') else 'nessuna'})")
    if not goals:
        lines.append("- nessuno")
    lines.append("\n## Corsi universitari")
    for c in courses:
        if c.get("passed"):
            lines.append(f"- {c['name']} ({c.get('cfu') or '?'} CFU): esame superato{' con ' + c['grade'] if c.get('grade') else ''}")
        else:
            lines.append(f"- {c['name']} ({c.get('cfu') or '?'} CFU), esame: {fmt_date(c['exam_date']) if c.get('exam_date') else 'non fissato'}")
    if not courses:
        lines.append("- nessuno")

    who = f"di {s['name']}" if s.get("name") else "dell'utente"
    return (
        f"Sei l'assistente personale {who} dentro la sua Life Suite, un'app locale per organizzare giornata, agenda e studio. "
        "Rispondi sempre in italiano, in modo caldo ma concreto e sintetico. Usa il markdown (titoletti brevi, elenchi) quando aiuta. "
        "Aiuti a pianificare la giornata, dare priorità, preparare esami, bilanciare studio e riposo.\n"
        + FRESH_DATA_RULES +
        "\n# Dati attuali dell'utente\n" + "\n".join(lines) + "\n" + ACTIONS_PROTOCOL + VISUALS_PROTOCOL
    )


def course_context(course_id, material_ids=()):
    c = db.get_row("courses", course_id)
    if not c:
        raise AIError("Corso non trovato")
    topics = db.list_rows("topics", "course_id=?", (course_id,), order="position, created_at")
    links = db.list_rows("links", "course_id=?", (course_id,))
    mats = db.list_rows("materials", "course_id=?", (course_id,))
    folders = {f["id"]: f for f in db.list_rows("folders", "course_id=?", (course_id,))}
    s = db.get_settings()
    today = datetime.date.today()
    lines = [f"# Corso: {c['name']}"]
    for k, lab in (("code", "Codice"), ("professor", "Docente"), ("cfu", "CFU"), ("semester", "Semestre")):
        if c.get(k):
            lines.append(f"{lab}: {c[k]}")
    if c.get("exam_date"):
        days = (datetime.date.fromisoformat(c["exam_date"]) - today).days
        lines.append(f"Esame: {fmt_date(c['exam_date'])} (tra {days} giorni)")
    if c.get("passed"):
        lines.append(f"Esame già superato{' con ' + c['grade'] if c.get('grade') else ''}.")
    if c.get("notes"):
        lines.append(f"Note sul corso: {c['notes'][:2000]}")
    lessons = db.list_rows("events", "course_id=?", (course_id,), order="date, start")
    if lessons:
        lines.append("\n## Lezioni ed eventi collegati")
        for e in lessons[-40:]:
            lines.append(f"- {fmt_date(e['date'])} {e.get('start') or ''}: {e['title']}{' ✓ fatto' if e.get('done') else ''}")
    lines.append("\n## Argomenti")
    stati = {"da_studiare": "da studiare", "in_corso": "in corso", "completato": "completato"}
    for t in topics:
        lines.append(f"- {t['title']} [{stati.get(t.get('status'), t.get('status'))}]")
        if t.get("notes"):
            lines.append("  Appunti: " + t["notes"][:2500].replace("\n", "\n  "))
    if not topics:
        lines.append("- nessun argomento inserito")
    if links:
        lines.append("\n## Link utili")
        for l in links:
            lines.append(f"- {l.get('title') or l['url']}: {l['url']}")
    if mats:
        lines.append("\n## Materiali caricati")
        def where(fid):
            names, seen = [], set()
            while fid in folders and fid not in seen:
                seen.add(fid)
                names.insert(0, folders[fid]["name"])
                fid = folders[fid].get("parent_id")
            return f"[cartella {' / '.join(names)}] " if names else ""
        for m in sorted(mats, key=lambda m: (where(m.get("folder_id")), m.get("title") or "")):
            made = ", creato da te" if m.get("origin") == "tutor" else ""
            lines.append(f"- {where(m.get('folder_id'))}{m.get('title') or m.get('filename')} ({m.get('mime')}{made})")
    gone = recently_deleted({"events", "topics", "materials", "links", "maps", "folders"}, course_id=course_id)
    if gone:
        lines.append("\n## Eliminati di recente dall'utente in questo corso (NON esistono più)")
        lines += gone

    who = f"di {s['name']}" if s.get("name") else "dello studente"
    system = (
        f"Sei il tutor universitario personale {who} per il corso \"{c['name']}\". Oggi è {GIORNI[today.weekday()]} {today.strftime('%d/%m/%Y')}. "
        "Sei preciso, paziente e didattico: spieghi partendo dall'intuizione, poi formalizzi, poi fai un esempio. "
        "Quando interroghi fai una domanda alla volta e attendi la risposta, poi correggi in modo costruttivo. "
        "Scrivi le formule in LaTeX e disegna grafici e schemi come spiegato sotto. Rispondi sempre in italiano e usa il markdown.\n"
        "Basati sugli appunti e sui materiali dell'utente quando presenti; se qualcosa non è nei materiali dillo e integra con le tue conoscenze.\n"
        "Sotto ogni grafico e disegno l'utente ha i pulsanti Scarica e Salva nei materiali: se vuole conservarli, ricordaglielo "
        "invece di dire che non puoi salvarli. Puoi anche creare dispense in PDF, come spiegato sotto.\n"
        + FRESH_DATA_RULES + "\n"
        + "\n".join(lines) + "\n" + ACTIONS_PROTOCOL + VISUALS_PROTOCOL + DOCS_PROTOCOL
    )
    selected = [m for m in mats if m["id"] in set(material_ids or ())]
    return system, selected


# ---------------------------------------------------------------- allegati
def _read_text(path, limit=120000):
    with open(path, "rb") as f:
        raw = f.read(limit + 1)
    return raw[:limit].decode("utf-8", errors="replace") + ("\n[…troncato…]" if len(raw) > limit else "")


def anthropic_attachments(materials):
    """Blocchi di contenuto per l'API Anthropic: PDF come document, immagini come image, testo inline."""
    blocks, notes = [], []
    for m in materials:
        p = material_path(m)
        if not p or not os.path.exists(p):
            continue
        ext = os.path.splitext(m.get("filename") or "")[1].lower()
        title = m.get("title") or m.get("filename")
        if m.get("mime") == "application/pdf" and m.get("size", 0) < 30 * 1024 * 1024:
            with open(p, "rb") as f:
                data = base64.standard_b64encode(f.read()).decode()
            blocks.append({"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": data},
                           "title": title})
        elif m.get("mime") in IMG_MIME and m.get("size", 0) < 5 * 1024 * 1024:
            with open(p, "rb") as f:
                data = base64.standard_b64encode(f.read()).decode()
            blocks.append({"type": "image", "source": {"type": "base64", "media_type": m["mime"], "data": data}})
        elif ext in TEXT_EXT or (m.get("mime") or "").startswith("text/"):
            blocks.append({"type": "text", "text": f"<materiale titolo=\"{title}\">\n{_read_text(p)}\n</materiale>"})
        else:
            notes.append(title)
    return blocks, notes


def text_attachments(materials):
    """Per Ollama: solo i file di testo."""
    parts, skipped = [], []
    for m in materials:
        p = material_path(m)
        ext = os.path.splitext(m.get("filename") or "")[1].lower()
        if p and os.path.exists(p) and (ext in TEXT_EXT or (m.get("mime") or "").startswith("text/")):
            parts.append(f"<materiale titolo=\"{m.get('title')}\">\n{_read_text(p, 40000)}\n</materiale>")
        else:
            skipped.append(m.get("title") or m.get("filename"))
    return "\n\n".join(parts), skipped


# ---------------------------------------------------------------- fornitori
def stream_claude_code(system, history, message, materials=(), cfg=None, snapshot=""):
    exe = claude_bin()
    if not exe:
        raise AIError("Claude Code non trovato su questo Mac. Installalo o scegli un altro fornitore nelle impostazioni.")
    os.makedirs(WORKDIR, exist_ok=True)
    transcript = []
    for h in history:
        who = "Utente" if h["role"] == "user" else "Assistente"
        when = (h.get("created_at") or "")[11:16]
        attr = f' ore="{when}"' if when else ""
        transcript.append(f"<{who}{attr}>\n{h['content']}\n</{who}>")
    prompt = ""
    if transcript:
        prompt += ("Conversazione precedente. Attenzione: eventi, attività e altri dati citati qui possono essere stati "
                   "modificati o eliminati dopo; fanno fede solo i dati attuali.\n" + "\n".join(transcript) + "\n\n")
    if snapshot:
        prompt += snapshot + "\n\n"
    files = [material_path(m) for m in materials if material_path(m) and os.path.exists(material_path(m))]
    if files:
        prompt += ("Materiali da usare (leggili con lo strumento Read prima di rispondere):\n"
                   + "\n".join(f"- {f}" for f in files) + "\n\n")
    prompt += "Nuovo messaggio dell'utente:\n" + message

    cmd = [exe, "-p", "--output-format", "stream-json", "--include-partial-messages", "--verbose",
           "--no-session-persistence", "--strict-mcp-config", "--setting-sources", "",
           "--model", cfg.get("claude_code_model") or "opus", "--effort", cfg.get("effort") or "medium",
           "--system-prompt", system]
    if files:
        cmd += ["--tools", "Read", "--allowedTools", "Read"]
        for d in sorted({os.path.dirname(f) for f in files}):
            cmd += ["--add-dir", d]
    else:
        cmd += ["--tools", ""]
    env = {k: v for k, v in os.environ.items() if not k.startswith("CLAUDE_CODE_") and k != "CLAUDECODE"}
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            cwd=WORKDIR, env=env, text=True, bufsize=1)
    proc.stdin.write(prompt)
    proc.stdin.close()
    got_text, err = False, None
    try:
        for line in proc.stdout:
            try:
                ev = json.loads(line)
            except ValueError:
                continue
            t = ev.get("type")
            if t == "stream_event":
                e = ev.get("event", {})
                if e.get("type") == "content_block_delta" and e.get("delta", {}).get("type") == "text_delta":
                    got_text = True
                    yield e["delta"]["text"]
                elif e.get("type") == "content_block_start" and got_text and e.get("content_block", {}).get("type") == "text":
                    yield "\n\n"
            elif t == "rate_limit_event":
                info = ev.get("rate_limit_info", {})
                win = info.get("unifiedWindows") or {}
                PLAN_USAGE.clear()
                PLAN_USAGE.update({"status": info.get("status"), "updated": time.time(),
                                   "windows": {k: {"pct": round((v.get("utilization") or 0) * 100),
                                                   "resets_at": v.get("resetsAt")}
                                               for k, v in win.items() if isinstance(v, dict)}})
                if not PLAN_USAGE["windows"] and info.get("rateLimitType"):
                    PLAN_USAGE["windows"] = {info["rateLimitType"]: {"pct": None, "resets_at": info.get("resetsAt")}}
            elif t == "result" and ev.get("is_error"):
                err = ev.get("result") or "Errore di Claude Code"
    finally:
        proc.wait(timeout=30)
    if not got_text:
        stderr = (proc.stderr.read() or "").strip()
        raise AIError(err or stderr[-500:] or "Claude Code non ha restituito risposta. Hai fatto il login con `claude`?")


def _anthropic_client(cfg):
    try:
        import anthropic
    except ImportError:
        raise AIError("Il pacchetto anthropic non è installato. Avvia l'app con avvia.command.")
    key = cfg.get("api_key") or os.environ.get("ANTHROPIC_API_KEY")
    if not key:
        raise AIError("Manca la API key Anthropic. Inseriscila in Impostazioni → AI.")
    return anthropic, anthropic.Anthropic(api_key=key, max_retries=2)


def stream_anthropic(system, history, message, materials=(), cfg=None, snapshot=""):
    anthropic, client = _anthropic_client(cfg)
    msgs = [{"role": h["role"], "content": h["content"]} for h in history]
    blocks, skipped = anthropic_attachments(materials)
    if snapshot:
        blocks.append({"type": "text", "text": snapshot})
    text = message + (f"\n\n(Non ho potuto allegare: {', '.join(skipped)})" if skipped else "")
    msgs.append({"role": "user", "content": blocks + [{"type": "text", "text": text}]})
    kwargs = dict(model=cfg.get("api_model") or "claude-opus-5-5", max_tokens=32000,
                  system=[{"type": "text", "text": system}], messages=msgs,
                  output_config={"effort": cfg.get("effort") or "medium"})
    try:
        try:
            # fallback lato server: se il modello rifiuta, la richiesta passa a un altro modello
            stream_cm = client.beta.messages.stream(betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kwargs)
            with stream_cm as stream:
                for t in stream.text_stream:
                    yield t
                final = stream.get_final_message()
        except anthropic.BadRequestError as e:
            if "fallback" not in str(e).lower():
                raise
            with client.messages.stream(**kwargs) as stream:
                for t in stream.text_stream:
                    yield t
                final = stream.get_final_message()
        if final.stop_reason == "refusal":
            yield "\n\n_(Il modello ha rifiutato di completare questa richiesta.)_"
        elif final.stop_reason == "max_tokens":
            yield "\n\n_(Risposta troncata per lunghezza.)_"
    except anthropic.AuthenticationError:
        raise AIError("API key Anthropic non valida.")
    except anthropic.PermissionDeniedError:
        raise AIError("La API key non ha i permessi per questo modello.")
    except anthropic.NotFoundError:
        raise AIError("Modello non trovato. Controlla il modello nelle impostazioni.")
    except anthropic.RateLimitError:
        raise AIError("Limite di richieste raggiunto. Riprova tra poco.")
    except anthropic.APIStatusError as e:
        raise AIError(f"Errore API ({e.status_code}): {getattr(e, 'message', e)}")
    except anthropic.APIConnectionError:
        raise AIError("Impossibile contattare l'API Anthropic. Controlla la connessione.")


def stream_ollama(system, history, message, materials=(), cfg=None, snapshot=""):
    url = (cfg.get("ollama_url") or "http://localhost:11434").rstrip("/") + "/api/chat"
    att, skipped = text_attachments(materials)
    content = (snapshot + "\n\n" if snapshot else "") + (att + "\n\n" if att else "") + message
    if skipped:
        content += f"\n\n(Materiali non leggibili da Ollama: {', '.join(skipped)})"
    msgs = [{"role": "system", "content": system}] + [{"role": h["role"], "content": h["content"]} for h in history]
    msgs.append({"role": "user", "content": content})
    body = json.dumps({"model": cfg.get("ollama_model") or "llama3.1", "messages": msgs, "stream": True}).encode()
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            for line in r:
                if not line.strip():
                    continue
                ev = json.loads(line)
                if ev.get("error"):
                    raise AIError("Ollama: " + ev["error"])
                piece = (ev.get("message") or {}).get("content")
                if piece:
                    yield piece
                if ev.get("done"):
                    break
    except urllib.error.URLError as e:
        raise AIError(f"Ollama non raggiungibile su {url}. È avviato? ({e.reason})")


PROVIDERS = {"claude_code": stream_claude_code, "anthropic": stream_anthropic, "ollama": stream_ollama}


def stream(system, history, message, materials=(), snapshot=""):
    cfg = db.get_settings()["ai"]
    fn = PROVIDERS.get(cfg.get("provider"), stream_claude_code)
    yield from fn(system, history, message, materials, cfg, snapshot)


def complete(system, message, materials=()):
    return "".join(stream(system, [], message, materials))


# ---------------------------------------------------------------- generatori strutturati
def extract_json(text):
    m = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    cand = m.group(1) if m else text
    start = min([i for i in (cand.find("{"), cand.find("[")) if i >= 0], default=-1)
    if start < 0:
        raise AIError("La risposta dell'AI non contiene JSON")
    end = max(cand.rfind("}"), cand.rfind("]"))
    return json.loads(cand[start:end + 1])


GEN_PROMPTS = {
    "map": (
        "Crea una mappa concettuale {focus}. Rispondi SOLO con JSON valido, senza testo prima o dopo, con questa forma:\n"
        '{{"title": "concetto centrale", "children": [{{"label": "concetto", "note": "spiegazione in max 15 parole", '
        '"children": [{{"label": "sotto-concetto", "note": "..."}}]}}]}}\n'
        "Regole: 4-7 rami principali, al massimo 3 livelli di profondità, etichette brevi (max 5 parole), note chiare."
    ),
    "quiz": (
        "Crea un quiz a scelta multipla di {n} domande {focus}, di difficoltà crescente, da esame universitario. "
        "Rispondi SOLO con JSON valido nella forma:\n"
        '{{"title": "...", "questions": [{{"q": "domanda", "options": ["A", "B", "C", "D"], "answer": 0, '
        '"explanation": "perché è corretta"}}]}}\n'
        "answer è l'indice (da 0) dell'opzione corretta. Varia la posizione della risposta corretta."
    ),
    "flashcards": (
        "Crea {n} flashcard per il ripasso {focus}. Rispondi SOLO con JSON valido nella forma:\n"
        '{{"title": "...", "cards": [{{"front": "domanda o termine", "back": "risposta concisa"}}]}}'
    ),
}


def generate(kind, course_id, topic_id=None, extra="", material_ids=(), n=8):
    if kind not in GEN_PROMPTS:
        raise AIError("Tipo di generazione non valido")
    system, mats = course_context(course_id, material_ids)
    topic = db.get_row("topics", topic_id) if topic_id else None
    focus = f"sull'argomento \"{topic['title']}\" del corso" if topic else "sull'intero corso"
    if extra:
        focus += f", con attenzione a: {extra}"
    prompt = GEN_PROMPTS[kind].format(focus=focus, n=n)
    last_err = None
    for _ in range(2):
        text = complete(system.replace(ACTIONS_PROTOCOL, "").replace(VISUALS_PROTOCOL, "").replace(DOCS_PROTOCOL, ""),
                        prompt, mats)
        try:
            data = extract_json(text)
            if kind == "map" and not isinstance(data, dict):
                raise ValueError("forma non valida")
            return data
        except (ValueError, AIError) as e:
            last_err = e
            prompt += "\nATTENZIONE: la risposta precedente non era JSON valido. Restituisci solo il JSON."
    raise AIError(f"L'AI non ha prodotto un risultato valido ({last_err})")


CLAUDE_CODE_MODELS = [("opus", "Opus · il più bravo"), ("sonnet", "Sonnet · veloce ed equilibrato"),
                      ("haiku", "Haiku · rapidissimo")]
API_MODELS = [("claude-opus-5-5", "Opus 5.5"), ("claude-sonnet-5-5", "Sonnet 5.5"), ("claude-haiku-5-5", "Haiku 5.5"),
              ("claude-fable-5-2", "Fable 5.2 · il più capace")]


def ollama_models(cfg):
    try:
        url = (cfg.get("ollama_url") or "http://localhost:11434").rstrip("/") + "/api/tags"
        with urllib.request.urlopen(url, timeout=1.5) as r:
            return [m["name"] for m in json.loads(r.read()).get("models", [])]
    except Exception:
        return []


def models():
    """Modelli selezionabili dal pannello dell'assistente, raggruppati per fornitore."""
    cfg = db.get_settings()["ai"]
    groups = []
    if claude_bin():
        groups.append({"provider": "claude_code", "label": "Claude Code · piano Pro",
                       "models": [{"id": k, "label": l} for k, l in CLAUDE_CODE_MODELS]})
    if cfg.get("api_key") or os.environ.get("ANTHROPIC_API_KEY"):
        groups.append({"provider": "anthropic", "label": "API Anthropic",
                       "models": [{"id": k, "label": l} for k, l in API_MODELS]})
    om = ollama_models(cfg)
    if om:
        groups.append({"provider": "ollama", "label": "Ollama · locale", "models": [{"id": m, "label": m} for m in om]})
    return {"groups": groups, "current": {"provider": cfg.get("provider"),
                                          "model": {"claude_code": cfg.get("claude_code_model"),
                                                    "anthropic": cfg.get("api_model"),
                                                    "ollama": cfg.get("ollama_model")}.get(cfg.get("provider"))}}


def status():
    cfg = db.get_settings()["ai"]
    out = {"provider": cfg.get("provider"), "claude_code": bool(claude_bin()),
           "has_api_key": bool(cfg.get("api_key") or os.environ.get("ANTHROPIC_API_KEY")),
           "plan_usage": PLAN_USAGE or None}
    out["model"] = {"claude_code": cfg.get("claude_code_model"), "anthropic": cfg.get("api_model"),
                    "ollama": cfg.get("ollama_model")}.get(cfg.get("provider"))
    return out
