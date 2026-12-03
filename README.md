# Life Suite

Una web app personale per organizzare giornata, agenda e studio universitario, con un assistente AI integrato. Gira **interamente in locale** sul tuo computer: niente account, niente server su internet, i dati restano sul tuo disco.

## Cosa fa

| Pagina | Contenuto |
| --- | --- |
| **Suite** | Schermata a widget personalizzabile in stile iPhone: programma di oggi, attività, obiettivi, meteo, settimana, stato della giornata, materie, ripasso di oggi, titoli di borsa e grafico di un titolo |
| **Agenda** | Calendario mese, settimana e giorno, eventi collegabili agli esami |
| **Studio AI** | Una pagina per ogni esame con argomenti, materiali (anche in cartelle), link, mappe concettuali, schede e tutor AI, più i laboratori da attivare esame per esame |
| **Memoria** | Il secondo cervello: schede di concetti collegate tra loro ([[…]], backlink, grafo locale), ripasso dilazionato con richiamo attivo (FSRS) e palazzi della memoria con stanze, postazioni, passeggiata e richiamo |

### Tutor e Assistente AI

- **Cronologia delle conversazioni** per ogni esame e per l'Assistente: nuova chat senza perdere le vecchie, riprendi, rinomina, fissa, elimina (nel cestino, recuperabile).
- **Allegati nella chat**: immagini e PDF da incollare (Cmd/Ctrl+V), trascinare o scegliere; dal telefono anche con la fotocamera. Le immagini vengono ridotte e ripulite dai metadati prima dell'invio, e arrivano all'AI solo con il messaggio in cui sono allegate.
- **Modello per attività**: ogni richiesta usa il modello e lo sforzo più adatti (es. Sonnet per dispense e spiegazioni, Haiku per flashcard e Assistente), regolabili in Impostazioni → Intelligenza artificiale, con la scelta al volo per una singola chat o richiesta.

Inoltre: quiz e flashcard (salvabili come schede), export in PDF, timer di studio, temi chiaro e scuro con stile delle icone Opaco o Vetro, galleria di sfondi, backup automatici giornalieri, cestino recuperabile, installabile come app (PWA).

I widget si aggiungono dal telefono tenendo premuto su un punto vuoto della Suite, e dal computer in Impostazioni → Widget. I dati di borsa arrivano da un servizio esterno, chiesti solo dal server e con la cache; la chiave del servizio resta sul computer (non va mai alla pagina, nelle esportazioni né nei backup scaricati). I prezzi possono essere ritardati: servono a seguire i titoli, non a fare trading.

### Laboratori del tutor

