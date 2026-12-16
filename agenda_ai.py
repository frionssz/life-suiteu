"""L'agenda vista dal tutor e dall'Assistente.

Funzioni pure (ricevono eventi, esami e date, restituiscono testo): così si provano senza server e senza AI.
- riconosci(): quali esami e quali categorie nomina una domanda («fisica 2», «elettronica»…). Lo fa l'app, non l'AI.
- agenda_testo(): l'agenda per il prompt su tre livelli (completa vicino a oggi, compatta fino all'orizzonte, gli eventi
  degli esami nominati a qualsiasi data), con un tetto alla lunghezza e la data fino a cui l'AI vede davvero.
"""
import datetime, re, unicodedata

GIORNI_BREVI = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"]
VICINO_PRIMA, VICINO_DOPO = 2, 14         # giorni completi: da 2 giorni fa ai prossimi 14
ORIZZONTE_PREDEFINITO, ORIZZONTE_MIN, ORIZZONTE_MAX = 90, 14, 365
TETTO = 15_000                            # caratteri dell'agenda nel prompt (circa 4000 token)

ROMANI = {"i": "1", "ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6", "vii": "7", "viii": "8", "ix": "9", "x": "10"}
# parole che non bastano da sole a riconoscere un esame («fondamenti», «laboratorio»…)
VUOTE = {"di", "del", "della", "dei", "delle", "degli", "e", "ed", "per", "con", "in", "a", "al", "alla", "la", "il", "lo",
         "le", "gli", "l", "d", "da", "su", "fondamenti", "introduzione", "elementi", "principi", "corso", "laboratorio",
         "teoria", "metodi", "tecniche", "applicata", "applicate", "applicato", "applicati", "generale", "avanzata",
         "avanzato", "esame", "modulo", "parte", "lab"}


def orizzonte(cfg_ai):
    """I giorni dell'orizzonte dalle impostazioni (ai.agenda_giorni), sempre tra 14 e 365."""
    try:
        n = int((cfg_ai or {}).get("agenda_giorni") or ORIZZONTE_PREDEFINITO)
    except (TypeError, ValueError):
        n = ORIZZONTE_PREDEFINITO
    return max(ORIZZONTE_MIN, min(ORIZZONTE_MAX, n))


# ---------------------------------------------------------------- riconoscimento dei nomi
def norma(s):
    """minuscole, senza accenti e punteggiatura, numeri romani come cifre: «Fisica II» → ['fisica', '2']."""
    s = unicodedata.normalize("NFKD", str(s or "").lower())
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = re.sub(r"(\d)([a-z])|([a-z])(\d)", lambda m: f"{m[1] or m[3]} {m[2] or m[4]}", s)   # «fisica2» = «fisica 2»
    return [ROMANI.get(t, t) for t in re.findall(r"[a-z0-9]+", s)]


def _colpisce(t, w):
    """La parola t della domanda indica la parola w del nome? Intera, abbreviata (≥4 lettere: «elettr») o
    con un'altra desinenza («elettronici» per «elettronica»)."""
    if t == w:
        return True
    if t.isdigit() or w.isdigit():
        return False
    if len(t) >= 4 and w.startswith(t):
        return True
    comune = 0
    for a, b in zip(t, w):
        if a != b:
            break
        comune += 1
    return comune >= max(5, len(w) - 2)


def _contiene(seq, sub):
    n = len(sub)
    return n > 0 and any(seq[i:i + n] == sub for i in range(len(seq) - n + 1))


def corso_nominato(parole, corso):
    """Le parole (già normalizzate) di un testo nominano l'esame? Nome intero, codice, oppure una parola che conta del
    nome (anche abbreviata); se nel testo subito dopo c'è un numero, deve essere quello del nome («fisica 2» ≠ Fisica I)."""
    nome = norma(corso.get("name"))
    if not nome:
        return False
    if _contiene(parole, nome):
        return True
    codice = norma(corso.get("code"))
    if codice and len("".join(codice)) >= 3 and _contiene(parole, codice):
        return True
    numeri = {w for w in nome if w.isdigit()}
    utili = [w for w in nome if not w.isdigit() and w not in VUOTE and len(w) >= 3]
    for i, t in enumerate(parole):
        if t.isdigit() or t in VUOTE or len(t) < 3 or not any(_colpisce(t, w) for w in utili):
            continue
        # il numero che segue (anche dopo un'altra parola del nome: «analisi matematica 2»)
        dopo = None
        for u in parole[i + 1:i + 4]:
            if u.isdigit():
                dopo = u
                break
            if not any(_colpisce(u, w) for w in nome):
                break
        if dopo is None or not numeri or dopo in numeri:
            return True
    return False


def riconosci(testo, corsi, categorie):
    """(id degli esami nominati, nomi delle categorie nominate) nel testo di una domanda. Le categorie solo a parola
    intera, e mai «Altro» (è una parola troppo comune)."""
    parole = norma(testo)
    if not parole:
        return set(), set()
    ids = {c["id"] for c in corsi if corso_nominato(parole, c)}
    cats = set()
    for nome in categorie:
        n = norma(nome)
        if n and n != ["altro"] and _contiene(parole, n):
            cats.add(nome)
    return ids, cats


# ---------------------------------------------------------------- l'agenda come testo
def giorno(iso):
    """«gio 08/01/2027»."""
    try:
        d = datetime.date.fromisoformat(iso)
    except (TypeError, ValueError):
        return str(iso or "")
    return f"{GIORNI_BREVI[d.weekday()]} {d.strftime('%d/%m/%Y')}"


def orario(e):
    if e.get("all_day") or not e.get("start"):
        return "tutto il giorno"
    return f"{e['start']}-{e['end']}" if e.get("end") else e["start"]


