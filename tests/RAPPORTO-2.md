# Rapporto del secondo controllo · 3 dicembre 2026

**Cosa è stato controllato.** Le parti aggiunte dopo il primo controllo (`RAPPORTO.md`):
- Laboratorio fisica;
- Suite a widget, con la borsa e l'Utilizzo;
- Memoria: schede, ripasso, collegamenti, grafo, palazzi, passeggiata e richiamo.

**Come è stato fatto.**
- **Fase 0:** la seconda parte di `MAPPA.md`, con file, tabelle, rotte e funzioni nuove e la loro copertura.
- **Fase 1:** prove automatiche nuove, nella stessa struttura di `tests/`. Non usano librerie nuove né l'AI vera, e la borsa è finta.
- **Fase 2:** cinque revisioni del codice in sola lettura, una per area (Sonnet):
  - A, sicurezza;
  - B, widget e borsa;
  - C, memoria;
  - D, fisica;
  - E, interfaccia.

  Ogni punto grave delle revisioni è stato poi rifatto a mano: in Chrome per la fisica e l'interfaccia, con Python per i dati. Dove si poteva, ne è nata una prova.

Nelle fasi 0–3 nessun file dell'app è stato modificato e `data/` non è stata letta (le correzioni dopo, nella sezione «Stato dopo le correzioni»). Sono cambiati solo `tests/`, la riga sulle prove in `CLAUDE.md` e il riepilogo di `tests/esegui.py`. Il backup è in `backup-stile/2026-12-02-prima-del-controllo-2/`.

**Prove.**
- Punto di partenza: **659 passate, 0 fallite** (5,6 minuti).
- Dopo la fase 1: **669 passate, 35 fallite** (704 in tutto, 6,4 minuti). Le 45 prove nuove sono 10 prove di controllo, che passano, e 35 prove `[BUG]`, che falliscono. Tutte le 659 prove di prima passano ancora.
- Le prove fallite sono tutte marcate `[BUG]`: ognuna mostra un problema qui sotto (colonna «Prova»). Dopo la correzione deve diventare verde.

**Come leggere le tabelle.**
- I numeri hanno lettere diverse dal primo rapporto, per non confonderli:
  - **F** = fisica;
  - **M** = memoria;
  - **W** = widget e borsa;
  - **X** = server, sicurezza e dati;
  - **I** = interfaccia.
- Colonna «Prova»:
  - ✓ = c'è una prova automatica che oggi fallisce;
  - «lettura» = trovato leggendo il codice e verificato sul codice, senza prova (la prova si aggiunge con la correzione);
  - *(da verificare)* = probabile, da confermare.
- Le righe dei file sono quelle di oggi.

**Cosa non è stato trovato.** Nessun problema di accesso dall'esterno:
- Tutte le rotte nuove passano dai controlli del primo gruppo di correzioni: nome dell'host, stessa origine, PIN, rete. La prova nuova `RotteNuove` prova le 16 letture e le 25 scritture da un altro sito, con un nome di dominio qualsiasi e dalla rete senza PIN. Tutto è rifiutato e niente cambia.
- La chiave della borsa non arriva mai alla pagina, all'esportazione o al registro, ma è nei backup (X1).

## Stato dopo la pubblicazione (10 dicembre 2026)