Si attivano per il singolo esame (Modifica esame → Funzioni dell'esame) e compaiono al centro del Tutor AI, accanto alla chat.

| Laboratorio | Cosa fa |
| --- | --- |
| **Circuiti** | Il tutor scrive l'elenco dei componenti; la pagina disegna lo schema, calcola tensioni e correnti in continua e mostra la scheda in 3D |
| **Molecole** | Il tutor scrive atomi e legami; la pagina controlla la struttura e la disegna (Lewis, scheletro, risonanza), con il modello 3D, la scheda con massa molare e forma VSEPR, una libreria di composti e la tavola periodica |
| **Fisica** | Fisica 1 e 2: il tutor sceglie una scena e ne imposta i parametri; la pagina simula e calcola (piano inclinato, proiettile, oscillazioni, urti, gravitazione, cariche e linee di campo, Gauss, condensatori, campi magnetici, forza di Lorentz, induzione), con diagramma delle forze, grafici, vista 2D e 3D e cursori per cambiare i valori |
| **Codice** | Editor (CodeMirror 6) e console con l'input interattivo. **Python** gira nel browser (Pyodide, con numpy e matplotlib); **C e C++** girano sul computer del server, compilati con clang, gcc o MSVC. La guida in PDF è in [`static/docs/`](static/docs/guida-laboratorio-codice.pdf) |

Per C e C++ il server accetta l'esecuzione solo dal computer stesso e dalla pagina della Life Suite, e solo dopo la spunta «Ho letto le avvertenze». Ogni programma gira in una cartella temporanea, con limiti di tempo di calcolo, attesa dell'input, output, memoria e un programma alla volta. Su macOS gira anche dentro `sandbox-exec`: niente rete, scrittura solo nella sua cartella, nessuna lettura della cartella utente. Su Linux e Windows valgono solo i limiti, e quei percorsi non sono ancora stati provati.

## Requisiti

- **Python 3.10 o superiore**
- **macOS** consigliato: gli script `.command` e l'avvio automatico sono pensati per Mac. Il server funziona anche su Linux e Windows avviandolo a mano
- **Google Chrome** (o Edge, Brave, Chromium) per l'export in PDF
- Per C e C++ nel Laboratorio codice, un compilatore: su macOS i Command Line Tools (`xcode-select --install`), su Linux gcc o clang, su Windows Visual Studio Build Tools, LLVM o MinGW-w64. Python non richiede niente
- Per l'AI, almeno uno tra:
  - **Claude Code** installato e collegato a un piano Claude
  - una **API key Anthropic** (a consumo)
  - **Ollama** con un modello scaricato (gratis, offline)

## Avvio

### Su Mac

1. Doppio clic su `avvia.command`. La prima volta crea l'ambiente Python e installa le dipendenze
2. Si apre il browser su `http://localhost:8790`

Per tenerla sempre accesa: doppio clic su `avvio-automatico-attiva.command` (per toglierla, `avvio-automatico-disattiva.command`).

### A mano (qualsiasi sistema)

```bash
python3 -m venv .venv
source .venv/bin/activate        # su Windows: .venv\Scripts\activate
pip install -r requirements.txt
python server.py
```

Poi apri `http://localhost:8790`.

### Opzioni

| Variabile | Default | A cosa serve |
| --- | --- | --- |
| `PORT` | `8790` | Porta del server |
| `HOST` | `127.0.0.1` | Indirizzo di ascolto. Di base il server ascolta solo su questo computer; l'accesso dalla rete si accende in Impostazioni → PIN e sicurezza (con il PIN) |
| `LS_DATA_DIR` | `./data` | Cartella dei dati |

## Dati e privacy

Tutti i dati stanno nella cartella `data/`, creata al primo avvio: database SQLite, file caricati, immagini della Memoria, backup e cestino. La cartella è esclusa da git tramite `.gitignore`, quindi **non finisce mai nel repository**.

Dagli altri dispositivi della rete di casa si accede solo dopo aver impostato un PIN (Impostazioni, PIN e sicurezza).

## Prove automatiche

`strumenti/prova-tutto.command` (doppio clic, oppure da Terminale) lancia tutte le prove in `tests/` su una copia con dati finti (porta 8799, cartella temporanea): non tocca i dati veri e non usa l'AI vera. Con `--veloce` salta le prove dell'interfaccia in Chrome. I problemi noti ancora aperti sono in `tests/RAPPORTO.md` e `tests/RAPPORTO-2.md`; i controlli da fare a mano in `tests/CONTROLLI-A-MANO.md`.

## Struttura

```
server.py      server HTTP, PIN, meteo, file, API
db.py          database SQLite, backup, export e import
ai.py          Claude Code, API Anthropic, Ollama, prompt di assistente e tutor
pdf.py         export PDF tramite Chrome senza interfaccia
coderun.py     Laboratorio codice: compilatori, esecuzione di C e C++ con limiti e isolamento, input di Python
memoria.py     schede, collegamenti e ripasso dilazionato (secondo cervello)
palazzi.py     palazzi della memoria: stanze, postazioni, foto
borsa.py       widget di borsa: richieste al servizio esterno, cache e limiti
static/        interfaccia (HTML, CSS, JavaScript senza framework; librerie in static/vendor)
static/docs/   guida in PDF del Laboratorio codice, con la sorgente HTML
strumenti/     prova-tutto.command (tutte le prove) e gli script che rigenerano le guide in PDF
tests/         prove automatiche, mappa delle funzioni e rapporti dei controlli
CLAUDE.md      istruzioni per lavorare sul progetto con Claude Code
docs/          guida completa al funzionamento
```

La spiegazione dettagliata è in [`docs/Come-funziona-la-Life-Suite.md`](docs/Come-funziona-la-Life-Suite.md).

## Licenze

Codice sotto licenza MIT (vedi `LICENSE`). Librerie incluse in `static/vendor/`, con versioni, licenze e impronte in [`static/vendor/LEGGIMI.md`](static/vendor/LEGGIMI.md):

- KaTeX, Plotly.js, Three.js e CodeMirror 6: MIT;
- Pyodide: MPL-2.0, con numpy (BSD), matplotlib (licenza compatibile BSD) e le loro dipendenze, ognuna con la sua licenza libera.
