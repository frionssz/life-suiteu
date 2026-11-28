# Life Suite

La tua web app personale, dal design pulito a colori pieni, che gira interamente sul tuo Mac.

## Avvio

- **Una volta:** doppio clic su `avvia.command`. Si apre il browser su http://localhost:8790.
- **Sempre acceso:** doppio clic su `avvio-automatico-attiva.command`. Il server parte a ogni accesso al Mac e si riavvia da solo se si chiude. Per toglierlo usa `avvio-automatico-disattiva.command`.
- **Da telefono o tablet:** imposta prima un PIN (Impostazioni → PIN e sicurezza), poi apri l'indirizzo mostrato lì, ad esempio `http://192.168.1.X:8790`, dalla stessa rete Wi-Fi. Senza PIN l'accesso dalla rete è bloccato.

## Le tre pagine

| Pagina | Cosa contiene |
| --- | --- |
| Suite | Saluto e stato della giornata, le tue materie cliccabili, meteo, programma di oggi con eventi da spuntare, attività raggruppate, obiettivi e settimana |
| Agenda | Calendario grande in vista mese, settimana o giorno, eventi segnabili come fatti e collegabili a un esame, scheda dettaglio con i link della lezione, ricerca |
| Studio AI | Riquadro per ogni esame con CFU da dare, media e prossimo esame in giallo. Ogni esame ha la sua pagina con argomenti, lezioni, materiali, link, mappe concettuali e tutor AI |

Il modello AI si sceglie dal menu in cima al pannello dell'assistente o nel tutor di ogni esame.

In alto ci sono sempre l'orologio con la data, il pulsante **Nuovo evento**, l'**Assistente AI** e le **Impostazioni**.

Scorciatoie da tastiera: `N` nuovo evento, `A` assistente, `1` `2` `3` per cambiare pagina, frecce e `T` nell'agenda.

## Intelligenza artificiale

Scegli il fornitore in Impostazioni → Intelligenza artificiale.

| Fornitore | Costo | Note |
| --- | --- | --- |
| Claude Code · piano Pro | Incluso nell'abbonamento | Predefinito. Usa Claude Code installato sul Mac. Mostra la percentuale d'uso del piano nel pannello dell'assistente |
| API Anthropic | A consumo | Serve una API key. Legge anche PDF e immagini direttamente. Modello predefinito Claude Opus 5.5 |
| Ollama | Gratis, offline | Serve Ollama installato con un modello scaricato. Meno capace, legge solo file di testo |

L'assistente e il tutor possono proporre eventi, attività, obiettivi e argomenti: compaiono come schede con il pulsante **Aggiungi**, e niente viene creato senza il tuo clic.

## Dati

- Database: `data/life-suite.db` (SQLite).
- File caricati: `data/uploads/<esame>/`, separati per esame.
- Cestino: ogni eliminazione è recuperabile da Impostazioni → Dati e backup. I file eliminati restano in `data/trash-files/`.
- Backup automatici: uno al giorno in `data/backups/`, ultimi 30 giorni, più quelli manuali e di sicurezza.
- Esportazione e importazione JSON: Impostazioni → Dati e backup.

La spiegazione completa è nel file `docs/Come-funziona-la-Life-Suite.md`.

## Struttura

```
server.py      server HTTP, PIN, meteo, file, API
db.py          database SQLite
ai.py          Claude Code, API Anthropic, Ollama, prompt di assistente e tutor
static/        interfaccia (HTML, CSS, JavaScript senza dipendenze)
```