Tutti i punti di questa tabella sono ✅ o «deciso» (corretti nelle fasi 1–4, il numero è nella colonna del punto) (i punti B13–B16 che restano «lasciati» sono nell'altro rapporto). Nessuna prova è più marcata `[BUG]`. Piano, decisioni e prove di ogni fase:
`PIANO-PUBBLICAZIONE.md`.

## Stato dopo le correzioni (3 dicembre 2026)

Corretti in tre gruppi, ognuno con tutte le prove rilanciate; dopo i gruppi con file Python (2 e 3) il server vero è stato
riavviato con la procedura del `CLAUDE.md`:
1. **Fisica sbagliata** (solo JavaScript): F1–F9. Ogni scena toccata è ricontrollata con le soluzioni esatte da prove
   permanenti (`tests/js/fisica-controllo2.test.js`): orbite contro l'integrazione numerica con energia e momento angolare,
   lancio verticale contro la cicloide (la verifica ha trovato anche un errore del 4 % vicino alla velocità di fuga, corretto
   usando la soluzione esatta), cadute con l'aria quadratica, blocchi a contatto a tratti, selettore di velocità contro la
   cicloide esatta, campo delle cariche contro Coulomb, regole del confronto con il tutor.
2. **Chiavi e dati:** X1 (nessun backup contiene le sessioni; il backup scaricato è un .zip senza chiavi e PIN; al ripristino
   restano le chiavi di adesso), X2, M3, M4 (esportazione e backup scaricato in .zip con le immagini della Memoria;
   l'importazione accetta .zip e .json), M5, M6, M7, W1. **M8** deciso da Francesco: il registro dei ripassi resta anche
   eliminando una scheda (la prova controlla questa scelta).
3. **Tasti, doppi clic e borsa:** M1, M2, I1–I5, W2, W3, W4, W6.

Ultimo giro: **714 prove passate, 7 fallite (721 in tutto)**; le prove fallite sono tutte `[BUG]` dei punti ancora aperti (gruppo 4: F10, M9, M10, X4, X5, X7, X9).
Restano **12 punti lasciati** (segnati «lasciato: basso impatto»): I6, M11, M12, X6, X8, W11, W12, F12, F16, I10, I11, I14. (I gruppi A–F del 9 dicembre hanno chiuso gli altri: vedi «Chiusura del controllo 2» in fondo.)

---

## Critici: fisica sbagliata mostrata come giusta, chiave esposta

| # | Area | File e riga | Problema e come riprodurlo | Correzione proposta | Rischio della correzione | Prova |
|---|---|---|---|---|---|---|
| F1 · ✅ corretto (gruppo 1) | Fisica | fisica/scene/gravita.js:34-47 | **Orbita quasi da ferma presentata come «parabolica: alla velocità di fuga».** Basta portare il cursore v0 al minimo (0,001 m/s; succede sotto circa 0,24 m/s a 7000 km) o fare un lancio quasi radiale lento. Si vedono e = 1,00, v al pericentro 1,1·10¹¹ m/s e una scena lunga 6·10⁴³ s. In realtà l'energia è negativa: l'orbita è legata e il corpo cade sul pianeta in circa 388 s. Il tipo di orbita è deciso dall'eccentricità con una tolleranza fissa di 10⁻⁹, ma qui e = 1 − 10⁻¹⁴. | Decidere il tipo dal segno dell'energia (tolleranza relativa) e controllare prima l'impatto. Per le orbite legate quasi radiali, caduta radiale esatta (o integrazione). | Basso: cambia solo il caso e ≈ 1. | ✓ fisica-limiti (2) |
| F2 · ✅ corretto (gruppo 1) | Fisica, tutor | fisica/blocco.js:337-339, 358 | **Il confronto con il tutor dà per giusti risultati sbagliati del 33-50 %.** La tolleranza è mezza unità dell'ultima cifra scritta, quindi «10 m/s» vale da 5 a 15. Se l'app calcola 14,9 m/s compare la spunta verde. Allo stesso modo «100 N» accetta da 50 a 150 N. | Per i numeri interi senza decimali, tolleranza dell'1 %, oppure mezza cifra ma al massimo il 5 %. | Basso: qualche «ok» diventa «diverso» se il tutor arrotonda molto. | ✓ fisica-controllo2 |
| F3 · ✅ corretto (gruppo 1) | Fisica | fisica/scene/proiettile.js:42-54 | **Proiettile con aria quadratica: il volo lungo si ferma a metà con «tocca il suolo».** Il passo è fisso (durata/4000) e il calcolo si ferma a 400.000 passi. Esempio: m = 2,7 g, c = 3,9·10⁻⁴ kg/m, h0 = 1000 m, da fermo. Si vede t_volo = 84 s con la palla a 312 m. Valore esatto: 121,9 s. Succede quando h0 supera circa 100·m/c. | Passo scalato sulla durata stimata, e un avviso se il calcolo si tronca. | Basso. | ✓ fisica-controllo2 |
| F4 · ✅ corretto (gruppo 1) | Fisica | fisica/scene/gravita.js:123-124, 135 | **Lancio verticale legato con apogeo oltre 20 raggi.** Esempio: 11.000 m/s dalla Terra. La scena si ferma a 12,4 h con l'evento «ricade sulla superficie», mentre il corpo è a 20 raggi e sta ancora salendo. Il tempo di volo in tabella (82,8 h) è giusto, la scena e l'evento no. | Per i lanci legati il limite diventa max(20 R, 1,05 r_max). | Basso. | ✓ fisica-controllo2 |
| F5 · ✅ corretto (gruppo 1) | Fisica | fisica/scene/dinamica.js:143 | **Blocchi a contatto lanciati all'indietro (v0 < 0): energia dissipata sbagliata.** È calcolata sullo spostamento netto invece che sul cammino. Esempio: 3 + 2 kg, F = 30 N, μd = 0,2, v0 = −2 m/s. A 0,5 s si vede 1,24 J, il valore giusto è 3,69 J, e il bilancio K − K0 = W − Ed non torna. | Sommare il cammino tratto per tratto, come in `simAtwood`. | Basso. | ✓ fisica-controllo2 |
| F6 · ✅ corretto (gruppo 1) | Fisica | fisica/scene/oscillazioni.js:116-117, 210 | **Pendolo con asta a 180°, fermo.** Mostra «fa il giro completo» con ω max = 6,26 rad/s. È un equilibrio instabile: la massa resta ferma. Ci si arriva con il cursore, perché θ0 arriva fino a 180°. | Con ω0 = 0 e sin θ0 ≈ 0 il regime è «equilibrio instabile» e ω max = 0, come già fa il dipolo. | Nullo. | ✓ fisica-controllo2 |
| X1 · ✅ corretto (gruppo 2) | Dati, chiave | db.py:1065-1080 (backup), 1142 (chiavi tenute nel ripristino); server.py:1018 (download) | **I backup contengono in chiaro le chiavi e le sessioni.** Il backup è una copia intera del database, anche quello che si scarica dalle Impostazioni. Dentro ci sono la chiave di Twelve Data, la chiave dell'API Anthropic, il PIN (come impronta) e i token delle sessioni aperte: con un token si entra senza PIN. Basta condividere un backup per esporre tutto. | Dopo la copia, togliere dal file di backup le chiavi e le sessioni. Nel ripristino tenere le chiavi attuali: aggiungere «borsa» a quelle già tenute (PIN e AI). | Basso: su un Mac nuovo le chiavi vanno rimesse a mano. | ✓ BackupSenzaSegreti |

## Alti

| # | Area | File e riga | Problema e come riprodurlo | Correzione proposta | Rischio | Prova |
|---|---|---|---|---|---|---|
| F7 · ✅ corretto (gruppo 1) | Fisica | fisica/scene/lorentz.js:129-140 | **Il selettore di velocità può bloccare la pagina per minuti.** Il calcolo fa un passo ogni 1/64 di giro di ciclotrone, senza tetto. Esempio: elettrone, E = 1 V/m, B = 0,5 T, v = 2 m/s. Ho misurato 0,7 s ogni 0,1 mm di armatura, cioè circa 12 minuti con le armature di base (10 cm). Succede anche con un blocco ```fisica scritto dal tutor, a ogni apertura della chat. | Tetto ai passi (passo minimo = durata/4·10⁵), oppure l'uscita in forma chiusa dalla soluzione esatta. | Basso. | ✓ fisica-controllo2 |
| F8 · ✅ corretto (gruppo 1) | Fisica, tutor | fisica/blocco.js:358 | **Un «0» giusto del tutor viene segnato «diverso» (+100 %).** Esempio: il campo nel punto medio di due cariche uguali, dove l'app calcola 5,7·10⁻¹³ N/C per arrotondamento. | Quando il tutor scrive 0, tolleranza sulla scala della grandezza (es. 10⁻⁹·kq/r²). | Basso. | ✓ fisica-controllo2 |
| F9 · ✅ corretto (gruppo 1) | Fisica, tutor | fislab.js:361-363 (con 840, 866) | **Parametri fuori da un vincolo (μd > μs, s0 > L): restano la scena e i risultati di prima.** Compare solo una riga rossa. «Chiedi al tutor» manda i valori nuovi con i numeri vecchi presentati come «calcolati dall'app (fanno fede)». Il file salvato non si riapre. | Con un errore azzerare il moto e disattivare Play, Chiedi al tutor, Scarica e Salva. | Basso. | lettura |
| F10 · ✅ corretto (gruppo A, 9 dicembre) | Fisica | fisica/vista3d.js:84-85; view3d.js:229-232 | **Vista 3D: memoria che cresce.** A ogni cursore mosso la scena si ricostruisce senza liberare geometrie e materiali; fa eccezione solo la scena delle cariche, che ha un suo `dispose`. La memoria della scheda grafica cresce finché il laboratorio è aperto. | In `clearContent` liberare geometrie e materiali della scena, tranne quelli condivisi di `mat()`, che si liberano alla chiusura. | Medio: un materiale condiviso non va liberato due volte. | ✓ fisica-controllo2 |
| M1 · ✅ corretto (gruppo 3) | Memoria, sicurezza | memoria.js:807-819; palazzi.js:148-151, 478-482; app.js:126-136 | **Ripasso, palazzo e passeggiata prendono tutti i tasti, anche quando sopra c'è la schermata del PIN.** Il PIN non si può scrivere con la tastiera. Esc chiude il ripasso nascosto e i tasti 1-4 lo valutano. Per lo stesso motivo i tasti del ripasso non contano come attività: un ripasso fatto solo con spazio e 1-4 viene interrotto dal blocco automatico dopo 15 minuti. | All'inizio dei tre ascolti: se la schermata è nascosta (sotto il PIN), non fare niente. L'attività si registra in cattura, prima di loro. | Basso. | ✓ RipassoConIlPin |
| M2 · ✅ corretto (gruppo 3) | Memoria | memoria.js:627-639 | **Elenco delle schede: gli ascolti si moltiplicano.** Ogni ridisegno dei filtri aggiunge di nuovo gli ascolti, e succede da solo quando arrivano i tag. Invio su una riga apre due finestre. Ogni cambio di esame o di tag raddoppia le richieste e dopo una decina di cambi la pagina rallenta molto. | Collegare gli ascolti una volta sola (segno su `root`, oppure un `AbortController`). | Basso. | ✓ SchedeEFinestre |
| M3 · ✅ corretto (gruppo 2) | Memoria, dati | db.py:882-925 (`restore_trash`) | **Postazione ripristinata con la stanza nel cestino** (o stanza con il palazzo nel cestino): esce dal cestino ma non si vede da nessuna parte. Se poi si svuota il cestino con il genitore, resta orfana per sempre. È lo stesso caso di D8 del primo controllo, già corretto per gli esami. | Rifiutare con «Ripristina prima la stanza «…»» o «il palazzo «…»». | Basso. | ✓ (2) CestinoInOrdineDiverso |
| M4 · ✅ corretto (gruppo 2) | Memoria, dati | db.py:1039-1048 (esportazione), 1065 (backup), 1136 (ripristino), 1176-1181 (importazione) | **Le immagini di schede e palazzi (`data/memoria`) non sono nell'esportazione né nei backup.** L'esportazione porta solo il percorso. Su un altro Mac, o se la cartella va persa, le schede e le stanze mostrano immagini rotte. Inoltre «Unisci» accetta schede di esami che non esistono, e queste poi non si possono più modificare («Esame non trovato»). **Da decidere:** immagini dentro l'esportazione (base64: file più grande, e il limite di 20 MB dell'importazione, B10) oppure un archivio .zip. | Secondo la scelta. In importazione: saltare le schede di esami inesistenti e le immagini che non esistono. | Medio (dimensione dei file). | lettura |
| X2 · ✅ corretto (gruppo 2) | Server, dati | db.py:355-380 (`_clean`); server.py:243-244 (`send_json`), 274 (`json.loads`) | **NaN e Infinity accettati.** Arrivano da un PUT delle impostazioni (le opzioni di un widget) o da un'importazione con 1e999 in una postazione o nella stabilità di una scheda. Il server risponde con JSON non valido per il browser. Con il layout dei widget la pagina dice «Impossibile avviare» a ogni apertura; il palazzo o la scheda non si aprono più. Gli interi oltre 64 bit danno un errore 500 e l'importazione viene annullata. | Rifiutare NaN e Infinity nella lettura del JSON e in `_clean` (interi entro ±2⁵³), e usare `allow_nan=False` nelle risposte. | Basso. | ✓ (2) NumeriNonFiniti |

## Medi

| # | Area | File e riga | Problema | Correzione proposta | Rischio | Prova |
|---|---|---|---|---|---|---|
| W1 · ✅ corretto (gruppo 2) | Widget, dati | widgets-modifica.js:185-193 | **Rotazione o ridimensionamento durante un trascinamento svuota la Suite del Mac.** Se il telefono si ruota, o la finestra passa i 700 px mentre trascini, il salvataggio va al layout dell'altro dispositivo con gli id sbagliati. Succede anche con `pointercancel`. Inoltre «Aggiungi» aggiunge al dispositivo vecchio. | Ricordare il dispositivo all'inizio del trascinamento; se cambia, annullare senza salvare. | Basso. | lettura |
| W2 · ✅ corretto (gruppo 3) | Borsa | borsa.py:143-163, 356-385 | **Fonte che non risponde: «Carico…» per minuti.** I titoli si chiedono uno alla volta, ognuno con 8 s di attesa per operazione. Con 8 titoli il widget resta fermo 64 s (128 s con Twelve Data), e il server tiene occupato un filo. | Scadenza totale (circa 12 s), con i titoli rimasti segnati «fonte lenta»; saltare la fonte per un minuto dopo un timeout. | Medio-basso. | ✓ FonteLentaORotta |
| W3 · ✅ corretto (gruppo 3) | Borsa | borsa.py:147-157 | **Una risposta interrotta a metà fa fallire tutto.** Succede se la rete cade durante una risposta a blocchi: l'errore non è previsto, tutta la richiesta dà 500 per tutti i titoli e i dati salvati non si vedono. | Gestire anche gli errori di `http.client`. | Nullo. | ✓ FonteLentaORotta |
| W4 · ✅ corretto (gruppo 3) | Borsa, chiave | borsa.py:146-149, 299 | **La chiave può seguire un rinvio.** urllib segue i rinvii (302) verso qualsiasi indirizzo, anche in http, con la chiave di Twelve Data dentro l'indirizzo. Serve una fonte compromessa o un indirizzo cambiato. | Rifiutare i rinvii. | Basso: una fonte che sposta l'indirizzo darà errore. | ✓ FonteLentaORotta |
| W5 · ✅ corretto (gruppo F, 9 dicembre) | Widget | widgets.js:55-72; app.js:281-286; server.py:543-545 | **Due schede o due dispositivi: vince l'ultimo salvataggio.** Ogni salvataggio manda l'elenco intero. Inoltre lettura e scrittura delle impostazioni non sono in una sola transazione. | Ricaricare il layout entrando in modifica; meglio una revisione con risposta 409. | Medio. | lettura → ✓ widget, interfaccia |
| W6 · ✅ corretto (gruppo 3) | Widget | widgets.js:55-72; widgets-impostazioni.js:73 | **Salvataggio del layout non riuscito: la pagina non torna indietro.** Resta il layout nuovo (che sparisce alla ricarica) e il toast dice «ripristinati» o «tolto». | Rimettere il layout di prima e rilanciare l'errore. | Basso. | lettura |
| I1 · ✅ corretto (gruppo 3) | Interfaccia | palazzi.js:107-138, 371-389; memoria.js:264, 713-735 | **Doppio clic: due schermate.** Il controllo «già aperto» viene fatto prima di aspettare il server. Doppio clic su Ripassa, su un palazzo o su Richiamo apre due schermate, e nella seconda si possono valutare di nuovo le stesse schede. | Segnare «in apertura» prima degli `await`. | Basso. | ✓ SchedeEFinestre |
| I2 · ✅ corretto (gruppo 3) | Interfaccia | memoria.js:198-202, 246-247 | **⌘/Ctrl+Invio due volte nell'editor di una scheda: due schede.** | Ignorare il comando mentre il salvataggio è in corso (`unaVolta`). | Nullo. | ✓ SchedeEFinestre |
| I3 · ✅ corretto (gruppo 3) | Interfaccia | pages/suite.js:604-612 | **Attività: dopo Invio il campo resta pieno**, perché il ridisegno aspetta che tu esca dal campo. Un secondo Invio crea un doppione. | Svuotare il campo dopo l'inserimento e ridisegnare l'elenco. | Basso. | ✓ SchedeEFinestre |
| I4 · ✅ corretto (gruppo 3) | Interfaccia | widgets-modifica.js:245-254; widgets.js:76-80 | **Foglio «Aggiungi widget»: un doppio clic aggiunge due widget**, anche quelli che possono esserci una volta sola: per esempio due «Attività», con gli stessi id nella pagina. | Pulsante disattivato al primo clic; `aggiungi()` rifiuta i doppioni dei tipi unici. | Basso. | ✓ SchedeEFinestre |
| I5 · ✅ corretto (gruppo 3) | Interfaccia | app.css:2780 | **Telefono: le frecce per riordinare le stanze sono nascoste** sotto gli 860 px, e non c'è un altro modo per spostarle. | Frecce visibili, con un bersaglio di 32 px. | Basso. | ✓ SchedeEFinestre |
| I6 · ✅ corretto (fase 4) | Interfaccia | pages/suite.js:144-153 | **Due widget Meteo della stessa città: il secondo resta su «Carico il meteo…».** Inoltre dopo un errore non riprova per 10 minuti. | Ridisegnare tutti i widget della stessa città; riprovare presto dopo un errore. | Basso. | lettura |
| I7 · ✅ corretto (gruppo B, 9 dicembre) | Interfaccia | pages/suite.js:536, 581-612 | **Suite con il server spento: nessun messaggio** per focus, umore, attività, obiettivi e avanzamento, e il testo del focus si perde. Sono U7 e U6 del primo controllo, ripetuti nei widget. | Un messaggio d'errore e lo stato di prima. | Nullo. | lettura |
| M5 · ✅ corretto (gruppo 2) | Memoria, dati | memoria.py:423-431; db.py:913-916 | **Immagine di una scheda sostituita: ripristinandola non torna.** Il ricollegamento vale solo se il campo è vuoto. La voce sparisce dal cestino e il file resta in `data/memoria` senza nessuno che lo usi. | Come per le foto dei palazzi: torna sulla scheda e la nuova va nel cestino. | Basso. | ✓ CestinoDelleSchede |
| M6 · ✅ corretto (gruppo 2) | Memoria, dati | palazzi.py:160-167, 187-207 | **Foto di stanza o postazione: ripristinando la vecchia, la nuova resta orfana.** Rimane in `data/memoria/palazzi` senza una voce nel cestino. | Nel ripristino, la foto che c'era va nel cestino con una sua voce. | Basso. | ✓ CestinoInOrdineDiverso |
| M7 · ✅ corretto (gruppo 2) | Memoria, dati | db.py:909-911 | **Collegamento fatto a mano tra A e B perso.** Passi: elimina A e poi B, ripristina A e poi B. Il collegamento non torna più. | Tenere il collegamento nel cestino finché non ci sono tutte e due le schede. | Medio. | ✓ CestinoDelleSchede |
| M8 · ✅ deciso: resta così (gruppo 2: il registro dei ripassi resta, scelta di Francesco) | Memoria | db.py:604-660, 964; memoria.py:436-455, 528-565 | **Le valutazioni non seguono la scheda nel cestino** (B9 del primo controllo). Una scheda eliminata per sempre lascia le sue valutazioni nel database e nell'esportazione, e contano ancora in serie, ritenzione, «fatte oggi» e «nuove di oggi». **Da decidere:** lo studio fatto su schede poi eliminate deve contare nella serie? | Le valutazioni vanno nel cestino con la scheda, oppure si cancellano allo svuotamento. | Medio. | ✓ CestinoDelleSchede |
| F11 · ✅ corretto (gruppo C, 9 dicembre) | Fisica, tutor | ai.py:497-520 | **Un .fisica.json modificato a mano o importato manda al tutor valori falsi come «calcolati dall'app (fanno fede)».** Anche il nome della scena tra ``` e il titolo del materiale arrivano nel prompt senza controllo. | Ricalcolare i valori dal blocco, oppure segnarli «non verificati»; controllare la scena e il titolo. | Basso. | lettura → ✓ test_ai |
| X3 · ✅ corretto (gruppo B, 9 dicembre) | Server | server.py:586-600, 820-836, 929 | **Nessun limite di frequenza** per «Suggerisci collegamenti» (fino a 2 chiamate all'AI), immagine vivida, meteo con «aggiorna» e ricerca della città. Dagli altri siti sono già bloccati; resta un errore dell'interfaccia o un dispositivo con il PIN. | Riusare `borsa.Limite` e mettere al massimo 2 chiamate all'AI insieme (oltre: 429). | Basso. | lettura |

## Bassi

| # | Area | File e riga | Problema | Correzione proposta | Prova |
|---|---|---|---|---|---|
| M9 · ✅ corretto (gruppo A, 9 dicembre) | Memoria | db.py:604; memoria.py:598-605 | Due schede «Foo» (Analisi e Fisica): eliminata quella di Analisi, chi scrive [[Foo]] non si collega all'altra finché non viene risalvato. | `sync_mentions` dopo l'eliminazione. | ✓ CestinoDelleSchede |
| M10 · ✅ corretto (gruppo A, 9 dicembre) | Memoria | memoria.py:515; db.py:212 | «Annulla» nella notte del cambio dell'ora (25 ottobre): un voto delle 2:10 sembra più vecchio di uno delle 2:50, quindi viene rifiutato l'annullamento giusto (B9). | Ordinare per inserimento (`rowid`). | ✓ ConteggiEDate |
| M11 · ✅ corretto (fase 4) | Memoria | memoria.py:227, 577, 598-605, 632-637 | Titoli con `[` o `]` singoli, spazi doppi o maiuscole accentate (È): i [[collegamenti]] non si chiudono. | Vietare `[` `]` nei titoli; confronto in Python con `_key`. | lettura |
| M12 · ✅ corretto (fase 4) | Memoria | palazzi.js:62-82, 266; palazzi.py:200-207 | Foto di stanza senza misure (es. AVIF non letto): viene stirata a 16:10. Cambiando la foto con altre proporzioni, le postazioni restano nei punti di prima senza avviso. | Misure lette sul server; avviso al cambio di foto. | lettura |
| M13 · ✅ corretto (gruppo E, 9 dicembre) | Memoria | memoria.py:494; palazzi.py:52-54, 293-309 | Il richiamo nei palazzi valuta anche le schede sospese e le nuove oltre il limite del giorno; una scheda su due postazioni conta due volte in «da fare». | Filtrare le sospese, rispettare il limite e contare le schede distinte. | lettura → ✓ palazzi, memoria, interfaccia |
| M14 · ✅ corretto (gruppo E, 9 dicembre) | Memoria | memoria.js:47-50; memoria.py:279, 503 | Tra le 0 e le 4 le etichette «oggi» e «domani» sono sfasate di un giorno. Una scheda spostata in un altro esame lascia le sue valutazioni sul vecchio esame. | Giorno di studio dal server; aggiornare le valutazioni allo spostamento. | lettura → ✓ memoria, interfaccia |
| X4 · ✅ corretto (gruppo A, 9 dicembre) | Dati | db.py:1176-1181 (`import_all`) | Una scheda importata può indicare l'immagine di un'altra scheda: eliminandola, il file dell'altra va nel cestino. | In importazione accettare solo immagini esistenti e non usate da altri. | ✓ CestinoDelleSchede |
| X5 · ✅ corretto (gruppo A, 9 dicembre) | Sicurezza | palazzi.py:37-52 | La pulizia dell'SVG del tutor si aggira con tag spezzati o con `/onload=`. Oggi è innocuo, perché l'SVG si vede solo dentro un `<img>`. | Pulizia a lista bianca. | ✓ CestinoInOrdineDiverso |
| X6 · ✅ corretto (fase 1) | Sicurezza | db.py:581-588 | `mem_path` controlla il percorso senza risolvere i collegamenti simbolici. Oggi nessuna rotta ne crea. | Usare `db.inside`. | lettura |
| X7 · ✅ corretto (gruppo A, 9 dicembre) | Sicurezza | server.py:838-839 | Le immagini della Memoria si servono senza `X-Content-Type-Options: nosniff`. | `untrusted=True`. | ✓ RotteNuove |
| X8 · ✅ corretto (fase 4) | Borsa | borsa.py:105-133, 393-414 | La cache della borsa (in memoria e nella tabella) non scarta mai niente: ogni ricerca diversa resta per sempre. | Tenere le ultime 500 voci. | lettura |
| X9 · ✅ corretto (gruppo A, 9 dicembre) | Widget | widgets.js:14, 44 | Un widget di tipo «constructor» (da un layout importato) risulta «usabile»: compare un riquadro d'errore e «undefined» nelle Impostazioni. | `Object.hasOwn`. | ✓ widget-controllo2 |
| W7 · ✅ corretto (gruppo E, 9 dicembre) | Borsa | borsa.js:38, 42 | «Senza connessione» compare per qualsiasi errore (troppe richieste, titolo non trovato…); il motivo vero è solo nel suggerimento, che sul telefono non si vede. | Testo breve preso dall'avviso. | lettura → ✓ borsa-controllo2, interfaccia |
| W8 · ✅ corretto (gruppo B, 9 dicembre) | Borsa | borsa.py:356-385; borsa.js:46-62 | Un simbolo che non risponde più viene richiesto ogni minuto (con la chiave anche a Twelve Data, che esaurisce la quota in circa 13 ore). Un simbolo non valido nelle opzioni fa fallire tutti gli altri. | Memoria degli errori per 1-2 minuti; simboli filtrati nella pagina. | lettura |
| W9 · ✅ corretto (gruppo E, 9 dicembre) | Borsa | borsa.py:338-344; borsa.js:26, 38 | Gli orari di Twelve Data sono letti con il fuso del Mac. «Aggiornato alle» è l'ora del download, non quella del prezzo: a mercato chiuso il prezzo di venerdì sembra di oggi. | Fuso della borsa; mostrare l'ora dell'ultimo prezzo. | lettura → ✓ borsa, borsa-controllo2 |
| W10 · ✅ corretto (gruppo B, 9 dicembre) | Borsa | borsa.js:226-264, 276 | La chiave scritta nel campo e poi «Fatto» non viene salvata, senza avviso. «Togli» la chiave senza chiedere conferma. | Salvare o avvisare; chiedere conferma. | lettura |
| W11 · ✅ corretto (fase 4) | Widget | widgets.js:171-176; borsa.js:103, 240 | Opzioni di un widget con un tipo sbagliato (es. i simboli come testo, da un'importazione): le opzioni non si aprono e non compare nessun messaggio. | Ripulire le opzioni in `layout()`. | lettura |
| W12 · ✅ corretto (fase 4) | Widget | server.py:148-158; pages/suite.js:150-152 | Meteo: «aggiorna» non ha limite; se un aggiornamento fallisce restano i dati vecchi senza dirlo. | Limite e «dati di N minuti fa». | lettura |
| F12 · ✅ corretto (fase 3) | Fisica | fislab.js:459-461 | L'animazione continua se il laboratorio viene aperto mentre è nascosto. | Fermarla se non si vede. | *(da verificare)* |
| F13 · ✅ corretto (gruppo C, 9 dicembre) | Fisica | fisica/scene/dinamica.js:272, 288 | Giro della morte con rampa altissima e raggio piccolo (h/R oltre 18.000): la scena si tronca senza avviso. | Avviso o passo scalato. | ✓ fisica-controllo2 |
| F14 · ✅ corretto (gruppo C, 9 dicembre) | Fisica | fisica/scene/oscillazioni.js:257-261; motore.js:202 | Molla molto rigida (es. 225 Hz): i grafici x(t) e v(t) sono spezzati (troppo pochi punti). | Più punti o un avviso. | ✓ fisica-controllo2 |
| F15 · ✅ corretto (gruppo C, 9 dicembre) | Fisica | fisica/scene/rotazioni.js:88 | Scena dei dischi: la grandezza «I2» del riepilogo è I1 + I2, quindi un tutor che scrive I2 giusto viene segnato «diverso». | Rinominarla «I totale». | lettura → ✓ fisica-controllo2, fisica-meccanica2 |
| F16 · ✅ corretto (fase 3) | Fisica | fisica/scene/proiettile.js:30 | Resistenza lineare con k = b/m sotto 10⁻⁹ 1/s: perdita di cifre nelle posizioni. | `Math.expm1`. | *(da verificare)* |
| I8 · ✅ corretto (gruppo D, 9 dicembre) | Interfaccia | app.css:1125, 2440, 2575, 2709, 3185, 3232 | Zone da toccare sotto i 32 px sul telefono: pulsanti dei collegamenti, dei tag e dei periodi della borsa, righe dei Titoli medi, icone del laboratorio fisica, puntine. | Area di tocco allargata, come `.wg-mh-add`. | lettura → ✓ interfaccia (TelefonoA320) |
| I9 · ✅ corretto (gruppo D, 9 dicembre) | Interfaccia | app.css:2353, 2442, 2690, 3313, 3432 | Campi sotto i 16 px nelle parti nuove (filtri delle schede, tag, esame del palazzo, campi della fisica): Safari ingrandisce la pagina (U8). | 16 px sotto gli 860 px. | lettura → ✓ interfaccia (TelefonoA320) |
| I10 · ✅ corretto (fase 4) | Interfaccia | app.css:2512, 3156 | Contrasto basso: `.rip-badge` nel tema scuro con esami gialli, `.bs-pill` neutra nel tema chiaro. | Colori del testo per tema. | *(da verificare)* |
| I11 · ✅ corretto (fase 4) | Interfaccia | borsa.js:126, 200-204 | Grafico di borsa grande senza punti: resta su «Carico il grafico…». | Messaggio «nessun dato». | lettura |
| I12 · ✅ corretto (gruppo B, 9 dicembre) | Interfaccia | memoria.js:614, 678 | Server spento: «Failed to fetch» in inglese nell'elenco delle schede; statistiche vuote senza messaggio. | Testo italiano. | lettura |
| I13 · ✅ corretto (gruppo F, 9 dicembre) | Interfaccia | memoria.js:725; palazzi.js:114; widgets-modifica.js:210 | Nelle schermate a tutto schermo il focus non entra e non resta dentro: con Tab si finisce sotto (B16). | `inert` sul resto. | lettura → ✓ interfaccia |
| I14 · ✅ corretto (fase 3, dove il guadagno era chiaro; la borsa resta com'è) | Interfaccia | memoria.js:602-604; palazzi.js:83; borsa.js:47-62 | Prestazioni: l'elenco delle schede ridisegna tutte le righe caricate; i palazzi si riscaricano a ogni ridisegno; ogni widget di borsa fa la sua richiesta. Sul server 5.000 schede e 50 palazzi vanno bene (prove nuove). | Aggiungere solo le righe nuove; cache. | *(da verificare)* |
| I15 · ✅ corretto (gruppo B, 9 dicembre) | Interfaccia | memoria.js:240, 436, 876-891; palazzi.js:303, 346-356 | «Salva come scheda», «Suggerisci» e «Chiedi al tutor» col doppio clic fanno due chiamate all'AI. | Pulsante disattivato fino alla risposta. | lettura |
| I16 · ✅ corretto (gruppo B, 9 dicembre) | Interfaccia | palazzi.js:234, 308-314, 331 | Scrivendo il nome di una postazione e toccando subito un'altra puntina, il nome può perdersi o finire sulla postazione sbagliata. | `blur()` prima di cambiare postazione. | *(da verificare)* |

---

## Controllato e a posto

- **Sicurezza delle rotte nuove.**
  - Tutte passano da nome dell'host, stessa origine (anche le letture), PIN e rete: prova `RotteNuove`.
  - I corpi JSON hanno il tipo obbligatorio, e gli id vanno nelle query come parametri.
  - Le immagini sono riconosciute dai primi byte, hanno un tetto di 15 MB e un nome scelto dal server; niente SVG caricati.
  - Tutto il testo che arriva da utente, AI, importazioni o borsa passa da `esc`, `md` o `mathText`.
- **Borsa.**
  - Non fa da passacarte: indirizzi fissi, simboli e periodi controllati, limiti di richieste, risposta massima di 2 MB.
  - La chiave non arriva mai alla pagina, all'esportazione o al registro.
  - I widget fuori vista non fanno richieste.
- **Widget.**
  - Il server ripulisce il layout: tipi, misure, id doppi, al massimo 40 widget, opzioni oltre i 4.000 caratteri.
  - Il layout vuoto e quello predefinito funzionano, e si cambia un dispositivo alla volta.
  - Il telefono non entra in modifica scorrendo.
  - Utilizzo: un minuto conta una volta sola anche con due schede aperte; mezzanotte e ora legale vanno bene.
- **Ripasso.**
  - Il giorno di studio è corretto con l'ora legale; l'anteprima sui pulsanti coincide con la data vera.
  - Statistiche, riassunto e sessione sono coerenti, e il limite delle nuove è rispettato per esame (prova nuova `ConteggiEDate`).
  - Il voto doppio è impossibile.
  - Grafo con schede mancanti, palazzi in cascata e passeggiata con stanze vuote vanno bene (prove nuove).
  - Le finestre si aprono sopra le schermate a tutto schermo, una conferma alla volta (`modal`, `confirmBox`, `closeAbove`).
- **Dati grandi.** Sul server 5.000 schede (elenco, ricerca, sessione, statistiche, grafo, rinomina) e 50 palazzi restano sotto il secondo: prove `MolteSchede` e `MoltiPalazzi`.
- **Fisica.**
  - Ogni parametro di ogni variante al minimo e al massimo del cursore, ogni scelta e 2.856 coppie di estremi: nessun errore, nessun NaN mostrato, nessun disegno rotto. Unica eccezione l'orbita (F1). Prova `fisica-limiti`.
  - La revisione ha ricontrollato con le soluzioni esatte molle, oscillatori, Atwood, blocchi sovrapposti, curva, urti, momento angolare, Keplero, elettrostatica, condensatori, magnetismo, Lorentz e induzione.
  - Il blocco ```fisica non usa `eval` e blocca `__proto__` e `constructor`.

## Cosa propongo di correggere, in ordine (fase 4)

1. **Gruppo 1 · fisica sbagliata.** F1–F8 e F9: solo JavaScript, nessun riavvio del server.
2. **Gruppo 2 · chiavi e dati.** X1, X2, M3, M5, M6, M7, W1: Python, quindi con il riavvio del server vero.
3. **Gruppo 3 · tasti, doppi clic e borsa.** M1, M2, I1–I5, W2, W3, W4, W6.
4. **Gruppo 4 · il resto a scelta.** Medi e bassi. M4 e M8 hanno bisogno di una tua decisione:
   - **M4:** immagini nell'esportazione come base64 dentro il JSON, oppure un .zip?
   - **M8:** lo studio fatto su schede poi eliminate conta ancora nella serie?

Come per il primo controllo:
- per ogni bug corretto la prova che oggi fallisce diventa verde; dove manca (righe «lettura») ne aggiungo una;
- prima di ogni modifica: backup in `backup-stile/2026-12-02-prima-del-controllo-2/`;
- dopo ogni gruppo: tutte le prove, e il riavvio del server vero con la procedura del `CLAUDE.md` se ho toccato file Python.

Scegli tu: tutti i gruppi, solo alcuni, oppure singoli numeri (es. «F1–F8, X1, M1»).

## Chiusura del controllo 2 (9 dicembre 2026)

Punto di partenza: **926 prove passate, 7 fallite**, tutte `[BUG]` (F10, M9, M10, X4, X5, X7, X9). Backup in `backup-stile/2026-12-09-prima-del-controllo-2-chiusura/`.

**Gruppo A · prove `[BUG]` rosse.** Corretti tutti e 7; nessuna prova `[BUG]` resta rossa.
- **M9** (`db.py` `soft_delete`, `memoria.py` `sync_mentions`): dopo l'eliminazione di una o più schede, chi scriveva `[[il loro titolo]]` si ricollega a un'altra scheda con lo stesso titolo. Con più di 20 titoli (un esame intero) le schede si leggono una volta sola, non una per titolo. Prova nuova: esame intero.
- **M10** (`memoria.py` `undo`): «l'ultima valutazione» è l'ultima inserita (`rowid`), non quella con l'orario più grande.
- **X4** (`db.py` `import_all`, `_immagine_scheda_libera`): l'immagine di una scheda importata si accetta solo se il percorso è valido e nessun'altra scheda la usa. Un file che non c'è resta indicato (importazione senza le immagini): era già così e l'andata e ritorno dell'esportazione lo richiede. Prove nuove: la scheda che torna con la sua immagine la tiene; un percorso fuori da `data/memoria` si scarta.
- **X5** (`palazzi.py` `clean_svg`): pulizia a lista bianca con l'analizzatore HTML della libreria standard. Restano forme, testo e gradienti con i loro attributi; il testo non può aprire tag; niente stili, immagini, `use`, indirizzi esterni, `javascript:` né `data:`. Prova nuova con un disegno buono (viewBox, gradienti) e uno sporco.
- **X7** (`server.py`): le immagini della Memoria si servono con `nosniff`.
- **F10** (`static/js/view3d.js`, `fisica/vista3d.js`): a ogni ricostruzione della scena 3D si liberano geometrie, materiali e texture della scena di prima, tranne i materiali condivisi di `mat()`, che si liberano alla chiusura. Chi non lo chiede (circuiti, molecole) resta com'era. Prova nuova: il materiale condiviso non viene liberato e poi lo è alla chiusura.
- **X9** (`static/js/widgets.js`): un tipo di widget conta solo se è registrato davvero (`Object.hasOwn`). Prova nuova con un tipo registrato.

**Gruppo B · I7, I12, I15, I16, W10, W8, X3** (backup in `backup-stile/2026-12-09-prima-del-gruppo-B/`). Ogni punto «lettura» ha una prova nuova, controllata anche con il codice di prima (fallisce lì, passa ora).
- **X3** (`server.py`): ricerca della città 30 al minuto, «aggiorna» del meteo 6 al minuto, «Suggerisci collegamenti» e immagine vivida 12 al minuto e al massimo 2 chiamate all'AI insieme (oltre: 429 con un messaggio). Senza candidati «Suggerisci» non fa domande all'AI e non consuma il limite. Riusa `borsa.Limite`. Prove: classe `LimitiDiFrequenza` (internet chiuso con un proxy che non risponde).
- **W8** (`borsa.py`, `static/js/borsa.js`): dopo un errore la fonte (e Twelve Data) non si richiede per 90 secondi; «Aggiorna adesso» riprova subito. La pagina scarta i simboli non validi prima di chiedere (prima uno solo scritto male faceva fallire tutta la richiesta) e non richiede quelli appena falliti. Prove: server (`test_7` di `Rotte`) e Chrome (`BorsaWidget.test_7`).
- **W10** (`static/js/borsa.js`): la chiave scritta e non salvata ferma «Fatto» con un avviso; «Togli» chiede conferma. Prova: `BorsaWidget.test_8`.
- **I7** (`static/js/pages/suite.js`): umore, focus, nuova attività, spunta, eliminazione, avanzamento degli obiettivi e titolo modificato dicono «Non salvato: …» quando il server non risponde, e la pagina torna com'era (l'umore e il cursore), mentre il testo scritto resta nel campo. Prova: `ServerSpentoNellaSuite`.
- **I12** (`static/js/store.js`, `static/js/memoria.js`): «Failed to fetch» diventa «Non riesco a collegarmi alla Life Suite: controlla che sia accesa e riprova» in tutta l'app, e le statistiche della Memoria dicono «Statistiche non disponibili: …». Prova: `SchedeEFinestre.test_server_spento_messaggi_in_italiano`.
- **I15** (`static/js/memoria.js`, `static/js/palazzi.js`): «Suggerisci collegamenti», «Salva come scheda» e «Chiedi al tutor» (immagine vivida) ignorano il secondo clic finché la prima risposta non è arrivata. Prove: `SchedeEFinestre.test_doppio_clic…` e `PalazziDellaMemoria.test_7`.
- **I16** (`static/js/palazzi.js`): toccando una puntina si esce prima dal campo in cui si sta scrivendo, così il nome si salva sulla postazione giusta. Prova: `PalazziDellaMemoria.test_6` (con il testo scritto come lo scrive una persona).

**Gruppo C · F10, F11, F13, F14, F15** (backup in `backup-stile/2026-12-09-prima-del-gruppo-C/`). F10 era già chiuso nel gruppo A. Ogni prova nuova è stata controllata anche con i file di prima: lì fallisce, ora passa. Le scene toccate sono confrontate con le soluzioni esatte.
- **F11** (`ai.py` `_fisica_text`, `_titolo_attr`, `_json_nel_prompt`, `_scena_valida`): i numeri di un `.fisica.json` arrivano al tutor come «scritti nel file quando è stato salvato (NON verificati)»; per numeri certi il tutor chiede di riaprire la scena. Un file con una scena o una variante che il catalogo non conosce arriva solo come avviso. Il titolo del materiale non può chiudere l'etichetta `<materiale>` (anche per circuiti e molecole) e il JSON nel prompt non può chiudere il blocco ``` né aprire tag. Prova: `test_ai.test_file_fisica_modificato_o_importato`.
- **F13** (`fisica/scene/dinamica.js` `simGiro`): il passo dell'integrazione segue il tratto. Sulla rampa e sui tratti piani l'accelerazione è costante (RK4 esatto): bastano 20.000 passi per tratto anche con h/R = 50.000; nell'anello almeno 3.000 passi per giro. Se il calcolo si ferma prima della fine del moto, la scena lo dice. Prova: rampa con R = 1 cm e h = 500 m, blocco e sfera: ingresso nell'anello a √(2L/a) + 0,6R/v_b, velocità in basso, in cima e all'uscita contro le formule (1 su 10⁶), nessun avviso; le scene di base come prima.
- **F14** (`fisica/scene/oscillazioni.js` `simOscillatore`, `motore.js` `campiona`): la scena dura al massimo 150 periodi del moto più rapido (molla o forzante), con un avviso che dice quanto dura il moto intero; i grafici hanno almeno 30 punti per periodo (fino a 6.000) e il lavoro e l'energia dissipata almeno 60 passi per periodo. Le scene normali restano identiche (480 punti). Prova: k = 20.000 N/m, m = 10 g (225 Hz), smorzato e forzato: durata, avviso, punti per periodo, bilancio K + U = E₀ + W − E_d a metà e alla fine (1 su 10⁶), x(t) esatto.
- **F15** (`fisica/scene/rotazioni.js`, `fisica/catalogo.json`): nella scena dei dischi `I2` è il disco 2 (½M₂R₂²) e la somma è la grandezza nuova `I_tot`; il catalogo (letto anche dal tutor) lo dice nei nomi. Prova: il tutor che scrive I₁, I₂, I_tot e ω_f giusti è segnato «ok».

**Gruppo D · I8, I9** (backup in `backup-stile/2026-12-09-prima-del-gruppo-D/`). Un solo blocco in fondo ad `app.css`, valido sotto gli 860 px e con il tocco (`@media (max-width:860px),(pointer:coarse)`): sul Mac con il mouse non cambia niente.
- **I9 (campi a 16 px):** filtri delle schede (ricerca e tre menu), campo dei tag, titolo ed esame del palazzo, scheda della postazione, campi e menu del laboratorio di fisica (numeri, variante, scelte, velocità). Con meno di 16 px Safari su iPhone ingrandisce la pagina toccando un campo. Gli altri campi dell'app (modulo della scheda, impostazioni…) sono il punto U8 del primo rapporto e non sono toccati.
- **I8 (zone da toccare ≥ 32 px):** togli collegamento e togli tag (area allargata con `::after`, il disegno resta com'è); collegamenti delle schede (altezza 32); periodi del grafico della borsa (più larghi e area alta 34 px); righe dei Titoli, anche nel widget medio del telefono (altezza minima 32, l'elenco scorre); icone della scena e del pannello del laboratorio di fisica (34 px); puntine dei palazzi (area di tocco 44 px, il cerchio resta 32).
- **Prova nuova** (`TelefonoA320`, Chrome a 320 px con tocco): per ogni elemento cerca con `elementFromPoint` quanto è larga e alta l'area che risponde davvero al tocco (conta l'area allargata, non conta quella che un vicino si prende) e controlla il corpo dei campi; ogni pagina controlla anche che non si allarghi (nessuna barra orizzontale). Con l'`app.css` di prima falla tutte e 5.

**Gruppo E · M14, M13, W9, W7** (backup in `backup-stile/2026-12-09-prima-del-gruppo-E/`). Ogni prova nuova è stata controllata anche con i file di prima: lì fallisce, ora passa.
- **M14** (`static/js/memoria.js`, `memoria.py` `update_card`): «oggi» e «domani» della scheda si contano dal giorno di studio che dice il server (cambia alle 4), non dalla data del Mac. Spostando una scheda in un altro esame le sue valutazioni la seguono (limite delle nuove di oggi, statistiche e serie dei due esami). Prove: `Schede.test_scheda_spostata_porta_le_sue_valutazioni`, `SchedeEFinestre.test_scadenza_in_giorni_di_studio`.
- **M13** (`palazzi.py` `_da_fare_ids`, `memoria.py` `review`, `static/js/palazzi.js`): «da fare» e il Richiamo contano ogni scheda una volta sola (anche su più postazioni), saltano le sospese e prendono le nuove solo fino al limite giornaliero dell'esame (quante ne restano dopo quelle di oggi). Una scheda sospesa non si valuta più (errore chiaro dal server; il Richiamo non le propone e dice che sono sospese). Prove: `Palazzi.test_da_fare_conta_schede_distinte_sospese_e_limite`, `Schede.test_scheda_sospesa_non_si_valuta`, `SchedeEFinestre.test_richiamo_non_valuta_le_schede_sospese`.
- **W9** (`borsa.py` `_ts`, `static/js/borsa.js` `stato`): gli orari di Twelve Data si leggono nel fuso della borsa (`exchange_timezone`, con la libreria standard `zoneinfo`; senza fuso o con un nome sconosciuto come prima). A mercato chiuso la riga di stato dice «Ultimo prezzo ven 5 dic 17:35» (solo l'ora se è oggi) invece dell'ora del download; anche nel grafico di 1G e 5G. Aperto o misto resta «Aggiornato alle …». Prove: `OrariTwelveData`, `Rotte.test_5b…`, `borsa-controllo2.test.js`.
- **W7** (`static/js/borsa.js` `motivoBreve`): con dati vecchi la riga dice il motivo in poche parole («Senza connessione» solo se è davvero quello; poi «Troppe richieste», «Titolo non trovato», «Fonte non disponibile»…), il testo intero resta nel suggerimento. Prova: `borsa-controllo2.test.js`; `BorsaWidget.test_6` aggiornata (la fonte che dà 503 ora dice «Fonte non disponibile»).

**Punti lasciati.** Su tua indicazione gli altri punti aperti sono segnati «lasciato: basso impatto» (14 dopo il gruppo E, 12 dopo il gruppo F).

**Gruppo F · W5, I13** (backup in `backup-stile/2026-12-09-prima-del-gruppo-F/`). Ogni prova nuova è stata controllata anche con i file di prima: lì fallisce, ora passa.
- **W5** (`db.py` `widgets_rev`, `server.py`, `static/js/widgets.js`, `widgets-modifica.js`, `store.js`): il layout di ogni dispositivo ha una *revisione* (impronta dell'elenco, calcolata dal server, in `settings.widgets_rev`). Ogni salvataggio manda `widgets_base` con la revisione da cui parte; se nel frattempo un'altra scheda o un altro dispositivo ha salvato, il server risponde **409** senza toccare niente. La pagina allora carica il layout nuovo, lo dice, e scarta i salvataggi in coda che partivano da quello vecchio. Lettura, controllo e scrittura sono ora un'unica transazione (due salvataggi insieme: ne passa uno solo). Entrando in modifica la pagina rilegge il layout (nuova rotta `GET /api/widgets`) e avvisa se è cambiato. Mac e telefono hanno revisioni separate; una pagina vecchia che non manda la revisione salva come prima. Prove: `Rotte.test_due_schede_non_si_sovrascrivono`, `Rotte.test_salvataggi_insieme_ne_passa_uno_solo`, `ModificaWidget.test_5_altra_scheda_ha_cambiato_il_layout`.
- **I13** (`static/js/util.js` `isolaSchermata`, usata da ripasso, palazzo, passeggiata e galleria dei widget): la schermata a tutto schermo rende inerte (`inert`) il resto della pagina (`#app`, l'assistente e le finestre sotto), prende il focus e lo restituisce a chi lo aveva alla chiusura. Restano attivi la schermata del PIN, i messaggi e le finestre che si aprono sopra dopo. Con Tab il focus non esce più (prima, in 14 Tab su 14, finiva nella pagina sotto). Prove: `SchedeEFinestre.test_schermate_a_tutto_schermo_isolano_il_resto` e `test_galleria_dei_widget_isola_il_resto`. Le finestre normali (`modal()`) restano il punto B16 del primo rapporto.

