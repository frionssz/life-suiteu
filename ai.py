"""Intelligenza artificiale della Life Suite.

Tre fornitori:
- claude_code: usa Claude Code installato sul Mac, quindi il tuo piano Pro/Max (nessuna API key)
- anthropic:   API Anthropic tramite SDK ufficiale (serve una API key, si paga a consumo)
- ollama:      modello locale tramite Ollama (gratis, offline, meno capace)
"""
import base64, datetime, html, json, os, re, shutil, subprocess, time, urllib.request, uuid

import db

WORKDIR = os.path.join(db.DATA_DIR, "ai-workdir")
PLAN_USAGE = {}  # ultimo rate_limit_event di Claude Code
GIORNI = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"]
TEXT_EXT = {".txt", ".md", ".csv", ".json", ".tex", ".py", ".java", ".c", ".cpp", ".js", ".html", ".sql", ".r", ".m",
            ".h", ".hpp", ".hh", ".cc", ".cxx"}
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
    """Il file di un materiale, solo se sta dentro data/uploads (altrimenti None, come un materiale senza file).
    Un allegato della chat (allegato_come_materiale) ha il suo percorso dentro data/allegati."""
    if m.get("_allegato"):
        try:
            return db.allegato_path(m["_allegato"])
        except ValueError:
            return None
    try:
        return db.upload_path(m["stored"]) if m.get("stored") else None
    except ValueError:
        return None


def allegato_come_materiale(r):
    """Un allegato della chat (riga di chat_files) nella forma che i fornitori conoscono già (anthropic_attachments,
    i file da leggere di Claude Code, le immagini di Ollama): vale solo per il messaggio a cui è allegato."""
    return {"title": r.get("filename"), "filename": r.get("filename"), "mime": r.get("mime"), "size": r.get("size") or 0,
            "_allegato": r.get("stored")}


def nota_allegati(att):
    """Nei messaggi di prima gli allegati non tornano: l'AI sa solo che c'erano («[immagine allegata prima: x.jpg]»)."""
    return "\n".join(f"[{'PDF allegato' if a.get('mime') == 'application/pdf' else 'immagine allegata'} prima: {a.get('name')}]"
                     for a in att or [])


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


# Solo nel tutor degli esami con il Laboratorio circuiti acceso (courses.features.circuiti): l'app trasforma il blocco
# ```circuito in uno schema (static/js/circuit.js), calcola tensioni e correnti e mostra la scheda in 3D (circuit3d.js).
CIRCUITS_PROTOCOL = """
## Circuiti (Laboratorio circuiti)
Per questo esame l'app ha un laboratorio che disegna i circuiti con i simboli europei, {mostra}.
Quando l'utente chiede un circuito, uno schema elettrico o una rete logica, o quando un circuito aiuta a capire, NON usare
un blocco svg: scrivi un blocco di codice con linguaggio `circuito` che contiene SOLO un JSON con i componenti e i nodi a cui
è collegato ogni piedino (l'app lo disegna da sola). Spiega sempre anche a parole. Un circuito per blocco; puoi usarne più
di uno, anche dentro una dispensa in PDF (viene stampato come schema).
```circuito
{{"titolo": "Partitore di tensione",
 "componenti": [
  {{"id": "V1", "tipo": "V", "valore": "12 V", "nodi": ["in", "0"], "pos": [0, 1]}},
  {{"id": "R1", "tipo": "R", "valore": "10k", "nodi": ["in", "out"], "pos": [1, 0]}},
  {{"id": "R2", "tipo": "R", "valore": "4,7k", "nodi": ["out", "0"], "pos": [2, 1]}}],
 "uscite": ["out"]}}
```
Regole:
- "nodi": il nome del nodo a cui è collegato ogni piedino, nell'ordine indicato sotto. Due piedini con lo stesso nome sono
  collegati, quindi non servono fili. Il nodo "0" è la massa. Nomi brevi, senza spazi (es. "in", "out", "b", "vcc").
- "valore": un numero o un testo con i multipli p n u m k M (es. "4,7k", "100n", "2,2 mA", "12 V"). Obbligatorio per R, C,
  L, V, I; per diodi, transistor e integrati puoi mettere la sigla (es. "1N4148", "BC547", "LM741").
- "pos": [colonna, riga] su una griglia di 12 colonne (0-11, da sinistra) e 8 righe (0-7, dall'alto), una casella per
  componente, come lo disegneresti a mano: generatori a sinistra, componenti in serie sulla riga in alto, quelli verso
  massa sulla riga sotto, ingressi a sinistra e uscite a destra. Facoltativo ma consigliato.
- "rot" (facoltativo): 0 orizzontale col primo nodo a sinistra, 90 verticale col primo nodo in alto, 180, 270. Se manca,
  l'app sceglie da sola (i componenti verso massa li mette in piedi).
Tipi e ordine dei nodi:
- R resistore, C condensatore ("elettrolitico": true se polarizzato), L induttore: [a, b]
- V generatore di tensione continua: [+, −]; I generatore di corrente: [da, a] (la freccia va da "da" ad "a")
- D diodo (es. "1N4148"): [anodo, catodo]
- LED diodo luminoso, che sulla scheda si accende (facoltativo "colore": "rosso", "verde", "giallo", "blu" o "bianco"):
  [anodo, catodo]. Per un LED scrivi sempre "tipo": "LED", non "D"
- Q transistor BJT ("modello": "npn" o "pnp"): [C, B, E]; M MOSFET ("canale": "n" o "p"): [D, G, S]
- OP amplificatore operazionale ideale: [+, −, uscita] (facoltativo "alimentazione": "±15 V")
- AND, OR, NAND, NOR, XOR (da 2 a 4 ingressi): [ingressi…, uscita]; NOT: [ingresso, uscita]
- SW interruttore ("chiuso": true o false): [a, b]; GND simbolo di massa: ["0"] (facoltativo)
Reti logiche: "ingressi": {{"A": 1, "B": 0}} diventano interruttori 0/1 che l'utente può toccare, "uscite": ["Y"] diventano
LED; l'app calcola i livelli e la tabella di verità. Nei circuiti "uscite" indica i nodi da osservare (es. "out").
Circuiti lineari (resistori, generatori, condensatori, induttori, interruttori, operazionali ideali): l'app calcola da sola
tensioni, correnti e potenze in regime continuo. Con diodi, LED o transistor non calcola: scrivi tu le correnti di lavoro
nel campo "correnti", con il verso convenzionale, ad esempio
"correnti": {{"RC": "20,6 mA", "D1": "20,6 mA", "V1": "20,6 mA", "Q1": {{"C": "20,6 mA", "B": "0,43 mA"}}}}
(componenti a due piedini: dal primo nodo al secondo; generatori: la corrente che esce dal +; BJT: corrente di collettore
e di base; MOSFET: corrente di drain). Al massimo 40 componenti.
"""


def circuits_protocol(c):
    """Le istruzioni del blocco ```circuito, solo se l'esame ha il Laboratorio circuiti acceso (e secondo le sue spunte)."""
    f = (c.get("features") or {}).get("circuiti") or {}
    if not f.get("on"):
        return ""
    shows = []
    if f.get("flussi", True):
        shows.append("calcola tensioni e correnti e le fa scorrere nei fili")
    if f.get("vista3d", True):
        shows.append("mostra la scheda montata in 3D (ricavata da sola dallo schema: non serve descriverla)")
    return CIRCUITS_PROTOCOL.format(mostra=", ".join(shows) or "con interruttori e ingressi da toccare")


