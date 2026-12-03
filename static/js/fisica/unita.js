// ============ LABORATORIO FISICA: COSTANTI, UNITÀ E NUMERI ============
// Le costanti fisiche (CODATA 2022), la lettura di un valore scritto come «numero unità» (dal tutor o da un campo
// dell'interfaccia) e la scrittura dei risultati con le cifre significative, la virgola decimale e l'unità.
// Niente eval: i numeri si leggono con un'espressione regolare, le unità da un elenco chiuso per ogni grandezza.

// ---------------------------------------------------------------- costanti
// e e c sono esatte (SI 2019); ε0, μ0 e G sono misurate (CODATA 2022). k = 1/(4πε0).
export const COSTANTI = {
  e: 1.602176634e-19,        // C, carica elementare (esatta)
  c: 299792458,              // m/s, velocità della luce (esatta)
  eps0: 8.8541878188e-12,    // F/m
  mu0: 1.25663706127e-6,     // N/A²
  G: 6.67430e-11,            // N·m²/kg²
  g: 9.81,                   // m/s², valore di base (modificabile in ogni scena)
};
COSTANTI.k = 1 / (4 * Math.PI * COSTANTI.eps0);
// masse delle particelle (CODATA 2022, kg) e unità di massa atomica
Object.assign(COSTANTI, {
  me: 9.1093837139e-31,      // elettrone
  mp: 1.67262192595e-27,     // protone
  md: 3.3435837768e-27,      // deutone (nucleo di deuterio)
  malfa: 6.6446573450e-27,   // particella α (nucleo di elio-4)
  u: 1.66053906892e-27,      // unità di massa atomica
});
// le particelle che si scelgono per nome (fase 4): massa e carica (in unità di e)
export const PARTICELLE = {
  protone: { nome: 'protone', m: COSTANTI.mp, z: 1 },
  elettrone: { nome: 'elettrone', m: COSTANTI.me, z: -1 },
  positrone: { nome: 'positrone', m: COSTANTI.me, z: 1 },
  deutone: { nome: 'deutone', m: COSTANTI.md, z: 1 },
  alfa: { nome: 'particella α', m: COSTANTI.malfa, z: 2 },
};