def riga_completa(e, nomi_corsi):
    extra = f" @ {e['location']}" if e.get("location") else ""
    if e.get("course_id") in nomi_corsi:
        extra += f", esame: {nomi_corsi[e['course_id']]}"
    fatto = " ✓ fatto" if e.get("done") else ""
    return f"- {giorno(e['date'])} {orario(e)}: {e['title']} [{e.get('category') or ''}, priorità {e.get('priority') or 'media'}]{extra}{fatto}"


def riga_compatta(e, nomi_corsi):
    esame = f" ({nomi_corsi[e['course_id']]})" if e.get("course_id") in nomi_corsi else ""
    fatto = " ✓" if e.get("done") else ""
    return f"- {giorno(e['date'])} {orario(e)}: {e['title']}{esame}{fatto}"


def _min(hm):
    try:
        h, m = str(hm).split(":")
        return int(h) * 60 + int(m)
    except (ValueError, AttributeError):
        return None


def _hm(m):
    return f"{m // 60}" if m % 60 == 0 else f"{m // 60}:{m % 60:02d}"


def riassunto_giorno(d, evs):
    """«- lun 12/01/2027: occupato 9-13, 15-17» (gli intervalli che si toccano si uniscono)."""
    if any(e.get("all_day") or not e.get("start") for e in evs):
        tutto = True
    else:
        tutto = False
    iv = []
    for e in evs:
        a = _min(e.get("start"))
        if a is None:
            continue
        b = _min(e.get("end"))
        b = a + 60 if b is None or b == a else (24 * 60 if b < a else b)
        iv.append([a, b])
    iv.sort()
    uniti = []
    for a, b in iv:
        if uniti and a <= uniti[-1][1]:
            uniti[-1][1] = max(uniti[-1][1], b)
        else:
            uniti.append([a, b])
    parti = [f"{_hm(a)}-{_hm(b)}" for a, b in uniti]
    if tutto:
        parti.insert(0, "evento di tutto il giorno")
    return f"- {giorno(d)}: occupato {', '.join(parti)} ({len(evs)} eventi)"


def _ordina(evs):
    return sorted(evs, key=lambda e: (e.get("date") or "", 0 if e.get("all_day") or not e.get("start") else 1, e.get("start") or ""))


def agenda_testo(eventi, corsi, oggi, giorni=ORIZZONTE_PREDEFINITO, nominati=(), categorie=(), tetto=TETTO,
                 corso_tutor=None):
    """L'agenda per il prompt. eventi: tutte le righe di events; corsi: le righe di courses; oggi: datetime.date;
    giorni: l'orizzonte; nominati: id degli esami nominati (per il tutor c'è sempre il suo); categorie: nomi delle
    categorie nominate. Restituisce (testo, data fino a cui l'AI vede tutta l'agenda)."""
    nomi = {c["id"]: c["name"] for c in corsi}
    nominati = set(nominati or ()) | ({corso_tutor} if corso_tutor else set())
    categorie = set(categorie or ())
    # gli eventi non collegati ma con il nome dell'esame nel titolo («Lezione Fisica 2») contano come suoi
    da_nominati = [c for c in corsi if c["id"] in nominati]

    def nominato(e):
        if e.get("course_id") in nominati or (e.get("category") in categorie):
            return True
        if da_nominati and not e.get("course_id"):
            parole = norma(e.get("title"))
            return any(corso_nominato(parole, c) for c in da_nominati)
        return False

    inizio = (oggi - datetime.timedelta(days=VICINO_PRIMA)).isoformat()
    fine_vicino = (oggi + datetime.timedelta(days=VICINO_DOPO)).isoformat()
    giorni = max(giorni, VICINO_DOPO)
    fine = (oggi + datetime.timedelta(days=giorni)).isoformat()
    vicini, lontani, fuori = [], [], []
    for e in _ordina(eventi):
        d = e.get("date") or ""
        if inizio <= d <= fine_vicino:
            vicini.append(e)
        elif fine_vicino < d <= fine:
            lontani.append(e)
        elif nominato(e):
            fuori.append(e)

    def costruisci(visto_fino, riassumi):
        """riassumi: i giorni lontani i cui eventi non nominati diventano una riga «occupato …»."""
        righe = [f"\n## Agenda (completa dal {giorno(inizio)} al {giorno(fine_vicino)})"]
        righe += [riga_completa(e, nomi) for e in vicini] or ["- nessun evento"]
        if visto_fino > fine_vicino:
            righe.append(f"\n## Agenda dal {giorno((oggi + datetime.timedelta(days=VICINO_DOPO + 1)).isoformat())} "
                         f"al {giorno(visto_fino)} (una riga per evento, senza note"
                         f"{'; dove c`è «occupato» vedi solo gli orari' if riassumi else ''})".replace("`", "'"))
            per_giorno = {}
            for e in lontani:
                if e["date"] <= visto_fino:
                    per_giorno.setdefault(e["date"], []).append(e)
            if not per_giorno:
                righe.append("- nessun evento")
            for d in sorted(per_giorno):
                evs = per_giorno[d]
                if d in riassumi:
                    noti = [e for e in evs if nominato(e)]
                    altri = [e for e in evs if not nominato(e)]
                    if altri:
                        righe.append(riassunto_giorno(d, altri))
                    righe += [riga_compatta(e, nomi) for e in noti]
                else:
                    righe += [riga_compatta(e, nomi) for e in evs]
        # gli eventi degli esami nominati fuori dalla finestra (prima o dopo), a qualsiasi data
        extra = [e for e in fuori] + [e for e in lontani if e["date"] > visto_fino and nominato(e)]
        if extra:
            quali = ", ".join(sorted({nomi[i] for i in nominati if i in nomi} | categorie)) or "quelli nominati"
            righe.append(f"\n## Altri eventi di {quali} (fuori dalla finestra qui sopra, a qualsiasi data)")
            righe += [riga_compatta(e, nomi) for e in _ordina(extra)]
        dopo = ", ".join(sorted({nomi[i] for i in nominati if i in nomi} | categorie))
        nota = (f"\nCOSA VEDI DELL'AGENDA: tutti gli eventi dal {giorno(inizio)} al {giorno(visto_fino)}"
                + (f" (dopo il {giorno(fine_vicino)} in forma compatta)" if visto_fino > fine_vicino else "")
                + (f"; prima e dopo questo periodo solo gli eventi di: {dopo}" if dopo else "")
                + f". Dopo il {giorno(visto_fino)} l'agenda NON è vuota: semplicemente non la vedi. Se la domanda riguarda "
                  "date fuori da questo periodo, dillo chiaramente (e suggerisci di nominare l'esame o la categoria, o di "
                  "allungare l'orizzonte in Impostazioni → Intelligenza artificiale) invece di rispondere come se lì non ci "
                  "fosse niente.")
        return "\n".join(righe) + "\n" + nota

    # 1) tutto in chiaro; 2) i giorni lontani (dal più lontano) diventano righe «occupato»; 3) l'orizzonte si accorcia
    giorni_lontani = sorted({e["date"] for e in lontani}, reverse=True)
    riassumi = set()
    testo = costruisci(fine, riassumi)
    for d in giorni_lontani:
        if len(testo) <= tetto:
            break
        riassumi.add(d)
        testo = costruisci(fine, riassumi)
    visto = fine
    for d in giorni_lontani:
        if len(testo) <= tetto:
            break
        visto = (datetime.date.fromisoformat(d) - datetime.timedelta(days=1)).isoformat()
        visto = max(visto, fine_vicino)
        testo = costruisci(visto, riassumi)
    return testo, visto


