# Come funziona la tua Life Suite

La Life Suite è un sito che vive interamente sul tuo Mac. Non c'è nessun server su internet e nessun account: la pagina, il programma che la fa funzionare e tutti i tuoi dati stanno nella cartella del progetto (`life-suite`).

Questa guida spiega come sono fatti i tre pezzi (pagina, server, database), dove finiscono i tuoi dati e perché non si perdono.

---

## 1. Il quadro generale

```
  Browser (Mac, telefono, tablet)
  la pagina che vedi e tocchi
            │  chiede e invia dati
            ▼
  Server Python sul tuo Mac  ─────────►  Intelligenza artificiale
  porta 8790, sempre acceso              Claude Code (piano Pro), API Anthropic o Ollama
            │  legge e scrive
            ▼
  Cartella data/
  ├── life-suite.db      il database con tutti i tuoi dati
  ├── uploads/           i file che carichi negli esami
  ├── trash-files/       i file degli elementi nel cestino
  ├── backups/           le copie di sicurezza giornaliere
  └── server.log         il diario del server
```

Un paragone utile: il **browser** è il tavolo del ristorante, il **server** è il cameriere che prende le ordinazioni, il **database** è il quaderno in cucina dove viene scritto tutto. Puoi chiudere il browser, spegnere lo schermo o riavviare il Mac: il quaderno resta lì.

---

## 2. La pagina (quello che vedi)

La pagina è fatta di tre tipi di file, nella cartella `life-suite/static`:

| File | A cosa serve |
| --- | --- |
| `index.html` | lo scheletro della pagina |
| `css/app.css` | l'aspetto: colori, pannelli, temi chiaro e scuro |
| `js/…` | il comportamento: Suite, Agenda, Studio AI, assistente, impostazioni |
| `icons/` e `manifest.json` | l'icona dell'app (il quadrato arancione con le iniziali LS): scheda del browser, schermata Home di iPhone, Dock del Mac |

Dal 27/11/2026 l'aspetto è una via di mezzo tra il design pulito a colori pieni e lo stile Apple con il vetro:
- lo sfondo ha la sfumatura morbida dei colori del tema, ferma (niente macchie che si muovono né grana);
- i pannelli sono bianchi appena trasparenti, con un velo di vetro e un'ombra morbida (grigio scuro di notte);
- icone e sigle hanno colori pieni con una leggera sfumatura, come nelle app Apple: le pagine nella barra laterale, le intestazioni delle sezioni, le sigle delle materie;
- le schede degli esami sono bianche, con la sfumatura del colore della materia nell'angolo e la sigla in rilievo;
- la voce scelta è una capsula bianca in rilievo, il giorno di oggi ha il colore del tema;
- l'AI ha un suo colore, un viola indaco: "Assistente AI", il pulsante di invio, la scheda "Tutor AI" e, appena accennato, l'area della chat del tutor.

Restano il font di sistema del Mac (SF Pro), i colori di sistema di Apple e le forme di prima. La pagina non scarica nessun font da internet.

