# Life Suite

La tua web app personale, dal design pulito a colori pieni (testi e controlli leggibili secondo lo standard WCAG AA), che gira interamente sul tuo Mac.

## Avvio

- **Una volta:** doppio clic su `avvia.command`. Si apre il browser su http://localhost:8790.
- **Sempre acceso:** doppio clic su `avvio-automatico-attiva.command`. Il server parte a ogni accesso al Mac e si riavvia da solo se si chiude. Per toglierlo usa `avvio-automatico-disattiva.command`.
- **Da telefono o tablet:** in Impostazioni → PIN e sicurezza imposta un PIN e accendi **Accesso dalla rete** (spento di base: vale dal riavvio successivo della Life Suite). Poi apri l'indirizzo mostrato lì, ad esempio `http://192.168.1.X:8790`, dalla stessa rete Wi-Fi. Senza PIN l'accesso dalla rete è bloccato.

## Le quattro pagine

| Pagina | Cosa contiene |
| --- | --- |
| Suite | Una schermata a **widget** come quella dell'iPhone: saluto, materie, meteo, programma di oggi, stato della giornata, attività, obiettivi, settimana, ripasso di oggi, utilizzo (quanto usi l'app, giorno per giorno) e due widget di borsa (Titoli e Grafico titolo). Ogni widget ha le sue misure e le sue opzioni (vedi «Suite a widget» qui sotto) |
| Agenda | Calendario grande in vista mese, settimana o giorno, eventi segnabili come fatti e collegabili a un esame, scheda dettaglio con i link della lezione, ricerca |
| Studio AI | Riquadro per ogni esame con CFU da dare, media e prossimo esame in giallo. Ogni esame ha la sua pagina con argomenti, schede, lezioni, materiali, link, mappe concettuali e tutor AI; per le materie con i circuiti, le molecole o la programmazione, anche il Laboratorio circuiti, il Laboratorio molecole e il Laboratorio codice |
| Materiali | Ogni esame ha i suoi file, in cartelle (anche trascinate dal Mac). Prima di caricare, i file già presenti nell'esame (identici, o con lo stesso nome e contenuto diverso) compaiono nell'anteprima con dove sono: **Salta** (di base per gli identici), **Sostituisci** (il vecchio va nel cestino, recuperabile) o **Tieni entrambi** («nome (2).pdf»), anche con **Applica a tutti**; il riepilogo dice quanti caricati, rinominati, sostituiti e saltati. Il contenuto si confronta con l'impronta sha256 che il server salva per ogni file |
| Memoria | Il «secondo cervello»: le schede di tutti gli esami, il ripasso di oggi con le statistiche e le impostazioni del ripasso |

**Modello per attività.** Ogni tipo di richiesta usa il modello e lo sforzo più adatti: Impostazioni → Intelligenza artificiale → «Modello per attività» ha una riga per attività (chat del tutor, dispensa PDF, quiz, flashcard, mappe concettuali, assistente, argomenti suggeriti e altre generazioni) con il menu del modello e quello dello sforzo, e «Ripristina predefiniti». Predefiniti: dispensa Sonnet/alto, tutor, quiz Sonnet/medio, mappe Sonnet/basso, flashcard, assistente e argomenti Haiku/basso. **Haiku** è veloce e leggero, **Sonnet** equilibrato, **Opus** per i compiti più difficili (consuma di più del piano). Il menu del modello nel tutor e nell'assistente vale solo per la chat aperta («solo per questa chat») e torna al predefinito con una nuova chat; accanto a «Dispensa PDF» e nella finestra del quiz un menu sceglie il modello per quella sola richiesta. Sotto ogni risposta, in piccolo, c'è il modello usato. Con Ollama resta il modello scelto per Ollama e lo sforzo non conta.

In alto ci sono sempre l'orologio con la data, il pulsante **Nuovo evento**, l'**Assistente AI** e le **Impostazioni**.

Scorciatoie da tastiera: `N` nuovo evento, `A` assistente, `1` `2` `3` `4` per cambiare pagina, frecce e `T` nell'agenda.

## Suite a widget

