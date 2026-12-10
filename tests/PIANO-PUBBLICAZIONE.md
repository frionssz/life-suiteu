# Piano per la pubblicazione · Life SuiteU su GitHub pubblico

> **Come riprendere in una nuova sessione.** Leggi solo questo file e `CLAUDE.md`. La colonna «Stato» della tabella dice cosa è
> fatto. La sezione «Avanzamento» in fondo dice dove si è fermato il lavoro, con l'ultimo commit. Le fasi si fanno in ordine;
> alla fine di ognuna: tutte le prove verdi, commit, riavvio del server vero se è cambiato Python, poi ci si ferma e si aspetta Francesco.
> Backup dei file prima di modificarli: `backup-stile/2026-12-09-prima-della-pubblicazione/` (la prima copia di un file non si sovrascrive).


## Contesto
Francesco vuole pubblicare la Life SuiteU su GitHub (repository pubblico, tramite la copia `../life-suite-github`).
Prima si chiudono la sicurezza e i punti ancora aperti dei due controlli (`tests/RAPPORTO.md`, `tests/RAPPORTO-2.md`).
Stato di partenza verificato il 9/12/2026: git pulito, ultimo giro **983 prove passate, 0 fallite**.
Ogni punto «aperto»/«lasciato» è stato ricontrollato sul codice di oggi (tre ricerche in sola lettura). Il risultato è nella tabella qui sotto.

Regole (CLAUDE.md): `data/` non si tocca; prima di modificare un file lo copio in
`backup-stile/2026-12-09-prima-della-pubblicazione/` (percorso relativo; la prima copia non si sovrascrive nelle fasi dopo);
le prove usano solo la porta 8799; nessuna dipendenza nuova; alla fine di ogni fase: tutte le prove, commit e, se ho toccato
Python, riavvio del server vero con la procedura del CLAUDE.md. Poi mi fermo: cosa ho cambiato (file per file), prove, commit.

Piano approvato da Francesco il 9/12/2026.

---

## Tabella dei punti (verificata sul codice di oggi)

Rischio = rischio di rompere qualcosa con la correzione.