// ---------------------------------------------------------------- unità
// Per ogni grandezza: l'unità in cui l'app la tiene (SI, gli angoli in gradi) e le unità accettate con il fattore di
// conversione. Le chiavi si confrontano dopo norm(): niente spazi, ² → 2, µ → μ, * ⋅ . → ·
const DIM = {
  adimensionale: { u: '', alias: { '': 1 } },
  percento: { u: '%', alias: { '%': 1, '': 1 } },
  massa: { u: 'kg', alias: { kg: 1, g: 1e-3, mg: 1e-6, t: 1e3, hg: 0.1, u: 1.66053906892e-27, Da: 1.66053906892e-27 } },
  lunghezza: { u: 'm', alias: { m: 1, cm: 1e-2, mm: 1e-3, km: 1e3, dm: 0.1, 'μm': 1e-6, um: 1e-6, nm: 1e-9 } },
  tempo: { u: 's', alias: { s: 1, ms: 1e-3, 'μs': 1e-6, us: 1e-6, ns: 1e-9, min: 60, h: 3600 } },
  velocita: { u: 'm/s', alias: { 'm/s': 1, 'km/h': 1 / 3.6, 'cm/s': 0.01, 'm·s-1': 1, 'km/s': 1e3 } },
  accelerazione: { u: 'm/s²', alias: { 'm/s2': 1, 'm/s/s': 1, 'm·s-2': 1, 'cm/s2': 0.01, 'N/kg': 1 } },
  angolo: { u: '°', alias: { '°': 1, 'º': 1, deg: 1, gradi: 1, grado: 1, rad: 180 / Math.PI } },   // º diventa «o» con NFKC
  forza: { u: 'N', alias: { N: 1, kN: 1e3, mN: 1e-3, MN: 1e6, 'kg·m/s2': 1 } },
  costante_elastica: { u: 'N/m', alias: { 'N/m': 1, 'N/cm': 100, 'N/mm': 1000, 'kN/m': 1e3 } },
  coeff_lineare: { u: 'kg/s', alias: { 'kg/s': 1, 'N·s/m': 1, 'Ns/m': 1, 'N/(m/s)': 1 } },
  coeff_quadratico: { u: 'kg/m', alias: { 'kg/m': 1, 'N·s2/m2': 1, 'Ns2/m2': 1, 'N/(m/s)2': 1 } },
  velocita_angolare: { u: 'rad/s', alias: { 'rad/s': 1, 'giri/s': 2 * Math.PI, 'giri/min': Math.PI / 30, rpm: Math.PI / 30, '°/s': Math.PI / 180, 's-1': 1, '1/s': 1 } },
  accelerazione_angolare: { u: 'rad/s²', alias: { 'rad/s2': 1, '°/s2': Math.PI / 180 } },
  frequenza: { u: 'Hz', alias: { Hz: 1, kHz: 1e3, MHz: 1e6, 's-1': 1, '1/s': 1 } },
  energia: { u: 'J', alias: { J: 1, kJ: 1e3, mJ: 1e-3, MJ: 1e6, eV: COSTANTI.e, keV: COSTANTI.e * 1e3, MeV: COSTANTI.e * 1e6, cal: 4.184, kcal: 4184 } },
  potenza: { u: 'W', alias: { W: 1, kW: 1e3, mW: 1e-3 } },
  momento_inerzia: { u: 'kg·m²', alias: { 'kg·m2': 1, kgm2: 1 } },
  momento_forza: { u: 'N·m', alias: { 'N·m': 1, Nm: 1 } },
  quantita_moto: { u: 'kg·m/s', alias: { 'kg·m/s': 1, 'N·s': 1, Ns: 1 } },
  momento_angolare: { u: 'kg·m²/s', alias: { 'kg·m2/s': 1, 'J·s': 1 } },
  velocita_areolare: { u: 'm²/s', alias: { 'm2/s': 1, 'km2/s': 1e6 } },
  inverso_tempo: { u: '1/s', alias: { '1/s': 1, 's-1': 1, Hz: 1 } },
  // elettromagnetismo (fase 3)
  area: { u: 'm²', alias: { m2: 1, cm2: 1e-4, mm2: 1e-6, dm2: 1e-2, km2: 1e6 } },
  carica: { u: 'C', alias: { C: 1, mC: 1e-3, 'μC': 1e-6, uC: 1e-6, nC: 1e-9, pC: 1e-12, e: COSTANTI.e } },
  campo_elettrico: { u: 'N/C', alias: { 'N/C': 1, 'V/m': 1, 'kV/m': 1e3, 'MV/m': 1e6, 'kN/C': 1e3, 'MN/C': 1e6, 'V/cm': 100, 'kV/cm': 1e5, 'V/mm': 1e3 } },
  potenziale: { u: 'V', alias: { V: 1, mV: 1e-3, kV: 1e3, MV: 1e6, 'μV': 1e-6, uV: 1e-6 } },
  capacita: { u: 'F', alias: { F: 1, mF: 1e-3, 'μF': 1e-6, uF: 1e-6, nF: 1e-9, pF: 1e-12 } },
  densita_lineare: { u: 'C/m', alias: { 'C/m': 1, 'mC/m': 1e-3, 'μC/m': 1e-6, 'uC/m': 1e-6, 'nC/m': 1e-9, 'pC/m': 1e-12, 'nC/cm': 1e-7, 'μC/cm': 1e-4, 'uC/cm': 1e-4 } },
  densita_superficiale: { u: 'C/m²', alias: { 'C/m2': 1, 'mC/m2': 1e-3, 'μC/m2': 1e-6, 'uC/m2': 1e-6, 'nC/m2': 1e-9, 'pC/m2': 1e-12, 'nC/cm2': 1e-5, 'μC/cm2': 1e-2, 'uC/cm2': 1e-2 } },
  densita_volumica: { u: 'C/m³', alias: { 'C/m3': 1, 'mC/m3': 1e-3, 'μC/m3': 1e-6, 'uC/m3': 1e-6, 'nC/m3': 1e-9, 'nC/cm3': 1e-3, 'μC/cm3': 1, 'uC/cm3': 1 } },
  flusso_elettrico: { u: 'N·m²/C', alias: { 'N·m2/C': 1, 'Nm2/C': 1, 'V·m': 1, Vm: 1, 'kV·m': 1e3, 'kN·m2/C': 1e3 } },
  momento_dipolo: { u: 'C·m', alias: { 'C·m': 1, Cm: 1, 'nC·m': 1e-9, 'μC·m': 1e-6, 'uC·m': 1e-6, 'pC·m': 1e-12, D: 3.33564095198e-30 } },
  densita_energia: { u: 'J/m³', alias: { 'J/m3': 1, 'mJ/m3': 1e-3, 'μJ/m3': 1e-6, 'uJ/m3': 1e-6, 'kJ/m3': 1e3 } },
  // magnetismo (fase 4)
  corrente: { u: 'A', alias: { A: 1, mA: 1e-3, 'μA': 1e-6, uA: 1e-6, kA: 1e3 } },
  campo_magnetico: { u: 'T', alias: { T: 1, mT: 1e-3, 'μT': 1e-6, uT: 1e-6, nT: 1e-9, G: 1e-4, mG: 1e-7, kG: 0.1 } },
  flusso_magnetico: { u: 'Wb', alias: { Wb: 1, mWb: 1e-3, 'μWb': 1e-6, uWb: 1e-6, 'T·m2': 1 } },
  forza_per_lunghezza: { u: 'N/m', alias: { 'N/m': 1, 'mN/m': 1e-3, 'μN/m': 1e-6, 'uN/m': 1e-6 } },
  densita_portatori: { u: 'm⁻³', alias: { 'm-3': 1, '1/m3': 1, 'cm-3': 1e6, '1/cm3': 1e6 } },
  densita_corrente: { u: 'A/m²', alias: { 'A/m2': 1, 'A/mm2': 1e6, 'A/cm2': 1e4 } },
  coeff_hall: { u: 'm³/C', alias: { 'm3/C': 1 } },
  momento_magnetico: { u: 'A·m²', alias: { 'A·m2': 1, Am2: 1, 'J/T': 1 } },
  induttanza: { u: 'H', alias: { H: 1, mH: 1e-3, 'μH': 1e-6, uH: 1e-6 } },
  densita_spire: { u: '1/m', alias: { '1/m': 1, 'm-1': 1, 'spire/m': 1, '1/cm': 100, 'spire/cm': 100 } },
  // induzione (fase 5)
  resistenza: { u: 'Ω', alias: { 'Ω': 1, ohm: 1, 'mΩ': 1e-3, mohm: 1e-3, 'kΩ': 1e3, kohm: 1e3, 'MΩ': 1e6, Mohm: 1e6 } },
};
export const norm = u => String(u ?? '').normalize('NFKC').replace(/\s+/g, '').replace(/[*⋅∙.×]/g, '·').replace(/\^/g, '').replace(/µ/g, 'μ').replace(/−/g, '-');
for (const d of Object.values(DIM)) d.mappa = new Map(Object.entries(d.alias).map(([k, v]) => [norm(k), v]));