# Solo nel tutor degli esami con il Laboratorio molecole acceso (courses.features.molecole): l'app trasforma il blocco
# ```molecola in struttura di Lewis, formula a scheletro, modello 3D e scheda dei dati (static/js/chem.js, molgeom.js,
# molecule.js, molecule3d.js). L'AI scrive solo atomi e legami: coordinate, forme e calcoli li fa l'app.
MOLECULES_PROTOCOL = """
## Molecole (Laboratorio molecole)
Per questo esame l'app ha un laboratorio che disegna molecole, ioni e composti ionici{mostra}. Calcola da sola massa
molare, composizione, forma (VSEPR), angoli, ibridazione, polarità, numeri di ossidazione, le formule limite di
risonanza e, per i composti ionici, il reticolo; controlla valenze, cariche formali ed elettroni.
Quando l'utente chiede una molecola o uno ione, la struttura di Lewis, la forma, la geometria, la polarità o la risonanza,
o quando una molecola aiuta a capire, NON usare un blocco svg e non scrivere coordinate: scrivi un blocco di codice con
linguaggio `molecola` che contiene SOLO un JSON con gli atomi e i legami (l'app la disegna e la controlla). Spiega sempre
anche a parole, ma i numeri (massa, angoli, forma) li mostra l'app: se li scrivi, usa i valori dei libri. Una molecola per
blocco; puoi usarne più di uno, anche dentro una dispensa in PDF (viene stampata la struttura di Lewis).
Non disegnare mai in svg molecole, ioni, simboli o strutture di Lewis, né frecce curve per gli elettroni (risonanza,
trasferimento di elettroni nei composti ionici): mostra le specie con i blocchi `molecola` e spiega a parole i passaggi.{extra3d}
```molecola
{"nome": "Acqua", "formula": "H2O", "tipo": "molecola",
 "atomi": [{"id": "O", "el": "O", "doppietti": 2}, {"id": "H1", "el": "H"}, {"id": "H2", "el": "H"}],
 "legami": [["O", "H1"], ["O", "H2"]]}
```
```molecola
{"nome": "Ione nitrato", "formula": "NO3-", "tipo": "ione", "carica": -1,
 "atomi": [{"id": "N", "el": "N", "carica": 1}, {"id": "O1", "el": "O", "doppietti": 2},
  {"id": "O2", "el": "O", "carica": -1, "doppietti": 3}, {"id": "O3", "el": "O", "carica": -1, "doppietti": 3}],
 "legami": [["N", "O1", 2], ["N", "O2"], ["N", "O3"]]}
```
Regole:
- "atomi": ogni atomo con un "id" breve e diverso dagli altri (es. "C1", "O2") ed "el", il simbolo dell'elemento.
  "carica": la carica formale dell'atomo (ometti se è 0). "doppietti": i doppietti liberi, da scrivere per ogni atomo che
  ne ha (O dell'acqua 2, N dell'ammoniaca 1, Cl⁻ 4). "spaiati": gli elettroni spaiati, solo nei radicali (NO, NO₂).
- "h": n su un atomo = n idrogeni legati a lui, senza scriverli uno per uno (comodo nell'organica:
  {"id": "C1", "el": "C", "h": 3}).
- "legami": ["A", "B"] singolo, ["A", "B", 2] doppio, ["A", "B", 3] triplo, ["A", "B", "aromatico"] per gli anelli
  aromatici (nel benzene tutti e sei i legami dell'anello), ["A", "B", "ionico"] tra gli ioni di un composto ionico,
  ["A", "B", "idrogeno"] per un legame a idrogeno tra due molecole.
- Risonanza: scrivi UNA sola formula limite, con le sue cariche formali. Le altre le trova l'app e le mostra una
  accanto all'altra (vista «Risonanza»); l'ibrido si vede nel modello 3D (legami medi tratteggiati) e nella scheda.
- "tipo": "molecola"; "ione" con "carica", la carica totale (es. -2 per CO₃²⁻); "composto ionico" con gli ioni separati
  e un legame "ionico" tra catione e anione (es. NaCl: {"id": "Na", "el": "Na", "carica": 1} e
  {"id": "Cl", "el": "Cl", "carica": -1, "doppietti": 4}, legame ["Na", "Cl", "ionico"]); l'app ne mostra il reticolo.
- Facoltativi: "iupac" (il nome IUPAC, se diverso da "nome"), "stereo" per stereocentri e doppi legami
  ({"C2": "R", "C3=C4": "E"}), "nota" (una riga).
- Ottetto espanso solo dal 3° periodo in poi (P, S, Cl, Xe…); B, Al e Be possono restare con meno di 8 elettroni. Se
  qualcosa non torna l'app non disegna e mostra cosa correggere. Al massimo 150 atomi, idrogeni compresi.
"""


def molecules_protocol(c):
    """Le istruzioni del blocco ```molecola, solo se l'esame ha il Laboratorio molecole acceso (e secondo le sue spunte)."""
    f = (c.get("features") or {}).get("molecole") or {}
    if not f.get("on"):
        return ""
    shows = []
    if f.get("struttura2d", True):
        shows.append("la struttura di Lewis con doppietti e cariche formali, la formula a scheletro e le formule limite")
    if f.get("modello3d", True):
        shows.append("il modello 3D")
    extra = ("\nNel modello 3D l'utente accende con un pulsante gli angoli, la polarità (dipoli dei legami, δ+ e δ−, momento "
             "dipolare) e i doppietti liberi: invitalo a usarli invece di disegnarli.") if f.get("modello3d", True) else ""
    return MOLECULES_PROTOCOL.replace("{mostra}", (": " + ", ".join(shows)) if shows else "").replace("{extra3d}", extra)


# Solo nel tutor degli esami con il Laboratorio codice acceso (courses.features.codice): accanto alla chat c'è un editor con
# la console (static/js/codelab.js). I blocchi ```python, ```c, ```cpp e ```octave della chat hanno «Apri nel laboratorio».
CODE_PROTOCOL = """
## Codice (Laboratorio codice)
Per questo esame accanto alla chat c'è un laboratorio dove l'utente scrive ed esegue programmi in {lingue}.
{dettagli}
Quando scrivi un programma da provare, mettilo in un blocco di codice con il linguaggio giusto ({blocchi}): sotto ogni
blocco l'utente ha il pulsante «Apri nel laboratorio», che lo copia nell'editor. Scrivi programmi completi ed eseguibili,
con i commenti in italiano. Per un programma di più file usa un blocco per file e scrivi il nome del file nella prima
riga, come commento (es. // file: lista.h oppure # file: utilita.py).
I programmi possono chiedere valori all'utente (input(), scanf, cin…): la console del laboratorio glieli fa scrivere
mentre il programma gira.
Non dire mai che hai eseguito il codice e non inventare l'output: lo esegue l'utente, premendo Avvia. Se ti serve
l'output, chiedigli di eseguire il programma e di allegarlo.
Quando un messaggio contiene <laboratorio-codice>…</laboratorio-codice>, lì ci sono i file aperti nel suo editor e
l'ultima esecuzione della console (output, errori e, tra ⟨ ⟩, quello che l'utente ha scritto): sono reali, basati su quelli.
"""


def code_protocol(c):
    """Le istruzioni del Laboratorio codice, solo se l'esame lo ha acceso (e secondo i linguaggi scelti)."""
    f = (c.get("features") or {}).get("codice") or {}
    if not f.get("on"):
        return ""
    lingue, dettagli, blocchi = [], [], []
    if f.get("python", True):
        lingue.append("Python")
        blocchi.append("python")
        dettagli.append("- Python 3.14 gira nel browser (Pyodide): c'è la libreria standard più numpy e matplotlib (i grafici di "
                        "plt.show() compaiono nella console). Non c'è la rete e non si può usare pip: niente altri pacchetti "
                        "(scipy, pandas, sympy…).")
    if f.get("cpp", True):
        lingue += ["C", "C++"]
        blocchi += ["c", "cpp"]
        dettagli.append("- C e C++ vengono compilati ed eseguiti sul computer dove gira la Life Suite (di base C17 e C++20, con "
                        "-Wall -Wextra; con la «Modalità studio» anche AddressSanitizer e UndefinedBehaviorSanitizer). Solo "
                        "la libreria standard; niente finestre grafiche.")
    if f.get("octave"):
        lingue.append("Octave (compatibile con MATLAB)")
        blocchi.append("octave")
        dettagli.append("- Octave gira sul computer dove gira la Life Suite; le figure compaiono nella console come immagini.")
    nomi = (", ".join(lingue[:-1]) + " e " + lingue[-1]) if len(lingue) > 1 else (lingue[0] if lingue else "Python")
    return (CODE_PROTOCOL.replace("{lingue}", nomi).replace("{dettagli}", "\n".join(dettagli))
            .replace("{blocchi}", ", ".join(f"```{b}" for b in blocchi)))


