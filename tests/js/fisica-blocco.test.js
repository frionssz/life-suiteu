// Laboratorio fisica: unità e numeri (fisica/unita.js), lettura e controllo del blocco ```fisica (fisica/blocco.js)
import { prova, uguale, vicino, vero, lancia, contiene } from './prova.js';
import { leggiNumero, leggiValore, fmt, fmtNum, cifreScritte, COSTANTI } from '/js/fisica/unita.js';
import { catalogo, leggiBlocco, confronta, FisError, sceltaDiBase } from '/js/fisica/blocco.js';

const cat = await catalogo();
const B = o => leggiBlocco(JSON.stringify(o), cat);
const errori = o => { try { B(o); } catch (e) { if (e instanceof FisError) return e.errori.join(' | '); throw e; } throw new Error('doveva dare un errore'); };

prova('costanti CODATA 2022 ed esatte', () => {
  uguale(COSTANTI.e, 1.602176634e-19);
  uguale(COSTANTI.c, 299792458);
  uguale(COSTANTI.eps0, 8.8541878188e-12);
  uguale(COSTANTI.mu0, 1.25663706127e-6);
  // ε0·μ0·c² = 1 alle cifre dei valori CODATA
  vicino(COSTANTI.eps0 * COSTANTI.mu0 * COSTANTI.c ** 2, 1, 2e-10, 'ε0·μ0·c²');
  vicino(COSTANTI.k, 8.9875517862e9, 1e2, 'k');
});

prova('numeri: virgola, punto, notazione scientifica, meno tipografico', () => {
  const casi = { '2': 2, '-3,5': -3.5, '1,6e-19': 1.6e-19, '1.6E-19': 1.6e-19, '1,6·10^-19': 1.6e-19, '1,6×10⁻¹⁹': 1.6e-19, '1,6*10^(-19)': 1.6e-19, '−4': -4, ',5': 0.5 };
  for (const [s, v] of Object.entries(casi)) vicino(leggiNumero(s).n, v, Math.abs(v) * 1e-12, s);
  uguale(leggiNumero('1.000.000'), null, 'due separatori');
  uguale(leggiNumero('abc'), null);
  uguale(leggiNumero('2 kg').resto, 'kg');
});

prova('unità convertite in SI', () => {
  vicino(leggiValore('36 km/h', 'velocita'), 10, 1e-12, 'km/h');
  vicino(leggiValore('30°', 'angolo'), 30, 1e-12, '°');
  vicino(leggiValore('30º', 'angolo'), 30, 1e-12, 'º (ordinale)');
  vicino(leggiValore('1 rad', 'angolo'), 180 / Math.PI, 1e-12, 'rad');
  vicino(leggiValore('250 g', 'massa'), 0.25, 1e-15, 'g');
  vicino(leggiValore('15 cm', 'lunghezza'), 0.15, 1e-15, 'cm');
  vicino(leggiValore('9,81 m/s²', 'accelerazione'), 9.81, 1e-12, 'm/s²');
  vicino(leggiValore('9.81 m/s^2', 'accelerazione'), 9.81, 1e-12, 'm/s^2');
  vicino(leggiValore('2 µs', 'tempo'), 2e-6, 1e-18, 'µ (segno micro)');
  vicino(leggiValore('1 eV', 'energia'), COSTANTI.e, 1e-30, 'eV');
  vicino(leggiValore(5, 'forza'), 5, 0, 'numero puro');
  lancia(() => leggiValore('3 kg', 'lunghezza'), /unità «kg» non va bene/);
  lancia(() => leggiValore('tre', 'lunghezza'), /non è un numero/);
});

prova('scrittura: cifre significative, virgola, ×10ⁿ, unità', () => {
  uguale(fmtNum(2.78106), '2,78');
  uguale(fmtNum(0.001234), '0,00123');
  uguale(fmtNum(1468.9), '1470');   // arrotondato alle 3 cifre significative
  uguale(fmtNum(9.996), '10,0');
  uguale(fmtNum(1.602e-19), '1,60·10⁻¹⁹');
  uguale(fmtNum(123456), '1,23·10⁵');
  uguale(fmtNum(-2.5), '−2,50');
  uguale(fmtNum(0), '0');
  uguale(fmt(2.78106, 'm/s²'), '2,78 m/s²');
  uguale(cifreScritte('2,78'), 3); uguale(cifreScritte('2500'), 2); uguale(cifreScritte('0,050'), 2); uguale(cifreScritte(1.5), 2);
});

prova('blocco valido: valori in SI, valori di base segnati, mostra', () => {
  const b = B({ scena: 'piano_inclinato', variante: 'blocco', titolo: 'Prova', parametri: { m: '2 kg', theta: '30°', mu_s: 0.4, mu_d: 0.25, L: '300 cm' }, mostra: { vista: '3d', componenti: false } });
  uguale(b.scena, 'piano_inclinato'); uguale(b.variante, 'blocco');
  vicino(b.p.L, 3, 1e-12, 'L in metri');
  uguale(b.p.g, 9.81); vero(b.dibase.has('g') && b.dibase.has('s0') && !b.dibase.has('m'), 'di base');
  uguale(b.mostra.vista, '3d'); uguale(b.mostra.componenti, false); uguale(b.mostra.forze, true);
});

prova('la variante di base è la prima; omega0 di base = v0/R', () => {
  uguale(B({ scena: 'proiettile' }).variante, 'base');
  const r = B({ scena: 'piano_inclinato', variante: 'rotolamento', parametri: { R: '5 cm' }, iniziali: { v0: 2 } });
  vicino(r.p.omega0, 40, 1e-12, 'ω0'); vicino(r.p.r_int, 0.03, 1e-12, 'r_int = 0,6·R');
});