# ================================================================ fase 2: gli spazi liberi per lo studio
# Le impostazioni «Studio» (chiave studio): fasce orarie per giorno della settimana (0 = lunedì), periodi liberi,
# massimo di ore di studio al giorno, pausa prima e dopo ogni impegno. «Sessione di studio» = evento di categoria Studio.
CATEGORIA_STUDIO = "Studio"
CATEGORIE_NON_BLOCCANO = ("Personale", "Svago")   # i loro eventi di tutto il giorno sono promemoria (compleanni…)
SESSIONE_MIN = 30                                  # uno spazio più corto non si propone
SESSIONE_LUNGA = 120                               # alla vigilia di un esame, niente sessioni più lunghe di altri esami
GIORNI_SENZA_ESAME = 28                            # fin dove si calcola se non c'è una data d'esame
GIORNI_MAX = 180
TETTO_SPAZI = 8000

STUDIO_PREDEFINITO = {
    "fasce": {"0": [["09:00", "13:00"], ["15:00", "19:00"]], "1": [["09:00", "13:00"], ["15:00", "19:00"]],
              "2": [["09:00", "13:00"], ["15:00", "19:00"]], "3": [["09:00", "13:00"], ["15:00", "19:00"]],
              "4": [["09:00", "13:00"], ["15:00", "19:00"]], "5": [["09:00", "12:00"]], "6": []},
    "liberi": [],            # periodi liberi: [{"da": "2026-12-24", "a": "2026-12-26"}]
    "max_ore": 6,
    "pausa_min": 15,
}
_HM = re.compile(r"^([01]?\d|2[0-4]):([0-5]\d)$")
_DATA = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def pulisci_studio(v):
    """Le impostazioni «Studio» controllate: fasce valide (inizio < fine, unite se si accavallano, al massimo 6 al
    giorno), periodi liberi con date vere (al massimo 100), ore 0.5-16, pausa 0-120 minuti."""
    v = v if isinstance(v, dict) else {}
    out = {"fasce": {}, "liberi": [], "max_ore": STUDIO_PREDEFINITO["max_ore"], "pausa_min": STUDIO_PREDEFINITO["pausa_min"]}
    fasce = v.get("fasce") if isinstance(v.get("fasce"), dict) else STUDIO_PREDEFINITO["fasce"]
    for g in range(7):
        iv = []
        for f in fasce.get(str(g)) or []:
            if not (isinstance(f, (list, tuple)) and len(f) == 2):
                continue
            a, b = _min(f[0]) if _HM.match(str(f[0])) else None, _min(f[1]) if _HM.match(str(f[1])) else None
            if a is None or b is None or not a < b <= 1440:
                continue
            iv.append([a, b])
        iv.sort()
        uniti = []
        for a, b in iv:
            if uniti and a <= uniti[-1][1]:
                uniti[-1][1] = max(uniti[-1][1], b)
            else:
                uniti.append([a, b])
        out["fasce"][str(g)] = [[_hhmm(a), _hhmm(b)] for a, b in uniti[:6]]
    for p in (v.get("liberi") or [])[:100]:
        if not isinstance(p, dict):
            continue
        da, a = str(p.get("da") or ""), str(p.get("a") or p.get("da") or "")
        try:
            if not (_DATA.match(da) and _DATA.match(a)):
                raise ValueError
            datetime.date.fromisoformat(da), datetime.date.fromisoformat(a)
        except ValueError:
            continue
        out["liberi"].append({"da": min(da, a), "a": max(da, a)})
    try:
        out["max_ore"] = max(0.5, min(16.0, round(float(v.get("max_ore", out["max_ore"])) * 2) / 2))
    except (TypeError, ValueError):
        pass
    try:
        out["pausa_min"] = max(0, min(120, int(v.get("pausa_min", out["pausa_min"]))))
    except (TypeError, ValueError):
        pass
    if isinstance(out["max_ore"], float) and out["max_ore"].is_integer():
        out["max_ore"] = int(out["max_ore"])
    return out


def _hhmm(m):
    return f"{m // 60:02d}:{m % 60:02d}"