| Punto | Stato verificato | Fase | Rischio | Nota | Stato |
|---|---|---|---|---|---|
| L1 Python con la sessione | ancora aperto (worker same-origin con cookie, nessuna CSP; la guida dice «isolato») | 1 | **alto** | vedi «Decisioni» | ✅ fatto (fase 1) |
| S5 tunnel senza PIN | ancora aperto (`authorized()` usa solo `is_local`) | 1 | basso | `host_local()` esiste già | ✅ fatto (fase 1) |
| S7 intestazioni | ancora aperto (nessuna intestazione globale) | 1 | medio | il visore PDF usa un iframe su `/api/files` | ✅ fatto (fase 1) |
| S8 blocco automatico | ancora aperto (meteo, widget e loadAll rinnovano la sessione; niente `visibilitychange`) | 1 | basso-medio | | ✅ fatto (fase 1) |
| U11 rimozione PIN | ancora aperto (nessuna conferma, da qualunque dispositivo) | 1 | basso | | ✅ fatto (fase 1) |
| X6 mem_path | ancora aperto (`normpath` senza `realpath`) | 1 | basso | usare `db.inside` | ✅ fatto (fase 1) |
| S3 tipi impostazioni | ancora aperto (`autolock_min:"x"` rende tutto 400) | 1 | basso | | ✅ fatto (fase 1) |
| B4 cambio PIN | ancora aperto (3 transazioni) | 1 | nullo | | ✅ fatto (fase 1) |
| B5 static() | ancora aperto (prefisso senza separatore) | 1 | nullo | | ✅ fatto (fase 1) |
| B10 limiti import/export | in parte (import JSON 20 MB, zip 4 GB; l'export è solo .zip) | 1 | basso | | ✅ fatto (fase 1) |
| B7 passacarte input, pulisci_orfani | ancora aperto | 1 | basso | | ✅ fatto (fase 1) |
| L11 lettori C/C++ | ancora aperto (code senza limite, byte contati tardi) | 1 | basso | | ✅ fatto (fase 1) |
| L12 limiti sui figli, cartella temporanea | ancora aperto | 1 | medio | | ✅ fatto (fase 1) |
| B8 PIN in chiaro su http | ancora aperto (solo documentazione) | 1 | nullo | | ✅ fatto (fase 1) |
| S4 nome del cookie per porta | in parte (altre porte già bloccate) | 1 (extra) | basso | un nuovo PIN per dispositivo | ✅ fatto (fase 1) |
| B6 corpo non letto negli errori | in parte (~10 punti senza chiusura) | 1 (extra) | basso | chiusura centrale della connessione | ✅ fatto (fase 1) |
| D5 ripristino backup senza file | ancora aperto | 2 | medio | | ✅ fatto (fase 2) |
| D6 eliminazione definitiva di file in uso | ancora aperto | 2 | basso | | ✅ fatto (fase 2) |
| D7 «Unisci» sovrascrive | ancora aperto (`INSERT OR REPLACE`, impostazioni sempre sovrascritte, colonna `thinking` persa) | 2 | medio | vedi «Decisioni» | ✅ fatto (fase 2) |
| L13 salvataggi contemporanei | ancora aperto (`replace_stored` fuori dal lock) | 2 | nullo | `WRITE_LOCK` è un RLock | ✅ fatto (fase 2) |
| B9 a · conversazione ripristinata | **non più vero** (`_chats_tornano` + prove) | 2 | – | solo segnato chiuso | ✅ chiuso (segnato nei rapporti in fase 5) |
| B9 b · schede eliminate nelle nuove di oggi | vero ma **deciso** (M8) | 2 | – | segnato «deciso» | ✅ chiuso (segnato nei rapporti in fase 5) |
| B9 c · Annulla nel cambio d'ora | **già risolto** (M10) | 2 | – | con D7 non si rimescolano più le righe | ✅ chiuso (segnato nei rapporti in fase 5) |
| A5 BrokenPipeError | ancora aperto (chat vuota senza errore) | 2 | nullo | | ✅ fatto (fase 2) |
| B11 parser dei grafici | ancora aperto (`FN[k]`, `in CONST`, nessun tetto) | 2 | basso | | ✅ fatto (fase 2) |
| B12 limiti dei modelli | in parte: Ollama e Gemini **già risolti**; restano il totale degli allegati per l'API Anthropic e il prompt di sistema negli argomenti | 2 | basso | | ✅ fatto (fase 2) |
| L3 bozza sostituita | ancora aperto | 3 | basso | | ✅ fatto (fase 3) |
| L5 righe lunghissime | ancora aperto | 3 | nullo | | ✅ fatto (fase 3) |
| L7 operazionale in saturazione | ancora aperto | 3 | medio-basso | solo un avviso | ✅ fatto (fase 3) |
| L8 memoria del 3D dei circuiti | ancora aperto | 3 | basso | riuso `createStage({libera})` di F10 | ✅ fatto (fase 3) |
| L9 .molecola.svg non valido | ancora aperto | 3 | basso | | ✅ fatto (fase 3) |
| F12 animazione nascosta | ancora aperto | 3 | basso | | ✅ fatto (fase 3) |
| F16 Math.expm1 | ancora aperto | 3 | basso | anche `log1p` e una serie per y | ✅ fatto (fase 3) |
| A8 ridisegno e Plotly.purge | ancora aperto | 3 | medio | | ✅ fatto (fase 3) |
| I14 prestazioni | ancora aperto | 3 | basso | solo cache dei palazzi e righe aggiunte in coda; la borsa resta | ✅ fatto (fase 3) |
| B14 chimica (spazi, id lunghi, risonanza, caratteri XML) | ancora aperto | lasciato | – | scelta di Francesco | lasciato |
| B15 bozze del lab codice, ⌘S, versioni | ancora aperto | lasciato | – | scelta di Francesco | lasciato |
| U4 ridisegno con un menu aperto | ancora aperto | 4 | basso | | ✅ fatto (fase 4) |
| U6 focus e umore insieme | ancora aperto | 4 | basso | | ✅ fatto (fase 4) |
| U7 errori senza messaggio | ancora aperto (~50 punti) | 4 | basso | wrapper unico + `unhandledrejection` | ✅ fatto (fase 4) |
| U8 campi a 14 px | ancora aperto fuori dalle parti nuove | 4 | basso | | ✅ fatto (fase 4) |
| U9 modali 100vh | ancora aperto | 4 | basso | | ✅ fatto (fase 4) |
| U10 categorie rinominate/eliminate | ancora aperto | 4 | medio | | ✅ fatto (fase 4) |
| U12 suono del timer dopo ricarica | ancora aperto | 4 | basso | | ✅ fatto (fase 4) |
| U13 eventi a mezzanotte | ancora aperto | 4 | medio | fine al massimo 23:59 con avviso | ✅ fatto (fase 4) |
| I6 due meteo della stessa città | ancora aperto | 4 | basso | | ✅ fatto (fase 4) |
| I10 contrasto | in parte: `.bs-pill` **già risolto**; resta `.rip-badge` scuro | 4 | nullo | | ✅ fatto (fase 4) |
| I11 grafico di borsa senza punti | in gran parte risolto; restano 2 casi (richiesta doppia, `punti` vuoti) | 4 | basso | | ✅ fatto (fase 4) |
| W11 opzioni di tipo sbagliato | ancora aperto | 4 | basso | | ✅ fatto (fase 4) |
| W12 meteo «aggiorna» | in parte (limite sul server); il pulsante del widget non forza, dati vecchi senza ora | 4 | basso | | ✅ fatto (fase 4) |
| M11 titoli con [ ] e È | ancora aperto | 4 | medio | i titoli esistenti non si riscrivono: confronto con `_key` | ✅ fatto (fase 4) |
| M12 foto delle stanze | ancora aperto | 4 | basso | | ✅ fatto (fase 4) |
| X8 cache della borsa | ancora aperto | 4 | nullo | ultime 500 voci | ✅ fatto (fase 4) |
| B13 azioni del tutor, Invio sul telefono | ancora aperto | lasciato | – | scelta di Francesco | lasciato |
| B16 accessibilità di modali e toast | ancora aperto | lasciato | – | scelta di Francesco | lasciato |
| B17 frasi non vere nelle guide | misto: 3 già a posto; restano «Python isolato», «512 MB», «Unisci» | 5 | nullo | «Python isolato» ora vero e guida aggiornata (fase 1) | da fare |

«Extra» = punti aperti che il prompt non nomina. **Scelta di Francesco (9/12):** si fanno S4 e B6; **B13, B14, B15 e B16
diventano «lasciato»** (non scelti per la pubblicazione: basso impatto, nessun rischio per dati o sicurezza). Nelle fasi 3 e 4 non si toccano.

**Decisioni prese (9/12):** L1 = soluzione **A** (iframe con sandbox); D7 = regola «**più recente vince**» qui sotto;
Referrer-Policy = **`same-origin`**.

---

## Decisioni (prese: vedi sopra)

### L1 · due soluzioni
**A · iframe con sandbox (consigliata, è la tua direzione).** Una pagina nuova `static/pysandbox.html` + `static/js/pysandbox.js`,
caricata in un iframe nascosto fuori da `#view` (come `#viewer`), con `sandbox="allow-scripts"` (senza `allow-same-origin`):
origine opaca, quindi niente cookie di sessione (SameSite=Strict), le risposte dell'API non si leggono e `same_origin()` rifiuta già
`Origin: null`. La pagina ha la sua CSP: `sandbox allow-scripts; default-src 'none'; script-src` (solo i file di Pyodide, lo script
della sandbox, `blob:` e `'wasm-unsafe-eval'`); `connect-src` solo `…/vendor/pyodide/` e la rotta dell'input; `frame-ancestors` solo
l'app. Dentro, il worker parte da un blob (`pyworker.js` cambia poco). I file di `/vendor/pyodide/` ricevono
`Access-Control-Allow-Origin: *` (sono file pubblici, senza cookie). Per `input()` la pagina chiede al server un **segreto per
esecuzione** (rotta autenticata); il worker aspetta la riga con l'XHR sincrono su `/api/code/stdin/<segreto>/wait`, l'unica rotta
che accetta `Origin: null` e che vale solo con quel segreto. Pagina e iframe si parlano con `postMessage` su un `MessageChannel`.
La pagina accetta solo i tipi di messaggio previsti (out, err, img, fine, richiesta d'input) e niente altro. Il salvataggio nei
materiali resta nella pagina, come oggi.
- Pro: l'isolamento lo fa il browser, a tre livelli (origine diversa, niente cookie, CSP sulla rete). Anche una rotta nuova o un
  controllo dimenticato in futuro restano protetti. Pyodide non può raggiungere internet né caricare pacchetti da fuori.
- Contro: lavoro maggiore (pagina nuova, CORS sui file di Pyodide, rotta dell'input con il segreto, messaggi tra pagina e
  iframe). La cache dei file di Pyodide potrebbe ripartire una volta (~10 MB, solo in locale). Su Safari del telefono va provato
  a mano (in CONTROLLI-A-MANO).

**B · worker con la sua CSP.** Il worker resta com'è; il server manda `pyworker.js` con una CSP sua: `connect-src` limitato a
`/vendor/pyodide/` e `/api/code/stdin/`.
- Pro: pochi cambiamenti; input, numpy e matplotlib restano identici.
- Contro: un solo livello di difesa. Il worker ha ancora il cookie e la stessa origine: se il browser non applica bene la CSP del
  worker (versioni vecchie di Safari), si torna al problema. Ogni rotta futura sotto un percorso permesso è raggiungibile.

**Prova nuova (in entrambi i casi), in Chrome:** un programma con `import js` prova `js.fetch('/api/export')`, l'XHR sincrono, un
POST e `DELETE /api/trash`. Tutti devono fallire, il cestino e i dati restano uguali, e nel registro della copia di prova non
arriva nessuna richiesta all'API (a parte l'input). Più le prove che ci sono già: numpy, matplotlib, `input()` e Salva.
Aggiorno la guida del laboratorio codice (`static/docs/guida-laboratorio-codice.html`, poi il PDF con `strumenti/crea-guida-codice.py`).

### S7 · le eccezioni e perché
- Ovunque: `X-Frame-Options: DENY` + `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, in un
  unico `end_headers()` del gestore. Dove c'è già una CSP (file non fidati, pagina di stampa) aggiungo `frame-ancestors`.
- **Eccezione 1, `/api/files/…`:** il visore dei PDF e delle immagini (`viewer.js`) li mostra in un iframe dell'app. Lì uso
  `SAMEORIGIN` / `frame-ancestors 'self'`, altrimenti il visore si rompe.
- **Eccezione 2, la pagina sandbox di Pyodide (soluzione A):** va incorniciata dall'app, quindi `frame-ancestors` con l'origine
  dell'app (non `'none'`).
- **Referrer-Policy: propongo `same-origin` invece di `no-referrer`.** Con `no-referrer` Chrome manda `Origin: null` su ogni
  POST/PUT/DELETE, anche verso la stessa app (regola della specifica Fetch). Il controllo `same_origin()` (fix C1) le
  rifiuterebbe tutte, e l'app smetterebbe di salvare. Con `same-origin` il referrer non esce mai verso altri siti (stessa
  protezione per la privacy) e l'Origin resta normale. Non c'entra Pyodide.

### S8 · come
Il server accetta l'intestazione `X-LS-Auto: 1` sulle richieste automatiche (meteo, widget, loadAll, controllo della sessione):
queste valgono solo se la sessione è viva, ma **non** la rinnovano. La scadenza c'è già in `valid_session` e scatta anche lato
server. Nella pagina, con PIN e blocco attivi: quando la pagina diventa nascosta copro subito il contenuto (classe su `body`,
anche l'anteprima del telefono non mostra i dati). Al ritorno tolgo la copertura solo se il server conferma la sessione,
altrimenti compare il PIN.

### D7 · la regola di «Unisci» (te la mostro prima, come chiesto)
- **Righe con `updated_at`** (eventi, attività, obiettivi, esami, argomenti, collegamenti, cartelle, materiali, mappe, schede,
  palazzi, stanze, postazioni, conversazioni, allegati): se l'id manca la riga si aggiunge. Se c'è già, si tiene **la più recente**:
  la riga del file sostituisce quella di qui solo se il suo `updated_at` è strettamente più nuovo; a parità resta quella di qui.
- **Registri** (valutazioni delle schede, collegamenti tra schede): solo aggiunte di quello che manca, mai sostituzioni. Così
  l'ordine di inserimento (M10) non cambia.
- **Diario del giorno** (umore, energia, focus, nota; non ha `updated_at`): un giorno che manca si aggiunge; in un giorno che c'è
  si riempiono solo i campi vuoti.
- **Messaggi delle chat:** come oggi, solo per le conversazioni nuove. In più si tiene il campo `thinking`, che oggi si perde.
- **Impostazioni:** solo le chiavi che mancano qui (nome, città, tema, widget, studio, memoria, ai…). Unica aggiunta: le
  **categorie** degli eventi importati che qui non esistono vengono aggiunte all'elenco, altrimenti quegli eventi diventano orfani (U10).
- Minuti di utilizzo: come oggi (il massimo).
- Alla fine il messaggio dice «N aggiunti, M aggiornati perché più recenti nel file, K tenuti come erano». «Sostituisci» non cambia.

---

## Fasi

**Fase 1 · Sicurezza.** Prima L1 (secondo la scelta), poi S7, S5, S8, U11, X6, S3 (`db.clean_security` e controlli di tipo per
città e categorie, usati sia da `PUT /settings` sia dall'importazione), B4 (un solo `db.tx()`), B5 (`db.inside`), B10, B7, L11, L12
(code limitate e byte contati nei lettori; CPU e memoria sommate su tutti i discendenti con `_discendenti`/`misura`; tetto alla
cartella temporanea; `pulisci_orfani` solo per processi avviati dopo il server e con l'eseguibile della corsa), S4, B6.
B8 e **SECURITY.md** nella radice: cosa protegge l'app, cosa no (rete di casa, http, Python nel browser), come segnalare
(Private vulnerability reporting di GitHub). File: `server.py`, `db.py`, `coderun.py`, `static/js/codelab.js`, `pyworker.js`, nuovi
`static/pysandbox.html` + `static/js/pysandbox.js`, `app.js`, `settings.js`, la guida del codice, `test_sicurezza.py`, `test_coderun.py`, `test_interfaccia.py`.

**Fase 2 · Dati e robustezza.** D5 (dopo il ripristino riporto i file mancanti da `trash-files`, poi da `.eliminati/<data>` dal più
recente, con `_move_file`, `_mem_move`, `_all_move`), D6 (salto e rimetto a posto i file usati da righe vive, con la mappa
`FILE_MEMORIA`), D7 (regola qui sopra), L13 (`replace_stored` sotto `WRITE_LOCK`), A5 (scrittura del prompt nel try, errore chiaro
in italiano), B11 (`Object.hasOwn` e tetti), B12 (tetto totale per l'API Anthropic; tetto al prompt di sistema, oppure il file se la
CLI lo permette), B9 solo segnato.

**Fase 3 · Laboratori e prestazioni.** L3, L5, L7, L8, L9, F12, F16, A8 (ridisegno al massimo ogni 100 ms, render finale garantito,
`releasePlots()` in `visual.js` con `Plotly.purge` e `unobserve`), I14 solo dove il guadagno è chiaro.
Ogni correzione numerica (F16, L7) viene confrontata con la soluzione esatta in `tests/js/`.

**Fase 4 · Interfaccia e telefono.** U4, U6, U7 (wrapper unico con toast d'errore in `util.js` + `unhandledrejection` di riserva),
U8 (si allarga il blocco `@media (max-width:860px),(pointer:coarse)` in fondo ad `app.css`), U9 (`100dvh` con riserva `100vh`,
piè del modale fisso, zona sicura), U10, U12, U13, I6, I10, I11, W11, W12, M11, M12, X8.
Controllo a 320, 390 e 1440 px, tema chiaro e scuro, icone Opaco e Vetro: estendo `TuttePagine` con la dimensione Opaco/Vetro
e `TelefonoA320.campi_piccoli` con i campi di U8; screenshot a mano delle pagine principali.

**Fase 5 · Controllo finale.** `strumenti/prova-tutto.command` completo (con Chrome), anche a gruppi: zero prove rosse. Le prove
`[BUG]` dei punti chiusi perdono l'etichetta. Ricerca (esclusi `data/` e `backup-stile/`) di chiavi vere, IP della tua rete
(confronto con l'indirizzo vero del Mac), percorsi personali, nomi ed email. Da una prima ricerca: solo chiavi finte nelle prove;
«cartella con spazi nel nome» in `LEGGIMI.md:145` e `CONTROLLI-A-MANO.md:9`; «Francesco»/«Politecnico» in `CLAUDE.md`, nei rapporti e come
nome d'esempio nelle prove; `192.168.1.X` come esempio in `test_sicurezza.py`. Ti mostro l'elenco e decidi tu cosa cambiare.
Nota: la storia git di questa cartella contiene la tua email come autore; se pubblichi dalla copia `life-suite-github` non esce.
Aggiorno i rapporti (✅ corretto (fase N) oppure «lasciato» con il motivo), `LEGGIMI.md`, `tests/MAPPA.md`, `CONTROLLI-A-MANO.md`,
`../Come-funziona-la-Life-Suite.md` (B17). In fondo a `PIANO-PUBBLICAZIONE.md`: riassunto per il README ed elenco dei tuoi
controlli a mano. Commit «Pronta per la pubblicazione».

## Verifica
- Dopo ogni modifica: `.venv/bin/python tests/esegui.py` (tutte, ~10 min); durante il lavoro i gruppi toccati (es. `sicurezza coderun interfaccia`).
- Ogni punto corretto ha la sua prova nuova, controllata anche contro il file di prima (lì fallisce, ora passa).
- Le prove usano la copia sulla porta 8799 con dati finti; il server vero si riavvia solo a prove verdi, con la procedura del CLAUDE.md.
- Controlli a mano (Safari del telefono per L1, S8 e U9) aggiunti a `tests/CONTROLLI-A-MANO.md`.

---

## Avanzamento

| Data | Fase | Cosa | Commit |
|---|---|---|---|
| 9/12/2026 | 0 | Verifica dei punti aperti e piano approvato | – |
| 9/12/2026 | 1 | Sicurezza: L1, S5, S7, S8, U11, X6, S3, B4, B5, B10, B7, L11, L12, B8, S4, B6, SECURITY.md, guide | «Pubblicazione, fase 1: sicurezza» |
| 9/12/2026 | 2 | Dati e robustezza: D5, D6, D7 («più recente vince»), L13, A5, B11, B12; B9 solo segnato chiuso | «Pubblicazione, fase 2: dati e robustezza» |
| 9/12/2026 | 3 | Laboratori e prestazioni: L3, L5, L7, L8, L9, F12, F16, A8, I14 | «Pubblicazione, fase 3: laboratori e prestazioni» |
| 10/12/2026 | 4 | Interfaccia e telefono: U4, U6, U7, U8, U9, U10, U12, U13, I6, I10, I11, W11, W12, M11, M12, X8 | «Pubblicazione, fase 4: interfaccia e telefono» |
| 10/12/2026 | 5 | Controllo finale: giro completo delle prove, etichette `[BUG]` tolte, rapporti e guide allineati, ricerca di dati personali (elenco mostrato, decisioni dopo), B17 | «Pubblicazione, fase 5: pronta per la pubblicazione» |

### Note per chi riprende
- **Porta delle prove.** Il 9/12 la 8799 era occupata dal server dimostrativo del video (`video/.demo-dati`), che non è stato
  chiuso. Le prove sono state lanciate con `LS_PROVE_PORTA=8798 .venv/bin/python tests/esegui.py` (stessa copia finta, solo
  un'altra porta). Se la 8799 è libera, basta il comando normale.
- **Fase 1, cose da sapere.** Il cookie si chiama `ls_session_<porta>` (S4): dopo il riavvio ogni dispositivo chiede il PIN una
  volta. Python gira in `static/pysandbox.html` (iframe `sandbox="allow-scripts"`, worker classico da un blob, `import()`
  dinamico di Pyodide); l'input passa da `/api/code/stdin/<segreto>/wait`, l'unica rotta senza sessione. B4 non ha una prova
  sua (è una sola transazione, verificata a lettura); U11 ha la prova lato server, la conferma nella pagina è nei controlli a mano.
- **Fase 2, cose da sapere.** `restore_backup(name, esito=None)` rimette i file con `db.recupera_file_mancanti()` (usata anche da
  `purge_trash`, D6). «Unisci» (`db.import_all`, `_esito_unione`, `_unisci_giorno`, `_categorie_mancanti`) restituisce in più
  `aggiunti`, `aggiornati`, `tenuti` (solo in modalità «Unisci»). `test_modelli` usa «Sostituisci» per le impostazioni importate
  (con «Unisci» restano quelle che ci sono). `tests/test_interfaccia.py`: `ConChrome` registra la pulizia con `addClassCleanup`,
  così una classe figlia che fallisce in `setUpClass` non lascia il server di prova acceso (prima occupava la porta per tutte le
  classi dopo).
- **Prove un po' instabili sotto carico (non legate al codice).** In una corsa `SchedeEFinestre` ha fallito in `setUpClass` e
  `ClaudeNonDisponibileChrome › impostazione del modello di riserva` ha dato timeout: da sole passano, e la corsa completa
  successiva è verde (1061).
- **Fase 3, cose da sapere.** Solo JavaScript: il server non si è dovuto riavviare. L3: `L.haModifiche(lingua)` in `codelab.js` +
  `confirmBox`. L5: `trovaPosto` non cerca collegamenti oltre 2.000 caratteri per riga. L7: dopo la soluzione, per ogni operazionale si
  fissa l'uscita a 1 V con i generatori spenti e si guarda il segno di V+ − V− (positivo = retroazione positiva = avviso). L8: `libera` di
  `createStage` in `circuit3d.js`. L9: `readMoleculeFile` lancia `MolError`. F12: `sivede()` in `fislab.js` (se non si vede non parte,
  parte appena compare). F16: `phi(u)`/`psi(u)` con `expm1`, `log1p` e serie in `scene/proiettile.js`. A8: ridisegno della risposta al
  massimo ogni 100 ms (`RIDISEGNO_MS` in `ai.js`, timer annullato prima del disegno finale) e `releasePlots()` in `visual.js`. I14:
  `scritture` in `store.js` (le scritture invalidano la copia dei palazzi, 30 s al massimo) e «Mostra altre» che accoda le righe.
  Nuova prova: `tests/js/prestazioni.test.js`. La borsa non è stata toccata (una richiesta per widget resta com'è).
- **Fase 4, cose da sapere.** Python cambiato (server riavviato): `db.cambia_categorie` + `categorie_cambio` in `PUT /api/settings` (U10),
  `memoria.py` (M11: `resolve` e `sync_mentions` confrontano con `_key`, titoli nuovi senza `[ ]`), `palazzi.misure_immagine` (M12),
  `borsa.pota_cache`/`CACHE_MAX` (X8). Pagina: `scrittoAMeta()` in `app.js` (U4), `saveDay` accumula le modifiche (U6),
  `erroreInToast`/`sicuro`/`ascoltaErroriNonGestiti` in `util.js` (U7: i gestori senza `catch` che avevano un pulsante sono avvolti
  in `sicuro`, per gli altri c'è la rete di sicurezza `unhandledrejection`), `fineSuggerita` in `forms.js` (U13), `pulisciOpzioni`
  in `widgets.js` (W11), meteo con un solo scaricamento per città e «dati di N min fa» in `pages/suite.js` (I6, W12), grafico di borsa
  (I11), CSS in fondo ad `app.css` (U8: tutti i campi a 16 px sotto gli 860 px o con il tocco; U9: `100dvh`, zona sicura) e `.rip-badge`
  (I10). Prove nuove: `tests/js/interfaccia4.test.js`, `FaseQuattroInterfaccia` e `TelefonoA320.test_6/7` in `test_interfaccia.py`,
  `TuttePagine` anche a 320 px e con le icone Vetro, e in Python `TitoliEMaiuscole`, `MisureDelleFoto`, `CacheLimitata`,
  `CategorieCambiate`. Nelle prove di Chrome `Page.addScriptToEvaluateOnNewDocument` accorcia il ridisegno «del minuto» (60 s → 300 ms).
- **Fase 5, cose da sapere.** Il primo giro completo (1176 prove, 12 minuti) ha dato **una** prova rossa: `FaseQuattroInterfaccia › categoria
  rinominata e tolta` (U10), a volte sì e a volte no. Non era solo la prova: rinominando una categoria e premendo «Togli» entro mezzo
  secondo, il salvataggio ritardato dei nomi partiva dopo e rimetteva la categoria tolta. Corretto con `debounce(...).flush()` in
  `util.js` (usato da `settings.js` prima di togliere o aggiungere una categoria); la prova ora rinomina davvero (prima «Università» era già
  il nome della prima categoria, quindi non cambiava niente) e c'è `test_3b_categoria_rinominata_e_tolta_subito`, che sul codice di prima
  fallisce. Le prove `[BUG]` hanno perso l'etichetta (nessuna è rossa). I rapporti hanno ✅ con il numero di fase; B13–B16 restano
  «lasciato». B17: le tre frasi («Python isolato», «512 MB», «Unisci») sono vere; Octave non compare più in CLAUDE.md.
  `pubblicazione-automatica.command` (nella cartella sopra) non è in esecuzione e non serve più.

## Dati personali: cosa ho trovato (esclusi `data/` e `backup-stile/`)
Nessuna chiave vera, nessun token, nessuna email tua nel codice (solo il nome dell'autore di CodeMirror nella sua licenza). Da decidere:
1. `LEGGIMI.md:9`: l'esempio `http://192.168.1.X:8790` è **l'indirizzo vero del tuo Mac in casa** (rete privata, non raggiungibile da fuori, ma meglio `192.168.1.X`).
2. `LEGGIMI.md:155` e `tests/CONTROLLI-A-MANO.md:9`: «cartella con spazi nel nome» (nome della tua cartella). Il primo rimanda a `Come-funziona-la-Life-Suite.md` (nella copia pubblica sta in `docs/`).
3. «Francesco» / «Politecnico di Torino»: `CLAUDE.md:3`, `tests/PIANO-PUBBLICAZIONE.md`, `tests/RAPPORTO*.md`, `static/docs/guida-memoria.html:222`
   («la strada per il Politecnico», frase d'esempio per i palazzi della memoria) e come nome finto nelle prove (`test_db.py`, `test_ai.py`).
4. `tests/test_sicurezza.py`: `192.168.1.x` come indirizzi d'esempio (non sono il tuo): vanno bene.
5. Storia git di questa cartella: 25 commit con la tua email come autore. La copia `../life-suite-github` ha già la sua storia e un `LICENSE` (MIT, a tuo nome).

## Riassunto per il README (da incollare se serve)
> **Sicurezza e robustezza.** Il server ascolta solo sul computer; dalla rete di casa serve un PIN (consigliato un PIN anche in locale),
> con blocco automatico, cookie per porta e intestazioni di protezione. Il Python del laboratorio codice gira in una cornice isolata
> (senza sessione, senza rete); C e C++ in una sandbox di macOS con limiti di tempo, memoria, output e disco. L'importazione è
> «tutto o niente», «Unisci» tiene la riga più recente, il ripristino dei backup rimette anche i file, e i file in uso non si cancellano.
> Oltre 1.170 prove automatiche (Python e Chrome senza schermo) coprono server, dati, AI finta, laboratori e interfaccia, anche a 320 px.
> Cosa **non** protegge: una rete di casa non fidata (http, PIN in chiaro), e un Mac con altri utenti. Vedi `SECURITY.md`.

## I tuoi controlli a mano (non automatizzabili)
Sono in `tests/CONTROLLI-A-MANO.md`, nelle sezioni «Pubblicazione, fase 1», «fase 3» e «fase 4». I più importanti, da fare prima di pubblicare:
1. **iPhone/Safari, Python (L1):** Laboratorio codice con `input()`, numpy, matplotlib e Salva; e un programma con `js.fetch("/api/export")` deve fallire.
2. **iPhone, blocco automatico (S8):** con PIN e blocco a 1 minuto compare il PIN; l'anteprima delle app è coperta.
3. **iPhone, campi e finestre (U8, U9):** nessuno zoom toccando un campo; «Salva» resta visibile con la tastiera.
4. Rimozione del PIN (U11) solo dal Mac, con conferma; il visore PDF dei materiali (S7) si apre.
5. Categorie rinominate e tolte (U10), timer che suona dopo una ricarica (U12), eventi a mezzanotte (U13).
6. Prima di pubblicare dalla copia `../life-suite-github`: controlla che `data/`, `backup-stile/` e `.claude/` non ci siano (il `.gitignore` li esclude).
