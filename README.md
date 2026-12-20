# Life SuiteU

Di **Pierfrancesco Frioni**, studente di ingegneria al Politecnico di Torino.

Una web app personale per organizzare giornata, agenda e studio universitario, con un assistente AI integrato. Gira **interamente in locale** sul tuo computer: niente account, niente server su internet, i dati restano sul tuo disco.

## Cosa fa

| Pagina | Contenuto |
| --- | --- |
| **Suite** | Schermata a widget personalizzabile in stile iPhone: programma di oggi, attività, obiettivi, meteo, settimana, stato della giornata, materie, ripasso di oggi, titoli di borsa e grafico di un titolo |
| **Agenda** | Calendario mese, settimana e giorno, eventi collegabili agli esami, controllo delle sovrapposizioni, «Ripianifica lo studio» e **eliminazione di più eventi insieme** («Seleziona», oppure tutto un gruppo di eventi creati insieme), con «Annulla» e cestino |
| **Studio AI** | Una pagina per ogni esame con argomenti, materiali (anche in cartelle), link, mappe concettuali, schede e tutor AI, più i laboratori da attivare esame per esame |
| **Memoria** | Il secondo cervello: schede di concetti collegate tra loro ([[…]], backlink, grafo locale), ripasso dilazionato con richiamo attivo (FSRS) e palazzi della memoria con stanze, postazioni, passeggiata e richiamo |

### Tutor e Assistente AI

- **Cronologia delle conversazioni** per ogni esame e per l'Assistente: nuova chat senza perdere le vecchie, riprendi, rinomina, fissa, elimina (nel cestino, recuperabile).
- **Allegati nella chat**: immagini e PDF da incollare (Cmd/Ctrl+V), trascinare o scegliere; dal telefono anche con la fotocamera. Le immagini vengono ridotte e ripulite dai metadati prima dell'invio, e arrivano all'AI solo con il messaggio in cui sono allegate.
- **Modello per attività**: ogni richiesta (chat del tutor, dispensa PDF, quiz, flashcard, mappe, Assistente, altre generazioni) usa il fornitore, il modello e lo sforzo più adatti, regolabili in Impostazioni → Intelligenza artificiale, con la scelta al volo per una singola chat o richiesta. Es. Dispensa con Claude Sonnet, Flashcard con un modello locale di Ollama o con Gemini Flash.
- **Passaggio automatico al modello di riserva**: se Claude non risponde (niente internet, limite del piano, Claude Code mancante, login scaduto, servizio in difficoltà) risponde un modello locale di Ollama scelto in «Se Claude non è disponibile, usa…», e sotto la risposta c'è scritto quale modello ha risposto e perché. Dopo un fallimento le domande vanno per qualche minuto al modello locale; «Riprova Claude» torna subito a Claude, e se Claude si ferma a metà c'è «Rifai con…».
- **Ragionamento**: con i modelli locali che sanno ragionare (es. Qwen 3.5) l'interruttore «Ragiona» per attività; con Gemini lo sforzo diventa il livello di ragionamento. Il ragionamento non entra nella risposta: sta in un riquadro «Ragionamento» sopra, salvato con il messaggio.
- **PDF e contesto con i modelli locali**: dei PDF Ollama riceve il testo estratto con i numeri di pagina (su macOS, con PDFKit); le scansioni senza testo vengono segnalate invece di essere ignorate. Il contesto si adatta al modello e alla RAM del computer; se materiali e conversazione non ci stanno si tolgono prima quelli meno recenti, e la risposta lo dice. «Tieni il modello in memoria» decide quanto il modello resta caricato dopo la risposta.
- **L'agenda per il tutor e l'Assistente**: vedono gli impegni fino a un orizzonte regolabile (di base 90 giorni) e tutti gli eventi di un esame nominato; per i piani di studio usano gli spazi liberi calcolati dall'app (fasce di studio, giorni liberi, ore massime al giorno in Impostazioni → Studio) e il carico degli altri esami. Prima di aggiungere un evento proposto l'app controlla le sovrapposizioni e suggerisce il primo spazio libero; «Ripianifica lo studio» nell'Agenda sposta le sessioni saltate con un'anteprima e si può annullare. Il tutor e l'Assistente possono anche **proporre di eliminare** eventi (es. «elimina le lezioni di Analisi di gennaio»): l'app trova gli eventi e mostra una scheda con l'elenco da spuntare, e non si cancella niente senza il tuo clic (al massimo 100 per proposta, tutto nel cestino).