# Solo nel tutor degli esami con il Laboratorio fisica acceso (courses.features.fisica): l'app trasforma il blocco
# ```fisica in una scena animata (static/js/fisica.js, fislab.js) e calcola tutti i valori (fisica/scene). L'elenco delle
# scene viene dal catalogo static/js/fisica/catalogo.json, lo stesso che usano l'interfaccia e la validazione.
FISICA_PROTOCOL = """
## Fisica (Laboratorio fisica)
Per questo esame accanto alla chat c'è un laboratorio di fisica con una libreria di scene verificate: l'app le anima{mostra}
e calcola da sola {calcola} con la fisica corretta (soluzioni esatte o
integrazione numerica controllata). Tu scegli la scena e imposti i parametri: i numeri li calcola l'app.
Quando l'utente ti dà il testo di un esercizio o chiede una situazione che corrisponde a una scena dell'elenco sotto, scrivi
un blocco di codice con linguaggio `fisica` che contiene SOLO un JSON, poi risolvi l'esercizio passo per passo, a parole e
con le formule in LaTeX. Esempio:
{esempio}
Regole:
- "scena", "variante" e i nomi dei parametri: SOLO quelli dell'elenco sotto. Non inventare scene, varianti o parametri: se
  l'esercizio non corrisponde a nessuna scena, spiegalo a parole o con un blocco svg (diagramma delle forze, schema).
- "parametri" e "iniziali": i valori con l'unità (es. "2 kg", "30°", "36 km/h", "15 cm"); un numero senza unità è nell'unità
  indicata tra parentesi quadre. Quelli che non scrivi prendono un valore di base, che l'app segnala. Usa g = 9,81 m/s² se
  l'esercizio non dice altro.
- "risultati": i valori finali della tua soluzione, con le unità, con i nomi delle grandezze della scena (dopo ⇒ nell'elenco):
  l'app li confronta con i suoi calcoli e segnala le differenze. Metti solo quelli che hai calcolato davvero.
- "domande" (facoltative): le domande dell'esercizio, ognuna con "testo" e, se c'è, la "grandezza" che risponde: l'app ne
  calcola il valore e lo tiene nascosto finché l'utente non lo apre.
- "mostra" (facoltativo): "vista" "2d" o "3d"; true o false per "forze", "componenti", "velocita", "accelerazione",
  "traiettoria", "linee" (linee di campo), "equipotenziali", "frecce" (campo a frecce), "campo" (il vettore E o B), "corrente" (il
  verso della corrente indotta); "assi"
  "orizzontali" o "lungo_il_piano"; "grafici": fino a 4 nomi tra quelli della variante.{elenchi}
- I circuiti RC, RL e RLC non sono in questo laboratorio: per quelli c'è il Laboratorio circuiti (se l'esame lo ha), oppure
  spiega a parole.
- Una scena per blocco; puoi usarne più di uno (es. per confrontare due casi), anche dentro una dispensa in PDF.
- Un messaggio può contenere <laboratorio-fisica>…</laboratorio-fisica>: è la scena aperta nel laboratorio, con i valori
  scelti dall'utente e i numeri calcolati dall'app (fanno fede). Lo stesso vale per le scene salvate tra i materiali
  ("fisica salvato dal laboratorio"). Rispondi su quella scena, senza ridisegnarla con un svg (l'utente la vede già nel
  laboratorio); per proporre altri valori scrivi un nuovo blocco ```fisica.
Scene disponibili. Per ognuna: i parametri (nome [unità] significato; per le scelte i valori ammessi) e le varianti, con
i parametri che usano e, dopo ⇒, le grandezze che l'app calcola: sono gli unici nomi da usare in "risultati" e "domande".
Il nome dice che cosa è la grandezza; rispetta le convenzioni della scena sui segni e sui significati.
{scene}
"""

FISICA_ESEMPI = {
    "meccanica": """```fisica
{"scena": "piano_inclinato", "variante": "blocco", "titolo": "Blocco su un piano inclinato con attrito",
 "parametri": {"m": "2 kg", "theta": "30°", "mu_s": 0.4, "mu_d": 0.25, "L": "3 m"},
 "iniziali": {"v0": "0 m/s"},
 "mostra": {"vista": "2d", "forze": true, "componenti": true, "grafici": ["s", "v", "energie"]},
 "domande": [{"testo": "Calcola l'accelerazione del blocco", "grandezza": "a"}],
 "risultati": {"a": "2,78 m/s²", "t_fine": "1,47 s"}}
```""",
    "elettromagnetismo": """```fisica
{"scena": "cariche", "titolo": "Campo di tre cariche nel punto P",
 "cariche": [{"q": "2 nC", "x": "-3 cm", "y": "0 cm"}, {"q": "-2 nC", "x": "3 cm", "y": "0 cm"}, {"q": "1 nC", "x": "0 cm", "y": "4 cm"}],
 "parametri": {"xP": "0 cm", "yP": "1 cm"},
 "mostra": {"linee": true, "equipotenziali": true},
 "domande": [{"testo": "Calcola il campo elettrico in P", "grandezza": "E_P"}],
 "risultati": {"E_P": "3,55·10⁴ N/C", "V_P": "300 V"}}
```""",
}
FISICA_REGOLA_ELENCHI = """
- Le scene con un elenco (es. "cariche", "fili", "ioni") lo vogliono come array di oggetti, ognuno solo con i suoi campi
  e i valori con l'unità: "cariche": [{"q": "2 nC", "x": "-3 cm", "y": "0 cm"}, …], al massimo quanti ne indica l'elenco.
  Le grandezze numerate (F1, F2…) seguono l'ordine dell'elenco.
- Le particelle si scelgono per nome in "particella" (masse e cariche CODATA 2022); q e m solo con "altra"."""

# l'unità in cui l'app tiene ogni grandezza del catalogo (la stessa di static/js/fisica/unita.js)
FISICA_UNITA = {"adimensionale": "", "percento": "%", "massa": "kg", "lunghezza": "m", "tempo": "s", "velocita": "m/s",
                "accelerazione": "m/s²", "angolo": "°", "forza": "N", "costante_elastica": "N/m", "coeff_lineare": "kg/s",
                "coeff_quadratico": "kg/m", "velocita_angolare": "rad/s", "accelerazione_angolare": "rad/s²",
                "frequenza": "Hz", "energia": "J", "potenza": "W", "momento_inerzia": "kg·m²", "momento_forza": "N·m",
                "quantita_moto": "kg·m/s", "momento_angolare": "kg·m²/s", "velocita_areolare": "m²/s", "inverso_tempo": "1/s",
                "area": "m²", "carica": "C", "campo_elettrico": "N/C", "potenziale": "V", "capacita": "F",
                "densita_lineare": "C/m", "densita_superficiale": "C/m²", "densita_volumica": "C/m³",
                "flusso_elettrico": "N·m²/C", "momento_dipolo": "C·m", "densita_energia": "J/m³",
                "corrente": "A", "campo_magnetico": "T", "flusso_magnetico": "Wb", "forza_per_lunghezza": "N/m",
                "densita_portatori": "m⁻³", "densita_corrente": "A/m²", "coeff_hall": "m³/C", "momento_magnetico": "A·m²",
                "induttanza": "H", "densita_spire": "1/m", "resistenza": "Ω"}