export const unitaDi = dim => DIM[dim]?.u ?? '';
// l'unità «comoda» per mostrare nei campi da modificare i valori molto piccoli (cariche in nC o μC, capacità in pF…):
// quella con il prefisso che porta il più grande dei valori tra 1 e 1000. Solo per le grandezze con i prefissi SI
const PREFISSI = {
  carica: ['C', 'mC', 'μC', 'nC', 'pC'], capacita: ['F', 'mF', 'μF', 'nF', 'pF'], densita_lineare: ['C/m', 'mC/m', 'μC/m', 'nC/m', 'pC/m'], densita_superficiale: ['C/m2', 'mC/m2', 'μC/m2', 'nC/m2', 'pC/m2'], densita_volumica: ['C/m3', 'mC/m3', 'μC/m3', 'nC/m3'],
  potenziale: ['MV', 'kV', 'V', 'mV', 'μV'], corrente: ['A', 'mA', 'μA'], campo_magnetico: ['T', 'mT', 'μT', 'nT'], flusso_magnetico: ['Wb', 'mWb', 'μWb'], induttanza: ['H', 'mH', 'μH'], resistenza: ['MΩ', 'kΩ', 'Ω', 'mΩ'], forza_per_lunghezza: ['N/m', 'mN/m', 'μN/m'],
};
const SCRITTA = u => u.replace(/2$/, '²').replace(/3$/, '³');
export function unitaComoda(dim, valori) {
  const nomi = PREFISSI[dim];
  if (!nomi) return { u: unitaDi(dim), f: 1 };
  const m = Math.max(0, ...valori.filter(Number.isFinite).map(Math.abs));
  // lo zero si scrive nell'unità SI (0 T, non 0 nT)
  if (!(m > 0)) return { u: unitaDi(dim), f: 1 };
  for (const n of nomi) { const f = DIM[dim].mappa.get(norm(n)); if (m / f >= 1 - 1e-9) return { u: SCRITTA(n), f }; }
  const n = nomi[nomi.length - 1];
  return { u: SCRITTA(n), f: DIM[dim].mappa.get(norm(n)) };
}
export const dimensioneEsiste = dim => !!DIM[dim];
// il fattore di un'unità accettata (es. «u» per le masse degli ioni): quanto vale 1 di quell'unità nell'unità dell'app
export const fattore = (dim, u) => DIM[dim]?.mappa.get(norm(u)) ?? 1;
// le unità accettate di una grandezza, per i messaggi d'errore
export const unitaAccettate = dim => Object.keys(DIM[dim]?.alias || {}).filter(Boolean);

