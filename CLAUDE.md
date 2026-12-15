# Life SuiteU: istruzioni per Claude Code

Web app personale di Francesco (studente di ingegneria al Politecnico di Torino) per organizzare giornata, agenda e studio, con un tutor AI per ogni esame. Gira interamente in locale sul Mac. Interfaccia e commenti in **italiano**.

## Regole fisse (valgono sempre, anche se il prompt non le ripete)

1. **`data/` è sacra.** Contiene i dati veri: database SQLite (`life-suite.db` con `-wal` e `-shm`), file caricati, backup, cestino, sfondi. Non leggerla, modificarla o cancellarla. Eccezioni solo se il prompt lo chiede esplicitamente, e mai cancellazioni. Le nuove colonne si aggiungono con `MIGRATIONS` in `db.py`, le nuove tabelle con `CREATE TABLE IF NOT EXISTS`: mai toccare i dati esistenti.
2. **Backup prima di modificare.** Prima di cambiare un file copialo in `backup-stile/<AAAA-MM-GG>-prima-di-<cosa>/`, mantenendo il percorso relativo. La cartella non ha git: questa è l'unica rete di sicurezza.
3. **Il server vero gira sempre** sulla porta **8790** (avviato da launchd). Non fermarlo e non usarlo per le prove. Per provare avvia una copia: `PORT=8799 LS_DATA_DIR=<cartella temporanea> .venv/bin/python server.py`.
   **Riavviarlo** (per far arrivare le modifiche di Python) si può, ma solo così:
   1. dopo che tutte le prove sono verdi (sezione «Prove»);
   2. avvisa prima con una riga: «riavvio tra poco, non usare l'app»;
   3. riavvia con `launchctl kickstart -k gui/$(id -u)/local.life-suite`;
   4. controlla che risponda (`GET http://localhost:8790/api/auth/status`) e leggi **solo le ultime righe** di `data/server.log` per gli errori di avvio;
   5. se non riparte, rimetti subito i file da `backup-stile/`, riavvia di nuovo e dillo.