FISICA_CATALOGO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", "js", "fisica", "catalogo.json")
_catalogo_fisica = {"mtime": None, "dati": None}


def catalogo_fisica():
    """Il catalogo delle scene (riletto solo se il file cambia)."""
    try:
        mt = os.path.getmtime(FISICA_CATALOGO)
        if _catalogo_fisica["mtime"] != mt:
            with open(FISICA_CATALOGO, encoding="utf-8") as f:
                _catalogo_fisica["dati"] = json.load(f)
            _catalogo_fisica["mtime"] = mt
    except (OSError, ValueError):
        return None
    return _catalogo_fisica["dati"]


def _breve(t):
    """Il nome senza le note tra parentesi (le convenzioni stanno nella riga della scena): il prompt resta corto."""
    return t.split(" (")[0]


def _fis_param(k, d):
    if d.get("tipo") == "scelta":
        return f"{k} ({' | '.join(d['valori'])})"
    u = FISICA_UNITA.get(d.get("dim"), "")
    return f"{k}{f' [{u}]' if u else ''} {_breve(d['nome'])}"


def _fis_grandezza(k, g):
    u = FISICA_UNITA.get(g.get("dim"), "")
    return f"{k}{' [' + u + ']' if u else ''}"


def fisica_scene_testo(corsi):
    """L'elenco delle scene per il prompt, solo quelle delle parti del corso scelte (meccanica, elettromagnetismo)."""
    cat = catalogo_fisica()
    if not cat:
        return ""
    righe = []
    for sc in cat.get("scene", []):
        if sc.get("corso") not in corsi:
            continue
        righe.append(f"- {sc['id']} ({sc['titolo']}): {sc['descr']}")
        if sc.get("convenzioni"):
            righe.append(f"  Convenzioni: {sc['convenzioni']}")
        righe.append("  Parametri: " + "; ".join(_fis_param(k, d) for k, d in sc["parametri"].items()))
        for k, el in (sc.get("elenchi") or {}).items():
            obb = el.get("obbligatori") or []
            campi = "; ".join(f"{_fis_param(c, d)}{'' if c in obb else ' (facoltativo)'}" for c, d in el["campi"].items())
            righe.append(f"  Elenco \"{k}\" ({_breve(el['nome'])}, da {el.get('min', 0)} a {el['max']} oggetti): {campi}")
        var = []
        for v in sc["varianti"]:
            ini = f" | iniziali {' '.join(v['iniziali'])}" if v["iniziali"] else ""
            ini += "".join(f" | elenco {e}" for e in v.get("elenchi") or [])
            var.append(f"\"{v['id']}\" ({' '.join(v['parametri'])}{ini} ⇒ {', '.join(_fis_grandezza(k, sc['grandezze'][k]) for k in v['grandezze'])})")
        righe.append(("  Varianti: " if len(var) > 1 else "  Variante unica, senza scriverla: ") + "; ".join(var))
    return "\n".join(righe)


def fisica_protocol(c):
    """Le istruzioni del blocco ```fisica, solo se l'esame ha il Laboratorio fisica acceso (con le sue spunte)."""
    f = (c.get("features") or {}).get("fisica") or {}
    if not f.get("on"):
        return ""
    corsi = [k for k in ("meccanica", "elettromagnetismo") if f.get(k, True)]
    scene = fisica_scene_testo(corsi)
    if not scene:
        return ""
    viste = [x for k, x in (("scena2d", "in 2D"), ("scena3d", "in 3D")) if f.get(k, True)]
    extra = [x for k, x in (("forze", "il diagramma delle forze"), ("grafici", "i grafici nel tempo")) if f.get(k, True)]
    mostra = " " + " e ".join(viste) if viste else ""
    if extra:
        mostra += ", con " + " e ".join(extra) + ","
    calcola = {("meccanica",): "forze, accelerazioni, velocità, traiettorie, energie e tempi",
               ("elettromagnetismo",): "campi elettrici e magnetici, potenziali, forze su cariche e correnti, moti delle "
                                       "cariche, flussi, f.e.m. e correnti indotte, capacità ed energie"}.get(
        tuple(corsi), "forze, moti, energie, campi e potenziali")
    elenchi = any((sc.get("elenchi") and sc.get("corso") in corsi) for sc in (catalogo_fisica() or {}).get("scene", []))
    return (FISICA_PROTOCOL.replace("{mostra}", mostra).replace("{calcola}", calcola)
            .replace("{esempio}", FISICA_ESEMPI[corsi[0]]).replace("{elenchi}", FISICA_REGOLA_ELENCHI if elenchi else "")
            .replace("{scene}", scene))


# i file salvati dai laboratori (.molecola.svg, .circuito.svg, .fisica.json) hanno dentro la descrizione JSON: al modello
# va quella (per la fisica anche i numeri calcolati dall'app al momento del salvataggio)
LAB_FILES = ((".molecola.svg", "molecola"), (".circuito.svg", "circuito"), (".fisica.json", "fisica"))


def lab_kind(m):
    name = (m.get("filename") or "").lower()
    return next((k for ext, k in LAB_FILES if name.endswith(ext)), None)


def lab_text(m):
    """Il blocco ```molecola o ```circuito dentro un file salvato dal laboratorio, pronto per il modello (o None)."""
    k, p = lab_kind(m), material_path(m)
    if not k or not p or not os.path.exists(p):
        return None
    try:
        raw = _read_text(p, 600000)
    except OSError:
        return None
    if k == "fisica":
        return _fisica_text(m, raw)
    found = re.search(r'<metadata id="ls-(?:molecola|circuito)">(.*?)</metadata>', raw, re.S)
    if not found:
        return None
    code = html.unescape(found.group(1)).strip()
    return (f"<materiale titolo=\"{m.get('title') or m.get('filename')}\" tipo=\"{k} salvato dal laboratorio\">\n"
            f"```{k}\n{code}\n```\n</materiale>")


def _fisica_text(m, raw):
    """Un file .fisica.json del Laboratorio fisica: il blocco ```fisica e, come testo, i valori calcolati dall'app."""
    try:
        f = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(f, dict) or f.get("formato") != "life-suite/fisica" or not isinstance(f.get("scena"), dict):
        return None
    blocco = json.dumps(f["scena"], ensure_ascii=False)
    if len(blocco) > 20000:
        return None
    calc = f.get("calcolati") if isinstance(f.get("calcolati"), dict) else {}

    def righe(nome, titolo):
        xs = calc.get(nome)
        xs = [x[:200] for x in xs if isinstance(x, str)][:40] if isinstance(xs, list) else []
        return f"{titolo}\n" + "\n".join(f"- {x}" for x in xs) + "\n" if xs else ""
    t = f.get("istante")
    quando = (f"Valori all'istante salvato (t = {t:.4g} s):".replace(".", ",", 1) if isinstance(t, (int, float)) and not isinstance(t, bool)
              else "Valori:")
    return (f"<materiale titolo=\"{m.get('title') or m.get('filename')}\" tipo=\"fisica salvato dal laboratorio\">\n"
            f"```fisica\n{blocco}\n```\n"
            "Calcolati dall'app quando l'utente l'ha salvata:\n"
            + righe("risultati", "Risultati:") + righe("eventi", "Eventi:") + righe("avvisi", "Avvisi:") + righe("valori", quando)
            + "</materiale>")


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