- **Piani di studio su più esami**: l'Assistente della pagina principale conosce argomenti e materiali di tutti gli esami. Con «Prepara gli indici» (Impostazioni) l'app crea per ogni materiale un indice leggero (pagine, sezioni, argomenti, ore stimate), senza AI e una volta sola; volendo, «Migliora gli indici con l'AI» (spento di base) li arricchisce con un modello a scelta. L'Assistente usa gli indici, non i PDF interi, e dice quali materiali ha considerato. Gli indici non finiscono nei backup scaricati: si rifanno.
- **Dal telefono**: interfaccia pensata anche per schermi piccoli (fino a 320 px di larghezza), accesso dalla rete di casa solo con il PIN.

Inoltre: quiz e flashcard (salvabili come schede), export in PDF, timer di studio, temi chiaro e scuro con stile delle icone Opaco o Vetro, galleria di sfondi, backup automatici giornalieri, cestino recuperabile, installabile come app (PWA).

I widget si aggiungono dal telefono tenendo premuto su un punto vuoto della Suite, e dal computer in Impostazioni → Widget. Meteo e borsa usano servizi esterni (vedi «Servizi esterni» qui sotto), chiesti solo dal server e con la cache. I prezzi possono essere ritardati: servono a seguire i titoli, non a fare trading.

### Servizi esterni