- **Misure**, come sull'iPhone: Piccolo (un quadrato), Medio (largo), Grande (largo e alto) e, solo sul Mac, Molto grande (la sezione intera, com'era prima). Ogni misura mostra il contenuto adatto: per esempio Attività piccolo è il numero e la prossima, grande è l'elenco con l'aggiunta rapida.
- **Griglia**: celle quadrate, 6 colonne sul Mac (4 in una finestra stretta), 2 sul telefono. I widget stanno in ordine, riga per riga: quello che vedi è l'ordine salvato.
- **Layout salvato nel database**, uno per il Mac e uno per il telefono: resta uguale su ogni dispositivo dello stesso tipo. Un widget che una versione futura non conosce viene saltato, non rompe la pagina.
- **Sul telefono**: tieni premuto mezzo secondo su un widget o su un punto vuoto. I widget tremano; trascinali per spostarli, «−» li toglie, un tocco apre le opzioni, «+» apre la galleria dal basso (anteprime vere, scorri di lato per cambiare misura, «Aggiungi widget»), «Fine» chiude. Uno scorrimento normale della pagina non apre la modifica.
- **Sul computer**: il pulsante **Modifica widget** in fondo alla Suite fa lo stesso (trascinamento con il mouse); oppure **Impostazioni → Widget**: schema della Suite in piccolo, widget attivi da riordinare trascinando con misura, opzioni e «togli», galleria con le anteprime vere, «Ripristina predefinito». C'è anche l'interruttore per sistemare il layout del telefono dal Mac.
- **Utilizzo** (solo Medio): una casella per giorno, come la mappa dell'utilizzo di Claude; più minuti hai usato l'app quel giorno, più la casella prende l'accento del tema (4 livelli rispetto al giorno più usato, ma almeno un'ora). In alto i minuti di oggi, sotto il totale degli ultimi 30 giorni; un tocco su una casella dice giorno e tempo. Si conta un minuto quando la pagina è in vista, l'app è sbloccata e l'hai usata (mouse, tastiera, tocco, scorrimento) negli ultimi 5 minuti (o meno, se il blocco automatico è più breve). Ogni minuto dell'orologio vale una volta sola, anche con più schede o il telefono insieme al Mac. Il conteggio parte dal giorno in cui è arrivato il widget.
- **Obiettivi** piccolo e medio: il «+» nell'intestazione aggiunge un obiettivo anche quando ce ne sono già.
- **Opzioni**: Meteo con un'altra città (puoi metterne più di uno), Attività solo di oggi o tutte, Programma con o senza completati e domani, i titoli della borsa.
- **Borsa**: «Titoli» (1, 4 o fino a 8 titoli: prezzo, variazione del giorno in verde o rosso, la linea della giornata; un tocco apre il grafico) e «Grafico titolo» (1G, 5G, 1M, 6M, 1A, 5A, valore sotto il dito o il mouse). Azioni, ETF, indici, cambi e cripto, cercati per nome o simbolo (Apple, ENI.MI, FTSE MIB, EURUSD=X, BTC-EUR). I dati arrivano da **Yahoo Finance** (gratis, senza chiave, non ufficiale: per uso personale; Borsa Italiana con circa 15 minuti di ritardo) e, se metti la chiave gratuita di **Twelve Data** nelle opzioni del widget, da lì quando Yahoo non risponde (solo titoli USA, cambi e cripto). Le richieste le fa solo il server, con cache (prezzi 2 minuti a mercato aperto, storico più a lungo) e solo per i widget che si vedono. Si vede sempre l'ora dell'ultimo aggiornamento, «dati ritardati» e «mercato chiuso»; senza internet restano gli ultimi dati salvati con l'avviso.

## Intelligenza artificiale

Scegli il fornitore in Impostazioni → Intelligenza artificiale.

| Fornitore | Costo | Note |
| --- | --- | --- |
| Claude Code · piano Pro | Incluso nell'abbonamento | Predefinito. Usa Claude Code installato sul Mac. Mostra la percentuale d'uso del piano nel pannello dell'assistente |
| API Anthropic | A consumo | Serve una API key. Legge anche PDF e immagini direttamente. Modello predefinito Claude Opus 5.5 |
| Ollama | Gratis, offline | Serve Ollama installato con un modello scaricato. Meno capace, legge solo file di testo |

L'assistente e il tutor possono proporre eventi, attività, obiettivi e argomenti: compaiono come schede con il pulsante **Aggiungi**, e niente viene creato senza il tuo clic.

**Cronologia delle chat.** L'assistente e il tutor di ogni esame tengono tutte le conversazioni. In cima alla chat vedi il titolo di quella aperta (toccalo per rinominarlo), **Cronologia** e **+** (Nuova chat, che non manda niente nel cestino). Nella cronologia, solo di quell'esame: le fissate in cima, poi dalla più recente, con data e numero di messaggi; la ricerca nel testo; rinomina, fissa ed elimina (va nel cestino e torna intera). Il tutor usa come contesto solo i messaggi della conversazione aperta. Il titolo è la prima domanda, accorciata. Dispense e grafici «Creati dal tutor» riaprono con un clic la conversazione da cui sono nati. Sul telefono l'elenco si apre dal basso.