def course_context(course_id, material_ids=(), tools=True):
    """Il prompt del tutor di un esame. tools=False: solo il contesto, senza le istruzioni per azioni, disegni, dispense e
    circuiti (serve a mappe, quiz e flashcard, che rispondono solo con un JSON)."""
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
        try:
            days = (datetime.date.fromisoformat(c["exam_date"]) - today).days
            lines.append(f"Esame: {fmt_date(c['exam_date'])} (tra {days} giorni)")
        except (TypeError, ValueError):   # una data scritta male (es. da un'importazione) non blocca il tutor
            lines.append(f"Esame: {c['exam_date']}")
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
            k = lab_kind(m)
            made += f", {k} salvato dal laboratorio: se l'utente lo sceglie ricevi la sua descrizione" if k else ""
            lines.append(f"- {where(m.get('folder_id'))}{m.get('title') or m.get('filename')} ({m.get('mime')}{made})")
    gone = recently_deleted({"events", "topics", "materials", "links", "maps", "folders", "cards"}, course_id=course_id)
    if gone:
        lines.append("\n## Eliminati di recente dall'utente in questo corso (NON esistono più)")
        lines += gone

    who = f"di {s['name']}" if s.get("name") else "dello studente"
    # con il Laboratorio circuiti i circuiti vanno nel blocco ```circuito, non più tra i disegni svg
    lab = circuits_protocol(c)
    visuals = VISUALS_PROTOCOL.replace("figure geometriche, circuiti, ", "figure geometriche, ") if lab else VISUALS_PROTOCOL
    # con il Laboratorio molecole le molecole vanno nel blocco ```molecola (le istruzioni vengono dopo quelle dei circuiti)
    lab += molecules_protocol(c)
    # con il Laboratorio fisica le scene del catalogo vanno nel blocco ```fisica; gli svg restano per le altre situazioni
    fis = fisica_protocol(c)
    if fis:
        visuals = visuals.replace("(diagrammi delle forze, piani inclinati, ",
                                  "(diagrammi delle forze delle situazioni che non sono nel Laboratorio fisica, ")
    lab += fis
    # con il Laboratorio codice: i programmi nei blocchi ```python, ```c, ```cpp, da aprire nell'editor accanto alla chat
    lab += code_protocol(c)
    system = (
        f"Sei il tutor universitario personale {who} per il corso \"{c['name']}\". Oggi è {GIORNI[today.weekday()]} {today.strftime('%d/%m/%Y')}. "
        "Sei preciso, paziente e didattico: spieghi partendo dall'intuizione, poi formalizzi, poi fai un esempio. "
        "Quando interroghi fai una domanda alla volta e attendi la risposta, poi correggi in modo costruttivo. "
        "Scrivi le formule in LaTeX e disegna grafici e schemi come spiegato sotto. Rispondi sempre in italiano e usa il markdown.\n"
        "Basati sugli appunti e sui materiali dell'utente quando presenti; se qualcosa non è nei materiali dillo e integra con le tue conoscenze.\n"
        "Sotto ogni grafico e disegno l'utente ha i pulsanti Scarica e Salva nei materiali: se vuole conservarli, ricordaglielo "
        "invece di dire che non puoi salvarli. Puoi anche creare dispense in PDF, come spiegato sotto.\n"
        + FRESH_DATA_RULES + "\n"
        + "\n".join(lines) + "\n"
        + (ACTIONS_PROTOCOL + visuals + DOCS_PROTOCOL + lab if tools else "")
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
        lab = lab_text(m)
        if lab:
            blocks.append({"type": "text", "text": lab})
        elif m.get("mime") == "application/pdf" and m.get("size", 0) < 30 * 1024 * 1024:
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
        lab = lab_text(m)
        if lab:
            parts.append(lab)
        elif p and os.path.exists(p) and (ext in TEXT_EXT or (m.get("mime") or "").startswith("text/")):
            parts.append(f"<materiale titolo=\"{m.get('title')}\">\n{_read_text(p, 40000)}\n</materiale>")
        else:
            skipped.append(m.get("title") or m.get("filename"))
    return "\n\n".join(parts), skipped


# ---------------------------------------------------------------- la conversazione mandata all'AI
# A ogni domanda vanno all'AI anche gli ultimi messaggi. Interi, con le dispense e il codice allegato, consumavano il
# piano a ogni domanda e potevano superare il limite del prompt («prompt too long»): l'ultimo scambio resta com'è, nei
# messaggi più vecchi dispense e codice allegato diventano una riga, e il totale ha un tetto di caratteri
HISTORY_CHARS = 60_000
_DISPENSA = re.compile(r"<dispensa\b([^>]*)>[\s\S]*?(?:</dispensa\s*>|$)", re.I)
_CODICE = re.compile(r"<laboratorio-codice>[\s\S]*?(?:</laboratorio-codice>|$)")
_SCENA = re.compile(r"<laboratorio-fisica>[\s\S]*?(?:</laboratorio-fisica>|$)")


def trim_history(history, limit=HISTORY_CHARS):
    def corta(c):
        def dispensa(m):
            t = re.search(r'titolo\s*=\s*["\']([^"\']*)', m.group(1) or "")
            return f"[dispensa «{t.group(1).strip() if t else 'senza titolo'}» già scritta: è tra i materiali dell'esame]"
        c = _CODICE.sub("[codice del laboratorio allegato a questo messaggio]", _DISPENSA.sub(dispensa, c))
        return _SCENA.sub("[scena del Laboratorio fisica allegata a questo messaggio]", c)
    msgs = [{**h, "content": h.get("content") or ""} for h in history]
    for h in msgs[:-2]:
        h["content"] = corta(h["content"])
    keep, tot = [], 0
    for h in reversed(msgs):
        n = len(h["content"])
        if keep and tot + n > limit:
            break
        if n > limit:   # un solo messaggio enorme: inizio e fine
            h["content"] = h["content"][:limit // 2] + "\n[… parte centrale tolta perché troppo lunga …]\n" + h["content"][-limit // 4:]
        keep.append(h)
        tot += len(h["content"])
    keep.reverse()
    while keep and keep[0]["role"] != "user":   # la conversazione riparte da una domanda
        keep.pop(0)
    return keep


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
    labs = [t for t in (lab_text(m) for m in materials) if t]
    if labs:
        prompt += "Materiali salvati dai laboratori dell'app (la loro descrizione):\n" + "\n".join(labs) + "\n\n"
    originali = [(m, material_path(m)) for m in materials
                 if not (lab_kind(m) and lab_text(m)) and material_path(m) and os.path.exists(material_path(m))]
    # A2: Claude Code vede solo una cartella fatta per questa richiesta, con dentro solo i file scelti (materiali spuntati
    # e allegati del messaggio): niente più cartella dell'esame intera. Si cancella a fine risposta, anche se interrotta
    cartella = os.path.join(WORKDIR, "richieste", uuid.uuid4().hex) if originali else None
    files = []
    if cartella:
        os.makedirs(cartella)
        for i, (m, src) in enumerate(originali, 1):
            nome = re.sub(r"[^\w.\- ]+", "_", os.path.basename(m.get("filename") or src))[:80] or "file"
            dst = os.path.join(cartella, f"{i:02d}-{nome}")
            try:
                os.link(src, dst)
            except OSError:
                shutil.copyfile(src, dst)
            files.append(dst)
    if files:
        prompt += ("Materiali da usare (leggili con lo strumento Read prima di rispondere):\n"
                   + "\n".join(f"- {f}" for f in files) + "\n\n")
    prompt += "Nuovo messaggio dell'utente:\n" + message

    cmd = [exe, "-p", "--output-format", "stream-json", "--include-partial-messages", "--verbose",
           "--no-session-persistence", "--strict-mcp-config", "--setting-sources", "",
           "--model", cfg.get("claude_code_model") or "opus", "--effort", cfg.get("effort") or "medium",
           "--system-prompt", system]
    if files:
        cmd += ["--tools", "Read", "--allowedTools", "Read", "--add-dir", cartella]
    else:
        cmd += ["--tools", ""]
    env = {k: v for k, v in os.environ.items() if not k.startswith("CLAUDE_CODE_") and k != "CLAUDECODE"}
    try:
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                cwd=cartella or WORKDIR, env=env, text=True, bufsize=1)
    except BaseException:
        if cartella:
            shutil.rmtree(cartella, ignore_errors=True)
        raise
    try:
        yield from _leggi_claude(proc, prompt)
    finally:
        if cartella:
            shutil.rmtree(cartella, ignore_errors=True)


def _leggi_claude(proc, prompt):
    proc.stdin.write(prompt)
    proc.stdin.close()
    got_text, err, finito = False, None, False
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
        finito = True
    finally:
        # interrotto a metà (Ferma, pagina chiusa, errore): claude si chiude subito, invece di finire la risposta
        # (consumando il piano) mentre il server lo aspetta fino a 30 s
        if not finito and proc.poll() is None:
            proc.kill()
        try:
            proc.wait(timeout=30)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)
    if not got_text:
        stderr = (proc.stderr.read() or "").strip()
        raise AIError(err or stderr[-500:] or "Claude Code non ha restituito risposta. Hai fatto il login con `claude`?")
    if err:   # errore dopo una parte della risposta (es. limite delle 5 ore): la risposta non è completa
        raise AIError(err)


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
            msg = str(e).lower()
            if "fallback" not in msg and "effort" not in msg:
                raise
            if "effort" in msg:         # un modello che non accetta lo sforzo (es. Haiku): si manda senza
                kwargs.pop("output_config", None)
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


