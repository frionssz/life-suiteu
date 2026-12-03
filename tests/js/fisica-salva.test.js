// Laboratorio fisica (fase 6): la scena com'è nel laboratorio diventa un blocco ```fisica (per «Chiedi al tutor») e un
// file .fisica.json (nei materiali). Riletti, devono dare la stessa scena: stessi parametri (tutte le cifre), stessa
// variante, stessi risultati calcolati, nessun avviso. Per tutte le scene e le varianti del catalogo.
import { prova, uguale, vicino, vero, lancia, contiene, nonContiene } from './prova.js';
import { catalogo, leggiBlocco, sceltaDiBase } from '/js/fisica/blocco.js';
import { simula } from '/js/fisica/scene/index.js';
import { bloccoDi, opzioniDi, allegatoFisica, fileFisica, leggiFileFisica, calcolatiDi, FORMATO } from '/js/fisica.js';

const cat = await catalogo();
// due valori uguali: numeri fino a 1e-12 relativo, elenchi elemento per elemento, il resto identico
function stesso(a, b, msg) {
  if (typeof a === 'number') return vicino(b, a, Math.abs(a) * 1e-12 + 1e-300, msg);
  if (Array.isArray(a)) { uguale(b.length, a.length, `${msg}: quanti elementi`); return a.forEach((e, i) => Object.keys(e).forEach(k => stesso(e[k], b[i][k], `${msg}[${i}].${k}`))); }
  uguale(b, a, msg);
}
function stessaScena(d, d2, msg) {
  uguale(d2.scena, d.scena, `${msg}: scena`);
  uguale(d2.variante, d.variante, `${msg}: variante`);
  uguale(d2.titolo, d.titolo, `${msg}: titolo`);
  for (const k of Object.keys(d.p)) stesso(d.p[k], d2.p[k], `${msg}: ${k}`);
}
function stessiRisultati(m, m2, msg) {
  for (const [k, x] of Object.entries(m.riep)) {
    if (typeof x === 'number' && Number.isFinite(x)) vicino(m2.riep[k], x, Math.abs(x) * 1e-9 + 1e-300, `${msg}: risultato ${k}`);
    else if (typeof x === 'string') uguale(m2.riep[k], x, `${msg}: risultato ${k}`);
  }
}
const tutte = cat.elenco.flatMap(s => s.varianti.map(v => [s.id, v.id]));

prova(`blocco della scena: si rilegge identico, in tutte le ${tutte.length} varianti del catalogo`, () => {
  vero(tutte.length >= 40, `varianti nel catalogo: ${tutte.length}`);
  for (const [sid, vid] of tutte) {
    const d = sceltaDiBase(cat, sid, vid), m = simula(d), opz = opzioniDi(d);
    const b = bloccoDi(d, opz), d2 = leggiBlocco(JSON.stringify(b), cat);
    stessaScena(d, d2, `${sid}/${vid}`);
    uguale(d2.avvisi.length, 0, `${sid}/${vid}: avvisi rileggendo (${d2.avvisi.join('; ')})`);
    stessiRisultati(m, simula(d2), `${sid}/${vid}`);
  }
});

prova('blocco della scena: valori cambiati con i cursori (cifre qualsiasi, unità piccole, elenchi)', () => {
  const casi = [
    { scena: 'piano_inclinato', variante: 'blocco', parametri: { m: '2,37 kg', theta: '33,5°', mu_s: 0.4123, mu_d: 0.2501, L: '3,1 m' }, iniziali: { v0: '1,7 m/s' } },
    { scena: 'proiettile', parametri: { v0: '20 m/s', alpha: '41,3°', m: '0,45 kg', aria: 'quadratica', c: 0.00517 } },
    { scena: 'cariche', cariche: [{ q: '2,3 nC', x: '-3,1 cm', y: '0 cm' }, { q: '-1,7 nC', x: '3 cm', y: '0,4 cm' }], parametri: { xP: '0,3 cm', yP: '1,7 cm' } },
    { scena: 'spettrometro', parametri: { dV: '1,25 kV', B: '0,213 T' }, ioni: [{ m: '19,99 u', z: 1 }, { m: '21,99 u', z: 2 }] },
    { scena: 'barra_binari', variante: 'trainata', parametri: { B: '0,83 T', L: '41 cm', R: '0,47 Ω', m: '103 g', F: '0,9 N' } },
  ];
  for (const c of casi) {
    const d = leggiBlocco(JSON.stringify(c), cat), b = bloccoDi(d, opzioniDi(d)), d2 = leggiBlocco(JSON.stringify(b), cat);
    stessaScena(d, d2, c.scena);
    stessiRisultati(simula(d), simula(d2), c.scena);
  }
});