**Allegati nella chat.** Nel tutor e nell'assistente puoi allegare immagini (PNG, JPEG, WebP, GIF, HEIC) e PDF al messaggio: incolla con Cmd+V (anche uno screenshot; il testo incollato resta testo), trascinali sulla chat o usa la graffetta accanto al microfono; sul telefono la graffetta offre «Scatta foto», «Scegli dalla libreria» e «Scegli un PDF». Al massimo 5 per messaggio, con le anteprime e la X sopra il campo. Le immagini vengono ridotte nel browser (lato lungo 2000 px, JPEG, senza metadati come la posizione GPS); i PDF restano come sono, fino a 30 MB. L'AI li riceve **solo con quel messaggio**: dopo sa che c'erano, ma non li rilegge se non li allighi di nuovo. Nel messaggio inviato le miniature si aprono nel visualizzatore e «Salva» le mette nei materiali di un esame, nella cartella che scegli. Con Ollama si possono allegare solo immagini e solo con un modello che le legge (es. llava): altrimenti l'app avvisa prima dell'invio. Gli allegati stanno in `data/allegati`, vanno nel cestino con la loro conversazione e sono inclusi nell'esportazione e nel backup .zip.

## Memoria: schede e ripasso dilazionato

Lo scopo è ricordare quello che studi, non collezionare note. Ogni **scheda** appartiene a un esame (ed eventualmente a un argomento) ed è di due tipi:

- **Concetto**: nel ripasso vedi il titolo e provi a ricordare l'essenza (una frase) e il contenuto;
- **Domanda e risposta**: vedi il fronte e provi a rispondere prima di girarla.

Il contenuto è in markdown con le formule in KaTeX; si possono aggiungere un'immagine, i tag e la fonte.

- **Dove**: la scheda «Schede» in ogni esame (ricerca, filtri per argomento, tag e stato, statistiche), la pagina **Memoria** nella barra laterale (tutti gli esami) e il riquadro **Ripasso di oggi** nella Suite.
- **Ripasso**: a tutto schermo. Prima vedi solo la domanda; poi «Mostra la risposta» (spazio) e scegli **Di nuovo**, **Difficile**, **Bene** o **Facile** (tasti 1-4, spazio = Bene). Su ogni pulsante c'è fra quanto la scheda tornerà. Con `Z` annulli l'ultimo voto, con `E` correggi la scheda, con Esc esci. Sul telefono tocchi la scheda per girarla e la scorri a sinistra (Di nuovo) o a destra (Bene).
- **Algoritmo**: FSRS (lo stesso di Anki) con i pesi di base. La scheda torna quando la probabilità di ricordarla scende al 90%. Le schede nuove entrano 20 al giorno per esame. Tutte e tre le cose si cambiano dalla rotella della pagina Memoria. Il giorno di studio cambia alle 4 di notte.
- **Dal resto dell'app**: «Salva come scheda» sotto ogni risposta del tutor e sul testo che selezioni (il tutor propone i campi, tu controlli e salvi); «Salva questa» e «Salva tutte come schede» nelle flashcard; «Salva le domande sbagliate come schede» alla fine di un quiz. Le schede già presenti nell'esame non vengono duplicate.
- **Collegamenti**: scrivi `[[Titolo]]` nel fronte, nel retro, nell'essenza o nel contenuto (scrivendo `[[` compare l'elenco delle schede, prima quelle dell'esame), oppure usa **Collega** per sceglierne una a mano, anche di un altro esame. Ogni scheda mostra «Collega a», «Collegata da» e un piccolo **grafo**: lei al centro, le collegate intorno, «Espandi di un livello» per vedere anche le loro; un clic su un nodo apre quella scheda e «Indietro» riporta alla precedente. Un `[[Titolo]]` di una scheda che non esiste ancora resta «da creare» (clic per crearla) e si collega da solo quando nasce; rinominando una scheda, le schede che la citano si aggiornano. **Suggerisci** chiede al tutor quali schede dell'esame collegare, con il motivo: colleghi solo quelle che scegli. Da una mappa concettuale, **Crea schede** trasforma i concetti in schede già collegate tra loro.
- **Palazzi della memoria**: nella pagina Memoria, **Palazzo** crea un palazzo (di un esame o generale) fatto di stanze in ordine. Ogni stanza è una delle stanze illustrate incluse (camera, cucina, soggiorno, aula, bagno) o una tua foto. Tocchi la stanza per mettere le postazioni numerate, le trascini per spostarle, e a ognuna colleghi una scheda e un'immagine vivida (testo, una tua foto o un disegno; «Chiedi al tutor» ne propone una strana che tocca la postazione). **Passeggiata** ti porta di postazione in postazione con lo zoom e la scheda accanto; **Richiamo** mostra solo la postazione, poi giri e ti valuti con i quattro voti, che aggiornano il ripasso della scheda. I palazzi con postazioni da ripassare compaiono nel Ripasso di oggi.
- **Guida**: tutto questo, un metodo di studio e le prove da fare a mano sono nella guida in PDF `static/docs/guida-memoria.pdf`, che si apre da Impostazioni → Guide o dal pulsante con il libro nella pagina Memoria. Se cambi la sorgente HTML accanto, rigenera il PDF con `python3 strumenti/crea-guida-memoria.py` (usa una cartella dati temporanea e non tocca `data/`).