_VISIONE = {}   # modello di Ollama → (quando, legge le immagini?)


def ollama_vision(cfg):
    """Vero se il modello scelto per Ollama legge le immagini (/api/show: capabilities contiene «vision»). Risposta
    ricordata un minuto; se Ollama non risponde, falso."""
    model = cfg.get("ollama_model") or "llama3.1"
    hit = _VISIONE.get(model)
    if hit and time.time() - hit[0] < 60:
        return hit[1]
    try:
        url = (cfg.get("ollama_url") or "http://localhost:11434").rstrip("/") + "/api/show"
        req = urllib.request.Request(url, data=json.dumps({"model": model}).encode(), headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=2) as r:
            ok = "vision" in (json.loads(r.read()).get("capabilities") or [])
    except Exception:
        ok = False
    _VISIONE[model] = (time.time(), ok)
    return ok


def problema_ollama(allegati, cfg):
    """Il motivo per cui gli allegati non possono andare a Ollama (None se vanno bene): i PDF mai, le immagini solo con
    un modello che le legge. Meglio dirlo prima che ignorarle in silenzio."""
    if not allegati:
        return None
    if any(a.get("mime") == "application/pdf" for a in allegati):
        return "Ollama non legge i PDF: toglilo dagli allegati, oppure caricalo nei Materiali (se è testo) o usa un altro fornitore."
    if not ollama_vision(cfg):
        return (f"Il modello di Ollama «{cfg.get('ollama_model') or 'llama3.1'}» non legge le immagini: toglile dagli allegati, "
                "scegli un modello con la visione (es. llava, qwen2.5vl) o usa un altro fornitore.")
    return None


def stream_ollama(system, history, message, materials=(), cfg=None, snapshot=""):
    url = (cfg.get("ollama_url") or "http://localhost:11434").rstrip("/") + "/api/chat"
    # le immagini allegate vanno nel campo images (solo con un modello che le legge: server.py lo controlla prima)
    immagini = [m for m in materials if m.get("_allegato") and m.get("mime") in IMG_MIME]
    materials = [m for m in materials if m not in immagini]
    att, skipped = text_attachments(materials)
    content = (snapshot + "\n\n" if snapshot else "") + (att + "\n\n" if att else "") + message
    if skipped:
        content += f"\n\n(Materiali non leggibili da Ollama: {', '.join(skipped)})"
    msgs = [{"role": "system", "content": system}] + [{"role": h["role"], "content": h["content"]} for h in history]
    msgs.append({"role": "user", "content": content})
    imgs = []
    for m in immagini:
        p = material_path(m)
        if p and os.path.isfile(p):
            with open(p, "rb") as f:
                imgs.append(base64.standard_b64encode(f.read()).decode())
    if imgs:
        msgs[-1]["images"] = imgs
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


def pulisci_richieste():
    """Le cartelle delle richieste a Claude Code rimaste da un server fermato a metà (A2): all'avvio si tolgono."""
    shutil.rmtree(os.path.join(WORKDIR, "richieste"), ignore_errors=True)


PROVIDERS = {"claude_code": stream_claude_code, "anthropic": stream_anthropic, "ollama": stream_ollama}


# ---------------------------------------------------------------- modello per attività
# Ogni richiesta all'AI ha un'attività (db.AI_ATTIVITA), riconosciuta dal percorso della richiesta (server.py), mai chiesta
# all'AI. resolve() dice modello e sforzo: la scelta dell'attività nelle impostazioni (o il predefinito) e, se c'è, la
# scelta al volo di quella richiesta o di quella chat (override).
API_FULL = {"opus": "claude-opus-5-5", "sonnet": "claude-sonnet-5-5", "haiku": "claude-haiku-5-5", "fable": "claude-fable-5-2"}
NOME_MODELLO = {"opus": "Opus", "sonnet": "Sonnet", "haiku": "Haiku", "fable": "Fable"}
NOME_SFORZO = {"low": "basso", "medium": "medio", "high": "alto"}


def resolve(task="tutor", override=None, cfg=None):
    """{task, provider, model (nome corto), effort, label «Sonnet · medio»} per una richiesta. Con Ollama c'è un solo
    modello (quello scelto per Ollama) e lo sforzo non esiste. override: {"model": …, "effort": …}, valori non validi scartati."""
    cfg = cfg if cfg is not None else db.get_settings()["ai"]
    if task not in db.AI_ATTIVITA:
        task = "tutor"
    provider = cfg.get("provider")
    if provider == "ollama":
        m = cfg.get("ollama_model") or "llama3.1"
        return {"task": task, "provider": provider, "model": m, "effort": None, "label": m}
    model, effort = db.AI_PREDEFINITI[task]
    scelta = db.clean_ai_tasks({task: (cfg.get("tasks") or {}).get(task)}).get(task, {})
    model, effort = scelta.get("model", model), scelta.get("effort", effort)
    ov = db.clean_ai_tasks({task: override}).get(task, {}) if isinstance(override, dict) else {}
    model, effort = ov.get("model", model), ov.get("effort", effort)
    if provider != "anthropic" and model == "fable":
        model = "opus"              # Fable c'è solo con l'API
    return {"task": task, "provider": provider, "model": model, "effort": effort,
            "label": f"{NOME_MODELLO[model]} · {NOME_SFORZO[effort]}"}


def stream(system, history, message, materials=(), snapshot="", task="tutor", override=None, res=None):
    cfg = db.get_settings()["ai"]
    res = res or resolve(task, override, cfg)
    fn = PROVIDERS.get(cfg.get("provider"), stream_claude_code)
    if res["effort"]:           # i fornitori leggono modello e sforzo da cfg: qui ci vanno quelli dell'attività
        cfg = {**cfg, "claude_code_model": res["model"], "api_model": API_FULL[res["model"]], "effort": res["effort"]}
    yield from fn(system, history, message, materials, cfg, snapshot)


def complete(system, message, materials=(), task="argomenti", override=None):
    return "".join(stream(system, [], message, materials, task=task, override=override))


# ---------------------------------------------------------------- generatori strutturati
# Le formule LaTeX dentro un JSON: se l'AI scrive "\frac" con una barra sola, per JSON è «\f» (a capo pagina) + "rac";
# "\bar" diventa backspace, "\theta" una tabulazione, "\nabla" un a capo, "\right" un ritorno a capo. E "\alpha" o
# "\underline" non sono nemmeno JSON valido. Si rimedia leggendo: prima si raddoppiano le barre sole che non
# formano un escape valido; dopo la lettura i caratteri di controllo nati da «\frac», «\bar», «\theta»… tornano
# barra + lettera (_rimetti_barre).
_BARRA = re.compile(r'\\(["\\/bfnrt]|u[0-9a-fA-F]{4})|\\')
_MATH = re.compile(r"\$\$[\s\S]+?\$\$|\$(?:[^$\n]|\n(?=[A-Za-z]))+?\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]")
_CTRL = {"\x0c": "\\f", "\x08": "\\b", "\t": "\\t", "\r": "\\r"}