// ---------------------------------------------------------------- lettura dei numeri
// "2", "-3,5", "1,6e-19", "1.6E-19", "1,6·10^-19", "1,6×10⁻¹⁹", "1,6*10^(-19)", "−4" (meno tipografico). Un solo
// separatore decimale: «1.000» è uno (con il punto decimale), mai mille. Restituisce { n, resto } oppure null.
const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };
const NUM_RE = /^\s*([+\-−]?)(\d+(?:[.,]\d+)?|[.,]\d+)(?:\s*[eE]\s*([+\-−]?\d{1,3})|\s*[·×xX*⋅]\s*10\s*(?:\^\s*\(?\s*([+\-−]?\d{1,3})\s*\)?|([⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]{1,3})))?(?![\d.,])\s*(.*)$/;
export function leggiNumero(s) {
  if (typeof s === 'number') return Number.isFinite(s) ? { n: s, resto: '' } : null;
  if (typeof s !== 'string' || s.length > 80) return null;
  const m = NUM_RE.exec(s);
  if (!m) return null;
  let n = parseFloat(m[2].replace(',', '.'));
  const esp = m[3] ?? m[4] ?? (m[5] ? [...m[5]].map(c => SUP[c]).join('') : null);
  if (esp != null) n *= Math.pow(10, parseInt(esp.replace('−', '-'), 10));
  if (m[1] === '-' || m[1] === '−') n = -n;
  return Number.isFinite(n) ? { n, resto: m[6].trim() } : null;
}

