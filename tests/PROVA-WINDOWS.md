# Prova su Windows

Tutto il lavoro per Windows è stato scritto e provato **sul Mac**: gli script `.bat`, i percorsi, il Job Object e i
compilatori sono verificati con prove che li simulano (`tests/test_windows.py`, ~70 prove), ma nessuno li ha mai visti
girare su un Windows vero. Questa lista è per il PC vero. Spunta ogni riga; se una non torna, scrivi cosa hai visto
(testo esatto della finestra nera, o `data\server.log`) e lo sistemiamo.

Le righe sono in ordine: se la 1 non va, le altre non hanno senso.

**Prima di cominciare.** Usa una copia pulita: scarica lo ZIP dal repository (o copia la cartella **senza `data\` e
senza `.venv\`**) in una cartella qualsiasi, magari con spazi e lettere accentate nel percorso, per esempio
`C:\Users\Nome\Desktop\Prova Life SuiteU\`. Così provi anche il caso peggiore e non tocchi i dati veri.

## 1. Primo avvio

- [ ] **Estrai e avvia.** Tasto destro sullo ZIP → *Estrai tutto*; doppio clic su `avvia.bat`.
      Atteso: SmartScreen «Windows ha protetto il PC» → *Ulteriori informazioni* → *Esegui comunque*. Si apre una finestra
      nera con titolo «Life SuiteU», crea `.venv`, installa le librerie (anthropic, certifi, pypdf), dopo qualche secondo si
      apre il browser su `http://localhost:8790`.
- [ ] **Accenti nella finestra.** I messaggi si leggono bene (à è ì ò ù, «»), senza simboli strani. *(Verifica `chcp 65001`.)*
- [ ] **Una seconda volta.** Chiudi la finestra, rilancia `avvia.bat`: parte in pochi secondi (niente reinstallazioni).
- [ ] **Già acceso.** Con la Life SuiteU accesa, doppio clic su `avvia.bat` di nuovo: apre solo la pagina e lo dice, senza un
      secondo server (nessun errore di porta).
- [ ] **Porta occupata.** Con la Life SuiteU spenta, occupa la 8790 (per esempio `python -m http.server 8790` in un'altra
      finestra) e lancia `avvia.bat`: dice in italiano che la porta è usata da un altro programma, non si blocca.
- [ ] **Chiusura.** Ctrl+C o chiudi la finestra: il server si ferma e la porta si libera (`netstat -ano | findstr 8790` vuoto).

## 2. Python che manca

- [ ] Su un PC (o un utente) senza Python, oppure disattivando gli alias in *Impostazioni → App → Impostazioni avanzate
      delle app → Alias di esecuzione app* (python.exe, python3.exe) e togliendo Python dal PATH: `avvia.bat` dice
      che serve Python 3.10 o più, apre python.org e aspetta un tasto. *(Verifica che lo «stub» del Microsoft Store non
      venga scambiato per Python.)*
- [ ] Con Python 3.9 o più vecchio: stesso messaggio, «troppo vecchio».
- [ ] Con Python installato **senza** «Add python.exe to PATH»: funziona lo stesso tramite `py -3`.

## 3. Avvio automatico

- [ ] `avvio-automatico-attiva.bat`: dice che è attivo e avvia subito il server se non c'era. Nessuna finestra nera
      restante, nessuna richiesta di amministratore.
- [ ] Premi Win+R, scrivi `shell:startup`: c'è il collegamento «Life SuiteU».
- [ ] **Riavvia il PC** e accedi: dopo qualche secondo `http://localhost:8790` risponde, senza finestre. Se non risponde,
      leggi `data\server.log`.
- [ ] Il Gestore attività mostra `pythonw.exe` (non `python.exe`).
- [ ] `avvio-automatico-disattiva.bat`: il collegamento sparisce e i dati restano. Al riavvio dopo non si accende più.
- [ ] Con il server già acceso da `avvia.bat`, attiva e disattiva: nessun errore di porta.

## 4. L'app in generale

- [ ] **Impostazioni → Sistema (o dove compare il nome):** i testi dicono «PC», non «Mac» (controlla Impostazioni, Studio,
      messaggi dell'AI).
- [ ] **Dati.** Crea un esame e un materiale con un nome con accenti e un punto o spazio in fondo
      (`Analisi 1.` → diventa `Analisi 1`); si apre e si scarica. Prova un nome come `con` o `aux.txt`: l'app lo rifiuta o lo
      rinomina senza errori.
- [ ] **Backup.** Impostazioni → Backup: crea un backup, esportalo, importalo in una copia nuova. Tutto torna, tranne le
      chiavi (restano solo sul computer) e il consenso C/C++ di Windows (lo chiede di nuovo).
- [ ] **Tema, widget, Agenda, Secondo cervello:** una occhiata rapida a tutte le pagine; nessun errore in console (F12).

## 5. Intelligenza artificiale

Prova solo quello che hai:
- [ ] **Claude Code** installato (`claude` nel PATH, sia come `claude.exe` sia come `claude.cmd` di npm): Impostazioni → AI lo
      trova. Una domanda al tutor risponde. Prova un prompt lungo (tutor con molti materiali): niente errore di «riga di comando
      troppo lunga».
- [ ] **API Anthropic / Gemini** con la tua chiave: risposta normale.
- [ ] **Ollama** (la RTX 4060 è l'occasione): la memoria del PC è letta bene (Impostazioni → Modelli locali mostra circa 16 GB),
      i modelli consigliati sono quelli giusti per 16 GB, una domanda risponde.
- [ ] **PDF con Ollama (pypdf).** Allega un PDF di testo a una chat con un modello locale: il modello ne vede il testo.
      Un PDF con password: dice «protetto». Un PDF scansionato (solo immagini): dice che non c'è testo.
      Se l'installazione di `pypdf` fosse fallita, l'app lo dice e il resto funziona.
- [ ] **Indici dei materiali (pypdf).** Carica un PDF di testo con i segnalibri, uno di sole immagini (scansione) e uno con password in
      un esame; Impostazioni → Intelligenza artificiale → «Prepara gli indici»: il primo diventa «pronto» (con pagine e sezioni, le stesse
      dei segnalibri), la scansione «senza testo», quello con password «protetto». Percorsi con spazi e accenti (cartella dell'utente) vanno
      bene. Un PDF grande (più di 100 pagine): l'app resta reattiva mentre gli indici si fanno e «Ferma» li ferma. Poi all'Assistente:
      «Fammi un piano di studio per i miei esami» nomina capitoli e materiali veri, con «Ho usato gli indici di N materiali su M».

## 6. Laboratori (senza C/C++)

- [ ] **Circuiti, Molecole, Fisica:** una scena ciascuna, con il 3D che si muove.
- [ ] **Python** nel Laboratorio codice (Pyodide: serve internet la prima volta): `print`, `input()`, un grafico matplotlib.

## 7. C e C++: consenso

- [ ] **Spento di base.** Laboratorio codice con un programma C: in alto la riga rossa «Windows: i programmi C e C++ non sono
      isolati… Sono spenti»; premendo Avvia compare un avviso e il programma **non parte**.
- [ ] **Accensione.** Impostazioni → Laboratorio codice: c'è l'avvertenza in rosso («possono leggere i tuoi file e usare la
      rete») e l'interruttore «Consento a C e C++ di girare su questo PC». Accendendolo chiede conferma; dopo, «Acceso il
      <data>».
- [ ] **Dopo.** Il laboratorio mostra solo la targhetta «C/C++ senza isolamento» accanto a Editor; Avvia compila ed esegue.
- [ ] **Spegni** l'interruttore: C e C++ smettono di partire, Python no.
- [ ] **Da un altro dispositivo** (telefono con PIN sulla rete): l'interruttore è disabilitato, C e C++ non partono da lì.

## 8. C e C++: compilatori

Prova quelli che hai. Impostazioni → Laboratorio codice dice quale compilatore ha trovato (nome e versione).

- [ ] **Nessun compilatore:** messaggio chiaro che rimanda alla guida (pagina «Installare il compilatore → Windows»).
- [ ] **MinGW-w64** (MSYS2: `pacman -S mingw-w64-ucrt-x86_64-gcc`; oppure w64devkit): trovato anche **senza** essere nel PATH
      se sta nelle cartelle usuali (`C:\msys64\ucrt64\bin`, `C:\w64devkit\bin`). «Hello world» in C e in C++ compila ed
      esegue. Un errore di sintassi mostra la riga giusta, evidenziata nell'editor. *(Verifica `-static`: nessun errore per
      DLL mancanti.)*
- [ ] **LLVM/clang** (`winget install LLVM.LLVM`): stessa prova.
- [ ] **Visual Studio Build Tools** (carico «Sviluppo di applicazioni desktop con C++»): trovato anche da una finestra
      normale (usa vswhere e `vcvars64.bat`); compila; un errore di sintassi viene mostrato come `file:riga:colonna: error:`.
- [ ] **Modalità studio** (sanitizer): se il compilatore non la supporta, la nota lo dice («senza Modalità studio»).
- [ ] **Input interattivo:** un programma con `scanf`/`cin` aspetta e legge quello che scrivi nella console.

## 9. C e C++: i limiti del Job Object

Programmi da incollare nel laboratorio (C). L'esito atteso è nella console del laboratorio.

- [ ] **Ciclo infinito** `while(1){}`: dopo il «Limite di calcolo» (10 s di CPU di base) si ferma e dice che il tempo è finito.
- [ ] **Attesa lunga** (`getchar()` senza scrivere niente): non conta come tempo di calcolo; il pulsante Ferma lo chiude subito.
- [ ] **Troppa memoria:** `for(;;) malloc(100*1024*1024)` riempiendo la memoria: si ferma con un messaggio sulla memoria, il PC
      resta reattivo. *(Verifica che `PeakJobMemoryUsed` sia letto e il tetto rispettato.)*
- [ ] **Altri processi:** `system("notepad")` o `system("calc")` (anche `CreateProcess`): **non** si apre nulla; il programma non
      riesce a lanciare altri programmi. *(Verifica ActiveProcessLimit=1.)*
- [ ] **Crash:** `int *p=0; *p=1;` → il messaggio spiega «violazione di accesso» (codice `0xC0000005`) e non una finestra di Windows
      «Il programma ha smesso di funzionare» che resta aperta.
- [ ] **Divisione per zero:** `int a=0; printf("%d",1/a);` → messaggio sul codice `0xC0000094`.
- [ ] **Ferma e chiusura:** avvia un ciclo infinito, premi Ferma; poi chiudi il browser durante una corsa: nel Gestore attività non
      resta nessun `a.exe`/`programma.exe`.
- [ ] **Spegnere il server durante una corsa** (Ctrl+C nella finestra nera): il programma sparisce con il server
      (`KILL_ON_JOB_CLOSE`).
- [ ] **Uscita normale con un codice** `return 3;` → «uscito con codice 3».
- [ ] **Cartella temporanea:** dopo una corsa non restano cartelle `ls-code-*` in `%TEMP%`.

**Cosa NON è protetto (è voluto, vedi SECURITY.md)** — prova, a titolo di conoscenza, sapendo che *funzionano*:
- [ ] Un programma che apre `C:\Users\<tu>\Desktop\qualcosa.txt` e lo stampa **riesce** a leggerlo.
- [ ] Un programma che apre una connessione di rete (per esempio `ping` non, ma una socket TCP) **riesce**.
      È per questo che C e C++ sono spenti finché non li accendi tu. Se invece una di queste due cose *non* funziona, va bene lo stesso.

## 10. Dispense e PDF

- [ ] **Dispensa in PDF** (Studio → una dispensa → PDF): usa Chrome o Edge senza finestra e salva il file; si apre bene, con formule e
      accenti. Prova anche con **solo Edge** installato (è il caso normale su Windows).
- [ ] Con il browser già aperto (Edge o Chrome in uso): la dispensa si crea lo stesso, e dopo non resta una cartella temporanea
      piena in `%TEMP%`.
- [ ] Una guida (Impostazioni → Guide) si apre.

## 11. Le prove in automatico

**Sul PC.** `strumenti\prova-tutto.bat` (doppio clic): lancia i gruppi che girano su Windows (`db conversazioni allegati palazzi
memoria widget borsa nome windows coderun pdf server sicurezza`) su una copia con dati finti, porta 8799. Atteso: tutte verdi, ~2–4
minuti.
- [ ] Verdi. Se ne resta qualcuna rossa, copia il riepilogo (`tests\ultimo-risultato.txt`).

**Su GitHub.** Dopo aver pubblicato la copia con `.github/workflows/prove.yml`, ogni push fa partire «Prove» su due macchine vere:

| Sistema | Cosa gira | Cosa non gira |
| --- | --- | --- |
| `windows-latest` | `db`, `conversazioni`, `allegati`, `palazzi`, `memoria`, `widget`, `borsa`, `nome`, `windows`, `coderun`, `pdf`, `server`, `sicurezza`; in un passo a parte, che non fa fallire il lavoro, anche `modelli`, `fornitori`, `gemini`, `ai`, `agenda_ai` | `frontend` e `interfaccia` (Chrome con interfaccia). Alcune prove singole sono saltate (vedi sotto) |
| `macos-latest` | tutto con `--veloce` | `frontend` e `interfaccia` (Chrome con interfaccia: si fanno sul tuo Mac) |

**Correzioni dopo il primo giro (12 dicembre 2026).** Il primo giro aveva 47 rosse su macOS e 11 su Windows:

- *macOS, «La copia di prova non risponde» (47 prove).* Il server partiva ma non rispondeva in 20 s. Probabile causa: `HTTPServer`
  di Python chiama `socket.getfqdn()` (ricerca DNS inversa) quando apre la porta, e su una macchina appena accesa può durare molto.
  Ora `server.py` non la chiama; la porta si apre prima di tutto il resto, e le pulizie (allegati mai inviati, richieste a metà,
  modello di riserva che chiede a Ollama) e il primo backup partono dopo, in sottofondo. Il registro dice «Pronta in X s». Le prove
  aspettano `LS_PROVE_ATTESA` secondi (di base 20, su GitHub 90) e, se scade, mostrano le ultime righe di `server.log`. Il passo
  «Quanto ci mette il nome del computer» del workflow misura `getfqdn` sul runner: se la causa era quella, lo si vede lì.
  **Da confermare al prossimo giro:** non l'ho potuto riprodurre sul Mac (qui parte in 0,2 s).
- *Windows, fusi orari della borsa (2 prove).* Windows non ha il database dei fusi: `tzdata` è ora in `requirements.txt` (dato
  puro, licenza Apache 2.0, pacchetto ufficiale di Python). Se manca lo stesso, la borsa dice di installarlo invece di mostrare
  orari spostati.
- *Windows, «percorsi dei dati».* Era la prova: l'ultimo controllo (`a:b.txt` accettato «come su Mac») su un Windows vero è un
  percorso sul disco A:, fuori dalla cartella, e l'app lo rifiuta giustamente. L'app non rifiutava percorsi validi. Ora su
  Windows la prova controlla che sia rifiutato.
- *Windows, ricerca della città (502 invece di 429).* Era la prova, non l'app: il limite scatta prima della chiamata a internet,
  ma su Windows ogni connessione rifiutata dura circa 2 s, 31 richieste una dopo l'altra durano più di un minuto e la finestra del
  limite si svuota. Ora le richieste partono a gruppi di 8 insieme.
- *Windows, fine riga.* Un programma C che scrive «ciao\n» su Windows produce «ciao\r\n». L'app ora normalizza «\r\n» in «\n»
  nell'output dei programmi (`coderun.Decodifica`: solo su Windows, un «\r» da solo resta), così console e programmi salvati
  hanno lo stesso testo che sul Mac.
- *Windows, «claude» finto.* Funziona (un `claude.cmd` che avvia lo script Python). La prova guardava le istruzioni di sistema
  negli argomenti, ma un `.cmd` non riceve argomenti su più righe e l'app le mette nella richiesta (è voluto: vedi
  `test_prompt_di_sistema_su_windows`). Su Windows la prova le cerca lì.
- *Windows, sicurezza.* Con C e C++ spenti finché non c'è il consenso, la prova dà il consenso come farebbe la pagina prima di
  eseguire; il messaggio sul PIN usa il nome del computer del sistema («PC» o «Mac»).
- *Sandbox.* «profilo della sandbox» è di `sandbox-exec`: ora si salta fuori da macOS.

**Saltate su Windows, e perché** (nel riepilogo compaiono come «saltate»):
- `coderun`: `sandbox`, `nessun processo resta acceso`, `processo staccato senza exec viene chiuso`, `cartella temporanea con un
  tetto` (usano `fork`, `setsid` o `pgrep`), `niente shell né altre app` e `CPU dei figli conta` (sandbox di macOS), `profilo della
  sandbox` (solo macOS), `sanitizer` se il compilatore non li ha. Su Windows c'è la classe `EsecuzioniWindows` (Job Object).
- `ai`: `claude che esce subito` (script con shebang) e `interrompere chiude claude` (`os.kill(pid, 0)` su Windows manda Ctrl+C).
- I gruppi del passo «gruppi in più» non sono mai girati su un Windows vero: se il riepilogo in fondo al giro è verde, spostali
  nella riga di «Prove (Windows)»; se qualcuna è rossa, scrivi qui il motivo.

- [ ] Alla prima esecuzione **è possibile qualche rosso** per differenze dell'ambiente di GitHub (per esempio un compilatore, o
      Chrome headless per `pdf`). Guarda il passo «Prove» e il «Riepilogo delle prove» in fondo; le prove che dipendono dal
      Windows vero e non passano lì vanno annotate qui sotto con il motivo, non nascoste.
- [ ] Sul runner Windows il passo «Compilatori trovati» dice che cosa c'è: di solito `gcc` (MinGW) sì, `cl` no. Le prove di `coderun` su
      Windows (classe `EsecuzioniWindows`) girano davvero con gcc e con il Job Object: è la prova più utile che esista.

## Cosa resta da verificare (riassunto)

Cose che solo un Windows vero può dire, in ordine di rischio:

1. **Job Object**: che `ActiveProcessLimit=1`, il tetto di memoria, il tempo di CPU e la chiusura alla fine funzionino come descritto
   (sezione 9). L'avvio con `CREATE_SUSPENDED` + `NtResumeProcess` e le dimensioni delle strutture sono verificati solo per calcolo.
2. **`avvia.bat` / `prepara-windows.bat`**: `py -3` e lo «stub» di `python.exe` del Microsoft Store; `chcp 65001` con gli accenti;
   percorsi con spazi e accenti; SmartScreen.
3. **Collegamento di avvio automatico** creato con PowerShell (senza cambiare le politiche) e `pythonw.exe` senza finestra con il
   registro in `data\server.log`.
4. **Chrome/Edge senza interfaccia** per le dispense: i parametri `--print-to-pdf` e la cartella del profilo temporaneo.
5. **Compilatori**: ricerca di MinGW, LLVM, MSVC (`vcvars64.bat` da `cmd`), `-static` con gcc, diagnostici di MSVC.
6. **`claude.exe` / `claude.cmd`**: trovato e usato, prompt lunghi via stdin.
7. **`pypdf`**: si installa e legge i PDF; i PDF protetti dicono «protetto».
8. **GitHub Actions**: il primo giro di «Prove» sui due sistemi.
9. Il simbolo «✦» nella finestra nera: con alcune console può comparire come «?»; è solo estetico.

Non abbiamo provato, e non lo promettiamo: Windows 7/8, ARM, Python da Microsoft Store con percorsi lunghi (> 260 caratteri),
cartelle sincronizzate da OneDrive (spostano o bloccano i file mentre il server li usa: meglio tenere la Life SuiteU fuori da OneDrive).