def _rimetti_barre(v):
    """Dopo json.loads. Un a capo vero si tocca solo dentro una formula e solo se è seguito da una lettera
    («\\nabla», «\\neq»); form feed, backspace, tab e ritorno a capo non servono mai in un quiz."""
    if isinstance(v, str):
        v = _MATH.sub(lambda m: re.sub(r"\n(?=[A-Za-z])", r"\\n", m.group(0)), v)
        return "".join(_CTRL.get(ch, ch) for ch in v)
    if isinstance(v, list):
        return [_rimetti_barre(x) for x in v]
    if isinstance(v, dict):
        return {k: _rimetti_barre(x) for k, x in v.items()}
    return v


def _barre(raw):
    return _BARRA.sub(lambda b: b.group(0) if b.group(1) else "\\\\", raw)


def extract_json(text):
    """Il JSON della risposta dell'AI. Prima si legge il primo valore JSON completo che parte da una { o [ del testo
    (raw_decode: quello che viene dopo non conta), così un blocco ``` dentro una stringa (es. il codice di un quiz di
    programmazione) non lo spezza; solo se non riesce si cerca tra le recinzioni ```json … ```."""
    dec = json.JSONDecoder()
    starts = [i for i, ch in enumerate(text) if ch in "{["][:50]
    ripiego = None    # una lista trovata prima (può essere un «[1]» nel testo): vale solo se non c'è un oggetto
    salta = -1        # le parentesi dentro un valore già letto non sono l'inizio di un altro
    for start in starts:
        if start < salta:
            continue
        for prova in (_barre, lambda x: x):
            try:
                v, fine = dec.raw_decode(prova(text[start:]))
            except ValueError:
                continue
            if isinstance(v, dict):
                return _rimetti_barre(v)
            if ripiego is None and isinstance(v, list) and v:
                ripiego = v
            salta = start + fine
            break
    try:
        return _vecchio_extract(text)
    except (AIError, ValueError):
        if ripiego is not None:
            return _rimetti_barre(ripiego)
        raise


def _vecchio_extract(text):
    m = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    cand = m.group(1) if m else text
    start = min([i for i in (cand.find("{"), cand.find("[")) if i >= 0], default=-1)
    if start < 0:
        raise AIError("La risposta dell'AI non contiene JSON")
    end = max(cand.rfind("}"), cand.rfind("]"))
    raw = cand[start:end + 1]
    try:
        data = json.loads(_barre(raw))
    except ValueError:
        data = json.loads(raw)
    return _rimetti_barre(data)


# le formule di quiz e flashcard si impaginano con KaTeX: vanno tra $…$ e, dentro il JSON, con le barre raddoppiate
FORMULE_JSON = ("Le formule scrivile in LaTeX tra $…$ (es. $f(x,y)=x^2+y^2$) e, poiché sei dentro un JSON, raddoppia ogni "
                "barra rovesciata: \\\\frac, \\\\bar, \\\\nabla, \\\\theta, \\\\alpha.")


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
        "answer è l'indice (da 0) dell'opzione corretta. Varia la posizione della risposta corretta.\n" + FORMULE_JSON
    ),
    # le flashcard hanno lo stesso formato delle schede del secondo cervello (memoria.py): si salvano così come sono
    "flashcards": (
        "Crea {n} flashcard per il ripasso {focus}. Diventano schede da ripassare nel tempo: ognuna chiede una cosa sola "
        "e la domanda non contiene la risposta. Rispondi SOLO con JSON valido nella forma:\n"
        '{{"title": "...", "cards": [{{"title": "titolo breve della scheda (max 8 parole)", "front": "domanda o termine", '
        '"back": "risposta concisa", "essence": "il concetto in una frase"}}]}}\n' + FORMULE_JSON
    ),
}

# «Salva come scheda» nel tutor: il testo scelto diventa la proposta di una scheda, che l'utente controlla prima di salvarla
CARD_PROMPT = (
    "Trasforma il testo qui sotto in UNA scheda di studio per il ripasso dilazionato: fedele al testo, essenziale, utile "
    "per ricordare. Scegli il tipo: \"domanda\" se il testo risponde a una domanda precisa (definizione, formula, "
    "enunciato, procedura), \"concetto\" se spiega un'idea da capire. Una domanda chiede una cosa sola e non contiene "
    "la risposta (il richiamo attivo funziona solo così). Rispondi SOLO con JSON valido nella forma:\n"
    '{"kind": "concetto", "title": "titolo breve (max 8 parole)", "essence": "il concetto in una frase", '
    '"front": "solo per le domande: la domanda", "back": "solo per le domande: la risposta essenziale", '
    '"content": "approfondimento in markdown (max 150 parole): passaggi, formula, esempio", '
    '"tags": ["da 1 a 4 parole chiave"]}\n' + FORMULE_JSON + "{argomento}\n\nTesto:\n<<<\n{testo}\n>>>"
)


def card_proposal(data):
    """La proposta dell'AI ripulita: solo i campi di una scheda, con tipi giusti."""
    if isinstance(data, list) and data:
        data = data[0]
    if not isinstance(data, dict):
        raise ValueError("forma non valida")
    s = lambda k, n: str(data.get(k) or "").strip()[:n]
    kind = "domanda" if data.get("kind") == "domanda" else "concetto"
    tags = data.get("tags") if isinstance(data.get("tags"), list) else []
    out = {"kind": kind, "title": s("title", 200), "essence": s("essence", 600), "content": s("content", 50000),
           "front": s("front", 8000) if kind == "domanda" else "", "back": s("back", 20000) if kind == "domanda" else "",
           "tags": [str(t).strip()[:40] for t in tags if str(t).strip()][:6]}
    if not out["title"]:
        raise ValueError("manca il titolo")
    return out


# attività di ogni tipo di generazione (le altre, come i collegamenti tra schede, usano «argomenti»)
GEN_TASK = {"quiz": "quiz", "flashcards": "flashcards", "map": "mappe", "card": "argomenti"}


def generate(kind, course_id, topic_id=None, extra="", material_ids=(), n=8, override=None):
    if kind not in GEN_PROMPTS and kind != "card":
        raise AIError("Tipo di generazione non valido")
    system, mats = course_context(course_id, material_ids, tools=False)
    topic = db.get_row("topics", topic_id) if topic_id else None
    if kind == "card":
        text = str(extra or "").strip()[:12000]
        if not text:
            raise AIError("Non c'è nessun testo da trasformare in scheda")
        arg = f"\nLa scheda riguarda l'argomento \"{topic['title']}\" del corso." if topic else ""
        prompt = CARD_PROMPT.replace("{argomento}", arg).replace("{testo}", text)
    else:
        focus = f"sull'argomento \"{topic['title']}\" del corso" if topic else "sull'intero corso"
        if extra:
            focus += f", con attenzione a: {extra}"
        prompt = GEN_PROMPTS[kind].format(focus=focus, n=n)
    last_err = None
    for _ in range(2):
        text = complete(system, prompt, mats, task=GEN_TASK.get(kind, "argomenti"), override=override)
        try:
            data = extract_json(text)
            if kind == "map" and not isinstance(data, dict):
                raise ValueError("forma non valida")
            if kind == "card":
                data = card_proposal(data)
            return data
        except (ValueError, AIError) as e:
            last_err = e
            prompt += "\nATTENZIONE: la risposta precedente non era JSON valido. Restituisci solo il JSON."
    raise AIError(f"L'AI non ha prodotto un risultato valido ({last_err})")


def ollama_models(cfg):
    try:
        url = (cfg.get("ollama_url") or "http://localhost:11434").rstrip("/") + "/api/tags"
        with urllib.request.urlopen(url, timeout=1.5) as r:
            return [m["name"] for m in json.loads(r.read()).get("models", [])]
    except Exception:
        return []


