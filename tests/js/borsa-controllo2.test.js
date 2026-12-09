// Borsa, controllo 2: la riga di stato sotto i dati (W7: il motivo vero dell'errore; W9: l'ora dell'ultimo prezzo).
import { prova, vero, uguale, contiene, nonContiene } from './prova.js';
import { motivoBreve, stato } from '/js/borsa.js';

prova('W7: il motivo di un errore si legge in poche parole, e «Senza connessione» solo se è davvero quello', () => {
  uguale([
    'Nessuna connessione con la fonte dei dati', 'Troppe richieste alla fonte dei dati: riprova tra un minuto',
    'La fonte dei dati ha ricevuto troppe richieste: riprova tra poco', 'La fonte dei dati è troppo lenta: riprova tra poco',
    'La risposta della fonte dei dati si è interrotta: riprova tra poco', 'Titolo non trovato', 'Titolo non coperto da Twelve Data',
    'Limite giornaliero di Twelve Data raggiunto', 'La fonte dei dati non risponde (errore 503)', '', undefined,
    'Twelve Data: apikey non valida', 'Prezzo non disponibile',
  ].map(motivoBreve), [
    'Senza connessione', 'Troppe richieste', 'Troppe richieste', 'Fonte troppo lenta', 'Risposta interrotta', 'Titolo non trovato',
    'Titolo non coperto', 'Limite giornaliero raggiunto', 'Fonte non disponibile', 'Senza connessione', 'Senza connessione',
    'Twelve Data', 'Prezzo non disponibile',
  ]);
});

prova('W7: dati vecchi con un errore che non è la rete: la riga dice il motivo (e il suggerimento lo spiega per intero)', () => {
  const x = { aggiornato: 1796300000, vecchio: true, avviso: 'La fonte dei dati ha ricevuto troppe richieste: riprova tra poco', aperto: true };
  const h = stato([x]);
  contiene(h, 'Troppe richieste'); nonContiene(h, 'Senza connessione');
  contiene(h, 'riprova tra poco', 'il testo intero nel suggerimento');
  contiene(stato([{ ...x, avviso: 'Nessuna connessione con la fonte dei dati' }]), 'Senza connessione');
});

prova('W9: a mercato chiuso la riga dà l\'ora dell\'ultimo prezzo (con il giorno), non quella del download; aperto, come prima', () => {
  const venerdi = Date.UTC(2026, 11, 4, 16, 35) / 1000, adesso = Date.now() / 1000;
  const chiuso = stato([{ aggiornato: adesso, ora: venerdi, aperto: false, vecchio: false }]);
  vero(/Ultimo prezzo \S+ 4 dic \d\d:\d\d/.test(chiuso), chiuso);
  nonContiene(chiuso, 'Aggiornato alle'); contiene(chiuso, 'mercato chiuso');
  // l'ultimo prezzo di oggi: solo l'ora
  const oggi = stato([{ aggiornato: adesso, ora: adesso - 600, aperto: false, vecchio: false }]);
  vero(/Ultimo prezzo \d\d:\d\d/.test(oggi), oggi);
  // mercato aperto o misto: «Aggiornato alle»
  contiene(stato([{ aggiornato: adesso, ora: venerdi, aperto: true, vecchio: false }]), 'Aggiornato alle');
  contiene(stato([{ aggiornato: adesso, ora: venerdi, aperto: false }, { aggiornato: adesso, ora: adesso, aperto: true }]), 'Aggiornato alle');
  // chiuso ma senza l'ora del prezzo: come prima
  contiene(stato([{ aggiornato: adesso, aperto: false }]), 'Aggiornato alle');
});