def intervallo(e):
    """[inizio, fine] in minuti dal mezzanotte dell'evento; None per un evento di tutto il giorno. Senza fine vale 1 ora;
    con la fine prima dell'inizio passa la mezzanotte (la fine va il giorno dopo: fine > 1440)."""
    if e.get("all_day") or not e.get("start"):
        return None
    a = _min(e.get("start"))
    if a is None:
        return None
    b = _min(e.get("end"))
    if b is None or b == a:
        b = a + 60
    elif b < a:
        b += 1440
    return [a, b]


def blocca_giorno(e):
    """Un evento di tutto il giorno occupa la giornata, tranne quelli di Personale e Svago (promemoria)."""
    return (e.get("all_day") or not e.get("start")) and e.get("category") not in CATEGORIE_NON_BLOCCANO


def occupato(eventi, d):
    """(tutto il giorno occupato?, intervalli occupati del giorno d in minuti), anche dagli eventi del giorno prima che
    passano la mezzanotte."""
    iso = d.isoformat()
    ieri = (d - datetime.timedelta(days=1)).isoformat()
    tutto, iv = False, []
    for e in eventi:
        if e.get("date") == iso:
            if blocca_giorno(e):
                tutto = True
            x = intervallo(e)
            if x:
                iv.append([x[0], min(x[1], 1440)])
        elif e.get("date") == ieri:
            x = intervallo(e)
            if x and x[1] > 1440:
                iv.append([0, x[1] - 1440])
    return tutto, iv


def _sottrai(liberi, occ):
    for a, b in occ:
        nuovo = []
        for x, y in liberi:
            if b <= x or a >= y:
                nuovo.append([x, y])
                continue
            if a > x:
                nuovo.append([x, a])
            if b < y:
                nuovo.append([b, y])
        liberi = nuovo
    return liberi


def minuti_studio(eventi, d):
    """I minuti di studio già in agenda il giorno d (eventi di categoria Studio)."""
    tot = 0
    for e in eventi:
        if e.get("date") == d.isoformat() and e.get("category") == CATEGORIA_STUDIO:
            x = intervallo(e)
            tot += (min(x[1], 1440) - x[0]) if x else 0
    return tot