## Laboratorio circuiti

Si attiva esame per esame (Modifica esame → Funzioni dell'esame). Da lì in poi lo accendi e lo spegni con l'interruttore nel pannello del Tutor AI, senza tornare nelle impostazioni dell'esame. Il tutor di quell'esame disegna i circuiti con i simboli europei e calcola tensioni e correnti in regime continuo. Le correnti scorrono nei fili, interruttori e ingressi logici si toccano, e la stessa scheda si vede anche in 3D. Con le maniglie dividi lo spazio tra schema 2D, scheda 3D e chat come preferisci, e il browser se lo ricorda. Tutto funziona offline e i calcoli li fa la pagina: l'AI scrive solo l'elenco dei componenti. I dettagli sono nella guida `Come-funziona-la-Life-Suite.md`.

## Laboratorio molecole

Il gemello del Laboratorio circuiti, per Chimica e le materie con le molecole: si attiva allo stesso modo e si accende e spegne dal pannello del Tutor AI. Il tutor scrive solo atomi e legami; la pagina controlla la struttura (valenze, cariche formali, ottetto) e la disegna come formula di Lewis, formula a scheletro e formule limite di risonanza, con il modello 3D da ruotare e la scheda con massa molare, forma VSEPR, angoli, polarità e reticolo dei composti ionici. Toccando un atomo si apre la scheda del suo elemento. Ci sono una libreria di 48 composti verificati, da cercare per nome o formula, e «Le mie molecole», con quelle salvate. Con la spunta «Tavola periodica» al centro c'è invece la tavola interattiva, colorata per famiglia, blocco, elettronegatività, raggio o massa, con la ricerca e la scheda di ogni elemento. Se un esame ha tutti e due i laboratori, al centro se ne vede uno alla volta, con il selettore «Circuiti | Molecole». Funziona offline; i dettagli sono nella guida.

## Laboratorio codice

Un editor con la console al centro del Tutor AI, per Programmazione, Calcolo numerico e simili. Si attiva allo stesso modo e si accende e spegne dal pannello del Tutor AI.

- **Python** gira nel browser: Python 3.14 con numpy e matplotlib, anche dal telefono e offline.
- **C e C++** girano sul Mac, compilati con clang. Si avviano solo da questo computer, dopo la spunta «Ho letto le avvertenze».
- Quando il programma chiede un valore, rispondi nella console come nel Terminale. Gli errori sono cliccabili, e «Spiega l'errore» li manda al tutor.
- I programmi si salvano nella cartella «Programmi» dei materiali e si riaprono da «I miei programmi». Salvare di nuovo manda la versione precedente nel cestino.
- C e C++ girano in una cartella temporanea, cancellata alla fine, dentro l'isolamento di macOS: niente rete, nessuna lettura dei documenti e nessun altro programma (`system()`, `open`, shell). Alla fine, e con Ferma, si chiudono anche i processi che si sono staccati. Hanno dei limiti: 10 s di calcolo (l'attesa dell'input non conta), memoria, output e un programma alla volta.

Tutto è spiegato nella guida in PDF del laboratorio, `static/docs/guida-laboratorio-codice.pdf`, che si apre dal pannello del tutor. Se cambi la sorgente HTML che sta accanto, rigenera il PDF con `python3 strumenti/crea-guida-codice.py`. Lo script usa una cartella dati temporanea e non tocca `data/`. I dettagli sono nella guida generale.

## Laboratorio fisica

Per Fisica 1 e Fisica 2. Si attiva allo stesso modo e si accende e spegne dal pannello del Tutor AI; le spunte scelgono le viste (scena 2D, scena 3D, diagramma delle forze, grafici) e le parti del corso (meccanica, elettromagnetismo: il tutor conosce solo le scene di quelle accese).

- **L'AI descrive, l'app calcola.** Il tutor sceglie una scena della libreria e ne imposta i parametri nel blocco ```fisica; forze, accelerazioni, traiettorie, energie, tempi, campi e potenziali li calcola la pagina, con la soluzione esatta quando esiste o con un'integrazione controllata (RK4, Störmer-Verlet). Se il tutor scrive i suoi risultati, l'app li confronta con i propri e segnala le differenze.
- **Al centro** la scena animata in 2D o in 3D, con Play, Pausa, Passo, velocità da 0,25× a 4× e la barra del tempo con gli eventi segnati. Sotto, il diagramma delle forze (assi orizzontali o lungo il piano, componenti tratteggiate, valori) e i grafici nel tempo con le energie.
- **A destra**, con «Scena | Tutor», i cursori dei parametri con il campo numerico e l'unità (cariche in nC o μC, capacità in pF…), gli interruttori (forze, componenti, velocità, accelerazione; nei campi linee di campo, equipotenziali, frecce del campo), i valori in tempo reale, i risultati, le equazioni e le ipotesi della scena.
- **Scene di Fisica 1:** piano inclinato (blocco con attrito, blocco tirato da una fune, corpi che rotolano, due blocchi collegati), proiettile (nel vuoto e con l'aria), molla (orizzontale con attrito, verticale), pendolo (semplice e fisico, anche a grandi angoli), oscillatore smorzato e forzato (con la curva di risonanza), macchina di Atwood e carrucole, blocchi a contatto e sovrapposti, moto circolare, giro della morte, curva sopraelevata, urti in 1D e tra dischi, rotazione attorno a un asse fisso, conservazione del momento angolare, orbite e velocità di fuga.
- **Scene di Fisica 2 (elettrostatica):** cariche puntiformi (fino a 6, con la sonda P: campo e potenziale nel punto, forze tra le cariche, energia del sistema), dipolo (il campo esatto confrontato con quello del dipolo puntiforme; il dipolo che oscilla in un campo uniforme), legge di Gauss (sfere, cilindri e piani carichi con la superficie gaussiana, E(r) e flusso), condensatori (piano, sferico, cilindrico, con il dielettrico in serie o in parallelo; l'inserimento di una lastra con la batteria collegata o a condensatore isolato). Le scene dei campi sono statiche: niente barra del tempo, ma le cariche, la sonda e la superficie gaussiana si trascinano nella scena 2D (o si spostano con le frecce della tastiera) e tutto si ricalcola subito. Linee di campo e curve equipotenziali (con i valori in volt) in 2D; in 3D le linee nello spazio e le superfici equipotenziali trasparenti.
- **Scene di Fisica 2 (magnetismo e cariche in moto):** fili paralleli (fino a 4, trascinabili, con la sonda P: B nel punto, forze tra i fili, linee di B chiuse), forza tra due fili visti di lato, spira circolare e solenoide (B esatto anche fuori dall'asse, confrontato con il dipolo e con μ0nI; induttanza ed energia), effetto Hall; una carica tra due armature (parabola, deflessione, schermo), in un campo magnetico (cerchio o elica, in 3D), nel selettore di velocità, nel ciclotrone e nello spettrometro di massa (fino a 4 isotopi, masse in u). Le particelle si scelgono per nome (protone, elettrone, positrone, deutone, alfa: masse CODATA 2022) oppure con q e m. Il campo B e la forza magnetica sono viola; ⊙ e ⊗ dicono se una corrente o un campo escono dal foglio o ci entrano.
- **Scene di Fisica 2 (induzione):** la barra che scorre sui binari (lanciata, che rallenta in modo esponenziale, o trainata da una forza fino alla velocità limite), la spira che entra ed esce da una zona di campo (a velocità costante o libera, frenata dalla corrente indotta), l'alternatore e la dinamo. Si vedono il flusso, la f.e.m. = −dΦ/dt, la corrente indotta con le sue frecce arancioni nel verso della legge di Lenz (spunta «Corrente indotta»), la forza che frena, l'energia dissipata; le resistenze si scrivono in Ω. Quando la barra va lontano, la vista la segue.
- **Libreria ed esempi**: ogni scena si apre anche senza il tutor, con i valori di base. Sul telefono, o con la finestra stretta, «Apri nel laboratorio» apre tutto a schermo intero.
- **Chiedi al tutor** (in fondo ai cursori): il prossimo messaggio porta con sé la scena com'è adesso, cioè il blocco ```fisica con i tuoi valori e i numeri calcolati dall'app (risultati, eventi, valori all'istante mostrato). Sopra la casella compare «Allegata la scena» (con la ✕ per toglierla); nella tua bolla la scena resta in un riquadro chiuso. Vale per un solo messaggio; nei messaggi vecchi mandati di nuovo all'AI diventa una riga.
- **Scarica e Salva** aprono un piccolo menu: la scena come file `.fisica.json` (da riaprire), l'immagine PNG della scena (2D o 3D) o quella del diagramma delle forze. I file `.fisica.json` salvati compaiono tra i «Creati dal tutor» e in «Le mie scene» nel riquadro del laboratorio; «Apri nel laboratorio» li riapre con i loro valori, fermi all'istante in cui li hai salvati. Se li spunti tra i materiali, il tutor riceve il blocco e i numeri calcolati (non il file grezzo).