SCELTE_MODELLO = [("haiku", "Haiku · veloce e leggero"), ("sonnet", "Sonnet · equilibrato"),
                  ("opus", "Opus · per i compiti più difficili")]
SCELTE_SFORZO = [("low", "Basso"), ("medium", "Medio"), ("high", "Alto")]


def models():
    """Per i menu del modello: le scelte del fornitore in uso e, per ogni attività, modello e sforzo di adesso con il
    predefinito (la pagina lo mostra e lo ripristina)."""
    cfg = db.get_settings()["ai"]
    provider = cfg.get("provider")
    scelte = [{"id": k, "label": l} for k, l in SCELTE_MODELLO]
    if provider == "anthropic":
        scelte.append({"id": "fable", "label": "Fable · il più capace"})
    tasks = []
    for t, nome in db.AI_ATTIVITA.items():
        r, d = resolve(t, None, cfg), db.AI_PREDEFINITI[t]
        tasks.append({"id": t, "label": nome, "model": r["model"], "effort": r["effort"], "label_now": r["label"],
                      "default": {"model": d[0], "effort": d[1]}})
    return {"provider": provider, "choices": scelte, "efforts": [{"id": k, "label": l} for k, l in SCELTE_SFORZO],
            "tasks": tasks, "ollama": {"model": cfg.get("ollama_model") or "llama3.1", "installed": ollama_models(cfg),
                                       "vision": ollama_vision(cfg)} if provider == "ollama" else None,
            "available": {"claude_code": bool(claude_bin()), "anthropic": bool(cfg.get("api_key") or os.environ.get("ANTHROPIC_API_KEY")),
                          "ollama": provider == "ollama"}}


def status():
    cfg = db.get_settings()["ai"]
    out = {"provider": cfg.get("provider"), "claude_code": bool(claude_bin()),
           "has_api_key": bool(cfg.get("api_key") or os.environ.get("ANTHROPIC_API_KEY")),
           "plan_usage": PLAN_USAGE or None}
    out["model"] = resolve("tutor", None, cfg)["label"]
    return out


# «Suggerisci collegamenti» nella Memoria: il tutor sceglie, tra le schede dell'esame, quelle da collegare a una scheda.
# Riceve i titoli numerati (e un pezzo dell'essenza) e risponde con i numeri: gli id veri non li vede e non li inventa
LINKS_PROMPT = (
    "Questa è una scheda di studio:\n<<<\n{scheda}\n>>>\n\n"
    "Queste sono altre schede dello stesso esame, numerate:\n{elenco}\n\n"
    "Scegli le schede (al massimo 6) che conviene collegare a questa perché aiutano a capirla o a ricordarla: "
    "prerequisiti, conseguenze, casi particolari, esempi, concetti che si confondono con questo. Niente collegamenti "
    "deboli o solo perché parlano dello stesso argomento. Rispondi SOLO con JSON valido nella forma:\n"
    '{"collegamenti": [{"n": 3, "motivo": "perché collegarle, in una frase breve"}]}\n'
    'Se nessuna è davvero collegata rispondi {"collegamenti": []}.'
)


def suggest_links(course_id, card, candidates):
    """Le proposte del tutor: [{id, title, course_id, motivo}], al massimo 6, solo tra i candidati dati."""
    if not candidates:
        return []
    system, _ = course_context(course_id, tools=False)
    parti = [("Titolo", card.get("title")), ("Domanda", card.get("front")), ("Risposta", card.get("back")),
             ("Essenza", card.get("essence")), ("Contenuto", (card.get("content") or "")[:3000])]
    scheda = "\n".join(f"{k}: {str(v).strip()}" for k, v in parti if v and str(v).strip())[:6000]
    elenco = "\n".join(f"{i}. {c['title']}" + (f" — {str(c['essence'])[:120]}" if c.get("essence") else "")
                       for i, c in enumerate(candidates, 1))
    prompt = LINKS_PROMPT.replace("{scheda}", scheda or "(vuota)").replace("{elenco}", elenco)
    last_err = None
    for _ in range(2):
        text = complete(system, prompt)          # un errore del fornitore (piano esaurito…) arriva così com'è
        try:
            data = extract_json(text)
            items = data.get("collegamenti") if isinstance(data, dict) else data
            if not isinstance(items, list):
                raise ValueError("forma non valida")
            out, seen = [], set()
            for it in items:
                try:
                    n = int(it.get("n")) if isinstance(it, dict) else int(it)
                except (TypeError, ValueError):
                    continue
                if 1 <= n <= len(candidates) and n not in seen:
                    seen.add(n)
                    c = candidates[n - 1]
                    motivo = str(it.get("motivo") or "").strip()[:200] if isinstance(it, dict) else ""
                    out.append({"id": c["id"], "title": c["title"], "course_id": c["course_id"], "motivo": motivo})
            return out[:6]
        except (ValueError, AIError) as e:
            last_err = e
            prompt += "\nATTENZIONE: la risposta precedente non era JSON valido. Restituisci solo il JSON."
    raise AIError(f"L'AI non ha prodotto un risultato valido ({last_err})")


# «Chiedi al tutor un'immagine vivida» nei palazzi della memoria: un'immagine mentale strana e concreta che mette in scena
# la scheda e tocca la postazione (il gancio del posto), a parole e in un disegno ```svg (mostrato come immagine)
VIVID_PROMPT = (
    "Aiuto uno studente a costruire un palazzo della memoria. Nella stanza «{stanza}» c'è la postazione «{postazione}». "
    "Lì deve ricordare questa scheda:\n<<<\n{scheda}\n>>>\n\n"
    "Inventa UNA sola immagine mentale vivida, strana, esagerata e concreta (movimento, colori, suoni, odori, emozioni) "
    "che metta in scena il contenuto della scheda e che TOCCHI fisicamente la postazione: l'oggetto o il punto della "
    "postazione deve far parte dell'azione, non stare sullo sfondo. Niente immagini astratte o generiche.\n"
    "Scrivi prima l'immagine in 2-4 frasi, in italiano, al presente e in seconda persona («Apri il cassetto e…»). "
    "Poi disegnala in un blocco di codice ```svg con un unico <svg viewBox=\"0 0 400 300\"> autonomo, senza script, "
    "immagini o link esterni: forme semplici e colorate, stile illustrazione piatta, al massimo una o due parole scritte. "
    "Non scrivere nient'altro."
)


def vivid_image(ctx):
    """{testo, svg} per una postazione (ctx da palazzi.vivid_context)."""
    c = ctx["card"]
    parti = [("Titolo", c.get("title")), ("Domanda", c.get("front")), ("Risposta", c.get("back")),
             ("Essenza", c.get("essence")), ("Contenuto", (c.get("content") or "")[:2000])]
    scheda = "\n".join(f"{k}: {str(v).strip()}" for k, v in parti if v and str(v).strip())[:5000]
    if ctx.get("course_id") and db.get_row("courses", ctx["course_id"]):
        system, _ = course_context(ctx["course_id"], tools=False)
    else:
        system = "Sei un tutor esperto di tecniche di memoria. Rispondi sempre in italiano."
    prompt = (VIVID_PROMPT.replace("{stanza}", ctx["stanza"]).replace("{postazione}", ctx["postazione"])
              .replace("{scheda}", scheda or c.get("title") or ""))
    text = complete(system, prompt)
    m = re.search(r"```(?:svg|xml|html)?\s*(<svg[\s\S]*?</svg>)\s*```", text, re.I) or re.search(r"(<svg[\s\S]*?</svg>)", text, re.I)
    svg = m.group(1) if m else ""
    testo = (text[:m.start()] if m else text).strip()
    testo = re.sub(r"```[\s\S]*$", "", testo).strip()
    if not testo and not svg:
        raise AIError("Il tutor non ha proposto nessuna immagine")
    return {"testo": testo[:4000], "svg": svg}