def spazi_liberi(eventi, studio, da, a, corsi=(), adesso=None):
    """Gli spazi liberi per studiare dal giorno da al giorno a (datetime.date, compresi): le fasce di studio meno gli
    eventi, con la pausa prima e dopo ogni impegno, tagliati al massimo di ore del giorno (meno lo studio già in
    agenda). adesso (datetime.datetime): il giorno di oggi parte da quest'ora. Un elenco di giorni:
    {"date", "spazi": [[inizio, fine] in minuti], "residuo": minuti di studio ancora possibili, "vigilia": [esami],
     "motivo": perché il giorno non ha spazi (libero, occupato, esame, massimo raggiunto) o ""}.
    I calcoli usano l'ora dell'orologio (minuti dalla mezzanotte), quindi il cambio dell'ora legale non sposta niente."""
    studio = pulisci_studio(studio)
    pausa = studio["pausa_min"]
    massimo = int(studio["max_ore"] * 60)
    esami = {}
    for c in corsi:
        if c.get("exam_date") and not c.get("passed"):
            esami.setdefault(c["exam_date"], []).append(c["name"])
    per_giorno = {}             # gli eventi raggruppati per giorno: ogni giorno guarda solo i suoi e quelli del giorno prima
    for e in eventi:
        per_giorno.setdefault(e.get("date"), []).append(e)
    out = []
    d = da
    while d <= a:
        iso = d.isoformat()
        vicini = per_giorno.get(iso, []) + per_giorno.get((d - datetime.timedelta(days=1)).isoformat(), [])
        giorno_d = {"date": iso, "spazi": [], "residuo": 0, "vigilia": [], "motivo": ""}
        domani = (d + datetime.timedelta(days=1)).isoformat()
        giorno_d["vigilia"] = esami.get(domani, [])
        fasce = [[_min(x), _min(y)] for x, y in studio["fasce"].get(str(d.weekday()), [])]
        if any(p["da"] <= iso <= p["a"] for p in studio["liberi"]):
            giorno_d["motivo"] = "giorno libero"
        elif not fasce:
            giorno_d["motivo"] = "nessuna fascia di studio"
        elif iso in esami:
            giorno_d["motivo"] = "esame di " + ", ".join(esami[iso])
        else:
            tutto, occ = occupato(vicini, d)
            if tutto:
                giorno_d["motivo"] = "occupato tutto il giorno"
            else:
                occ = [[max(0, x - pausa), min(1440, y + pausa)] for x, y in occ]
                if adesso and d == adesso.date():
                    m = adesso.hour * 60 + adesso.minute
                    occ.append([0, -(-m // 15) * 15])          # da adesso, arrotondato al quarto d'ora dopo
                liberi = [s for s in _sottrai(fasce, occ) if s[1] - s[0] >= SESSIONE_MIN]
                residuo = max(0, massimo - minuti_studio(per_giorno.get(iso, []), d))
                if not liberi:
                    giorno_d["motivo"] = "nessuno spazio libero"
                elif residuo < SESSIONE_MIN:
                    giorno_d["motivo"] = "raggiunto il massimo di ore di studio"
                else:
                    giorno_d["spazi"], giorno_d["residuo"] = liberi, min(residuo, sum(y - x for x, y in liberi))
        out.append(giorno_d)
        d += datetime.timedelta(days=1)
    return out


def _ore(m):
    h, r = divmod(int(m), 60)
    return f"{h}h" + (f"{r:02d}" if r else "") if h else f"{r} min"


def spazi_testo(giorni, tetto=TETTO_SPAZI):
    """Una riga per giorno: «- lun 08/12/2026: 09:00-10:45, 15:15-19:00 (al massimo 4h di studio)». Restituisce
    (testo, ultimo giorno scritto)."""
    righe, ultimo = [], None
    for g in giorni:
        if g["spazi"]:
            r = f"- {giorno(g['date'])}: " + ", ".join(f"{_hhmm(x)}-{_hhmm(y)}" for x, y in g["spazi"])
            r += f" (al massimo {_ore(g['residuo'])} di studio)"
        else:
            r = f"- {giorno(g['date'])}: niente ({g['motivo']})"
        if g["vigilia"]:
            r += f" · VIGILIA dell'esame di {', '.join(g['vigilia'])}: niente sessioni oltre 2h di altri esami"
        if sum(len(x) + 1 for x in righe) + len(r) > tetto:
            righe.append(f"- (oltre il {giorno(ultimo)} gli spazi non sono elencati: la lista era troppo lunga)")
            break
        righe.append(r)
        ultimo = g["date"]
    return "\n".join(righe), ultimo


PIANO_RE = re.compile(r"\b(pian[oi] (di|d|per|dello|del|della) (studio|ripasso|lavoro|preparazione)|pianific\w*|"
                      r"organizz\w*|session[ei]\b|calendari\w*|distribu\w*|scalett\w*|ripartisc\w*|ripartire|"
                      r"tabella di marcia|quando (posso |devo |dovrei |potrei )?(studi|ripass)\w*|orari\w* di studio|"
                      r"ripianific\w*|programma (di|d) studio|piano studio)")


def chiede_pianificazione(testo):
    """La domanda riguarda un piano di studio o la pianificazione? (lo decide l'app, a parole chiave)"""
    t = " ".join(norma(testo))
    return bool(PIANO_RE.search(t))


def fine_pianificazione(corsi, oggi, nominati=(), corso_tutor=None, giorni=ORIZZONTE_PREDEFINITO):
    """Fin dove calcolare gli spazi: la data d'esame del tutor, o l'ultima tra gli esami nominati, o l'ultimo esame
    entro l'orizzonte; senza date, 28 giorni. Mai oltre 180 giorni."""
    def data(c):
        try:
            d = datetime.date.fromisoformat(c.get("exam_date") or "")
        except ValueError:
            return None
        return d if d > oggi and not c.get("passed") else None
    scelti = [c for c in corsi if c["id"] == corso_tutor] if corso_tutor else [c for c in corsi if c["id"] in set(nominati)]
    date = [d for d in map(data, scelti) if d]
    if not date and not corso_tutor:
        date = [d for d in map(data, corsi) if d and (d - oggi).days <= giorni]
    fine = max(date) if date else oggi + datetime.timedelta(days=GIORNI_SENZA_ESAME)
    return min(fine, oggi + datetime.timedelta(days=GIORNI_MAX))


def carico_esami(eventi, corsi, oggi):
    """Per ogni esame non superato: data dell'esame e sessioni di studio (categoria Studio, collegate all'esame) già in
    agenda da oggi in poi, non fatte."""
    righe = []
    for c in sorted(corsi, key=lambda c: (c.get("exam_date") or "9999", c.get("name") or "")):
        if c.get("passed"):
            continue
        sess = [e for e in eventi if e.get("course_id") == c["id"] and e.get("category") == CATEGORIA_STUDIO
                and (e.get("date") or "") >= oggi.isoformat() and not e.get("done")]
        if not sess and not c.get("exam_date"):
            continue
        try:
            tra = (datetime.date.fromisoformat(c["exam_date"]) - oggi).days
            quando = f"esame {giorno(c['exam_date'])} (tra {tra} giorni)" if tra >= 0 else f"esame passato il {giorno(c['exam_date'])}"
        except (TypeError, ValueError):
            quando = "esame non fissato"
        if sess:
            minuti = sum((min(x[1], 1440) - x[0]) for x in map(intervallo, sess) if x)
            date = sorted(e["date"] for e in sess)
            studio = (f"{len(sess)} {'sessione' if len(sess) == 1 else 'sessioni'} di studio in agenda ({_ore(minuti)}), "
                      + (f"il {giorno(date[0])}" if date[0] == date[-1] else f"dal {giorno(date[0])} al {giorno(date[-1])}"))
        else:
            studio = "nessuna sessione di studio in agenda"
        righe.append(f"- {c['name']}: {quando}; {studio}")
    return righe


REGOLE_PIANO = """
## Regole per i piani di studio (importanti)
- Le sessioni di studio che proponi vanno SOLO dentro gli «Spazi liberi per studiare» elencati qui sotto: li calcola l'app
  dalle fasce di studio dell'utente, togliendo gli eventi in agenda e le pause. Non inventare altri orari e non andare
  oltre «al massimo … di studio» di ogni giorno.
- Le sessioni di studio sono eventi di categoria «Studio» con il campo "course" dell'esame.
- Se gli spazi non bastano per preparare l'esame, dillo chiaramente e proponi cosa ridurre (argomenti da sintetizzare,
  sessioni più corte, giorni liberi da usare) invece di sovrapporre eventi.
- Bilancia il carico tra gli esami: tieni conto delle sessioni già in agenda per gli altri esami e delle loro date.
  Il giorno prima di un esame (VIGILIA) niente sessioni lunghe (oltre 2 ore) di un altro esame, salvo richiesta esplicita.
- Le fasce di studio si cambiano in Impostazioni → Studio: se l'utente vuole studiare in altri orari, ricordaglielo.
"""


def contesto_piano(eventi, corsi, studio, oggi, adesso=None, nominati=(), corso_tutor=None, giorni=ORIZZONTE_PREDEFINITO):
    """Il blocco per una domanda di pianificazione: regole, spazi liberi da oggi alla data dell'esame."""
    fine = fine_pianificazione(corsi, oggi, nominati, corso_tutor, giorni)
    g = spazi_liberi(eventi, studio, oggi, fine, corsi, adesso)
    testo, ultimo = spazi_testo(g)
    tot = sum(x["residuo"] for x in g)
    st = pulisci_studio(studio)
    nomi = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"]
    fasce = "; ".join(f"{nomi[i]} " + (", ".join(f"{a}-{b}" for a, b in st["fasce"][str(i)]) or "niente") for i in range(7))
    return (REGOLE_PIANO
            + f"\n## Spazi liberi per studiare (dal {giorno(oggi.isoformat())} al {giorno(fine.isoformat())}, calcolati dall'app)\n"
            + f"Fasce di studio dell'utente: {fasce}. Pausa tra due impegni: {st['pausa_min']} minuti. "
            + f"Massimo {st['max_ore']} ore di studio al giorno. In tutto restano circa {_ore(tot)} di studio possibili.\n"
            + (testo or "- nessuno spazio libero")
            + (f"\nDopo il {giorno(fine.isoformat())} gli spazi non sono calcolati." if ultimo else ""))


# ================================================================ fase 3: le sovrapposizioni delle proposte dell'AI
GIORNI_RICERCA = 60     # «Sposta nel primo spazio libero» cerca nei prossimi 60 giorni


def _stesso(a, e):
    """La proposta è già in agenda (stesso titolo, giorno e ora d'inizio): non è una sovrapposizione."""
    return (str(a.get("title") or "").strip().lower() == str(e.get("title") or "").strip().lower()
            and a.get("date") == e.get("date") and (a.get("start") or "") == (e.get("start") or ""))


def sovrapposizioni(a, eventi):
    """Gli eventi che si sovrappongono alla proposta a (un evento con date, start, end): stessi orari nello stesso
    giorno, eventi di tutto il giorno che occupano la giornata, eventi a cavallo della mezzanotte (da una parte o
    dall'altra). Una proposta di tutto il giorno non si controlla (di solito è un promemoria)."""
    x = intervallo(a)
    if not x or not a.get("date"):
        return []
    try:
        d = datetime.date.fromisoformat(a["date"])
    except ValueError:
        return []
    ieri, domani = (d - datetime.timedelta(days=1)).isoformat(), (d + datetime.timedelta(days=1)).isoformat()
    out = []
    for e in eventi:
        if _stesso(a, e):
            continue
        y = intervallo(e)
        pezzi = []
        if e.get("date") == a["date"]:
            if blocca_giorno(e):
                out.append(e)
                continue
            pezzi = [y] if y else []
        elif e.get("date") == ieri and y and y[1] > 1440:
            pezzi = [[y[0] - 1440, y[1] - 1440]]
        elif e.get("date") == domani and x[1] > 1440:
            if blocca_giorno(e):
                out.append(e)
                continue
            pezzi = [[y[0] + 1440, y[1] + 1440]] if y else []
        if any(p[0] < x[1] and x[0] < p[1] for p in pezzi):
            out.append(e)
    return out


def _cerca(durata, da, a, eventi, studio, corsi, adesso, di_studio, corso, ultimo=False):
    """Il primo spazio libero di durata minuti tra i giorni da e a (compresi); con ultimo=True il più tardi (il giorno
    più vicino ad a). di_studio: conta il massimo di ore del giorno; corso (nome): alla vigilia di un ALTRO esame una
    sessione lunga non si mette."""
    if a < da:
        return None
    giorni = spazi_liberi(eventi, studio, da, a, corsi, adesso)
    for g in (reversed(giorni) if ultimo else giorni):
        if di_studio and g["residuo"] < durata:
            continue
        if g["vigilia"] and durata > SESSIONE_LUNGA and not any(corso and corso_nominato(norma(corso), {"name": v})
                                                                 for v in g["vigilia"]):
            continue
        adatti = [(s, f) for s, f in g["spazi"] if f - s >= durata]
        if adatti:
            s = adatti[-1][0] if ultimo else adatti[0][0]
            return {"date": g["date"], "start": _hhmm(s), "end": _hhmm(s + durata)}
    return None


def primo_spazio(a, eventi, studio, corsi=(), adesso=None, giorni=GIORNI_RICERCA):
    """Il primo spazio libero (fasce di studio meno eventi e pause) lungo quanto la proposta a, dal suo giorno (o da
    oggi, se è nel passato) per i prossimi giorni. Per le sessioni di studio conta anche il massimo di ore del giorno;
    alla vigilia di un altro esame una sessione lunga non si mette. {"date", "start", "end"} o None."""
    x = intervallo(a)
    if not x:
        return None
    adesso = adesso or datetime.datetime.now()
    try:
        da = max(datetime.date.fromisoformat(a["date"]), adesso.date())
    except (KeyError, TypeError, ValueError):
        da = adesso.date()
    return _cerca(x[1] - x[0], da, da + datetime.timedelta(days=giorni), eventi, studio, corsi, adesso,
                  a.get("category") == CATEGORIA_STUDIO, str(a.get("course") or ""))


def _come_evento(a):
    return {"title": a.get("title") or "", "date": a.get("date"), "start": a.get("start") or "", "end": a.get("end") or "",
            "all_day": 0 if a.get("start") else 1, "category": a.get("category") or "", "_proposta": True}


def controlla(azioni, eventi, studio, corsi=(), adesso=None):
    """Le proposte «evento» di un messaggio controllate contro l'agenda e contro quelle che le precedono nello stesso
    messaggio. Per ognuna: {"i", "gia_presente", "sovrapposizioni": [{title, date, start, end, all_day, proposta}],
    "spazio": il primo spazio libero (solo se si sovrappone) o None}."""
    out = []
    proposte = [(k, a) for k, a in enumerate(azioni) if isinstance(a, dict) and a.get("type", "event") == "event" and a.get("date")]
    for n, (k, a) in enumerate(proposte):
        gia = any(_stesso(a, e) for e in eventi)
        prima = [_come_evento(b) for _, b in proposte[:n] if not any(_stesso(b, e) for e in eventi)]
        conf = [] if gia else sovrapposizioni(a, eventi) + sovrapposizioni(a, prima)
        spazio = None
        if conf:
            altre = [_come_evento(b) for j, b in proposte if j != k and not any(_stesso(b, e) for e in eventi)]
            spazio = primo_spazio(a, eventi + altre, studio, corsi, adesso)
        out.append({"i": a.get("i", k), "gia_presente": gia, "spazio": spazio,
                    "sovrapposizioni": [{"title": e.get("title") or "", "date": e.get("date"), "start": e.get("start") or "",
                                         "end": e.get("end") or "", "all_day": bool(e.get("all_day") or not e.get("start")),
                                         "proposta": bool(e.get("_proposta"))} for e in conf]})
    return out


# ================================================================ fase 4: «Ripianifica lo studio» nell'Agenda
GIORNI_PASSATI = 14     # con «includi le passate»: le sessioni non fatte degli ultimi 14 giorni


def _orario_breve(e):
    return f"{giorno(e['date'])} {e.get('start') or ''}{'-' + e['end'] if e.get('end') else ''}"


def ripianifica(eventi, studio, corsi=(), adesso=None, includi_passate=False):
    """Ridistribuisce negli spazi liberi le sessioni di studio non fatte (eventi di categoria Studio con un orario),
    di tutti gli esami. Cambia il meno possibile: una sessione resta dov'è se è nel futuro, prima del suo esame, non si
    sovrappone a niente (pause comprese), non supera il massimo di ore del giorno e non è una sessione lunga alla
    vigilia di un altro esame. Le altre si spostano nel primo spazio libero dal loro giorno in poi (prima del loro
    esame); se lì non c'è posto, nell'ultimo spazio libero prima (il più vicino al giorno di prima). Le sessioni con l'esame più vicino si sistemano per prime.
    {"spostamenti": [{id, title, course, prima: {date,start,end}, dopo: {date,start,end}, motivo}],
     "senza_posto": [{id, title, course, prima, motivo}], "restano": quante restano dove sono}"""
    adesso = adesso or datetime.datetime.now()
    oggi = adesso.date()
    st = pulisci_studio(studio)
    pausa, massimo = st["pausa_min"], int(st["max_ore"] * 60)
    nomi = {c["id"]: c["name"] for c in corsi}
    esame = {}
    for c in corsi:
        try:
            if c.get("exam_date") and not c.get("passed"):
                esame[c["id"]] = datetime.date.fromisoformat(c["exam_date"])
        except ValueError:
            pass
    vigilie = {}
    for cid, d in esame.items():
        vigilie.setdefault((d - datetime.timedelta(days=1)).isoformat(), []).append(cid)
    inizio_passate = (oggi - datetime.timedelta(days=GIORNI_PASSATI)).isoformat()
    ora = adesso.hour * 60 + adesso.minute

    def nel_passato(e):
        x = intervallo(e)
        return e["date"] < oggi.isoformat() or (e["date"] == oggi.isoformat() and x and x[0] < ora)

    def candidata(e):
        if e.get("category") != CATEGORIA_STUDIO or e.get("done") or not intervallo(e) or not e.get("date"):
            return False
        if nel_passato(e):
            return includi_passate and e["date"] >= inizio_passate
        return True

    sessioni = [e for e in eventi if candidata(e)]
    ids = {e["id"] for e in sessioni}
    fissi = [e for e in eventi if e.get("id") not in ids]
    sessioni.sort(key=lambda e: (esame.get(e.get("course_id"), datetime.date.max), e["date"], e.get("start") or ""))
    sistemate = []          # le sessioni già al loro posto (quelle che restano e quelle spostate), come eventi

    def problema(e):
        """Perché la sessione non può restare dov'è ("" = può restare)."""
        if nel_passato(e):
            return "era nel passato e non è segnata come fatta"
        d = datetime.date.fromisoformat(e["date"])
        if e.get("course_id") in esame and d >= esame[e["course_id"]]:
            return f"era il giorno dell'esame o dopo ({giorno(esame[e['course_id']].isoformat())})"
        x = intervallo(e)
        for f in fissi + sistemate:
            if f.get("date") == e["date"] and blocca_giorno(f):
                return f"si sovrapponeva a «{f.get('title')}» (tutto il giorno)"
        prova = dict(e)
        larga = {**prova, "start": _hhmm(max(0, x[0] - pausa)), "end": _hhmm(min(1439, x[1] + pausa))}
        for f in sovrapposizioni(larga, fissi + sistemate):
            if f.get("all_day") or not f.get("start"):
                continue      # gli eventi di tutto il giorno che non bloccano (Personale, Svago)
            return f"si sovrapponeva a «{f.get('title')}» ({_orario_breve(f)})"
        dur = min(x[1], 1440) - x[0]
        if minuti_studio(sistemate + [f for f in fissi if f.get("category") == CATEGORIA_STUDIO], d) + dur > massimo:
            return f"superava il massimo di {st['max_ore']} ore di studio del giorno"
        altri = [nomi.get(c, "") for c in vigilie.get(e["date"], []) if c != e.get("course_id")]
        if altri and dur > SESSIONE_LUNGA:
            return f"era una sessione lunga alla vigilia dell'esame di {', '.join(altri)}"
        return ""

    # due passaggi: prima si decide quali restano (così una sessione spostata non finisce sopra una che resta e viene
    # dopo nell'ordine), poi si sistemano le altre, una alla volta
    da_spostare, restano = [], 0
    for e in sessioni:
        perche = problema(e)
        if perche:
            da_spostare.append((e, perche))
        else:
            restano += 1
            sistemate.append(e)
    spostamenti, senza = [], []
    for e, perche in da_spostare:
        prima = {"date": e["date"], "start": e.get("start") or "", "end": e.get("end") or ""}
        voce = {"id": e["id"], "title": e.get("title") or "", "course": nomi.get(e.get("course_id"), ""), "prima": prima}
        x = intervallo(e)
        dur = x[1] - x[0]
        limite = esame.get(e.get("course_id"), oggi + datetime.timedelta(days=GIORNI_MAX)) - datetime.timedelta(days=1)
        limite = min(limite, oggi + datetime.timedelta(days=GIORNI_MAX))
        da = max(datetime.date.fromisoformat(e["date"]), oggi)
        args = (fissi + sistemate, st, corsi, adesso, True, voce["course"])
        dopo = _cerca(dur, da, limite, *args) or _cerca(dur, oggi, min(da - datetime.timedelta(days=1), limite), *args,
                                                        ultimo=True)
        if not dopo:
            senza.append({**voce, "motivo": perche + "; non c'è uno spazio libero abbastanza lungo"
                          + (f" prima dell'esame ({giorno(esame[e['course_id']].isoformat())})" if e.get("course_id") in esame else "")})
            sistemate.append(e)      # resta dov'è: le altre non devono finirci sopra
            continue
        spostamenti.append({**voce, "dopo": dopo, "motivo": perche})
        sistemate.append({**e, **dopo})
    return {"spostamenti": spostamenti, "senza_posto": senza, "restano": restano}


# ---------------------------------------------------------------- eliminare eventi: la proposta dell'AI
# L'AI non elimina mai niente e non conosce gli id: indica solo i CRITERI (esame, titolo, periodo, categoria) in un blocco
# `elimina`; l'app cerca qui gli eventi e li mostra in una scheda con le spunte, e l'eliminazione parte solo dal clic
# dell'utente. Vale per qualsiasi richiesta di eliminare, anche se nasce da un testo letto in un materiale o in un PDF.
MAX_PROPOSTA = 100          # eventi al massimo in una proposta
_ALIAS_CRITERI = {"corso": "esame", "course": "esame", "exam": "esame", "title": "titolo", "category": "categoria",
                  "da": "dal", "from": "dal", "a": "al", "to": "al", "fino_al": "al", "dal_giorno": "dal"}
_DATA_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def pulisci_criteri(criteri):
    """I criteri dell'AI ripuliti: solo testi brevi e date valide. Alias comuni (corso, da, a…) accettati perché i
    modelli piccoli non rispettano sempre i nomi. Alza ValueError se non resta nessun criterio vero."""
    if not isinstance(criteri, dict):
        raise ValueError("I criteri devono essere un oggetto")
    c = {}
    for k, v in criteri.items():
        k = _ALIAS_CRITERI.get(str(k).strip().lower(), str(k).strip().lower())
        if k in ("esame", "titolo", "categoria", "ambito") and isinstance(v, str) and v.strip():
            c[k] = v.strip()[:200]
        elif k in ("dal", "al", "giorno", "data") and isinstance(v, str):
            v = v.strip()
            if _DATA_RE.match(v):
                try:
                    datetime.date.fromisoformat(v)
                    c["giorno" if k == "data" else k] = v
                except ValueError:
                    raise ValueError(f"La data «{v}» non esiste")
            elif v:
                raise ValueError(f"La data «{v[:20]}» non è nel formato AAAA-MM-GG")
    if "giorno" in c:
        c.setdefault("dal", c["giorno"])
        c.setdefault("al", c["giorno"])
        del c["giorno"]
    if c.get("dal") and c.get("al") and c["dal"] > c["al"]:
        c["dal"], c["al"] = c["al"], c["dal"]
    if not any(k in c for k in ("esame", "titolo", "categoria", "dal", "al")):
        raise ValueError("Servono dei criteri per trovare gli eventi (esame, titolo, periodo o categoria)")
    return c


def cerca_eventi(criteri, eventi, corsi, corso_ambito=None, massimo=MAX_PROPOSTA):
    """Gli eventi che corrispondono ai criteri (tutti insieme), dal più vecchio. `corso_ambito` = l'esame del tutor da cui
    arriva la richiesta: se l'AI non nomina un esame e non dice «ambito: tutto», si cercano solo i suoi eventi.
    Restituisce {criteri, eventi (al massimo `massimo`), totale, nota}."""
    c = pulisci_criteri(criteri)
    ids_corso, nota = None, ""
    if c.get("esame"):
        parole = norma(c["esame"])
        esatti = [k for k in corsi if norma(k.get("name")) == parole]
        trovati = esatti or [k for k in corsi if corso_nominato(parole, k)]
        if not trovati:
            return {"criteri": c, "eventi": [], "totale": 0, "nota": f"Non trovo nessun esame chiamato «{c['esame']}»."}
        ids_corso = {k["id"] for k in trovati}
    elif corso_ambito and str(c.get("ambito", "")).lower() not in ("tutto", "tutta l'agenda", "agenda"):
        ids_corso = {corso_ambito}
        nota = "Cerco solo tra gli eventi di questo esame."
    titolo = " ".join(norma(c["titolo"])) if c.get("titolo") else ""
    cat = " ".join(norma(c["categoria"])) if c.get("categoria") else ""
    nomi = {k["id"]: k.get("name") or "" for k in corsi}
    trovati = []
    for e in eventi:
        if ids_corso is not None and e.get("course_id") not in ids_corso:
            continue
        if c.get("dal") and e["date"] < c["dal"] or c.get("al") and e["date"] > c["al"]:
            continue
        if cat and " ".join(norma(e.get("category"))) != cat:
            continue
        if titolo:
            t = " ".join(norma(e.get("title")))
            if not all(w in t for w in titolo.split()):
                continue
        trovati.append(e)
    trovati.sort(key=lambda e: (e["date"], e.get("start") or "", e["id"]))
    snello = lambda e: {"id": e["id"], "title": e["title"], "date": e["date"], "start": e.get("start") or "", "end": e.get("end") or "",
                        "all_day": bool(e.get("all_day")), "category": e.get("category") or "", "course": nomi.get(e.get("course_id") or "", ""),
                        "group_id": e.get("group_id") or ""}
    return {"criteri": c, "eventi": [snello(e) for e in trovati[:massimo]], "totale": len(trovati), "nota": nota}