prova('errori: scena, variante, parametri, unità, limiti, vincoli', () => {
  contiene(errori({ scena: 'buco_nero' }), 'non c\'è nel laboratorio');
  contiene(errori({ scena: 'piano_inclinato', variante: 'ghiaccio' }), 'variante «ghiaccio»');
  contiene(errori({ scena: 'piano_inclinato', parametri: { F: 10 } }), 'c\'è in «fune»');
  contiene(errori({ scena: 'piano_inclinato', parametri: { massa: 10 } }), 'non è un parametro');
  contiene(errori({ scena: 'piano_inclinato', parametri: { m: '2 m' } }), 'unità «m» non va bene');
  contiene(errori({ scena: 'piano_inclinato', parametri: { theta: 120 } }), 'fuori dai limiti');
  contiene(errori({ scena: 'piano_inclinato', parametri: { mu_s: 0.2, mu_d: 0.3 } }), 'non può superare μs');
  contiene(errori({ scena: 'piano_inclinato', parametri: { L: 2 }, iniziali: { s0: 3 } }), 'deve stare sul piano');
  contiene(errori({ scena: 'proiettile', parametri: { alpha: -10 } }), 'serve una velocità verso l\'alto');
  contiene(errori({ scena: 'pendolo', variante: 'fisico', parametri: { corpo: 'disco', R: 0.2, d: 0.5 } }), 'non può superare il raggio');
  contiene(errori({ scena: 'piano_inclinato', variante: 'rotolamento', parametri: { corpo: 'cubo' } }), 'deve essere uno tra');
  contiene(errori({ scena: 'molla', calcola: true }), 'campo «calcola» sconosciuto');
  contiene(errori({ scena: 'molla', domande: [{ testo: 'x', grandezza: 'massa' }] }), 'grandezza');
  contiene(errori({ scena: 'molla', risultati: { T: '3 kg' } }), 'risultato «T»');
  contiene(errori({ scena: 'molla', risultati: { velocita: 3 } }), 'non è una grandezza');
});

prova('testo non JSON, troppo lungo, non oggetto', () => {
  lancia(() => leggiBlocco('{scena: piano}', cat), /JSON valido/);
  lancia(() => leggiBlocco('[1,2]', cat), /oggetto/);
  lancia(() => leggiBlocco(JSON.stringify({ scena: 'molla', titolo: 'x'.repeat(9000) }), cat), /troppo lungo/);
});

prova('mostra sbagliato: ignorato con un avviso, il disegno non si blocca', () => {
  const b = B({ scena: 'molla', mostra: { colore: 'rosso', vista: '4d', grafici: ['x', 'pressione'] } });
  vero(b.avvisi.length === 3, b.avvisi.join(' | '));
  uguale(b.mostra.grafici, ['x']);
});

prova('il titolo con HTML resta testo (viene mostrato con esc)', () => {
  const b = B({ scena: 'molla', titolo: '<img src=x onerror=alert(1)>' });
  uguale(b.titolo, '<img src=x onerror=alert(1)>');
});

prova('confronto con i risultati del tutor: tolleranze', () => {
  const b = B({ scena: 'piano_inclinato', risultati: { a: '2,78 m/s²', t_fine: '1,5 s', N: '17 N', regime: 'scende fino in fondo' } });
  const c = confronta(b.risultati, { a: 2.78106, t_fine: 1.4689, N: 16.991, regime: 'scende fino in fondo' }, b.sc);
  uguale(c.map(x => x.stato), ['ok', 'ok', 'ok', 'ok']);   // 1,5 ↔ 1,469: entro mezza unità della cifra scritta (0,05)
  const d = confronta(B({ scena: 'piano_inclinato', risultati: { a: '3,2 m/s²', t_fine: '1,47 s' } }).risultati, { a: 2.78106, t_fine: 1.6 }, b.sc);
  uguale(d.map(x => x.stato), ['diverso', 'diverso']);
  vicino(d[0].rel, 3.2 / 2.78106 - 1, 1e-9, 'scarto relativo');
  // in un'altra unità: 278 cm/s² = 2,78 m/s²
  uguale(confronta(B({ scena: 'piano_inclinato', risultati: { a: '278 cm/s²' } }).risultati, { a: 2.78106 }, b.sc)[0].stato, 'ok');
});

prova('scena dalla libreria: tutti i valori di base sono nei limiti e rispettano i vincoli', () => {
  for (const sc of cat.elenco) for (const v of sc.varianti) {
    const s = sceltaDiBase(cat, sc.id, v.id);
    for (const [k, x] of Object.entries(s.p)) {
      const d = sc.parametri[k];
      // gli elenchi (le cariche): ogni campo di ogni elemento nei suoi limiti
      if (!d) {
        const el = sc.elenchi?.[k];
        vero(!!el && Array.isArray(x) && x.length >= (el.min ?? 0) && x.length <= el.max, `${sc.id}/${v.id}: elenco ${k}`);
        for (const e of x) for (const [c, val] of Object.entries(e)) vero(val >= el.campi[c].min && val <= el.campi[c].max, `${sc.id}/${v.id}: ${k}.${c} = ${val}`);
        continue;
      }
      if (d.tipo !== 'scelta') vero(x >= d.min && x <= d.max, `${sc.id}/${v.id}: ${k} = ${x}`);
    }
    // e il blocco con i soli nomi della scena è valido
    B({ scena: sc.id, variante: v.id });
  }
});
