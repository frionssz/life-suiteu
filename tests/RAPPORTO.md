# Rapporto del controllo completo · 1 dicembre 2026

**Cosa è stato fatto.** Fase 0: la mappa delle funzioni (`MAPPA.md`). Fase 1: 295 prove automatiche permanenti in
`tests/`, lanciate da `strumenti/prova-tutto.command`. Fase 2: sei revisioni del codice in sola lettura (server e
sicurezza, dati, tutor e AI, laboratori circuiti e molecole, laboratorio codice, interfaccia) e la lista
`CONTROLLI-A-MANO.md`. Nessun file dell'app è stato modificato e `data/` non è stata letta.

**Risultato delle prove:** 259 passano, 36 falliscono. Le 36 che falliscono sono tutte marcate `[BUG]` e
mostrano i problemi qui sotto (colonna «Prova»). Dopo ogni correzione la prova corrispondente deve diventare verde.

**Come leggere le tabelle.** ✓ nella colonna «Prova» = confermato da una prova automatica che oggi fallisce;
«lettura» = trovato leggendo il codice, verificato a mano sul codice ma senza prova; *(da verificare)* = probabile,
da confermare. Le righe dei file si riferiscono al codice di oggi.

## Stato dopo la pubblicazione (10 dicembre 2026)

Tutti i punti di questa tabella sono ✅ (corretti in cinque fasi, il numero è nella colonna del punto) tranne B13, B14, B15 e B16, **lasciati**
per scelta: basso impatto e nessun rischio per dati o sicurezza. Nessuna prova è più marcata `[BUG]`. Piano, decisioni e prove di ogni fase:
`PIANO-PUBBLICAZIONE.md`.

## Stato dopo le correzioni (2 dicembre 2026)

Corretti in cinque gruppi, ognuno con tutte le prove verdi prima del riavvio del server vero (fatto dopo ogni gruppo):
1. **Accesso dall'esterno:** C1, C2, C4, S6 (interruttore «Accesso dalla rete», spento di base), S1, S2, D2.
2. **Perdita di dati:** C5, C6, D1, D3, D9.
3. **Codice nelle pagine:** C3, L2, A1.
4. **Il resto scelto:** A7, A3, A4, U1, U3, U5, L4, D4 (file dei cestini svuotati tenuti 30 giorni in `data/trash-files/.eliminati`).

