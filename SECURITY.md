# Sicurezza della Life SuiteU

La Life SuiteU è un'app **personale** che gira sul tuo computer: un server Python (solo libreria standard) e una pagina web.
Non è pensata per stare su internet né per essere usata da più persone. Questo file dice cosa protegge, cosa non protegge e
come segnalare un problema.

## Cosa protegge

- **Ascolta solo sul tuo computer.** Di base il server risponde solo a `127.0.0.1`. L'accesso dalla rete di casa si accende a
  mano (Impostazioni → PIN e sicurezza → «Accesso dalla rete», vale dal riavvio) e funziona solo se hai impostato un PIN.
- **PIN.** Salvato come hash PBKDF2-SHA256 con sale (240.000 iterazioni), con un limite ai tentativi sbagliati (per indirizzo
  e per tutta la rete). La sessione è un cookie `HttpOnly; SameSite=Strict` con il nome della porta, scade dopo il tempo di
  inattività scelto; le richieste automatiche della pagina (meteo, widget, controlli) non la tengono viva. Il PIN si toglie
  solo dal computer dove gira il server.
- **L'API risponde solo alle sue pagine.** Ogni richiesta controlla `Host`, `Origin` e `Sec-Fetch-Site`: un altro sito aperto
  nel browser non può leggere né cambiare i dati (niente CSRF, niente DNS rebinding).
- **Intestazioni di sicurezza** su ogni risposta: `X-Frame-Options` e `frame-ancestors` (nessun altro sito può incorniciare
  l'app), `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`. I file caricati si aprono con una CSP che non
  lascia girare script.
- **File.** I materiali stanno sempre dentro la cartella dei dati (controllo sui percorsi, anche con i collegamenti simbolici);
  ogni eliminazione passa dal cestino.
- **Contenuti non fidati.** Tutto quello che arriva dall'AI, dalle importazioni o da servizi esterni si mostra come testo
  (escape dell'HTML, controllo di link e colori).
- **Laboratorio codice.**
  - *Python* gira nel browser (Pyodide) dentro un iframe con `sandbox="allow-scripts"`: origine opaca, nessun cookie, una CSP
    che permette solo i file di Pyodide e la rotta dell'input (protetta da un segreto per ogni esecuzione). Un programma non
    può usare l'API dell'app né andare su internet, nemmeno con `import js`.
  - *C e C++* si compilano ed eseguono sul computer solo se la richiesta arriva dal computer stesso, dentro l'isolamento di
    macOS (`sandbox-exec`): niente rete, niente lettura dei documenti, niente altri programmi; limiti di CPU e memoria contati
    su tutti i processi, di output e di spazio nella cartella temporanea.
- **Chiavi delle API** (Anthropic, Gemini, Twelve Data): restano nel server, non arrivano mai alla pagina e non entrano nei
  backup né nelle esportazioni.

## Cosa non protegge

- **La rete di casa non è cifrata.** Con l'accesso dalla rete acceso, l'app usa `http`: PIN, cookie di sessione e dati
  viaggiano in chiaro. Usala solo su una rete Wi-Fi di cui ti fidi (casa), mai su reti pubbliche. Per uscire di casa serve
  una VPN (ad esempio Tailscale), non l'apertura di una porta sul router.
- **Chi usa il tuo computer.** Senza PIN, chiunque abbia accesso al tuo utente del Mac apre l'app; i dati in `data/` non sono
  cifrati (proteggi il disco con FileVault).
- **Python nel browser** è isolato dall'app, ma usa la CPU e la memoria della scheda del browser: un programma infinito si
  ferma con «Ferma» o ricaricando la pagina.
- **C e C++** girano davvero sul computer: l'isolamento di macOS riduce molto il rischio, ma non è una macchina virtuale.
  Esegui solo codice che capisci.
- **L'AI** riceve i testi e i file che le mandi (Claude, Gemini o un modello locale con Ollama, a tua scelta): valgono le
  regole di quei servizi.

## Segnalare un problema

Se trovi una vulnerabilità **non aprire una issue pubblica**. Usa la segnalazione privata di GitHub: nella pagina del
repository, scheda **Security** → **Report a vulnerability** (Private vulnerability reporting). Descrivi il problema, come
riprodurlo e cosa permette di fare. Riceverai una risposta appena possibile; è un progetto personale, quindi senza tempi
garantiti.
