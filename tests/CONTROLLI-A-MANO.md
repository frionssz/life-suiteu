# Controlli a mano

Le prove automatiche (`strumenti/prova-tutto.command`) non possono fare queste cose: usano un'AI finta, un Chrome
senza schermo e nessun telefono vero. Qui c'è quello che resta da guardare con occhi e dita.

**Dove provare.** Mai sulla Life Suite vera (porta 8790). Apri una copia con dati finti da Terminale:

```
cd ~/Desktop/"claude workspace"/life-suite
PORT=8799 LS_DATA_DIR=/tmp/ls-prova .venv/bin/python server.py
```

Poi apri http://localhost:8799 sul Mac. Per il telefono la copia deve ascoltare anche sulla rete: avviala con
`HOST=0.0.0.0` davanti al comando, metti un PIN nella copia e apri `http://<ip del Mac>:8799` dal telefono.
Alla fine chiudi con Ctrl+C e cancella `/tmp/ls-prova`.

Spunta ogni riga quando l'hai provata. Le righe con «(bug Xn)» rimandano al problema in `RAPPORTO.md`; quelle della
sezione 8 (secondo controllo) a `RAPPORTO-2.md`.

## 0. Dopo le correzioni del 2 dicembre (da fare per primi, sulla Life Suite vera dove non serve la copia)
- [ ] **Safari sull'iPhone** (C1, S6): Impostazioni → PIN e sicurezza → accendi «Accesso dalla rete», riavvia la Life
      Suite (doppio clic su `avvio-automatico-attiva.command`), poi dal telefono: sblocco con il PIN, una nuova attività,
      una foto o un PDF caricato nei materiali, il Laboratorio codice con Python. Se non ti serve, rispegnilo.
- [ ] Sul Mac, ricarica la pagina e usa l'app come sempre per qualche minuto: nessun messaggio «Richiesta non permessa».
- [ ] Tutor (A4, A7): una conversazione lunga con una dispensa continua a rispondere; premendo Ferma, `ps aux | grep claude`
      non mostra processi rimasti.
- [ ] Moduli (U3): nuovo evento sul telefono, scrivi le note, tocca fuori per chiudere la tastiera: il modulo resta aperto.
- [ ] Laboratorio codice (L4): un programma C normale con `scanf` funziona; uno con `system("open -a Calculator")` non apre
      la Calcolatrice. Nella modalità studio un errore di memoria indica ancora la riga.
- [ ] Cestino (D4): elimina un file di prova, svuota il cestino: il file compare in `data/trash-files/.eliminati/<oggi>/`
      (solo guardare il nome, non serve aprirlo).

## 1. Tutor con l'AI vera (consuma il piano: poche richieste mirate)
- [ ] In un esame di prova, chiedi una spiegazione con formule: le formule sono impaginate, niente `$` rimasti.
- [ ] Chiedi un grafico 2D, uno 3D e un disegno (svg): si vedono, si scaricano, «Salva nei materiali» funziona.
- [ ] Chiedi una dispensa in PDF: compare la scheda, il PDF si apre ed è completo (titoli, formule, grafici).
- [ ] Mentre arriva una risposta lunga, premi Ferma (o chiudi la scheda): poi da Terminale `ps aux | grep claude`
      non deve mostrare processi rimasti (bug A3).
