// Fase 4 della pubblicazione (interfaccia): errori non gestiti (U7), fine dell'evento a mezzanotte (U13), meteo (I6, W12),
// grafico di borsa (I11), opzioni dei widget con il tipo sbagliato (W11)
import { prova, uguale, vero, contiene, nonContiene } from './prova.js';

const pausa = ms => new Promise(r => setTimeout(r, ms));
const toasts = () => [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent);
const svuotaToast = () => { document.querySelector('#toasts').innerHTML = ''; };

// un fetch finto: risposte per indirizzo (funzione o valore), conta le richieste
function finto(risposte) {
  const vero_ = window.fetch, conteggio = {}, richieste = [];
  window.fetch = (url, o = {}) => {
    const u = String(url).replace(/^.*\/api\//, '');
    const chiave = Object.keys(risposte).find(k => u.startsWith(k));
    if (!chiave) return vero_(url, o);
    conteggio[chiave] = (conteggio[chiave] || 0) + 1; richieste.push(u);
    return Promise.resolve().then(async () => {
      const r = typeof risposte[chiave] === 'function' ? await risposte[chiave](u, o) : risposte[chiave];
      if (r instanceof Error) throw r;
      return new Response(JSON.stringify(r), { status: r.__stato || 200, headers: { 'Content-Type': 'application/json' } });
    });
  };
  return { conteggio, richieste, ripristina: () => { window.fetch = vero_; } };
}
// il tempo avanza (le cache a tempo del meteo): ritorna la funzione che lo rimette a posto
function avanza(ms) { const vera = Date.now; Date.now = () => vera.call(Date) + ms; return () => { Date.now = vera; }; }

// ---------------------------------------------------------------- U7
prova('errori: sicuro() mostra il motivo, una sola volta in 3 secondi, e un errore senza messaggio ha una frase (U7)', async () => {
  const { sicuro, erroreInToast } = await import('/js/util.js');
  svuotaToast();
  let ritorno = 'mai';
  const f = sicuro(async () => { throw new Error('Il server non risponde'); });
  ritorno = await f();
  uguale(ritorno, undefined);
  uguale(toasts(), ['Il server non risponde']);
  await f(); await f();
  uguale(toasts().length, 1, 'lo stesso errore di seguito non si ripete');
  svuotaToast();
  erroreInToast(undefined);
  vero(toasts()[0]?.length > 10, 'serve una frase anche senza messaggio');
  svuotaToast();
  erroreInToast(Object.assign(new Error('x'), { name: 'AbortError' }));
  uguale(toasts(), [], 'un annullamento voluto non è un errore');
  // la funzione che va bene restituisce il suo valore
  uguale(await sicuro(async a => a * 2)(21), 42);
});

prova('errori: una promessa rifiutata che nessuno gestisce diventa un messaggio (U7)', async () => {
  const { ascoltaErroriNonGestiti } = await import('/js/util.js');
  ascoltaErroriNonGestiti();
  await pausa(3100);       // il messaggio di prima (3 s) non conta
  svuotaToast();
  // un evento vero, ma con una promessa già risolta: niente errore nella console della pagina
  window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection', { promise: Promise.resolve(), reason: new Error('Salvataggio fallito') }));
  await pausa(50);
  uguale(toasts(), ['Non riuscito: Salvataggio fallito']);
});

// ---------------------------------------------------------------- U13
prova('evento: la fine proposta è un\'ora dopo, ma mai oltre le 23:59, con avviso (U13)', async () => {
  const { fineSuggerita } = await import('/js/forms.js');
  uguale(fineSuggerita('10:00'), { fine: '11:00', tagliata: false });
  uguale(fineSuggerita('22:59'), { fine: '23:59', tagliata: false });
  uguale(fineSuggerita('23:00'), { fine: '23:59', tagliata: true });
  uguale(fineSuggerita('23:30'), { fine: '23:59', tagliata: true }, 'prima dava 23:30 → 23:30');
  uguale(fineSuggerita('00:00'), { fine: '01:00', tagliata: false });
});

// ---------------------------------------------------------------- W11
prova('widget: le opzioni con il tipo sbagliato diventano quelle giuste o spariscono (W11)', async () => {
  const { pulisciOpzioni } = await import('/js/widgets.js');
  uguale(pulisciOpzioni(null), {});
  uguale(pulisciOpzioni('simboli'), {});
  uguale(pulisciOpzioni([1, 2]), {});
  uguale(pulisciOpzioni({ simboli: 'AAPL,ENI.MI' }), {}, 'simboli come testo');
  uguale(pulisciOpzioni({ simboli: ['AAPL', 5, '', null, 'ENI.MI'] }), { simboli: ['AAPL', 'ENI.MI'] });
  uguale(pulisciOpzioni({ simbolo: 5, periodo: { a: 1 } }), {});
  uguale(pulisciOpzioni({ citta: 'Torino' }), {}, 'città come testo');
  uguale(pulisciOpzioni({ citta: { name: 'Torino' } }), {}, 'città senza coordinate');
  uguale(pulisciOpzioni({ citta: { name: 'Torino', lat: '45.07', lon: 7.69 } }).citta.lat, 45.07);
  uguale(pulisciOpzioni({ simbolo: 'AAPL', periodo: '1M', altro: 1 }), { simbolo: 'AAPL', periodo: '1M', altro: 1 });
});

prova('widget: un widget con le opzioni sbagliate si apre lo stesso (W11)', async () => {
  const { S } = await import('/js/store.js');
  const { layout, apriOpzioni, tipoSchermo } = await import('/js/widgets.js');
  await import('/js/borsa.js');
  const k = tipoSchermo();
  const prima = S.settings;
  S.settings = { ...(prima || {}), borsa: {}, widgets: { [k]: [{ id: 'w11', tipo: 'titoli', misura: 'm', opzioni: { simboli: 'AAPL,ENI.MI' } }] } };
  try {
    const w = layout(k).find(x => x.id === 'w11');
    uguale(w.opzioni, {});
    const m = apriOpzioni(k, 'w11');
    vero(m && m.el.querySelector('.wo'), 'le opzioni non si aprono');
    m.close();
  } finally { S.settings = prima; }
});

// ---------------------------------------------------------------- I11
const STORICO = punti => ({ simbolo: 'AAPL', nome: 'Apple', valuta: 'USD', prezzo: 190, riferimento: 188, chiusura_prec: 188, aperto: true, borsa: 'NASDAQ', punti });

prova('borsa: una richiesta del grafico già in corso si aspetta e poi ridisegna (I11)', async () => {
  const { TIPI } = await import('/js/widgets.js');
  const { graficoHTML } = await import('/js/borsa.js');
  let apri;
  const f = finto({ 'borsa/storico': () => new Promise(r => { apri = () => r(STORICO([[1, 100], [2, 110], [3, 105]])); }) });
  try {
    const w = { id: 'g-i11', opzioni: { simbolo: 'AAPL', periodo: '1M' } };
    const a = TIPI.grafico.carica(w), b = TIPI.grafico.carica(w);
    await pausa(30); apri();
    uguale([await a, await b], [true, true], 'tutte e due devono ridisegnare');
    uguale(f.conteggio['borsa/storico'], 1, 'una sola richiesta al server');
    contiene(graficoHTML('AAPL', '1M', 'g-i11'), 'data-bchart');
  } finally { f.ripristina(); }
});

prova('borsa: un grafico senza punti dice «nessun dato», non «Carico il grafico…» (I11)', async () => {
  const { TIPI } = await import('/js/widgets.js');
  const { graficoHTML } = await import('/js/borsa.js');
  const f = finto({ 'borsa/storico': STORICO([]) });
  try {
    await TIPI.grafico.carica({ id: 'g-vuoto', opzioni: { simbolo: 'VUOTO', periodo: '5G' } });
    const html = graficoHTML('VUOTO', '5G', 'g-vuoto');
    contiene(html, 'Nessun dato per questo periodo');
    nonContiene(html, 'Carico il grafico');
  } finally { f.ripristina(); }
});

// ---------------------------------------------------------------- I6, W12
const METEO = t => ({ configured: true, current: { time: '2026-12-10T10:00', temperature_2m: t, weather_code: 1, is_day: 1, apparent_temperature: t, relative_humidity_2m: 50, wind_speed_10m: 5, precipitation: 0 },
  hourly: { time: Array.from({ length: 30 }, (_, i) => `2026-12-10T${String(i % 24).padStart(2, '0')}:00`), temperature_2m: Array(30).fill(t), weather_code: Array(30).fill(1), precipitation_probability: Array(30).fill(0), is_day: Array(30).fill(1) },
  daily: { time: ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'], weather_code: Array(6).fill(1), temperature_2m_max: Array(6).fill(t + 3), temperature_2m_min: Array(6).fill(t - 3), precipitation_probability_max: Array(6).fill(0), sunrise: Array(6).fill('x'), sunset: Array(6).fill('x') } });
const CITTA = (lat, lon) => ({ name: 'Città ' + lat, label: 'Città, Italia', lat, lon });

prova('meteo: due widget della stessa città aspettano lo stesso scaricamento (I6)', async () => {
  const { TIPI } = await import('/js/widgets.js');
  await import('/js/pages/suite.js');
  let apri;
  const f = finto({ 'weather': () => new Promise(r => { apri = () => r(METEO(11)); }) });
  try {
    const w1 = { id: 'm1', misura: 'm', opzioni: { citta: CITTA(10.1, 20.2) } }, w2 = { id: 'm2', misura: 'm', opzioni: { citta: CITTA(10.1, 20.2) } };
    const a = TIPI.meteo.carica(w1), b = TIPI.meteo.carica(w2);
    await pausa(30); apri();
    uguale([await a, await b], [true, true], 'il secondo widget deve ridisegnarsi: restava su «Carico il meteo…»');
    uguale(f.conteggio['weather'], 1, 'una sola richiesta per città');
    contiene(TIPI.meteo.render('m', w2.opzioni, w2), '11°');
  } finally { f.ripristina(); }
});

prova('meteo: dopo un errore si riprova dopo un minuto, e se «aggiorna» non riesce restano i dati di prima con la scritta (W12, I6)', async () => {
  const { TIPI } = await import('/js/widgets.js');
  await import('/js/pages/suite.js');
  let errore = false;
  const f = finto({ 'weather': () => errore ? new Error('Meteo non raggiungibile') : METEO(14) });
  let rimetti = () => { };
  try {
    const w = { id: 'm3', misura: 'm', opzioni: { citta: CITTA(33.3, 44.4) } };
    uguale(await TIPI.meteo.carica(w), true);
    uguale(f.conteggio['weather'], 1);
    uguale(await TIPI.meteo.carica(w), false, 'dati freschi: niente richiesta');
    // «aggiorna» subito dopo: limite di 5 secondi
    uguale(await TIPI.meteo.carica(w, true), false, 'aggiorna ripetuto: ha un limite');
    // dopo 6 secondi «aggiorna» parte, ma il server non risponde: i dati di prima restano, con la scritta
    errore = true; rimetti = avanza(6000);
    uguale(await TIPI.meteo.carica(w, true), true);
    const html = TIPI.meteo.render('m', w.opzioni, w);
    contiene(html, '14°', 'i dati di prima devono restare');
    contiene(html, 'dati di', 'la scritta «dati di N min fa»');
    // un minuto dopo l'errore si riprova da soli (prima dopo dieci)
    rimetti(); rimetti = avanza(6000 + 61000); errore = false;
    uguale(await TIPI.meteo.carica(w), true, 'dopo un minuto si riprova');
    nonContiene(TIPI.meteo.render('m', w.opzioni, w), 'dati di');
  } finally { rimetti(); f.ripristina(); }
});