| Servizio | A cosa serve | Condizioni |
| --- | --- | --- |
| [Open-Meteo](https://open-meteo.com) | widget Meteo e ricerca delle città | gratuito per uso non commerciale, senza chiave; dati sotto licenza [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), citati nel widget («Dati meteo: Open-Meteo.com») |
| [Twelve Data](https://twelvedata.com) | widget di borsa (fonte principale) | serve una chiave gratuita dell'utente, che resta solo sul computer |
| Yahoo Finance | widget di borsa (facoltativo) | interfaccia **non ufficiale**, **spenta di base**: si accende in Impostazioni, solo per uso personale, sapendo che può smettere di funzionare e che non è autorizzata dai termini di Yahoo |
| Claude, Gemini, Ollama | assistente e tutor | ognuno con la chiave o l'account dell'utente (vedi «Fornitori di AI») |

### Fornitori di AI

Si sceglie un fornitore predefinito, e volendo un fornitore diverso per ogni attività.

| Fornitore | Costo | Dove vanno i dati | Note |
| --- | --- | --- | --- |
| **Claude Code** (predefinito) | incluso nel piano Claude | ad Anthropic, tramite Claude Code installato sul computer | Haiku, Sonnet, Opus con lo sforzo; percentuale d'uso del piano nel pannello dell'Assistente |
| **API Anthropic** | a consumo | ad Anthropic, con la tua API key | legge anche PDF e immagini direttamente |
| **Ollama** | gratis, offline | restano sul computer | modelli open source (es. Qwen 3.5 9B e 4B) presi dall'elenco di Ollama; meno capaci; le immagini solo con un modello con la visione |
| **Google Gemini** | piano gratuito con limiti, oppure a consumo | a Google, con la tua chiave API | serve una chiave API gratuita di [Google AI Studio](https://aistudio.google.com/apikey); i modelli si leggono dall'elenco di Google e di base l'app propone un modello Flash; legge PDF e immagini interi (anche le scansioni), entro i limiti di Google controllati prima dell'invio. Guida in Impostazioni → Guide |

**Gemini e l'abbonamento Google.** La Life SuiteU si collega a Gemini **solo con la chiave API di ogni utente**: non usa l'abbonamento Google (Google AI Plus, Pro, Ultra) né l'account Google, perché Google non offre un modo ufficiale per farlo e i suoi termini lo vietano alle app di terzi, con il rischio di sospensione dell'account. Il progetto non contiene chiavi. In Impostazioni → Intelligenza artificiale si incolla la chiave e «Prova la chiave» dice subito se funziona (altrimenti il motivo, e la chiave non si salva). **Privacy**: con il piano gratuito Google può usare quello che mandi (domande, appunti, allegati, materiali) per migliorare i suoi prodotti; con il piano a pagamento no. Non mandare materiali personali o riservati con il piano gratuito. Gli errori di Gemini arrivano in italiano: chiave mancante o non valida, limite gratuito raggiunto, modello non disponibile, risposta bloccata dai filtri di sicurezza, internet assente.

### Laboratori del tutor

Si attivano per il singolo esame (Modifica esame → Funzioni dell'esame) e compaiono al centro del Tutor AI, accanto alla chat.

| Laboratorio | Cosa fa |
| --- | --- |
| **Circuiti** | Il tutor scrive l'elenco dei componenti; la pagina disegna lo schema, calcola tensioni e correnti in continua e mostra la scheda in 3D |
| **Molecole** | Il tutor scrive atomi e legami; la pagina controlla la struttura e la disegna (Lewis, scheletro, risonanza), con il modello 3D, la scheda con massa molare e forma VSEPR, una libreria di composti e la tavola periodica |
| **Fisica** | Fisica 1 e 2: il tutor sceglie una scena e ne imposta i parametri; la pagina simula e calcola (piano inclinato, proiettile, oscillazioni, urti, gravitazione, cariche e linee di campo, Gauss, condensatori, campi magnetici, forza di Lorentz, induzione), con diagramma delle forze, grafici, vista 2D e 3D e cursori per cambiare i valori |
| **Codice** | Editor (CodeMirror 6) e console con l'input interattivo. **Python** gira nel browser (Pyodide, con numpy e matplotlib); **C e C++** girano sul computer del server, compilati con clang, gcc o MSVC (su Windows MinGW-w64, LLVM o Visual Studio, cercati da soli). La guida in PDF è in [`static/docs/`](static/docs/guida-laboratorio-codice.pdf) |

Per C e C++ il server accetta l'esecuzione solo dal computer stesso e dalla pagina della Life SuiteU, e solo dopo la spunta «Ho letto le avvertenze». Ogni programma gira in una cartella temporanea, con limiti di tempo di calcolo, attesa dell'input, output, memoria e un programma alla volta. Su macOS gira anche dentro `sandbox-exec`: niente rete, scrittura solo nella sua cartella, nessuna lettura della cartella utente. Su Windows ogni programma sta in un Job Object (tetto alla memoria, un solo processo, tempo di calcolo, chiusura di tutto insieme) ma **senza isolamento di file e rete**: per questo C e C++ restano spenti finché non li confermi una volta in Impostazioni → Laboratorio codice. Su Linux valgono solo i limiti. I percorsi Windows e Linux non sono ancora stati provati a lungo su macchine vere.

## Requisiti

- **Python 3.10 o superiore**
- **macOS** o **Windows 10/11**, con doppio clic (`avvia.command` o `avvia.bat`) e avvio automatico. Su Linux il server funziona avviandolo a mano
- **Google Chrome** (o Edge, Brave, Chromium) per l'export in PDF
- Per C e C++ nel Laboratorio codice, un compilatore: su macOS i Command Line Tools (`xcode-select --install`), su Linux gcc o clang, su Windows Visual Studio Build Tools, LLVM o MinGW-w64. Python non richiede niente
- Per l'AI, almeno uno tra:
  - **Claude Code** installato e collegato a un piano Claude
  - una **API key Anthropic** (a consumo)
  - **Ollama** con un modello scaricato (gratis, offline), es. `ollama pull qwen3.5:9b`
  - una **chiave API di Gemini**, gratuita da [Google AI Studio](https://aistudio.google.com/apikey) (non serve, e non si usa, l'abbonamento Google)
- Il testo dei PDF per i modelli locali si estrae con PDFKit (già presente in macOS) o, su Windows e Linux, con `pypdf` (in `requirements.txt`, lo installa l'avvio); i PDF protetti da password non si leggono

## Avvio

Scarica il progetto con **Code → Download ZIP** su GitHub, oppure:

```bash
git clone https://github.com/frionssz/life-suiteu.git
cd life-suiteu
```

### Su Mac

1. Installa **Python 3.10 o più** da [python.org](https://www.python.org/downloads/) (una volta sola): apri il file scaricato e premi «Continua» fino alla fine
2. Apri lo ZIP scaricato: esce la cartella `life-suiteu-main`. Spostala in un posto stabile (es. Documenti), non in Download. Se Desktop e Documenti sono sincronizzati con iCloud, meglio una cartella fuori da iCloud: la sincronizzazione può disturbare il database
3. Doppio clic su `avvia.command`. La prima volta crea l'ambiente Python e installa le librerie (un minuto o due)
4. Se il Mac la blocca: nell'avviso premi **Fine**, poi **Impostazioni di Sistema → Privacy e sicurezza**, scorri in fondo fino a «Sicurezza» e premi **Apri comunque**; poi di nuovo doppio clic su `avvia.command`
5. Si apre il browser su `http://localhost:8790`. Lascia aperta la finestra del Terminale: se la chiudi, la Life SuiteU si spegne

**Avvio automatico** (sempre accesa, senza finestra): doppio clic su `avvio-automatico-attiva.command`. Da quel momento parte da sola a ogni accesso al Mac. Per toglierlo: `avvio-automatico-disattiva.command`.

### Su Windows

1. **Python 3.10 o più**: se non c'è, `avvia.bat` lo dice e apre la pagina di download. Durante l'installazione spunta **«Add python.exe to PATH»**
2. Tasto destro sullo ZIP scaricato → **Estrai tutto** (non avviare i file dallo ZIP aperto). Esce la cartella `life-suiteu-main`: spostala in un posto stabile, **non in Download** e **non in una cartella sincronizzata con OneDrive** (spesso lo sono Desktop e Documenti). Va bene per esempio `C:\Users\<tuo nome>\LifeSuiteU`
3. Doppio clic su `avvia.bat`. La prima volta crea l'ambiente Python e installa le librerie (un minuto o due)
4. Se compare **«Windows ha protetto il PC»**: premi **Ulteriori informazioni** → **Esegui comunque**
5. Si apre il browser su `http://localhost:8790`. Lascia aperta la finestra nera: se la chiudi, la Life SuiteU si spegne

Se la porta 8790 è già usata da un altro programma, `avvia.bat` lo dice. Puoi usare un'altra porta dal Prompt dei comandi, nella cartella: `set PORT=8791` e poi `avvia.bat`.

#### Avvio automatico su Windows

Per averla **sempre accesa, senza finestra**, e farla partire da sola ogni volta che accedi a Windows:

1. Doppio clic su `avvio-automatico-attiva.bat` (non serve essere amministratore)
2. Lo script mette un collegamento «Life SuiteU» nella cartella **Esecuzione automatica** del tuo utente e la avvia subito, senza finestra
3. Dopo qualche secondo apri `http://localhost:8790`

Dopo un riavvio, Windows fa partire i programmi di avvio con un po' di ritardo: la Life SuiteU può impiegare **anche 2 o 3 minuti** prima di rispondere. Se il browser dice «Impossibile raggiungere il sito», aspetta un momento e ricarica.

Per controllare che sia attivo: **Impostazioni → App → Avvio** (c'è «Life SuiteU»), oppure premi **Win+R**, scrivi `shell:startup` e premi Invio: nella cartella deve esserci il collegamento «Life SuiteU».

Per **toglierlo**: doppio clic su `avvio-automatico-disattiva.bat` (oppure spegni «Life SuiteU» in Impostazioni → App → Avvio). I dati restano dove sono. Se in quel momento è accesa, resta accesa fino al riavvio: per chiuderla subito apri **Gestione attività**, cerca «Python» tra i processi in background e scegli **Termina attività**.

Se lo script non riesce a creare il collegamento, ti scrive come farlo a mano: **Win+R** → `shell:startup` → nuovo collegamento a `pythonw.exe` della cartella `.venv`, con argomenti `-X utf8 "<cartella>\server.py"` e come cartella di lavoro la cartella della Life SuiteU.

Quello che fa il server mentre gira senza finestra è scritto in `data\server.log`.

> **Attenzione**: l'avvio automatico usa la cartella in cui si trova ora la Life SuiteU. Prima di attivarlo mettila nel suo posto definitivo (non in Download, non in OneDrive). Se poi sposti, rinomini o cancelli la cartella, l'avvio automatico smette di funzionare: rifai `avvio-automatico-attiva.bat` dalla nuova posizione.

C e C++ nel Laboratorio codice, su Windows, vanno accesi una volta in **Impostazioni → Laboratorio codice**, leggendo l'avvertenza (su Windows i programmi non sono isolati come su Mac: vedi [`SECURITY.md`](SECURITY.md)).

### Come app nel Dock o nella barra delle applicazioni

Con la Life SuiteU aperta nel browser:
- **Safari (Mac)**: **File → Aggiungi al Dock**
- **Chrome o Edge (Mac e Windows)**: icona di installazione nella barra degli indirizzi, oppure menu **⋮ → Trasmetti, salva e condividi → Installa pagina come app** (Edge: **⋯ → App → Installa questo sito come app**); poi la puoi fissare nel Dock o sulla barra delle applicazioni

Funziona solo quando la Life SuiteU è accesa (con `avvia` o con l'avvio automatico).

### Aggiornare a una nuova versione

1. Chiudi la Life SuiteU (finestra nera, oppure disattiva l'avvio automatico)
2. Scarica il nuovo ZIP ed estrailo
3. **Sposta la cartella `data`** dalla vecchia cartella alla nuova: lì ci sono tutti i tuoi dati (esami, materiali, chat, impostazioni)
4. Avvia la nuova con `avvia` e, se lo usavi, rifai `avvio-automatico-attiva`

Prima di aggiornare puoi anche scaricare un backup da **Impostazioni → Dati e backup**.

### Disinstallare

Disattiva l'avvio automatico (se acceso), poi cestina la cartella della Life SuiteU. Attenzione: dentro c'è anche `data`, cioè tutti i tuoi dati; se vuoi tenerli, scarica prima un backup.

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

Le chiavi (API Anthropic, Gemini, servizio di borsa) restano solo nel database sul computer: non vengono mai mandate alla pagina, non sono nelle esportazioni né nei backup scaricati, e le richieste ai servizi esterni partono solo dal server. Quello che chiedi all'AI va al fornitore scelto (Anthropic o Google), oppure resta sul computer con Ollama: la tabella dei fornitori qui sopra dice dove. Le cancellazioni passano dal cestino dell'app.

## Sicurezza

- Il server ascolta solo sul computer; dalla rete di casa si entra solo con il PIN, e le richieste che arrivano da altri siti aperti nel browser vengono rifiutate.
- Il Python del Laboratorio codice gira in una sandbox separata (iframe isolato): un programma non può usare la sessione dell'app né chiamare le sue API.
- C e C++ girano con limiti di tempo, memoria, output e disco; su macOS dentro `sandbox-exec`, su Windows in un Job Object senza isolamento di file e rete (per questo sono spenti finché non li accendi tu).
- Le chiavi restano solo sul computer. Con l'accesso dalla rete il PIN viaggia su http: usalo solo sul Wi‑Fi di casa.

Cosa protegge e cosa no, e come segnalare un problema: [`SECURITY.md`](SECURITY.md).

## Prove automatiche

`strumenti/prova-tutto.command` (Mac) o `strumenti\prova-tutto.bat` (Windows: i gruppi che ci girano) (doppio clic, oppure da Terminale) lancia tutte le prove in `tests/` su una copia con dati finti (porta 8799, cartella temporanea): non tocca i dati veri e non usa l'AI vera (al posto di Claude Code, Ollama e Gemini ci sono dei finti che imitano risposte ed errori). Con `--veloce` salta le prove dell'interfaccia in Chrome. Gli esiti dei due controlli completi del codice sono in `tests/RAPPORTO.md` e `tests/RAPPORTO-2.md` (tutti i punti corretti, tranne pochi lasciati con il motivo); i controlli da fare a mano in `tests/CONTROLLI-A-MANO.md` e, per Windows, in `tests/PROVA-WINDOWS.md`. Su GitHub le prove girano a ogni push su un Windows e un Mac veri (`.github/workflows/prove.yml`).

## Struttura

```
server.py      server HTTP, PIN, meteo, file, API
db.py          database SQLite, backup, export e import
ai.py          Claude Code, API Anthropic, Ollama, Gemini; prompt di assistente e tutor, modello per attività, modello di riserva
gemini.py      Google Gemini con la chiave API dell'utente: elenco dei modelli, prova della chiave, risposte a pezzi, errori
modelli_locali.py  Ollama: modelli installati, capacità (visione, ragionamento), contesto per modello e RAM
indici.py      indici dei materiali per l'Assistente: estrazione senza AI, coda in background, riassunto facoltativo con l'AI
pdftesto.py    testo dei PDF per i modelli locali (PDFKit su macOS), con i numeri di pagina e le scansioni riconosciute
agenda_ai.py   l'agenda per il tutor e l'Assistente: orizzonte, spazi liberi, carico degli esami, sovrapposizioni, ripianifica
pdf.py         export PDF tramite Chrome senza interfaccia
coderun.py     Laboratorio codice: compilatori, esecuzione di C e C++ con limiti e isolamento, input di Python
memoria.py     schede, collegamenti e ripasso dilazionato (secondo cervello)
palazzi.py     palazzi della memoria: stanze, postazioni, foto
borsa.py       widget di borsa: richieste al servizio esterno, cache e limiti
static/        interfaccia (HTML, CSS, JavaScript senza framework; librerie in static/vendor)
static/docs/   guide in PDF (Laboratorio codice, Memoria, Collegare Google Gemini), con la sorgente HTML
strumenti/     prova-tutto.command (tutte le prove), gli script che rigenerano le guide in PDF e il promemoria di Ollama, pdf-testo.js
tests/         prove automatiche, mappa delle funzioni e rapporti dei controlli
CLAUDE.md      istruzioni per lavorare sul progetto con Claude Code
docs/          guida completa al funzionamento
```

La spiegazione dettagliata è in [`docs/Come-funziona-la-Life-Suite.md`](docs/Come-funziona-la-Life-Suite.md).

## Licenze

Codice sotto licenza MIT (vedi `LICENSE`). Librerie incluse in `static/vendor/`, con versioni, licenze e impronte in [`static/vendor/LEGGIMI.md`](static/vendor/LEGGIMI.md):

- KaTeX, Plotly.js, Three.js e CodeMirror 6: MIT;
- Pyodide: MPL-2.0, con numpy (BSD), matplotlib (licenza compatibile BSD) e le loro dipendenze, ognuna con la sua licenza libera.