// Un valore del blocco o di un campo, nella grandezza dim: numero puro (già nell'unità dell'app) oppure «numero unità».
// Restituisce il numero nell'unità dell'app, oppure lancia un errore leggibile.
export function leggiValore(v, dim) {
  const d = DIM[dim];
  if (!d) throw new Error(`grandezza sconosciuta: ${dim}`);
  const r = leggiNumero(v);
  if (!r) throw new Error(typeof v === 'string' ? `«${v.slice(0, 40)}» non è un numero` : 'serve un numero');
  if (!r.resto) return r.n;
  const f = d.mappa.get(norm(r.resto));
  if (f === undefined) {
    const acc = unitaAccettate(dim);
    throw new Error(`l'unità «${r.resto.slice(0, 20)}» non va bene${acc.length ? ` (usa ${acc.slice(0, 6).join(', ')})` : ': qui serve un numero puro'}`);
  }
  return r.n * f;
}

// ---------------------------------------------------------------- scrittura dei numeri
// cifre significative (3 di base), virgola decimale, notazione ×10ⁿ fuori da 0,001–99 999, meno tipografico.
// I valori quasi nulli rispetto alla scala (rif) diventano 0.
const APICE = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const apice = n => String(n).replace('-', '⁻').replace(/\d/g, c => APICE[c]);
export function fmtNum(v, cifre = 3, rif = 0) {
  if (v == null || Number.isNaN(v)) return '—';
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
  if (v === 0 || (rif > 0 && Math.abs(v) < rif * 1e-10) || Math.abs(v) < 1e-300) return '0';
  const neg = v < 0, a = Math.abs(v);
  let esp = Math.floor(Math.log10(a));
  // l'arrotondamento può far salire l'esponente (9,996 → 10,0)
  const arr = Number(a.toPrecision(cifre));
  if (arr >= Math.pow(10, esp + 1)) esp++;
  let s;
  if (esp >= -3 && esp < 5) {
    const dec = Math.max(0, cifre - 1 - esp);
    s = arr.toFixed(dec).replace('.', ',');
    if (esp >= 4) s = s.replace(/^(\d{2})(\d{3})/, '$1 $2');
  } else {
    const mant = (arr / Math.pow(10, esp)).toFixed(Math.max(0, cifre - 1)).replace('.', ',');
    s = `${mant}·10${apice(esp)}`;
  }
  return (neg ? '−' : '') + s;
}
// numero e unità: «2,78 m/s²». u è l'unità da scrivere (di solito unitaDi(dim))
export function fmt(v, u = '', cifre = 3, rif = 0) {
  const s = fmtNum(v, cifre, rif);
  return u && s !== '—' ? `${s} ${u}` : s;
}
export const fmtDim = (v, dim, cifre = 3) => fmt(v, unitaDi(dim), cifre);

// Un numero da mettere in un campo da modificare: più cifre (6), senza spazi tra le migliaia
export function fmtCampo(v) {
  if (v == null || !Number.isFinite(v)) return '';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e-3 && a < 1e6) return String(Number(v.toPrecision(6))).replace('.', ',');
  // senza gli zeri inutili della mantissa: 1e22, 2e7, 5,5e-4 (i campi sono stretti)
  return v.toExponential(4).replace(/\.?0+e/, 'e').replace('.', ',').replace(/e\+?/, 'e');
}

// quante cifre significative ha un numero scritto (per la tolleranza del confronto con il tutor): «2,78» → 3,
// «1,5·10³» → 2, «2500» → 2 (gli zeri finali senza decimali non contano)
export function cifreScritte(s) {
  if (typeof s === 'number') s = String(s);
  const m = /^\s*[+\-−]?(\d*)(?:[.,](\d*))?/.exec(String(s));
  if (!m) return 3;
  const int = (m[1] || '').replace(/^0+/, ''), dec = m[2] || '';
  if (dec) return Math.max(1, (int + dec).replace(/^0+/, '').length);
  return Math.max(1, int.replace(/0+$/, '').length);
}