Le scene stanno nel catalogo `static/js/fisica/catalogo.json`: lo usano i cursori, il controllo del blocco e il prompt del tutor. Funziona offline. Le costanti sono quelle CODATA 2022 (g = 9,81 m/s², modificabile). I dettagli sono nella guida.

## Dati

- Database: `data/life-suite.db` (SQLite).
- File caricati: `data/uploads/<esame>/`, separati per esame.
- Immagini delle schede della Memoria: `data/memoria/<esame>/`; foto delle stanze e immagini vivide dei palazzi: `data/memoria/palazzi/<palazzo>/`.
- Layout dei widget della Suite: nelle impostazioni (`widgets`, uno per il Mac e uno per il telefono). Minuti di utilizzo al giorno: tabella `uso_giorni` (entra nell'esportazione). Ultimi dati di borsa: tabella `borsa_cache` (solo una cache, non entra nell'esportazione). La chiave di Twelve Data sta nelle impostazioni e non arriva mai alla pagina né nell'esportazione.
- Galleria degli sfondi: `data/backgrounds/` (Impostazioni → Aspetto → Immagine di sfondo). Ogni immagine caricata resta; eliminarla la manda nel cestino.
- Cestino: ogni eliminazione è recuperabile da Impostazioni → Dati e backup. I file eliminati restano in `data/trash-files/`.
- Backup automatici: uno al giorno in `data/backups/`, ultimi 30 giorni, più quelli manuali e di sicurezza; nessun backup contiene le sessioni. Scaricato dalle Impostazioni, un backup è un `.zip` con il database (senza chiavi né PIN) e le immagini della Memoria.
- Esportazione e importazione: Impostazioni → Dati e backup. L'esportazione è un `.zip` (il JSON di sempre più le immagini di `data/memoria`); l'importazione accetta il `.zip` e i vecchi `.json`.