- [ ] Genera un quiz «con frammenti di codice C» in un esame di programmazione: si apre? (bug A6)
- [ ] Genera flashcard e salvale come schede; ripassale nella pagina Memoria.
- [ ] Collegamenti (fase 2, con l'AI vera): in una scheda premi «Suggerisci» e controlla che le proposte del tutor
      abbiano senso; scrivi `[[` nel contenuto e scegli una scheda con le frecce e Invio; nel grafo di una scheda con
      molti collegamenti le etichette restano leggibili (anche sul telefono) e un clic su un nodo apre la scheda giusta.
- [ ] Da una mappa concettuale generata dall'AI, «Crea schede»: le schede nascono collegate come i rami della mappa.
- [ ] Palazzi della memoria (fase 3): l'elenco completo, con tutte le prove su schede, collegamenti e palazzi, è nella
      sezione 9 della guida in PDF della Memoria (Impostazioni → Guide). In breve: una tua foto come stanza (dal telefono),
      postazioni messe con un tocco e trascinate, «Chiedi al tutor» con l'AI vera, Passeggiata e Richiamo sul telefono,
      il palazzo che si riapre dopo il blocco con il PIN.
- [ ] Chiedi «aggiungi un evento domani alle 10»: il pulsante Aggiungi crea l'evento giusto, una volta sola.
- [ ] Esame con Laboratorio circuiti, molecole e codice accesi: chiedi un circuito, una molecola, un programma C con
      input. Si aprono nel laboratorio, i calcoli sono plausibili, «Apri nel laboratorio» funziona.
- [ ] Il pannello dell'assistente mostra l'uso del piano; dopo il reset delle 5 ore la percentuale torna giusta.

## 2. Telefono (iPhone, Safari, sulla rete di casa)
- [ ] Senza PIN nella copia: la pagina dice di impostare il PIN dal Mac.
- [ ] Con il PIN: sblocco, 5 errori → attesa di un minuto; «Blocca» funziona.
- [ ] Tocca un campo di testo: la pagina **non** deve ingrandirsi (bug U8).
- [ ] Nuovo evento: scrivi le note, poi tocca fuori dal riquadro per chiudere la tastiera. Il modulo resta aperto? (bug U3)
- [ ] Con la tastiera aperta il pulsante Salva dei moduli resta visibile (bug U9).
- [ ] Ogni pagina e ogni scheda di un esame a 320 px (iPhone SE o Safari in modalità reattiva): niente che esce a destra.
- [ ] Carica una foto e un PDF nei materiali; aprili nel visualizzatore.
- [ ] Chat del tutor: scrivere su più righe (Invio manda il messaggio, non c'è Maiusc), scorrere sopra una vista 3D.
- [ ] Timer di studio: avvialo, blocca lo schermo, riapri; avvialo e ricarica la pagina: alla fine suona? (bug U12)
- [ ] Blocco automatico a 5 minuti: blocca lo schermo, aspetta 6 minuti, riapri. Si vedono i dati prima del PIN?
- [ ] Laboratorio codice dal telefono: Python parte, Avvia per C/C++ è disattivato con la spiegazione.

## 3. PDF e materiali
- [ ] Dispensa con molti grafici 3D: il PDF si crea (o arriva un messaggio chiaro) (bug A11).
- [ ] Tre dispense chieste insieme: nessun PDF contiene un messaggio d'errore al posto del testo (bug S11).
- [ ] Trascina una cartella con sottocartelle nei Materiali: viene ricreata uguale, i doppioni sono saltati.
- [ ] Interrompi a metà il caricamento di un file grande (chiudi la scheda): il file non deve comparire rovinato (bug D9).
- [ ] Guida del Laboratorio codice: si apre nel pannello alla pagina giusta.

## 4. Dati e backup
- [ ] Impostazioni → Dati e backup: crea un backup, scaricalo, ripristinalo. Il PIN resta lo stesso.
- [ ] Esporta, modifica qualcosa, importa con «Unisci»: cosa succede alle modifiche fatte dopo l'esportazione? (bug D7)
- [ ] Elimina un PDF, svuota il cestino, ripristina il backup di prima: il PDF si apre? (bug D5)
- [ ] Elimina un esame e ripristinalo dal cestino: tornano argomenti, materiali, cartelle, schede, conversazione.
- [ ] Doppio clic veloce su «Elimina» e su «Ripristina» del cestino: nessun doppione e nessun file perso (bug D10).

## 5. Sicurezza (solo sulla copia di prova)
- [ ] Nella Life Suite vera guarda in Impostazioni → PIN e sicurezza se il PIN è impostato. **Se non lo è, i bug
      C1–C3 sono già raggiungibili da qualsiasi sito aperto sul Mac**: imposta un PIN finché non sono corretti.
- [ ] Impostazioni di Sistema → Rete → Firewall: Python accetta connessioni in entrata? Da un'altra rete (hotspot del
      telefono) `http://<ip del Mac>:8790` risponde? (bug S6)
- [ ] Laboratorio codice, programma C con `system("open -a Calculator")`: si apre la Calcolatrice? Se sì, la sandbox
      lascia aprire app (bug L4). Non provare comandi che cancellano o modificano file.
- [ ] Laboratorio codice, programma Python che legge `/api/export` con `import js` (bug L1): dopo la correzione deve fallire.

## 6. Prestazioni e memoria
- [ ] Una chat con una ventina di grafici 3D e formule: scorre fluida? Nel Task Manager di Chrome la memoria resta stabile?
- [ ] Laboratorio circuiti: cambia circuito 50 volte con le frecce; la memoria non deve crescere sempre (bug L8).
- [ ] Rete logica di 40 porte senza posizioni: quanto ci mette a disegnarsi?
- [ ] `ls -l data/server.log` (solo la dimensione, senza aprirlo): se è di molti MB, il registro non viene mai accorciato.

## 7. Suite a widget e borsa (dicembre 2026)
- [ ] iPhone: tieni premuto su un widget → tremano tutti; trascinane uno in cima con lo stesso dito senza staccarlo.
- [ ] iPhone: scorri la Suite velocemente, anche fermandoti con il dito su un widget: la modifica non deve partire da sola.
- [ ] iPhone: tenendo premuto non deve comparire il menu di Safari (copia, condividi) né la lente.
- [ ] iPhone: in modifica, scorrere la pagina con un movimento veloce funziona ancora; trascinare un widget fino al bordo basso fa scorrere la pagina.
- [ ] iPhone: «+» → galleria dal basso; scorri di lato tra Piccolo, Medio e Grande (i puntini seguono) e aggiungi.
- [ ] iPhone: un tocco su un widget in modifica apre le opzioni come foglio dal basso, che resta aperto.
- [ ] Mac: Impostazioni → Widget, cambia misura e ordine: la Suite dietro cambia subito. Poi apri la Suite dal telefono: il layout del telefono è il suo, non quello del Mac.
- [ ] Mac: «Modifica widget» in fondo alla Suite, trascina con il mouse, Esc o «Fine» per uscire.
- [ ] Tema chiaro e scuro, stile Opaco e Vetro: i widget restano leggibili (anche le pastiglie verdi e rosse della borsa).
- [ ] Borsa: aggiungi «Titoli» e cerca «Apple», «ENI.MI», «FTSE MIB», «EUR/USD», «Bitcoin»; i prezzi corrispondono a quelli di un sito di borsa (con il ritardo indicato).
- [ ] Borsa: «Grafico titolo», passa il mouse o il dito sul grafico: compare il valore con la data; prova tutti i periodi.
- [ ] Borsa senza internet (Wi-Fi spento): restano gli ultimi dati con «Senza connessione · dati delle …».
- [ ] Borsa: con mercato chiuso (sera, fine settimana) compare «mercato chiuso» e i prezzi non si aggiornano ogni 2 minuti.
- [ ] Obiettivi piccolo e medio, con almeno un obiettivo: il «+» accanto al numero apre «Nuovo obiettivo», anche toccandolo con il dito sull'iPhone (in modalità modifica invece apre le opzioni del widget).
- [ ] Utilizzo: aggiungi il widget (galleria → Utilizzo → Medio), usa l'app qualche minuto: «Oggi» sale di un minuto alla volta; lascia la pagina ferma 6 minuti o passa a un'altra app: non sale più.
- [ ] Utilizzo: con il Mac e il telefono aperti insieme, «Oggi» non sale più in fretta che con uno solo.
- [ ] Utilizzo: cambia tema (Terracotta, Aurora, Oceano, Salvia, Sabbia, Notte) e chiaro/scuro: le caselle prendono l'accento del tema e la più accesa si distingue bene dalle vuote.
- [ ] Facoltativo: crea una chiave gratuita su twelvedata.com e mettila nelle opzioni di Titoli → Fonte dei dati; la pagina mostra solo «Twelve Data attivo».

## 8. Secondo controllo (3 dicembre 2026): fisica, widget e borsa, Memoria
Le righe con un numero (F1, W2, M1…) rimandano a `RAPPORTO-2.md`: prima della correzione mostrano il problema, dopo
devono andare bene. Sulla copia di prova, salvo dove è scritto «servizio vero» o «AI vera».

**Telefono (iPhone, Safari)**
- [ ] Suite in modifica: inizia a trascinare un widget e, senza staccare il dito, ruota il telefono in orizzontale; rilascia.
      Poi apri la Suite dal Mac: il layout del Mac è ancora tutto lì? (W1)
- [ ] Attività: scrivi una nuova attività e premi Invio sulla tastiera: il campo si svuota e l'attività compare subito (I3).
- [ ] Memoria a 320 px (iPhone SE o Safari reattivo): elenco delle schede con i filtri, editor di una scheda, statistiche,
      grafo: niente esce a destra; i filtri e i campi non fanno ingrandire la pagina (I9); i pulsanti piccoli (tag,
      collegamenti, periodi della borsa) si toccano senza sbagliare (I8).
- [ ] Palazzo dal telefono: una tua foto verticale come stanza (le postazioni restano dove le metti?), poi cambiala con una
      orizzontale (M12); riordina le stanze (I5); scrivi il nome di una postazione e tocca subito un'altra puntina (I16).
- [ ] Ripasso dal telefono: tocco per girare la scheda, scorrimento a sinistra (Di nuovo) e a destra (Bene), Annulla.
- [ ] Passeggiata e Richiamo con una stanza vuota e una postazione la cui scheda è stata eliminata: si va avanti senza errori.
- [ ] Laboratorio fisica a 320 px: cursori, campi numerici (I9), viste 2D e 3D, grafici, «Chiedi al tutor».
- [ ] Doppio tocco veloce su «Ripassa», su un palazzo e su «Richiamo»: si apre una schermata sola (I1).

**Mac, tastiera e finestre**
- [ ] Con il PIN e il blocco automatico: avvia un ripasso, premi «Blocca» e scrivi il PIN con la tastiera (M1). Poi un
      ripasso fatto solo con spazio e 1-4 per più dei minuti del blocco automatico: non deve bloccarsi a metà.
- [ ] Pagina Memoria: cambia il filtro «Esame» e i tag una decina di volte, poi Invio su una scheda: si apre una finestra
      sola e la pagina non rallenta (M2).
- [ ] Editor di una scheda: ⌘Invio premuto due volte di fila crea una scheda sola (I2).
- [ ] Dentro un palazzo: elimina una postazione (conferma), poi Esc, frecce, spazio: niente arriva alla pagina sotto;
      chiudendo il palazzo non restano veli scuri.
- [ ] Laboratorio fisica: imposta μd più grande di μs, poi «Chiedi al tutor» e «Salva nei materiali» (F9).

**Fisica: i risultati sbagliati da guardare (prima e dopo la correzione)**
- [ ] Orbita: v0 al minimo del cursore. Deve dire che cade sul pianeta, non «parabolica: alla velocità di fuga» (F1).
- [ ] Proiettile con aria quadratica, m = 2,7 g, c = 3,9·10⁻⁴ kg/m, h0 = 1000 m, da fermo: la palla arriva a terra
      dopo circa 122 s (F3).
- [ ] Orbita, lancio verticale a 11.000 m/s: la scena continua finché il corpo ricade davvero, circa 83 h (F4).
- [ ] Pendolo con asta, θ0 = 180°, ω0 = 0: resta fermo, «equilibrio instabile» (F6).
- [ ] Selettore di velocità, elettrone, E = 1 V/m, B = 0,5 T, v = 2 m/s: la scena si calcola subito, senza bloccare la
      pagina (F7, corretto il 3 dicembre).
- [ ] Vista 3D aperta, muovi un cursore avanti e indietro per un minuto: nel Gestione attività di Chrome la memoria della
      scheda e della GPU non cresce sempre (F10).
- [ ] Un blocco del tutor con «risultati» tondi sbagliati (es. «10 m/s» quando l'app calcola 14,9) deve dare il punto
      esclamativo, non la spunta (F2).

**Borsa con il servizio vero (internet acceso)**
- [ ] Titoli con ENI.MI, AAPL, ^GSPC, EURUSD=X, BTC-EUR: i prezzi coincidono con un sito di borsa, tenuto conto del
      ritardo indicato (15 minuti per Milano).
- [ ] A mercato chiuso (sera o fine settimana): compare «mercato chiuso» e l'ora mostrata è quella dell'ultimo prezzo,
      non quella del download (W9).
- [ ] Un simbolo che non esiste più (es. un titolo ritirato) insieme agli altri: gli altri si vedono lo stesso (W8).
- [ ] Wi-Fi spento con il widget aperto: in pochi secondi compare «Senza connessione · dati delle …», non «Carico…» per un
      minuto (W2).
- [ ] Facoltativo, con una chiave gratuita di Twelve Data: Yahoo non raggiungibile (es. con un blocco del DNS) e i titoli
      USA arrivano da Twelve Data; la chiave non compare in nessuna pagina né nel registro.
- [ ] Scarica un backup dalle Impostazioni: è un `.zip` con `life-suite.db` e la cartella `memoria`. Apri il database con
      `sqlite3 life-suite.db "select * from settings; select count(*) from sessions"`: niente chiave di Twelve Data né
      dell'API, niente PIN, 0 sessioni (X1).
- [ ] Impostazioni → Esporta tutto (.zip), poi su una copia di prova importalo con «Sostituisci»: tornano dati e immagini
      delle schede e dei palazzi; anche un vecchio `.json` si importa ancora (M4).

**AI vera (poche richieste)**
- [ ] Palazzo: «Chiedi al tutor» un'immagine vivida per una postazione; il disegno si vede e si scarica.
- [ ] Una scheda: «Suggerisci collegamenti»; le proposte hanno senso e un doppio clic non fa partire due richieste (I15).
- [ ] Esame con il Laboratorio fisica: chiedi un esercizio con i risultati numerici; la verifica dell'app (spunte e punti
      esclamativi) corrisponde ai conti fatti a mano (F2, F8).
- [ ] Flashcard dal tutor → «Salva come schede» → ripasso: le schede nuove rispettano il limite del giorno.

**Allegati nella chat (3 dicembre 2026)**
- [ ] iPhone: graffetta → «Scatta foto» apre la fotocamera; la foto compare nell'anteprima già ridotta; «Scegli dalla
      libreria» con una foto HEIC funziona (iOS la converte in JPEG).
- [ ] Mac, Safari: una foto .heic trascinata sulla chat si converte; in Chrome compare il messaggio che la spiega.
- [ ] AI vera, una richiesta: uno screenshot di un esercizio incollato con Cmd+V; il tutor lo legge e risponde su quello.
- [ ] Un PDF di qualche pagina allegato all'assistente: lo riassume; il messaggio dopo («e la pagina 2?») dice di
      riallegarlo invece di inventare.