prova('blocco della scena: cosa si vede (vista, interruttori, grafici) e le domande restano', () => {
  const d = leggiBlocco(JSON.stringify({ scena: 'piano_inclinato', variante: 'blocco', domande: [{ testo: 'Quanto vale a?', grandezza: 'a' }, 'E il tempo?'] }), cat);
  const opz = { ...opzioniDi(d), vista: '3d', componenti: true, velocita: true, grafici: ['v', 'energie', 'inventato'], interno: 5 };
  const b = bloccoDi(d, opz);
  uguale(b.mostra.vista, '3d'); uguale(b.mostra.componenti, true); uguale(b.mostra.velocita, true);
  uguale(JSON.stringify(b.mostra.grafici), '["v","energie"]', 'solo i grafici della variante');
  vero(!('interno' in b.mostra), 'solo le voci di «mostra» che il blocco accetta');
  const d2 = leggiBlocco(JSON.stringify(b), cat);
  uguale(d2.avvisi.length, 0, `avvisi: ${d2.avvisi.join('; ')}`);
  uguale(d2.mostra.vista, '3d');
  uguale(d2.domande.length, 2); uguale(d2.domande[0].grandezza, 'a'); uguale(d2.domande[1].testo, 'E il tempo?');
});

prova('allegato per il tutor: la scena, i risultati dell\'app e i valori all\'istante mostrato', () => {
  const d = leggiBlocco(JSON.stringify({ scena: 'piano_inclinato', variante: 'blocco', titolo: 'Blocco «A»', parametri: { m: '2 kg', theta: '30°', mu_s: 0.4, mu_d: 0.25, L: '3 m' } }), cat);
  const m = simula(d), t = m.T / 2, a = allegatoFisica(d, m, { t, opz: opzioniDi(d) });
  vero(a.startsWith('<laboratorio-fisica>\n') && a.endsWith('</laboratorio-fisica>'), 'racchiuso nel suo tag');
  const json = /```fisica\n(.*)\n```/.exec(a);
  vero(!!json, 'c\'è il blocco ```fisica');
  stessaScena(d, leggiBlocco(json[1], cat), 'blocco nell\'allegato');
  contiene(a, 'Risultati calcolati dall\'app:');
  contiene(a, 'a = 2,78 m/s² · accelerazione'); contiene(a, 'cosa succede: scende fino in fondo');
  contiene(a, 'Valori all\'istante mostrato, t = ');
  nonContiene(a, 'undefined'); nonContiene(a, 'NaN'); nonContiene(a, '[object');
  // una scena statica (i campi) non ha l'istante
  const e = leggiBlocco(JSON.stringify({ scena: 'cariche' }), cat), me = simula(e);
  nonContiene(allegatoFisica(e, me, { t: 3 }), 'istante');
  uguale(calcolatiDi(e, me, 3).istante, null);
});

prova('file .fisica.json: si riapre con la stessa scena e lo stesso istante', () => {
  const d = leggiBlocco(JSON.stringify({ scena: 'barra_binari', variante: 'lanciata', parametri: { B: '0,8 T', L: '40 cm', R: '0,5 Ω', m: '100 g' }, iniziali: { v0: '3 m/s' } }), cat);
  const m = simula(d), f = fileFisica(d, m, { t: 0.123, opz: { ...opzioniDi(d), corrente: false } });
  uguale(f.formato, FORMATO); uguale(f.versione, 1);
  vero(f.calcolati.risultati.length > 3, 'risultati copiati nel file');
  const r = leggiFileFisica(JSON.stringify(f, null, 1), cat);
  stessaScena(d, r.d, 'file');
  uguale(r.t, 0.123, 'istante');
  uguale(r.d.mostra.corrente, false, 'interruttore «Corrente indotta» spento');
  // istante oltre la fine: lo limita il laboratorio; negativo o mancante: 0
  uguale(leggiFileFisica(JSON.stringify({ ...f, istante: -2 }), cat).t, 0);
  uguale(leggiFileFisica(JSON.stringify({ ...f, istante: null }), cat).t, 0);
});

prova('file .fisica.json: file sbagliati danno un errore leggibile', () => {
  lancia(() => leggiFileFisica('{non è json', cat), /JSON/);
  lancia(() => leggiFileFisica(JSON.stringify({ formato: 'altro', scena: {} }), cat), /non contiene una scena/);
  lancia(() => leggiFileFisica(JSON.stringify({ formato: FORMATO }), cat), /non contiene una scena/);
  lancia(() => leggiFileFisica(JSON.stringify({ formato: FORMATO, scena: { scena: 'inventata' } }), cat), /non c'è nel laboratorio/);
  lancia(() => leggiFileFisica(JSON.stringify({ formato: FORMATO, scena: { scena: 'piano_inclinato', parametri: { m: '-3 kg' } } }), cat), /fuori dai limiti/);
  lancia(() => leggiFileFisica('x'.repeat(300001), cat), /troppo grande/);
});