5. **Le ultime prove rosse:** D8 (ripristino dal cestino tutto o niente; senza l'esame rifiutato con «Ripristina prima
   l'esame «…»»), B1, A6, B2, S11, L6, L10, B3.

Ogni punto ha la sua prova automatica (quelle «lettura» ne hanno una nuova). Ultimo giro: **354 prove passate, 0
fallite**. Tutti gli altri punti delle tabelle sono ancora aperti (colonna #): si faranno più avanti. Il PIN della Life Suite vera è impostato.


---

## Critici (possono far perdere dati o aprire l'accesso dall'esterno)

| # | Area | File e riga | Problema e come riprodurlo | Correzione proposta | Rischio della correzione | Prova |
|---|---|---|---|---|---|---|
| C1 · ✅ corretto (gruppo 1) | Server | server.py:196-199, 213-220, 247-257, 153-158 | **Senza PIN, qualsiasi sito aperto nel browser del Mac usa l'API.** Le richieste «semplici» (POST text/plain) passano: un sito crea dati, importa con «Sostituisci» e svuota l'app, imposta un PIN e ti chiude fuori. Con il DNS rebinding legge anche `/api/export`. Prova: POST `/api/events` con `Origin` di un altro sito → 201. | Su tutte le `/api/` (escluso GET di file statici): Host ammessi (localhost, 127.0.0.1, IP di casa, nome `.local`), `same_origin()` su ogni richiesta che modifica, `Content-Type: application/json` obbligatorio per i corpi JSON. | Basso-medio: va riprovato il telefono (Safari) e il caricamento dei file. | ✓ AltriSiti, PinDaUnAltroSito |
| C2 · ✅ corretto (gruppo 1) | Server, dati | server.py:488-515 (crud), 453-457, 688-699; db.py:289-291, 490-497, 658-666; ai.py:43-44 | **Percorsi dei file scelti dal browser.** Il CRUD generico accetta `stored` e `id`: (a) `GET /api/files/<id>` legge qualunque file del Mac; (b) eliminare e svuotare il cestino cancella qualunque file; (c) un esame con id `../../x` fa scrivere i caricamenti fuori da `data/` (es. in `~/Library/LaunchAgents`, cioè codice eseguito al login). Con l'importazione «Unisci» si può anche puntare il tutor su un Ollama esterno e fargli spedire un file del Mac. Raggiungibile da C1, da C3 o dal telefono con il PIN. | Il server ignora `id`, `stored`, `size`, `origin`, `source_key` nel CRUD generico; gli id devono essere del formato dell'app; `realpath` + controllo «dentro uploads/» in apertura, cestino, svuotamento, upload, `replace_file`, `ai_pdf`, `material_path`; l'import non porta `provider`/`ollama_url`. | Basso: l'interfaccia non manda mai questi campi. | ✓ Percorsi (3 prove) |
| C3 · ✅ corretto (gruppo 3) | Interfaccia, tutor | ai.js:77; util.js:201-202; components.js:67, 84, 42; forms.js:105-108; agenda.js:34-57; server.py:160-188 | **Codice eseguito dentro l'app (XSS), senza CSP.** Esegue codice: il «tipo» di un'azione proposta dall'AI; un link con un altro link tra parentesi nel markdown; l'orario di un evento; i link `javascript:` degli eventi; un `.svg`/`.html` tra i materiali aperto in una nuova scheda. Lo script ha tutti i permessi dell'app: legge tutto, svuota il cestino e, dal Mac, può avviare C/C++ (supera `code_gate`). Fonti: risposte dell'AI (anche manipolate da un PDF), importazioni, C1. | `esc()` su tipo, orari, id, colori; `safeUrl()` (solo http/https/mailto); link del markdown in un solo passaggio; azioni filtrate sui 4 tipi; `/api/files`: `Content-Security-Policy: sandbox` + `nosniff` per svg/html/xml (o download). Più avanti una CSP per tutta l'app. | Basso (la CSP completa, da fare a parte: medio). | ✓ DatiMalevoliNellePagine (5), Percorsi › svg e html, util.test › link annidato |
| C4 · ✅ corretto (gruppo 1) | Server | server.py:41-43 (FAILS), 293-306, 322-329 | **Il PIN si indovina in un paio di minuti.** Il blocco dopo 5 errori vale solo per richieste una alla volta: in parallelo sono passati 39 tentativi in mezzo secondo. Un PIN di 4 cifre (10.000 combinazioni) cade in circa 2 minuti dalla rete. Anche `/auth/pin` prova il PIN attuale senza limiti. | Contatore sotto lock e controllo prima dell'hash; attesa crescente; limite anche globale; stesso limite su `/auth/pin`; consigliare 6 cifre. | Basso. | ✓ TentativiInParallelo |
| C5 · ✅ corretto (gruppo 2) | Dati | db.py:296-299, 310-312; server.py:258-263 | **Una scrittura fallita blocca il database fino al riavvio.** Un evento senza data (es. un'azione dell'AI incompleta), una riga rotta in un'importazione o una richiesta malformata lasciano aperta la transazione: da lì ogni salvataggio fallisce dopo 15 s («Failed to fetch»), finché il server non si riavvia. Tutto quello che scrivi nel frattempo si perde. | `rollback()` in `insert`/`update`/`soft_delete` quando una scrittura fallisce; in `route` gli errori di SQLite diventano un 400/500 con un messaggio; campi obbligatori controllati prima di scrivere. | Basso. | ✓ DatiSbagliati (3) |
| C6 · ✅ corretto (gruppo 2) | Dati | db.py:706-719, 753-762 | **Ripristinare un backup può svuotare l'app.** Con 30 o più backup non automatici, il backup di sicurezza fatto prima del ripristino fa pulizia (in ordine di nome, non di data) e cancella proprio il file da ripristinare: al suo posto viene copiato un database vuoto e il messaggio dice «ripristinato ✓». La stessa pulizia cancella subito un backup manuale appena creato. | Aprire la sorgente in sola lettura prima del backup di sicurezza, escluderla dalla pulizia, ordinare per data, rifiutare una sorgente vuota o rovinata (`quick_check`). | Basso. | ✓ Backup (2) |

## Alti

| # | Area | File e riga | Problema e come riprodurlo | Correzione proposta | Rischio | Prova |
|---|---|---|---|---|---|---|
| D1 · ✅ corretto (gruppo 2) | Dati | db.py:778-803 | «Sostituisci» cancella tutto e fa commit prima di inserire: una riga rotta a metà lascia l'app vuota. Resta il backup «prima di un'importazione», ma l'utente non lo sa. | Tutto in una transazione, con rollback all'errore. | Basso. | ✓ ExportImport |
| D2 · ✅ corretto (gruppo 1) | Dati | server.py:652-662; db.py:658-681 | `DELETE /api/trash/<id non numerico>` (es. «undefined») o `/0` svuota **tutto** il cestino, per sempre. | Solo `DELETE /api/trash` svuota; un id non valido risponde 400. | Nullo. | ✓ CestinoBackupExport |
| D3 · ✅ corretto (gruppo 2) | Dati | db.py:274 | Le note oltre 50.000 caratteri vengono tagliate in silenzio a ogni salvataggio, importazione e ripristino. | Limite più alto (es. 2 MB) o errore esplicito, mai taglio muto. | Basso. | ✓ ExportImport |
| D4 · ✅ corretto (gruppo 4) | Dati | db.py:658-677; settings.js:276-279; guida | Svuotare il cestino cancella i file per sempre, ma interfaccia e guida dicono che restano nei backup (i backup copiano solo il database). | Spostare i file in `trash-files/.eliminati/<data>/` e cancellarli dopo 30 giorni, oppure correggere i testi. | Basso (spazio su disco). | lettura |
| D5 · ✅ corretto (fase 2) | Dati | db.py:753-775 | Il ripristino di un backup non rimette i file: un PDF eliminato (o la versione precedente di un programma) torna nell'elenco ma non si apre. | Dopo il ripristino cercare in `trash-files` i file che mancano e riportarli. | Medio. | lettura |
| D6 · ✅ corretto (fase 2) | Dati | db.py:663-666 | «Elimina definitivamente» può cancellare il file di un materiale ancora in uso (es. tornato con un'importazione). | Saltare i file usati da righe vive. | Basso. | lettura |
| D7 · ✅ corretto (fase 2) | Dati | db.py:789-807, 297 | «Unisci» sovrascrive: le note, lo stato delle schede, il diario e le impostazioni tornano a quelli del file esportato. | «Unisci» aggiunge solo gli id che mancano (o tiene il più recente); impostazioni solo con «Sostituisci»; anteprima «N nuovi, M già presenti». | Medio: cambia il significato di «Unisci». | lettura |
| D8 · ✅ corretto (gruppo 5) | Dati | db.py:625-655, 644-645 | Ripristino dal cestino non atomico; un elemento il cui esame è nel cestino torna invisibile ma esce dal cestino. | Transazione unica; se manca l'esame, rifiutare con «ripristina prima l'esame». | Medio. | ✓ Cestino |
| D9 · ✅ corretto (gruppo 2) | Server | server.py:700-721, 446 | Un caricamento interrotto (telefono, Wi-Fi) viene salvato come materiale completo ma rovinato. | Scrivere in un file `.part` e rinominarlo solo se completo. | Basso. | lettura |
| L1 · ✅ corretto (fase 1) | Lab codice | pyworker.js:99, 127; codelab.js | Il Python nel browser gira con la sessione dell'app: un programma (proposto dal tutor o copiato) con `import js` può leggere `/api/export`, svuotare il cestino, avviare C. La guida dice che «non vede i tuoi file». *(da verificare a mano, vedi CONTROLLI)* | Worker in un iframe `sandbox` con origine opaca (niente cookie), input con un segreto per esecuzione; correggere la guida. | Alto (rifare caricamento di Pyodide e input). | lettura |
| L2 · ✅ corretto (gruppo 3) | Lab codice | codecon.js:144 | Le immagini dei grafici di Python entrano in `innerHTML` senza controllo: `img('x" onerror="…')` esegue codice nella pagina. | `createElement('img')` e controllo del base64. | Nullo. | lettura |
| L3 · ✅ corretto (fase 3) | Lab codice | codelab.js:536-551, 994 | Aprire un programma dai materiali sostituisce il progetto in corso: dopo i 7 s del toast la bozza non salvata è persa. | Conferma se ci sono modifiche, oppure tenere le ultime bozze. | Basso. | lettura |
| L4 · ✅ corretto (gruppo 4) | Lab codice | coderun.py:119-128, 248-260 | La sandbox di C/C++ lascia lanciare processi e app (`open`, osascript) e un processo che si stacca resta acceso dopo la fine e dopo Ferma. | `deny process-exec`/LaunchServices in esecuzione, variabile d'ambiente per ritrovare tutti i processi della corsa. | Medio (i programmi con `system()` smettono di funzionare). | ✓ Esecuzioni › nessun processo |
| L5 · ✅ corretto (fase 3) | Lab codice | codecon.js:17-19 | Una riga di output lunga senza spazi blocca la pagina (espressione regolare quadratica). | Non cercare collegamenti nelle righe oltre ~2.000 caratteri. | Basso. | lettura |
| S6 · ✅ corretto (gruppo 1) | Server | server.py:18; Come-funziona:135 | Il server ascolta su tutte le reti: al Politecnico, su eduroam o su un hotspot chiunque raggiunge la porta (con C4 il PIN cade). La guida dice che fuori casa non è raggiungibile. *(dipende dal firewall)* | Interruttore «Accesso dalla rete» spento di base; correggere la guida. | Medio: il telefono entra solo con l'interruttore acceso. | lettura |
| A1 · ✅ corretto (gruppo 3) | Tutor | ai.js:22, 227-230; util.js:15, 215, 289 | Un messaggio con una data «domani» in un'azione, o con un carattere dell'area privata (testo incollato da PDF), ferma la chat a quel messaggio, per sempre. | `try/catch` per ogni messaggio; azioni validate; caratteri segnaposto tolti prima di `protectMath`. | Nullo. | ✓ chat caratteri segnaposto, util.test |
| A2 · ✅ corretto (allegati, 3 dic) | Tutor | ai.py:649-652 | Claude Code può leggere tutta la cartella dell'esame (e forse altro): un'istruzione nascosta in un PDF può fargli leggere file del Mac e scriverli nella risposta. *(da verificare)* | Copiare solo i file scelti in una cartella temporanea per richiesta e limitare `Read` a quella. | Basso. | lettura |
| U1 · ✅ corretto (gruppo 4) | Interfaccia | app.js:271-274; server.py:41-60; store.js:21-23 | Con il blocco automatico, se scrivi a lungo in un modulo la sessione scade: al salvataggio compare il PIN e il modulo sparisce con quello che avevi scritto. | Rinnovare la sessione se c'è attività; nascondere i modali invece di toglierli. | Basso. | lettura |
| U3 · ✅ corretto (gruppo 4) | Interfaccia | util.js:173-174 | I moduli (evento, obiettivo, esame) si chiudono con Esc o toccando fuori, senza chiedere: sul telefono chiudere la tastiera fa perdere il testo. | Usare per tutti i moduli il `guard()` che c'è già in memoria.js. | Basso. | lettura |

## Medi

| # | Area | File e riga | Problema | Correzione proposta | Rischio | Prova |
|---|---|---|---|---|---|---|
| S1 · ✅ corretto (gruppo 1) | Server | server.py:258-263 | Richieste con JSON che non è un oggetto (es. `[1,2]`) o con campi mancanti: il server chiude la connessione senza risposta (e scrive un traceback nel registro). | `body_json` accetta solo oggetti; errori sempre in JSON. | Basso. | ✓ DatiSbagliati |
| S2 · ✅ corretto (gruppo 1) | Server | server.py:153-158 | `Content-Length` negativo e nessun timeout dei socket: da rete, prima del PIN, si fa crescere la memoria e si occupano thread. | Rifiutare `n < 0`, `timeout = 60` sul gestore, corpo di unlock ≤ 1 KB. | Basso. | lettura |
| S3 · ✅ corretto (fase 1) | Server | server.py:41-43, 374-378 | Un'impostazione con il tipo sbagliato (es. `autolock_min: "x"`, anche da importazione) rende l'app inutilizzabile con il PIN. | Validare i tipi in `PUT /settings` e nell'importazione. | Basso. | lettura |
| S4 · ✅ corretto (fase 1) | Server | server.py:24, 314 | Il cookie vale per tutte le porte di localhost: una pagina servita da un altro programma locale (es. `localhost:8000`) può fare richieste con la sessione. | Solo `same-origin` sulle modifiche (C1), nome del cookie con la porta. | Basso (un nuovo PIN per dispositivo). | lettura |
| S5 · ✅ corretto (fase 1) | Server | server.py:196-199 | Tunnel e proxy locali (Tailscale Serve, `ssh -R`, inoltro porte di VS Code) danno accesso completo senza PIN. | Senza PIN richiedere anche `host_local()`. | Basso. | lettura |
| S7 · ✅ corretto (fase 1) | Server | server.py:139-188 | Mancano X-Frame-Options/`frame-ancestors` (clickjacking su «Svuota il cestino»), `nosniff`, `Referrer-Policy`. | Aggiungere le intestazioni. | Basso. | lettura |
| S8 · ✅ corretto (fase 1) | Server, interfaccia | app.js:131-135, 270-275 | Il blocco automatico è solo nel browser e le richieste automatiche tengono viva la sessione; al risveglio i dati si vedono per un attimo. | Controllo su `visibilitychange`, richieste automatiche che non rinnovano la sessione. | Basso. | lettura |
| S11 · ✅ corretto (gruppo 5) | Server | pdf.py:88-107 | Se la pagina della dispensa non c'è più (lavoro scaduto in coda), Chrome stampa la risposta d'errore e la si salva come dispensa. | Token creato dopo aver preso il lock; accettare il PDF solo se la pagina è stata servita. | Basso. | ✓ Stampa |
| A3 · ✅ corretto (gruppo 4) | Tutor | ai.py:687-688 | Ferma o pagina chiusa: il processo `claude` non viene chiuso e il server aspetta fino a 30 s. | `proc.kill()` nel `finally` se è ancora acceso. | Basso. | ✓ ClaudeCodeFinto |
| A4 · ✅ corretto (gruppo 4) | Tutor | server.py:897-898; ai.js:261-291 | Un errore dell'AI a metà risposta (es. limite delle 5 ore) fa perdere sia la domanda sia il testo già arrivato; una connessione caduta sembra una risposta completa (e una dispensa troncata diventa PDF). | Salvare la risposta parziale con una nota; segnalare «risposta interrotta»; PDF solo se la dispensa è chiusa. | Basso. | lettura |
| A5 · ✅ corretto (fase 2) | Tutor | ai.py:658; server.py:899 | Se `claude` esce subito (prompt lungo, opzione rifiutata) la chat resta vuota senza errore e «Genera» non risponde mai. | Gestire `BrokenPipeError` sulla scrittura del prompt. | Nullo. | lettura |
| A6 · ✅ corretto (gruppo 5) | Tutor | ai.py:813-825 | Un JSON con un blocco ``` dentro una stringa (quiz di programmazione) non si legge, dopo 2 richieste al piano. | Provare prima tutto il testo e `raw_decode` dal primo `{`. | Basso. | ✓ ExtractJson |
| A7 · ✅ corretto (gruppo 4) | Tutor | server.py:875; ai.py:624-632 | Gli ultimi 20 messaggi vengono rimandati interi a ogni domanda (dispense, codice allegato): consumo del piano e «prompt too long». | Tetto di caratteri; dispense vecchie riassunte in una riga. | Basso. | lettura |
| A8 · ✅ corretto (fase 3) | Tutor | ai.js:278; visual.js:311-330 | Prestazioni: a ogni pezzo della risposta si rifanno markdown e formule; i grafici Plotly non vengono mai liberati. | Ridisegno al massimo ogni 100 ms, `Plotly.purge` al ridisegno. | Medio. | lettura |
| L6 · ✅ corretto (gruppo 5) | Lab circuiti | circuit.js:810-817 | Due induttori in parallelo (o interruttore chiuso su un induttore) danno «non ha soluzione», ma le tensioni sono determinate. | Errore solo se l'anello contiene un generatore di tensione. | Basso. | ✓ circuiti.test |
| L7 · ✅ corretto (fase 3) | Lab circuiti | circuit.js:848-876 | Operazionale con retroazione positiva: risultato «calcolato» senza avviso (in realtà satura). | Stima della retroazione e avviso. | Medio-basso. | lettura |
| L8 · ✅ corretto (fase 3) | Lab circuiti | circuit3d.js:63-74, 435-441 | La scheda 3D non libera le geometrie dei reofori: cambiando circuito la memoria cresce. | Liberarle in `clear()`. | Basso. | lettura |
| L9 · ✅ corretto (fase 3) | Lab molecole | molecule.js:462-467; mollab.js:363-390 | Un `.molecola.svg` con una molecola che non torna si apre senza controllo: errore non gestito e finestra vuota. | Se la molecola non passa i controlli, mostrare l'errore. | Basso. | lettura |
| L10 · ✅ corretto (gruppo 5) | Lab circuiti, molecole | circuit.js:769; chem.js:50-54 | Id o nomi come `toString`/`constructor` vengono presi per proprietà di JavaScript: un interruttore aperto risulta chiuso. | `Object.hasOwn` / `Map`. | Basso. | ✓ circuiti.test |
| L11 · ✅ corretto (fase 1) | Lab codice | coderun.py:489-499, 577-596 | Se la pagina legge lentamente il server accumula l'output in memoria e i limiti smettono di scattare. | Coda limitata e conteggio dei byte nei lettori. | Basso. | lettura |
| L12 · ✅ corretto (fase 1) | Lab codice | coderun.py:205-212, 570 | Limiti di CPU e memoria solo sul processo principale (i figli non contano); un programma può riempire il disco con tanti file da 10 MB. | Somma su tutti i discendenti; tetto alla cartella temporanea. | Basso. | lettura |
| L13 · ✅ corretto (fase 2) | Lab codice | db.py:534-561 | Due salvataggi contemporanei dello stesso programma: si perde una versione. | `replace_file` sotto lock. | Basso. | lettura |
| U4 · ✅ corretto (fase 4) | Interfaccia | app.js:34, 270 | Il ridisegno ogni 60 s cancella un'attività scritta a metà se il cursore è su un menu a tendina. | `select` in `isEditing`, moduli in linea non vuoti protetti. | Basso. | lettura |
| U5 · ✅ corretto (gruppo 4) | Interfaccia | forms.js:68-83, 137-193; suite.js:428 | Doppio clic su «Crea»/«Salva» con rete lenta: doppioni. | Pulsante disattivato durante il salvataggio. | Basso. | lettura |
| U6 · ✅ corretto (fase 4) | Interfaccia | suite.js:380-424 | Focus e umore della giornata scritti di fila: uno dei due non si salva (il ritardo tiene solo l'ultima modifica). | Accumulare le modifiche prima di inviarle. | Basso. | lettura |
| U7 · ✅ corretto (fase 4) | Interfaccia | forms.js, components.js, studio.js, settings.js | Molte promesse senza `catch`: con il server spento o un errore non compare nessun messaggio. | Un piccolo wrapper con il toast d'errore. | Basso. | lettura |
| U8 · ✅ corretto (fase 4) | Interfaccia | app.css:106, 435 | iPhone: i campi sono a 14 px, Safari ingrandisce la pagina toccandoli. | 16 px sotto gli 860 px. | Basso. | lettura |
| U9 · ✅ corretto (fase 4) | Interfaccia | app.css:455-457 | iPhone: i modali usano `100vh`, con barra e tastiera il pulsante Salva esce dallo schermo. | `100dvh` e piè fisso. | Basso. | lettura |
| U10 · ✅ corretto (fase 4) | Interfaccia | settings.js:216-219, 261 | Rinominare o eliminare una categoria lascia gli eventi orfani, che al salvataggio passano alla prima categoria. | Aggiornare gli eventi alla rinomina. | Medio. | lettura |
| U11 · ✅ corretto (fase 1) | Interfaccia | settings.js:268-271 | Rimuovere il PIN è un clic senza conferma (dal telefono chiude subito fuori). | Conferma e rimozione solo da localhost. | Basso. | lettura |
| U12 · ✅ corretto (fase 4) | Interfaccia | timer.js:227-249 | Telefono: dopo una ricarica il suono di fine timer è muto; la guida promette notifiche che su http non esistono. | Sbloccare l'audio al primo tocco; correggere la guida. | Basso. | lettura |
| U13 · ✅ corretto (fase 4) | Interfaccia | forms.js:48-52, 71 | Eventi a cavallo della mezzanotte: 23:30 → fine 23:30; 22:00–01:00 rifiutato. | Fine limitata a 23:59 con avviso. | Medio (se si tocca l'Agenda). | lettura |

## Bassi

| # | Area | File e riga | Problema | Correzione proposta | Prova |
|---|---|---|---|---|---|
| B1 · ✅ corretto (gruppo 5) | Dati | db.py:293-294 | L'importazione cambia `updated_at` di ogni riga (ordine «recenti» delle schede). | Conservare `updated_at` in import e ripristino. | ✓ ExportImport |
| B2 · ✅ corretto (gruppo 5) | Tutor | ai.py:499-501 | Una data d'esame non valida (da importazione) rende inutilizzabile il tutor di quell'esame. | Data letta con `try`. | ✓ Prompt |
| B3 · ✅ corretto (gruppo 5) | Lab circuiti | circuit.js:56 | Il meno tipografico «−5 V» non viene letto (l'app stessa scrive «−»). | Sostituire «−»/«–» con «-». | ✓ circuiti.test |
| B4 · ✅ corretto (fase 1) | Server | server.py:339-341 | Cambio PIN in due commit: un'interruzione in mezzo rende il PIN inutilizzabile. | Una sola transazione. | lettura |
| B5 · ✅ corretto (fase 1) | Server | server.py:268-269 | `static()` controlla il prefisso senza separatore (oggi innocuo). | `startswith(STATIC + os.sep)`. | lettura |
| B6 · ✅ corretto (fase 1) | Server | server.py:295, 234, 690 | Risposte d'errore anticipate senza leggere il corpo: la richiesta successiva sulla stessa connessione si rovina. | `drain()` o chiusura della connessione. | lettura |
| B7 · ✅ corretto (fase 1) | Server | coderun.py:15-55, 416-422 | Passacarte dell'input di Python senza limiti di code; `pulisci_orfani` può uccidere processi con lo stesso prefisso. | Tetti; filtro per ora di avvio. | lettura |
| B8 · ✅ corretto (fase 1) | Server | — | Il PIN viaggia in chiaro sul Wi-Fi (http): da scrivere nella guida. | Documentare; HTTPS facoltativo. | lettura |
| B9 · ✅ chiuso (fase 2): a già risolto, b deciso (M8), c già risolto (M10) | Dati | db.py:650-652; memoria.py:413-416, 492 | Conversazione ripristinata che finisce dopo i messaggi nuovi; schede eliminate che contano nelle nuove di oggi; «Annulla» nella notte del cambio d'ora. | Correzioni puntuali. | lettura |
| B10 · ✅ corretto (fase 1) | Dati | server.py:155 | L'importazione rifiuta oltre 20 MB ma l'esportazione non ha limiti. | Limite più alto solo per `/api/import`. | lettura |
| B11 · ✅ corretto (fase 2) | Tutor | visual.js:92-100, 208-227 | Parser dei grafici: nomi come `constructor` accettati (niente esecuzione), nessun tetto a regioni e livelli. | `Object.hasOwn`, tetti. | lettura |
| B12 · ✅ corretto (fase 2) | Tutor | ai.py:757, 585-589, 645 | Ollama senza `num_ctx` (prompt troncato); PDF da 30 MB oltre il limite dell'API; prompt di sistema negli argomenti (limite di 1 MB). | Opzioni e tetti. | lettura |
| B13 · lasciato (scelta del 9/12/2026): basso impatto, nessun rischio per dati o sicurezza | Tutor | ai.js:61-67, 296 | Azione collegata al corso per sottostringa; dopo una ricarica «Aggiungi» ricompare; sul telefono Invio manda e non va a capo. | Nome esatto; azioni già applicate segnate; Invio a capo sui touch. | lettura |
| B14 · lasciato (scelta del 9/12/2026): basso impatto, nessun rischio per dati o sicurezza | Lab | chem.js:69-72, 175, 606; circuit.js:755 | «CuSO4 · 5 H2O» con spazio, id di atomi oltre 16 caratteri, risonanza saltata in silenzio oltre 60 legami, caratteri non ammessi in XML nei file salvati. | Correzioni puntuali. | lettura |
| B15 · lasciato (scelta del 9/12/2026): basso impatto, nessun rischio per dati o sicurezza | Lab codice | codelab.js:320, 568; codeedit.js:118; db.py:551 | Bozze in localStorage che falliscono in silenzio o si sovrascrivono tra due schede; ⌘S solo nell'editor; una «versione» nel cestino per ogni ⌘S; Avvia esegue la scheda aperta. | Correzioni puntuali. | lettura |
| B16 · lasciato (scelta del 9/12/2026): basso impatto, nessun rischio per dati o sicurezza | Interfaccia | util.js:149-180; app.css:469, 1594, 1717 | Accessibilità dei modali e dei toast; toast «Annulla» sotto la barra del telefono; il 3D intrappola lo scorrimento della chat; maniglia di 12 px. | Correzioni puntuali. | lettura |
| B17 · ✅ corretto (fase 5) | Documentazione | Come-funziona, LEGGIMI, guida del codice, CLAUDE.md | Frasi non vere oggi: «fuori casa non è raggiungibile», «Python non vede i tuoi file», «Ferma chiude tutti i processi», «512 MB», «Unisci», export con le conversazioni, Octave citato in CLAUDE.md. | Allineare dopo le correzioni. | lettura |

---

## Cosa propongo di correggere, in ordine (fase 4)

1. **Gruppo 1 · accesso dall'esterno:** C1, C2, C4 (più S1, S2, D2, che toccano gli stessi punti di server.py).
2. **Gruppo 2 · perdita di dati:** C5, C6, D1, D3, D9.
3. **Gruppo 3 · codice nelle pagine:** C3, L2, A1 (escape, link sicuri, file serviti in sandbox).
4. **Gruppo 4 · gli alti rimasti**, poi medi e bassi a scelta.

Per ogni bug corretto la prova che oggi fallisce diventa verde; dove manca (righe «lettura») ne aggiungo una nuova.
Prima di ogni correzione: backup in `backup-stile/2026-12-01-prima-del-controllo-completo/`. Dopo ogni gruppo:
tutte le prove di nuovo e il risultato. Le correzioni di Python arrivano al server vero solo dopo un riavvio, che
ti chiederò.

Scegli tu: tutti i gruppi, solo alcuni, oppure singoli numeri (es. «C1–C6, D2, L2»).