Sempre dal 27/11/2026 la barra in alto è diventata una **barra laterale** a sinistra.
- **Cosa contiene:** il tuo nome, le tre pagine, "Nuovo evento", "Assistente AI" e, in fondo, meteo, ora e impostazioni.
- **Aperta o stretta:** con il pulsante in alto nella barra la apri (icone e nomi) o la stringi (solo icone; passandoci sopra compare il nome).
- **Nel tutor:** la barra si stringe da sola per lasciare spazio alla chat. Se la riapri lì, se lo ricorda.
- **Con un PDF aperto accanto** (in qualsiasi scheda dell'esame): la barra esce dallo schermo e PDF e pagina prendono tutta la larghezza. Resta solo l'icona LS nella barra in cima al PDF (o in cima alla pagina, se sposti il PDF a destra). Cliccandola la barra si apre sopra, senza spostare PDF e chat. Si richiude scegliendo una voce, cliccando fuori o premendo Esc.
- **Sul telefono:** la barra scorre sopra la pagina dal pulsante del menu in alto a sinistra. Restano la barra nera in basso e, in alto, "+" e AI.

**Timer di studio** (nella barra laterale, sopra l'orologio):
- **Scegliere i minuti:** il clic apre un pannellino scuro attaccato alla barra, come il timer di iPhone. I minuti si scelgono trascinando il righello, con la rotella o le frecce, oppure toccando un numero.
- **Avviare:** "Avvia timer" fa partire il conto alla rovescia e il pannellino rientra nella barra.
- **Mentre corre:** la barra mostra il tempo che resta con un anello arancione. Il tempo compare anche nel titolo della scheda del browser e, quando la barra non si vede (PDF aperto accanto, telefono), in una capsula arancione. Cliccando il timer puoi mettere in pausa, aggiungere 5 minuti o fermarlo.
- **Allo scadere:** un suono, un avviso con "Ancora 5 min" e, se la pagina non è in vista, una notifica del Mac (la prima volta il browser chiede il permesso).
- **Dove resta:** il timer è salvato nel browser, quindi continua anche se ricarichi o chiudi la pagina, ma vale solo su quel dispositivo.

Nel tutor anche l'intestazione dell'esame si riduce a una riga, insieme alle schede, e la pagina è alta esattamente quanto la finestra: chat e blocchi a destra occupano tutto lo schermo senza dover scorrere.

Gli aspetti precedenti sono salvati in `life-suite/backup-stile/` (del design pulito a colori pieni con la barra laterale e il timer non c'è una copia, come avevi chiesto):
- `2026-11-27-prima-dell-icona-nel-pdf/` è la barra laterale che restava stretta con il PDF aperto;
- `2026-11-27-prima-della-barra-laterale/` è il design pulito con la barra in alto;
- `2026-11-27-prima-del-design-pulito/` è lo stile Apple con il vetro;
- `2026-11-25-prima-del-restyle-apple/` è quello ancora prima.

Per tornare a uno di questi basta copiare quei file sopra quelli di `life-suite/static` (le istruzioni sono nel `LEGGIMI.txt` della cartella) e ricaricare la pagina. I tuoi dati non c'entrano: lì dentro ci sono solo i file dell'interfaccia.

La pagina **non salva niente nel browser**. Ogni volta che aggiungi un evento, spunti un'attività o scrivi un appunto, la pagina lo manda subito al server, che lo scrive nel database. Per questo vedi gli stessi dati sul Mac e sul telefono, e per questo svuotare la cache del browser non cancella nulla.

L'unica cosa che il browser ricorda per conto suo sono piccole preferenze di visualizzazione: i filtri delle categorie nell'agenda, la larghezza del pannello dei PDF, se la barra laterale è aperta o stretta e il timer di studio.

---

## 3. Il server (il programma sempre acceso)

Il server è il file `life-suite/server.py`, un programma Python che usa solo strumenti già inclusi in Python. Fa quattro cose:

1. **Consegna la pagina** al browser quando apri `http://localhost:8790`.
2. **Riceve e salva i dati** nel database (eventi, attività, esami, appunti…).
3. **Protegge l'accesso** con il PIN.
4. **Parla con l'intelligenza artificiale** e con il servizio meteo.

### Come resta sempre acceso

macOS ha un sistema chiamato **launchd** che avvia programmi in automatico. Il file di istruzioni è:

```
~/Library/LaunchAgents/local.life-suite.plist
```

Dice due cose a macOS: avvia il server quando accedi al Mac e, se per qualsiasi motivo si chiude, riavvialo subito. Per questo non devi mai avviarlo a mano.

Gli script nella cartella `life-suite`:

| Script (doppio clic) | Cosa fa |
| --- | --- |
| `avvio-automatico-attiva.command` | attiva l'avvio automatico (già fatto) |
| `avvio-automatico-disattiva.command` | lo disattiva, i dati restano |
| `avvia.command` | avvia il server a mano, se l'avvio automatico è spento |

### Da altri dispositivi

Il server ascolta anche sulla rete Wi-Fi di casa, all'indirizzo `http://192.168.1.X:8790`. Dagli altri dispositivi si entra **solo se è impostato il PIN**. Fuori dalla rete di casa la Life Suite non è raggiungibile.

---

## 4. Il database (dove stanno i tuoi dati)

Il database è un unico file: `life-suite/data/life-suite.db`. È un database **SQLite**, lo stesso tipo usato dentro iPhone, Safari e WhatsApp per salvare i dati in locale. Accanto trovi due file di lavoro, `life-suite.db-wal` e `life-suite.db-shm`: fanno parte del database e non vanno cancellati.

Dentro il database ci sono delle **tabelle**, come i fogli di un quaderno:

| Tabella | Cosa contiene |
| --- | --- |
| `events` | gli eventi dell'agenda, con orari, luogo, note, link, stato "fatto" ed esame collegato |
| `tasks` | le attività, con priorità, scadenza, materia e obiettivo |
| `goals` | gli obiettivi e il loro progresso |
| `courses` | gli esami: CFU, docente, data d'esame, superato e voto |
| `topics` | gli argomenti di ogni esame, con stato e appunti |
| `materials` | l'elenco dei file caricati, ognuno legato al suo esame |
| `links` | i link di ogni esame |
| `maps` | le mappe concettuali generate dall'AI |
| `chats` | le conversazioni con l'assistente e con il tutor di ogni esame |
| `daylog` | umore e focus di ogni giornata |
| `settings` | nome, città, tema, categorie, impostazioni AI, PIN cifrato |
| `trash` | il cestino |
| `sessions` | gli accessi sbloccati con il PIN |

### Ogni esame ha le sue cose

Materiali, link, argomenti, mappe e tutor sono legati al singolo esame tramite il suo codice. I file caricati finiscono in `data/uploads/<codice dell'esame>/`. Per questo i materiali di Fisica 1 non compaiono mai in Analisi 2, e il tutor di Analisi 2 non vede gli appunti di Fisica 1.

### Cartelle dei materiali

Dentro ogni esame puoi ordinare i materiali in cartelle (es. Esercizi, Esami, Teoria), anche una dentro l'altra. Le cartelle stanno nella tabella `folders`; ogni materiale ricorda la sua cartella. Sul disco i file restano dove sono, in `data/uploads/<codice dell'esame>/`: la cartella è solo un'etichetta, quindi spostare un file da una cartella all'altra non tocca il file.

- **Trascina una cartella intera** dal Finder sul riquadro di caricamento, oppure usa **Carica una cartella**. Prima di caricare vedi un'anteprima di cosa verrà creato. Le sottocartelle vengono ricreate uguali; i file nascosti del Mac (come `.DS_Store`) vengono ignorati. Se la cartella ha lo stesso nome dell'esame (es. «Chimica 1» dentro l'esame Chimica 1), di solito non serve ricrearla: l'anteprima propone di mettere direttamente le cartelle che contiene.
- Se carichi di nuovo la stessa cartella, i file già presenti nella stessa cartella (stesso nome e stessa dimensione) vengono saltati: arrivano solo quelli nuovi.
- **Spostare un file**: trascinalo sopra una cartella, oppure usa il pulsante con la cartella e la freccia. **Nuova cartella**, **rinomina** ed **elimina** sono sulla riga della cartella; puoi anche trascinare file dal Finder direttamente sopra una cartella.
- Nel **tutor** l'elenco dei materiali ha le stesse cartelle, che si aprono e chiudono. La spunta su una cartella fa leggere al tutor tutti i suoi file. Il menu del pannello PDF raggruppa i file per cartella.

### Il tutor e l'assistente ricordano

Ogni conversazione è salvata nella tabella `chats` con un'etichetta: `global` per l'assistente, `course:<codice>` per il tutor di ciascun esame. Quando riapri la pagina, giorni dopo, la conversazione è ancora lì. A ogni nuova domanda vengono inviati all'AI gli ultimi 20 messaggi di quella conversazione, più gli argomenti, gli appunti e i materiali che selezioni.

I messaggi vecchi possono parlare di cose che nel frattempo hai cambiato o eliminato. Per questo, a ogni domanda, l'AI riceve anche:

- i dati riletti in quel momento dal database, con la regola che valgono più della conversazione;
- l'elenco di ciò che hai eliminato negli ultimi giorni, preso dal cestino, così sa che quegli impegni non esistono più;
- per l'assistente, un promemoria con gli eventi di oggi messo subito prima della tua domanda.

Se elimini un evento di cui avevi parlato con l'assistente, alla domanda successiva ti dirà che non è più in agenda.

Il pulsante **Nuova conversazione** non cancella la vecchia: la sposta nel cestino.

---

## 5. Perché i tuoi dati non si perdono

La protezione è a strati: se uno non basta, c'è il successivo.

### Strato 1 · Ogni modifica è scritta subito su disco

Quando premi "Aggiungi" o spunti qualcosa, il server scrive nel database e conferma la scrittura prima di rispondere alla pagina. Non esiste un pulsante "Salva" perché è sempre tutto salvato. Anche se si spegne il Mac all'improvviso, SQLite garantisce che il database resti integro: al massimo si perde l'operazione che stava avvenendo in quell'istante.

### Strato 2 · Il cestino

**Niente di quello che elimini sparisce davvero.** Quando elimini un evento, un'attività, un obiettivo, un esame, un argomento, una cartella, un materiale, un link, una mappa o una conversazione:

- l'elemento viene copiato nella tabella `trash`, insieme a tutto ciò che dipendeva da lui. Un esame porta con sé argomenti, cartelle, materiali, link, mappe e conversazione del tutor; una cartella porta con sé le sue sottocartelle e tutti i file che contengono;
- i file caricati vengono spostati in `data/trash-files/`, non cancellati;
- in basso compare la notifica con **Annulla**, che lo rimette subito al suo posto;
- in ogni momento puoi andare in **Impostazioni → Dati e backup → Cestino** e premere **Ripristina**. Tutto torna com'era, anche i collegamenti con gli eventi e le attività.

Il cestino **non si svuota da solo**. Gli elementi restano lì finché non premi tu "Elimina definitivamente" o "Svuota il cestino", che chiedono sempre conferma.

### Strato 3 · I backup automatici

Ogni giorno il server salva una **copia completa del database** nella cartella `data/backups/`:

| Tipo di backup | Quando viene creato | Quanti ne tiene |
| --- | --- | --- |
| automatico | una volta al giorno, all'avvio e poi ogni giorno | ultimi 30 giorni |
| manuale | quando premi "Crea un backup adesso" | ultimi 30 |
| di sicurezza | prima di ogni importazione e di ogni ripristino | ultimi 30 |

Da **Impostazioni → Dati e backup** puoi scaricare un backup o **ripristinarlo**. Prima di ripristinare, il server salva una copia della situazione attuale, quindi puoi sempre tornare indietro. PIN e impostazioni AI restano quelli attuali.

### Strato 4 · L'esportazione JSON

**Impostazioni → Dati e backup → Esporta tutto in JSON** scarica un file leggibile con tutti i tuoi dati: eventi, attività, obiettivi, esami, argomenti, link, mappe, impostazioni e conversazioni. Puoi conservarlo dove vuoi e reimportarlo, anche su un altro computer. I file caricati e la API key non sono inclusi.

### Strato 5 · Le copie fuori dal Mac

I primi quattro strati vivono sul tuo Mac. Se il disco si rompe o il Mac viene perso, servono copie altrove:

- **Time Machine**, se lo usi, copia già la cartella `life-suite`, ovunque tu l'abbia messa;
- ogni tanto puoi copiare un file di `data/backups/` e l'export JSON su una chiavetta o un cloud;
- per tenere anche i PDF caricati, copia tutta la cartella `data`.

### Cosa può farti perdere dati

Per correttezza, ecco i soli casi davvero a rischio:

- cancellare a mano la cartella `data` o il file `life-suite.db`;
- un guasto del disco senza nessuna copia esterna (strato 5);
- svuotare il cestino e accorgersi dell'errore dopo più di 30 giorni, quando anche i backup automatici di quel periodo sono stati sostituiti.

---

## 6. L'intelligenza artificiale

Il fornitore e il modello si scelgono dal menu in cima al pannello dell'assistente, o nel tutor di ogni esame.

| Fornitore | Dove va la richiesta | Costo |
| --- | --- | --- |
| Claude Code · piano Pro (predefinito) | ad Anthropic, tramite il Claude Code installato sul Mac e il tuo abbonamento | incluso nel piano |
| API Anthropic | ad Anthropic, con una API key | a consumo |
| Ollama | resta sul Mac, nessun dato esce | gratis |

Cosa viene inviato all'AI:

- **all'assistente**: l'agenda da due giorni fa ai prossimi 14, le attività aperte, gli obiettivi, gli esami e il meteo;
- **al tutor**: gli argomenti e gli appunti di quell'esame, le lezioni collegate, i link, l'elenco dei materiali e i file che selezioni.

Quando l'AI propone di creare eventi, attività, obiettivi o argomenti, compaiono come schede con il pulsante **Aggiungi**. Niente viene creato senza il tuo clic.

### Formule, grafici e schemi

Claude non genera immagini: scrive cosa disegnare, e il disegno lo fa la Life Suite, direttamente nella chat.

- **Formule**: l'AI le scrive in LaTeX e compaiono impaginate come sul libro (libreria KaTeX).
- **Grafici**: l'AI descrive funzioni, domini, regioni, curve di livello, vettori o superfici. La pagina calcola i punti dalle formule e li disegna (libreria Plotly). I grafici 3D si ruotano con il mouse.
- **Schemi**: diagrammi delle forze, figure geometriche, schemi di un esercizio. L'AI li scrive come disegno SVG, che viene mostrato come semplice immagine e quindi non può eseguire nulla.
- Sotto ogni grafico e schema ci sono **Scarica** e, nel tutor, **Salva nei materiali**. Il salvataggio crea un'immagine PNG su fondo bianco tra i materiali di quell'esame: puoi riaprirla nel pannello accanto al tutor o spuntarla per farla leggere al tutor.

Le librerie stanno in `life-suite/static/vendor/` (KaTeX 0.16.11 e Plotly 2.35.2, licenza MIT), quindi funzionano anche senza internet. Se un disegno è scritto male compare un riquadro rosso con il motivo: basta chiedere al tutor di correggerlo.

### Dispense in PDF

Puoi chiedere al tutor una dispensa in PDF su un argomento, ad esempio "creami un PDF sulle derivate parziali con disegni". C'è anche il suggerimento **Dispensa PDF** sopra la casella di scrittura. Funziona così:

1. Il tutor scrive la dispensa in chat. Mentre scrive vedi una scheda con le sezioni e le parole.
2. Quando ha finito, la pagina trasforma formule, grafici e disegni in immagini. Poi la manda al server.
3. Il server la fa stampare in PDF da **Google Chrome**, aperto in modo invisibile, e la salva tra i materiali dell'esame. Il PDF ha formato A4, copertina, riquadri colorati per definizioni, teoremi, esempi e avvertenze, figure numerate e numeri di pagina.
4. La trovi nel riquadro **Creati dal tutor**, a destra della chat sotto "Materiali da usare". Da lì puoi:
   - aprirla nel pannello accanto;
   - scaricarla;
   - eliminarla (va nel cestino);
   - spuntarla per farla rileggere al tutor.

Nel riquadro finiscono anche i grafici che salvi dalla chat con **Salva nei materiali**. Nella scheda Materiali questi file portano la scritta "creato dal tutor". La stessa dispensa non viene salvata due volte. Se elimini il PDF, nella chat compare il pulsante **Crea il PDF** per rifarlo.

Serve Google Chrome installato sul Mac; vanno bene anche Edge, Brave o Chromium. Il codice è in `life-suite/pdf.py`, `static/js/dispensa.js` e `static/css/dispensa.css`, che dà lo stile alla pagina stampata.

### Dettatura con il microfono

Nella chat dell'assistente e del tutor c'è un pulsante microfono accanto all'invio. Lo premi, parli, e il testo compare nel campo mentre parli. Lo premi di nuovo per fermarti, poi rileggi e invii.

- La trascrizione la fa il browser. Con Chrome l'audio viene elaborato dai server di Google, con Safari dal riconoscimento vocale di Apple. Al server della Life Suite arriva solo il testo, e solo quando premi invio.
- Funziona aprendo la Life Suite dal Mac (`http://localhost:8790`). Dal telefono il browser non permette il microfono su un indirizzo di rete senza HTTPS: lì usa il microfono della tastiera, che scrive nello stesso campo.
- In alternativa puoi usare la dettatura del Mac, che funziona in qualsiasi campo di testo.

---

## 7. Sicurezza

- **PIN**: non è salvato in chiaro. Nel database c'è solo una sua impronta cifrata (PBKDF2-SHA256 con sale), da cui non si può risalire al PIN.
- **Blocco automatico**: dopo il tempo di inattività scelto nelle impostazioni la pagina si blocca e chiede di nuovo il PIN.
- **Tentativi sbagliati**: dopo 5 PIN errati il server blocca i tentativi per un minuto.
- **API key**: resta nel database sul Mac e non viene mai rimandata al browser.
- **Rete**: senza PIN la Life Suite risponde solo dal Mac stesso.

---

## 8. Comandi utili (Terminale)

Controllare se il server è acceso:

```
launchctl print gui/$(id -u)/local.life-suite | grep state
```

Riavviarlo, per esempio dopo un aggiornamento del codice:

```
launchctl kickstart -k gui/$(id -u)/local.life-suite
```

Leggere le ultime righe del diario del server:

```
tail -n 30 /percorso/della/cartella/life-suite/data/server.log
```

Ripristinare a mano un backup, se la pagina non si apre. Sostituisci il nome del file con quello del backup che vuoi:

```
cd /percorso/della/cartella/life-suite
launchctl bootout gui/$(id -u)/local.life-suite
mkdir -p data/prima-del-ripristino && mv data/life-suite.db* data/prima-del-ripristino/
cp data/backups/auto-20261117-141104.db data/life-suite.db
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.life-suite.plist
```

---

## 9. Problemi frequenti

**La pagina non si apre.** Controlla con il primo comando se il server è acceso. Se non lo è, fai doppio clic su `avvio-automatico-attiva.command`. Se ancora non va, leggi il diario del server con il terzo comando.

**Dal telefono non si apre.** Il telefono deve essere sulla stessa Wi-Fi, il Mac deve essere acceso e il PIN deve essere impostato. L'indirizzo del Mac può cambiare se il router gliene assegna uno nuovo: quello attuale è in Impostazioni → PIN e sicurezza.

**Ho spostato o rinominato la cartella e non parte più.** L'avvio automatico cerca il server nel percorso originale. Fai di nuovo doppio clic su `avvio-automatico-attiva.command` dalla nuova posizione.

**L'AI non risponde.** In Impostazioni → Intelligenza artificiale premi "Prova connessione". Con Claude Code serve aver fatto l'accesso almeno una volta con il comando `claude` nel Terminale. Se il limite del piano è esaurito, il pannello dell'assistente mostra la percentuale d'uso e l'orario di reset.

**Ho eliminato qualcosa per sbaglio.** Impostazioni → Dati e backup → Cestino → Ripristina. Se è passato dal cestino ed è stato svuotato, ripristina il backup automatico del giorno prima.

**Usi iCloud per la Scrivania?** Se è attiva l'opzione "Ottimizza spazio di archiviazione del Mac", macOS può spostare su iCloud i file usati di rado, come i vecchi backup, e riscaricarli quando servono. È improbabile che tocchi il database, che il server usa di continuo, ma per la massima tranquillità tieni comunque una copia della cartella `data` su un disco esterno.