4. **Piano prima del codice** per i lavori grandi: mostra il piano e aspetta l'ok. Lavora **a fasi** e fermati alla fine di ognuna dicendo cosa hai fatto e come provarlo.
5. **Chiedi prima** quando una scelta ha compromessi (librerie nuove, struttura dei dati, sicurezza).
6. **Niente dipendenze nuove senza chiedere.** Il server usa solo la libreria standard di Python (più `anthropic`, `certifi` e `tzdata` per i fusi orari su Windows, e `pypdf` opzionale per i PDF su Windows/Linux: tutte in `requirements.txt`). Il frontend è JavaScript senza framework. Le librerie esterne stanno in `static/vendor/` (offline, niente CDN) con il loro file di licenza e una riga in `static/vendor/LEGGIMI.md`, e si caricano solo quando servono.
7. **Non rompere quello che esiste**: i quattro laboratori (circuiti, molecole, fisica, codice), i blocchi del tutor (```grafico, ```svg, ```circuito, ```molecola, ```fisica, blocchi di codice), quiz, flashcard, PDF.
8. **Documentazione**: se cambi il funzionamento, aggiorna `LEGGIMI.md` e la guida `../Come-funziona-la-Life-Suite.md`.
9. **Il nome**: quello che si legge è «Life SuiteU» (S e U maiuscole, nessuno spazio). I nomi tecnici restano `life-suite` (database, cartelle, `"app": "life-suite"` e `life-suite.json` nei backup, `local.life-suite`, `life-suite/fisica`, file scaricati, `LifeSuite/1.0`, il file della guida): `tests/test_nome.py` controlla sia che il nome vecchio non torni nei testi, sia che quelli tecnici non cambino.

## Git (dal 3 dicembre 2026)

- La cartella è un repository git **solo locale**: serve a tornare indietro. Non aggiungere remoti e non fare push: la pubblicazione su GitHub passa dalla copia `../life-suite-github` (la aggiorna Francesco).
- Prima di iniziare un lavoro controlla `git status`: se ci sono modifiche non salvate, chiedi prima di procedere.
- Alla fine di ogni fase (con le prove verdi) fai un commit con un messaggio chiaro in italiano, es. `Memoria: palazzi, fase 3 (stanze e postazioni)`.
- Mai `git add -f` su file ignorati, mai `git reset --hard`, `git clean` o riscritture della storia senza chiedere.
- `.gitignore` tiene fuori `data/`, `.venv/`, `backup-stile/` e i file locali: non modificarlo per far entrare dati.
- `backup-stile/` resta valido come rete di sicurezza in più per i file toccati.

## Struttura

```
server.py       server HTTP (libreria standard), PIN e sessioni, API, meteo, file
db.py           SQLite: SCHEMA, MIGRATIONS, JSON_COLS, FEATURES (funzioni per esame), cestino, backup, export/import
ai.py           Claude Code (piano Pro), API Anthropic, Ollama, Gemini; prompt di assistente e tutor (course_context, *_protocol)
gemini.py       Google Gemini con la chiave API dell'utente (solo dal server, chiave mai alla pagina né nei backup)
pdf.py          PDF con Chrome/Edge senza interfaccia (dispense, guide)
pdftesto.py     testo dei PDF per i modelli locali: PDFKit su Mac, pypdf su Windows/Linux (e riserva su Mac)
piattaforma.py  differenze tra sistemi in un posto solo (IS_WIN/IS_MAC, nome_dispositivo, avvia, ram_gb, cartelle programmi)
winjob.py       Job Object di Windows via ctypes (limiti e chiusura dei programmi C/C++)
requirements.txt  dipendenze (anthropic, certifi, tzdata, pypdf opzionale): le installano avvia.bat e avvia.command
avvia.bat, avvio-automatico-*.bat  doppio clic su Windows (strumenti/prepara-windows.bat cerca Python e crea .venv; strumenti/avvio.py fa porta/apri/prepara)
.github/workflows/prove.yml  prove a ogni push su windows-latest e macos-latest
coderun.py      Laboratorio codice lato server (input di Python, esecuzione C/C++ solo da localhost)
strumenti/      script di servizio (es. crea-guida-codice.py)
static/         index.html, css/app.css, js/ (pagine in js/pages/), docs/ (guide PDF), vendor/, icons/, manifest.json
backup-stile/   copie dei file prima di ogni modifica
data/           DATI VERI: non toccare
```

## Windows (dal 12 dicembre 2026)

- Le differenze tra sistemi stanno in `piattaforma.py`: non scrivere `sys.platform` sparsi. Nei testi per l'utente usa `nome_dispositivo()` (server) o `dispositivo()` di `store.js` (pagina): «Mac», «PC» o «computer», mai «Mac» fisso.
- File `.bat`: righe CRLF (`.gitattributes`), UTF-8 senza BOM, `chcp 65001` come prima riga, niente espansione ritardata; parentesi e `&` negli `echo` con `^`. Non toccare le politiche di PowerShell né chiedere l'amministratore.
- C e C++ su Windows restano spenti finché l'utente non li conferma (`settings.codice_windows`, mai nei backup scaricati); Job Object ≠ sandbox: file e rete non sono protetti, e va detto ovunque si parli di sicurezza (`SECURITY.md`, guida del laboratorio).
- Quello che non si può provare sul Mac è in `tests/PROVA-WINDOWS.md`; le prove che si possono fare senza Windows (percorsi, script, Job Object con chiamate finte) sono in `tests/test_windows.py`.

## Come è fatta (convenzioni da rispettare)

- **Funzioni per esame**: `courses.features` (JSON) con le chiavi di `FEATURES` in `db.py` (circuiti, molecole, fisica, codice). Ognuna ha `abilitato` (attivata in Modifica esame) e `on` (accesa dal pannello del tutor). Spenta, l'esame resta identico a prima.
- **Il tutor disegna con blocchi di codice**: l'AI scrive JSON o testo, il codice lo trasforma (`visual.js` → `hydrate`). Le istruzioni dei blocchi vanno nel prompt solo per gli esami che le usano.
- **L'AI descrive, l'app calcola**: valori scientifici (correnti, masse molari, geometrie, dati degli elementi, moti e campi) vengono dal codice e da dati verificati (`elements.js`, `static/js/fisica/catalogo.json` con le sue prove), mai inventati dall'AI. Le scene di fisica nuove si sviluppano in un file a parte e si uniscono al catalogo solo alla fine: il catalogo lo leggono dal vivo sia l'app sia `ai.py`.
- **Formule**: sempre impaginate con KaTeX (`md()` e `mathText()` in `util.js`).
- **Salvataggi nei materiali**: i file creati nei laboratori (`.circuito.svg`, `.molecola.svg`, `.fisica.json`, codice) portano dentro la loro descrizione e si riaprono nel laboratorio; al tutor arriva la descrizione (`lab_text` in `ai.py`), non il file grezzo.
- **Stile**: variabili CSS in `app.css`, tema chiaro e scuro, stile icone Opaco o Vetro (`.sb-ic`, `[data-sbar]`), divisori trascinabili con `split.js`. Deve funzionare anche sul telefono.
- **Cancellazioni**: passano sempre dal cestino dell'app (tabella `trash`, file in `data/trash-files/`).
- **Sicurezza**: di base il server ascolta solo su 127.0.0.1; con «Accesso dalla rete» acceso (`security.lan`, vale dal riavvio) anche sulla rete, e da lì si entra solo con il PIN. L'API risponde solo alle pagine della Life SuiteU (controlli su Host, Origin e Sec-Fetch-Site) e i file dei materiali stanno sempre dentro `data/uploads` (`db.upload_path`). Tutto quello che arriva da AI, importazioni o API si mostra con `esc()`, i link con `safeUrl()`, i colori con `safeColor()`. L'esecuzione di codice C/C++ è permessa solo da localhost, in una sandbox che non lascia avviare altri programmi.
- **Avvio del server**: la porta si apre subito dopo `db.init()`; niente ricerche di rete, di compilatori o di Ollama prima (vanno in sottofondo: `coderun.rileva_in_sottofondo`, `dopo_l_avvio` in `server.py`). `Server.server_bind` non chiama `socket.getfqdn()` (DNS inverso, lento su un computer nuovo).
- **File aperti**: ogni connessione del browser è un thread e ogni thread usa `db.conn()`; a fine richiesta `Server.process_request_thread` chiama `db.rilascia_connessione()` (la connessione passa al thread dopo: NON si chiude, perché SQLite tiene aperto il file di una connessione chiusa finché un'altra ha un blocco). Un thread tuo che usa il database la chiama a fine lavoro; pipe e file con `with`/`close`. Il server alza il limite (`piattaforma.alza_limite_file`, launchd parte con 256) e, se i file finiscono lo stesso, si chiude con errore e codice 75 (`descrittori_finiti`, `controllo_file_loop`) così KeepAlive lo riavvia. Prove: `tests/test_descrittori.py`.
- **Scritture nel database**: sempre dentro `with db.tx():` (tutto o niente; annidabile), mai `commit()` a mano.

## Prove

Le prove automatiche stanno in `tests/` (Python `unittest` e Chrome senza interfaccia, nessuna libreria nuova). Usano una
copia del server sulla porta 8799 con dati finti in una cartella temporanea e un `claude` finto: non toccano `data/`,
non usano il server vero e non chiamano l'AI vera.

- **Tutte:** doppio clic su `strumenti/prova-tutto.command`, oppure `.venv/bin/python tests/esegui.py` (circa 3 minuti).
- **Windows:** `strumenti\prova-tutto.bat` (solo i gruppi che girano lì); su GitHub le fa partire `.github/workflows/prove.yml` a ogni push. Su macchine lente la copia di prova può metterci più di 20 s a rispondere: `LS_PROVE_ATTESA=<secondi>` allunga l'attesa (su GitHub è 90) e, se scade, l'errore mostra le ultime righe di `server.log`.
- **Più veloce:** `.venv/bin/python tests/esegui.py --veloce` (senza Chrome), oppure solo alcune: `… tests/esegui.py db server`.
- Il riepilogo finale dice quante sono passate e, per ogni prova fallita, cosa controlla e perché è fallita; resta anche in
  `tests/ultimo-risultato.txt`. Le prove rosse sono sempre da guardare: i problemi già noti e chiusi sono elencati in `tests/RAPPORTO.md` e
  `tests/RAPPORTO-2.md` (restano «lasciati» solo B13–B16).
- **Regola:** dopo ogni modifica rilancia tutte le prove; nessuna prova che passava deve fallire. Per ogni bug corretto
  aggiungi una prova che l'avrebbe trovato. Quello che le prove non possono vedere è in `tests/CONTROLLI-A-MANO.md`.

## Comunicazione

- Rispondi in italiano, in modo chiaro e conciso.
- Alla fine di ogni fase: cosa hai cambiato (file per file), come provarlo e cosa resta da fare.