La spiegazione completa è nel file `docs/Come-funziona-la-Life-Suite.md`.

## Struttura

```
server.py      server HTTP, PIN, meteo, file, API
db.py          database SQLite
memoria.py     schede della Memoria e ripasso dilazionato (FSRS), collegamenti e grafo
palazzi.py     palazzi della memoria: stanze, postazioni, foto, passeggiata e richiamo
borsa.py       widget di borsa: prezzi, storico e ricerca da Yahoo Finance (Twelve Data come riserva), cache e limiti
ai.py          Claude Code, API Anthropic, Ollama, prompt di assistente e tutor
pdf.py         dispense in PDF (le stampa Chrome senza interfaccia)
coderun.py     Laboratorio codice: compilatori, esecuzione di C e C++ con limiti e isolamento, input di Python
static/        interfaccia (HTML, CSS, JavaScript; KaTeX, Plotly, Three.js, CodeMirror e Pyodide copiati in static/vendor)
static/js/fisica/  Laboratorio fisica: catalogo delle scene, unità, controllo del blocco, motore numerico, scene, disegni 2D e 3D
static/docs/   guide in PDF del Laboratorio codice e della Memoria (con le sorgenti HTML)
static/img/    stanze illustrate dei palazzi della memoria (SVG)
strumenti/     crea-guida-codice.py e crea-guida-memoria.py, che rigenerano le guide in PDF
```
