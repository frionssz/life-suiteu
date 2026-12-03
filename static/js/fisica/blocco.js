// ============ LABORATORIO FISICA: IL BLOCCO ```fisica ============
// Il tutor sceglie una scena del catalogo e ne imposta i parametri; qui il blocco si legge e si controlla campo per
// campo: solo JSON.parse (niente eval, niente espressioni), solo i nomi del catalogo, unità convertite in SI, limiti e
// vincoli tra i parametri. Ogni errore dice il campo e cosa è ammesso, così il tutor può correggerlo.
// I valori numerici della scena li calcola poi l'app (fisica/scene/*.js): il blocco non ne contiene.
import { leggiValore, leggiNumero, unitaDi, fmt, cifreScritte, norm, COSTANTI, PARTICELLE } from './unita.js';

// ---------------------------------------------------------------- il catalogo delle scene (catalogo.json)
let catP = null;
export function catalogo() {
  if (!catP) catP = fetch('/js/fisica/catalogo.json', { credentials: 'same-origin' })
    .then(r => { if (!r.ok) throw new Error('catalogo delle scene non disponibile'); return r.json(); })
    .then(prepara).catch(e => { catP = null; throw e; });
  return catP;
}
// indici per scena e variante; usato anche dalle prove con un catalogo già letto
export function prepara(c) {
  const scene = new Map();
  for (const s of c.scene) {
    s.var = new Map(s.varianti.map(v => [v.id, v]));
    scene.set(s.id, s);
  }
  return { ...c, scene, elenco: c.scene };
}

export class FisError extends Error {
  constructor(errori) {
    super(errori.join('; '));
    this.errori = errori;
  }
}

const MAX_BYTE = 8192, MAX_TITOLO = 120, MAX_DOMANDE = 8, MAX_TESTO = 300, MAX_RISULTATI = 12;
const CAMPI = ['scena', 'variante', 'titolo', 'parametri', 'iniziali', 'mostra', 'domande', 'risultati'];
export const MOSTRA_BOOL = ['forze', 'componenti', 'velocita', 'accelerazione', 'traiettoria', 'valori', 'linee', 'equipotenziali', 'frecce', 'campo', 'corrente'];
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const elencoNomi = xs => xs.map(x => `«${x}»`).join(', ');

// ---------------------------------------------------------------- vincoli tra i parametri (oltre a minimo e massimo)
// p: i valori già letti (unità dell'app). Restituiscono gli errori, in parole
const VINCOLI = {
  piano_inclinato(p, v) {
    const e = [];
    if (p.mu_d > p.mu_s + 1e-12) e.push(`μd (${fmt(p.mu_d)}) non può superare μs (${fmt(p.mu_s)})`);
    if (v.id === 'due_blocchi' && p.config === 'sul_piano' && p.mu_d2 > p.mu_s2 + 1e-12) e.push(`μd₂ (${fmt(p.mu_d2)}) non può superare μs₂ (${fmt(p.mu_s2)})`);
    if (p.s0 > p.L) e.push(`s0 (${fmt(p.s0, 'm')}) deve stare sul piano: al massimo L = ${fmt(p.L, 'm')}`);
    if (v.id === 'rotolamento' && p.corpo === 'cilindro_spesso' && !(p.r_int < p.R)) e.push(`il raggio interno r_int (${fmt(p.r_int, 'm')}) deve essere minore di R (${fmt(p.R, 'm')})`);
    if (v.id === 'rotolamento' && 2 * p.R > p.L) e.push(`il corpo (diametro ${fmt(2 * p.R, 'm')}) è più grande del piano (L = ${fmt(p.L, 'm')})`);
    if (v.id === 'due_blocchi' && p.config === 'sul_piano' && p.s0 + p.d > p.L) e.push(`i due blocchi (s0 + d = ${fmt(p.s0 + p.d, 'm')}) non stanno sul piano lungo ${fmt(p.L, 'm')}`);
    return e;
  },
  proiettile(p) {
    const e = [];
    if (p.h0 === 0 && (p.v0 === 0 || p.alpha <= 0)) e.push('lanciato da terra (h0 = 0) serve una velocità verso l\'alto: v0 > 0 e alpha > 0');
    if (p.aria === 'lineare' && !(p.b > 0)) e.push('con la resistenza lineare serve b > 0');
    if (p.aria === 'quadratica' && !(p.c > 0)) e.push('con la resistenza quadratica serve c > 0');
    return e;
  },
  molla(p, v) {
    const e = [];
    if (v.id === 'orizzontale' && p.mu_d > p.mu_s + 1e-12) e.push(`μd (${fmt(p.mu_d)}) non può superare μs (${fmt(p.mu_s)})`);
    return e;
  },
  blocchi_contatto(p, v) {
    const e = [];
    if (p.mu_d > p.mu_s + 1e-12) e.push(`μd (${fmt(p.mu_d)}) non può superare μs (${fmt(p.mu_s)})`);
    if (v.id === 'sovrapposti' && p.mu_d_suolo > p.mu_s_suolo + 1e-12) e.push(`μd del pavimento (${fmt(p.mu_d_suolo)}) non può superare μs del pavimento (${fmt(p.mu_s_suolo)})`);
    return e;
  },
  atwood(p) {
    const e = [];
    if (p.mu_d > p.mu_s + 1e-12) e.push(`μd (${fmt(p.mu_d)}) non può superare μs (${fmt(p.mu_s)})`);
    return e;
  },
  condensatore(p, v) {
    return (v.id === 'sferico' || v.id === 'cilindrico') && !(p.R2 > p.R1) ? [`il raggio esterno R2 (${fmt(p.R2, 'm')}) deve essere maggiore di quello interno R1 (${fmt(p.R1, 'm')})`] : [];
  },
  // le cariche in moto (fase 4): la particella scelta (o q e m), velocità sotto quella della luce
  carica_B(p) { return particellaOk(p); },
  carica_E(p) { return particellaOk(p, true); },
  selettore_velocita(p) { return particellaOk(p, true); },
  ciclotrone(p) {
    const e = particellaOk(p, true);
    if (e.length) return e;
    const { q, m } = particella(p), aq = Math.abs(q), N = Math.floor((p.R * p.B) ** 2 * aq / (2 * m * p.dV)), vmax = aq * p.B * p.R / m;
    if (vmax >= COSTANTI.c) e.push(`con questi valori la velocità finale (|q|BR/m = ${fmt(vmax, 'm/s')}) supererebbe quella della luce: riduci B o R`);
    else if (N < 1) e.push(`la particella non fa neanche mezzo giro: con ΔV = ${fmt(p.dV, 'V')} il primo raggio supera R; aumenta B o R, o riduci ΔV`);
    else if (N > 20000) e.push(`troppi passaggi nella fessura (${fmt(N)}): aumenta ΔV (al massimo 20 000 mezzi giri)`);
    return e;
  },
  spettrometro(p) {
    const e = [];
    if (p.B === 0) e.push('serve un campo magnetico: B non può essere zero');
    (p.ioni || []).forEach((io, i) => {
      if (io.z === 0) e.push(`lo ione ${i + 1} non ha carica (z = 0): non viene accelerato né deviato`);
      else if (Math.sqrt(2 * Math.abs(io.z) * COSTANTI.e * p.dV / io.m) >= COSTANTI.c) e.push(`lo ione ${i + 1} supererebbe la velocità della luce: riduci ΔV`);
    });
    return e;
  },
  spira_campo(p) {
    return p.x0 < p.D ? [] : [`la spira deve partire prima della fine del campo: x0 (${fmt(p.x0, 'm')}) minore di D (${fmt(p.D, 'm')})`];
  },
  orbita(p, v) {
    return v.id === 'orbita' && !(p.r0 > p.R) ? [`la distanza iniziale r0 (${fmt(p.r0, 'm')}) deve essere maggiore del raggio del corpo centrale (${fmt(p.R, 'm')})`] : [];
  },
  pendolo(p, v) {
    const e = [];
    if (v.id === 'fisico') {
      const lim = p.corpo === 'asta' ? p.ell / 2 : p.R;
      if (p.d > lim * (1 + 1e-12)) e.push(`d (${fmt(p.d, 'm')}) non può superare ${p.corpo === 'asta' ? 'metà dell\'asta' : 'il raggio'} (${fmt(lim, 'm')}): il perno deve stare sul corpo`);
    }
    return e;
  },
};
// massa e carica della particella scelta per nome (CODATA 2022) o scritta con q e m («altra»)
export const particella = p => (PARTICELLE[p.particella] ? { q: PARTICELLE[p.particella].z * COSTANTI.e, m: PARTICELLE[p.particella].m } : { q: p.q, m: p.m });
function particellaOk(p, carica = false) {
  const e = [];
  if (carica && particella(p).q === 0) e.push('la particella deve avere una carica: q non può essere zero');
  return e;
}
// i valori di base che dipendono dagli altri parametri (def null nel catalogo)
const CALCOLATI = {
  piano_inclinato: { omega0: p => (p.R > 0 ? p.v0 / p.R : 0) },
  oscillatore: { omega_f: p => Math.sqrt(p.k / p.m) },
  pendolo: { d: p => (p.corpo === 'asta' ? p.ell / 2 : p.R) },
};

// ---------------------------------------------------------------- un valore di un parametro
// def: la descrizione del parametro nel catalogo. Restituisce il valore nell'unità dell'app o lancia un errore
export function leggiParametro(nome, def, v) {
  if (def.tipo === 'scelta') {
    const k = typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_') : null;
    if (!k || !Object.hasOwn(def.valori, k)) throw new Error(`«${nome}» deve essere uno tra ${elencoNomi(Object.keys(def.valori))}`);
    return k;
  }
  let x;
  try { x = leggiValore(v, def.dim); } catch (err) { throw new Error(`«${nome}»: ${err.message}`); }
  if (def.intero && !Number.isInteger(x)) throw new Error(`«${nome}» deve essere un numero intero`);
  const u = unitaDi(def.dim);
  if (x < def.min || x > def.max) throw new Error(`«${nome}» = ${fmt(x, u, 4)} è fuori dai limiti della scena: da ${fmt(def.min, u, 4)} a ${fmt(def.max, u, 4)}`);
  return x;
}

// i valori di una variante: quelli dati (dati: nome → valore già letto) più quelli di base. dibase: i nomi presi di base
export function completa(sc, v, dati = {}) {
  const p = {}, dibase = new Set(), nomi = [...v.parametri, ...v.iniziali];
  // gli elenchi (es. le cariche): quelli dati o quelli di base della scena
  for (const k of v.elenchi || []) {
    if (Object.hasOwn(dati, k)) p[k] = dati[k];
    else { p[k] = clonaElenco(v.base && Object.hasOwn(v.base, k) ? v.base[k] : sc.elenchi[k].def); dibase.add(k); }
  }
  // il valore di base: quello della variante, se ne ha uno diverso, altrimenti quello della scena
  const base = k => (v.base && Object.hasOwn(v.base, k) ? v.base[k] : sc.parametri[k].def);
  for (const k of nomi) if (Object.hasOwn(dati, k)) p[k] = dati[k];
  // prima i valori fissi, poi le frazioni di altri parametri, infine quelli calcolati dalla scena
  for (const k of nomi) {
    if (Object.hasOwn(p, k)) continue;
    const d = base(k);
    if (d === null || isObj(d)) continue;
    p[k] = d; dibase.add(k);
  }
  for (const k of nomi) {
    if (Object.hasOwn(p, k)) continue;
    const d = base(k);
    if (isObj(d)) { p[k] = (p[d.di] ?? base(d.di)) * d.per; dibase.add(k); }
  }
  for (const k of nomi) {
    if (Object.hasOwn(p, k)) continue;
    const f = CALCOLATI[sc.id]?.[k];
    p[k] = f ? f(p) : 0; dibase.add(k);
  }
  return { p, dibase };
}
export const vincoli = (sc, v, p) => VINCOLI[sc.id]?.(p, v) || [];
export const clonaElenco = xs => (xs || []).map(e => ({ ...e }));

// ---------------------------------------------------------------- un elenco (es. "cariche": [{q, x, y, z}, …])
// def: la descrizione nel catalogo (min, max, campi, obbligatori). Restituisce gli elementi con i valori nell'unità
// dell'app; gli errori finiscono in err
export function leggiElenco(nome, def, val, err) {
  if (!Array.isArray(val)) { err.push(`«${nome}» deve essere un elenco [{…}, …]`); return null; }
  if (val.length < (def.min ?? 0) || val.length > def.max) { err.push(`«${nome}»: da ${def.min ?? 0} a ${def.max} elementi (ce ne sono ${val.length})`); if (val.length > def.max) return null; }
  const campi = Object.keys(def.campi), out = [];
  val.forEach((e, i) => {
    const dove = `${nome}[${i + 1}]`;
    if (!isObj(e)) { err.push(`«${dove}» deve essere un oggetto {${campi.join(', ')}}`); return; }
    const x = {};
    for (const k of Object.keys(e)) if (!campi.includes(k)) err.push(`«${dove}»: campo «${String(k).slice(0, 20)}» sconosciuto (ammessi: ${campi.join(', ')})`);
    for (const k of campi) {
      if (Object.hasOwn(e, k)) { try { x[k] = leggiParametro(`${dove}.${k}`, def.campi[k], e[k]); } catch (er) { err.push(er.message); } }
      else if ((def.obbligatori || []).includes(k)) err.push(`«${dove}»: manca «${k}»`);
      else x[k] = def.campi[k].def ?? 0;
    }
    out.push(x);
  });
  return out;
}

// i parametri che contano nella configurazione scelta (gli altri si nascondono nel pannello e nella scheda)
const RILEVANTE = {
  piano_inclinato: { r_int: p => p.corpo === 'cilindro_spesso', mu_s2: p => p.config === 'sul_piano', mu_d2: p => p.config === 'sul_piano', d: p => p.config === 'sul_piano', M: p => p.config !== 'sul_piano' },
  proiettile: { b: p => p.aria === 'lineare', c: p => p.aria === 'quadratica', m: p => p.aria !== 'nessuna' },
  molla: { mu_s: () => true },
  pendolo: { ell: p => p.corpo === 'asta', R: p => p.corpo !== 'asta' },
  blocchi_contatto: { m3: p => p.n === undefined || p.n >= 3 },
  condensatore: { V: p => p.dato !== 'carica', Q: p => p.dato === 'carica', f: p => p.eps_r !== 1, disposizione: p => p.eps_r !== 1 && p.f > 0 && p.f < 1 },
};
// q e m contano solo con la particella «altra»
for (const k of ['carica_E', 'carica_B', 'selettore_velocita', 'ciclotrone']) RILEVANTE[k] = { q: p => p.particella === 'altra', m: p => p.particella === 'altra' };
export const rilevante = (sc, k, p) => (RILEVANTE[sc.id]?.[k] ? RILEVANTE[sc.id][k](p) : true);
// l'intervallo del cursore di un parametro: [da, a] del catalogo (anche relativo a un altro parametro, es. s0 fino a
// L), dentro i limiti; con log, la scala logaritmica (e lo 0 in fondo se il minimo è 0)
// Il cursore può anche dipendere da altri valori: {di: "d", da: -8, a: 8} (da −8d a 8d; senza: l'intervallo se quel
// parametro non c'è) oppure {attorno: "cariche", asse: "x"} (attorno alle posizioni di un elenco)
export function intervalloCursore(def, p) {
  let c = def.cursore || [def.min, def.max];
  if (isObj(c) && c.di) c = Number.isFinite(p[c.di]) ? [c.da * p[c.di], c.a * p[c.di]] : c.senza || [def.min, def.max];
  else if (isObj(c) && c.attorno) {
    const xs = (p[c.attorno] || []).map(e => e[c.asse] ?? 0), tutte = (p[c.attorno] || []).flatMap(e => [e.x ?? 0, e.y ?? 0, e.z ?? 0]);
    const lato = Math.max(Math.max(...tutte, 0) - Math.min(...tutte, 0), 0.01), m = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
    c = [m - lato * 1.5, m + lato * 1.5];
  }
  let lo = typeof c[0] === 'string' ? p[c[0]] : c[0], hi = typeof c[1] === 'string' ? p[c[1]] : c[1];
  lo = Math.max(def.min, lo); hi = Math.min(def.max, hi);
  return { lo, hi, log: !!def.log, minlog: def.minlog ?? (def.min > 0 ? def.min : def.max * 1e-4) };
}

// ---------------------------------------------------------------- il blocco intero
// testo: il contenuto del blocco (o un oggetto già letto). cat: il catalogo (prepara). Restituisce la descrizione
// completa oppure lancia FisError con l'elenco degli errori
export function leggiBlocco(testo, cat) {
  const err = [], avvisi = [];
  let b = testo;
  if (typeof testo === 'string') {
    if (new TextEncoder().encode(testo).length > MAX_BYTE) throw new FisError([`il blocco è troppo lungo (al massimo ${MAX_BYTE / 1024} KB)`]);
    try { b = JSON.parse(testo); } catch { throw new FisError(['il blocco non è un JSON valido']); }
  }
  if (!isObj(b)) throw new FisError(['il blocco deve essere un oggetto JSON {…}']);
  // la scena e la variante (i campi sconosciuti si controllano dopo: gli elenchi dipendono dalla scena)
  if (typeof b.scena !== 'string' || !b.scena.trim()) throw new FisError([...err, 'manca «scena»: il nome di una scena del catalogo']);
  const sc = cat.scene.get(b.scena.trim());
  if (!sc) throw new FisError([...err, `la scena «${b.scena.slice(0, 40)}» non c'è nel laboratorio (ci sono: ${cat.elenco.map(s => s.id).join(', ')})`]);
  let v = sc.varianti[0];
  if (b.variante != null) {
    v = typeof b.variante === 'string' ? sc.var.get(b.variante.trim()) : null;
    if (!v) throw new FisError([...err, `la variante «${String(b.variante).slice(0, 30)}» non c'è nella scena «${sc.id}» (ci sono: ${[...sc.var.keys()].join(', ')})`]);
  }
  const elenchi = Object.keys(sc.elenchi || {}), ammessi = [...CAMPI, ...(v.elenchi || [])];
  for (const k of Object.keys(b)) if (!ammessi.includes(k)) {
    err.push(elenchi.includes(k) ? `«${k}» non c'è nella variante «${v.id}»` : `campo «${String(k).slice(0, 30)}» sconosciuto (ammessi: ${ammessi.join(', ')})`);
  }
  let titolo = '';
  if (b.titolo != null) {
    if (typeof b.titolo !== 'string') err.push('«titolo» deve essere un testo');
    else if (b.titolo.length > MAX_TITOLO) err.push(`«titolo» è troppo lungo (al massimo ${MAX_TITOLO} caratteri)`);
    else titolo = b.titolo.trim();
  }
  // parametri e valori iniziali: in uno dei due oggetti, purché della variante
  const nomi = new Set([...v.parametri, ...v.iniziali]), dati = {};
  for (const campo of ['parametri', 'iniziali']) {
    if (b[campo] == null) continue;
    if (!isObj(b[campo])) { err.push(`«${campo}» deve essere un oggetto {nome: valore}`); continue; }
    for (const [k, val] of Object.entries(b[campo])) {
      if (!nomi.has(k)) {
        const altrove = sc.varianti.filter(x => x !== v && (x.parametri.includes(k) || x.iniziali.includes(k))).map(x => x.id);
        err.push(altrove.length ? `«${k}» non c'è nella variante «${v.id}» (c'è in ${elencoNomi(altrove)})`
          : `«${k}» non è un parametro della scena (ammessi: ${[...nomi].join(', ')})`);
        continue;
      }
      if (Object.hasOwn(dati, k)) { err.push(`«${k}» è scritto due volte`); continue; }
      try { dati[k] = leggiParametro(k, sc.parametri[k], val); } catch (e) { err.push(e.message); }
    }
  }
  for (const k of v.elenchi || []) if (b[k] != null) { const x = leggiElenco(k, sc.elenchi[k], b[k], err); if (x) dati[k] = x; }
  if (err.length) throw new FisError(err);
  const { p, dibase } = completa(sc, v, dati);
  for (const k of Object.keys(p)) {
    const d = sc.parametri[k];
    if (!d) continue;
    if (d.tipo !== 'scelta' && dibase.has(k) && (p[k] < d.min || p[k] > d.max)) err.push(`il valore di base di «${k}» (${fmt(p[k], unitaDi(d.dim))}) esce dai limiti: scrivi «${k}» nel blocco`);
  }
  err.push(...vincoli(sc, v, p));
  // cosa mostrare: le voci sbagliate si ignorano (con un avviso), il disegno non si blocca per questo
  const mostra = { ...(v.mostra || {}) };
  if (b.mostra != null) {
    if (!isObj(b.mostra)) avvisi.push('«mostra» ignorato: deve essere un oggetto');
    else for (const [k, val] of Object.entries(b.mostra)) {
      if (MOSTRA_BOOL.includes(k)) { if (typeof val === 'boolean') mostra[k] = val; else avvisi.push(`«mostra.${k}» ignorato: serve true o false`); }
      else if (k === 'vista') { if (val === '2d' || val === '3d') mostra.vista = val; else avvisi.push('«mostra.vista» ignorato: "2d" o "3d"'); }
      else if (k === 'assi') { if (val === 'orizzontali' || val === 'lungo_il_piano') mostra.assi = val; else avvisi.push('«mostra.assi» ignorato: "orizzontali" o "lungo_il_piano"'); }
      else if (k === 'grafici') {
        const ok = Array.isArray(val) ? val.filter(g => typeof g === 'string' && v.grafici.includes(g)).slice(0, 4) : [];
        if (ok.length) mostra.grafici = [...new Set(ok)];
        if (!Array.isArray(val) || ok.length < val.length) avvisi.push(`«mostra.grafici»: valgono solo ${v.grafici.join(', ')}`);
      } else avvisi.push(`«mostra.${String(k).slice(0, 20)}» ignorato (si può scegliere: vista, ${MOSTRA_BOOL.join(', ')}, assi, grafici)`);
    }
  }
  // le domande dell'esercizio (la risposta dell'app resta nascosta finché non la chiedi)
  const domande = [];
  if (b.domande != null) {
    if (!Array.isArray(b.domande)) err.push('«domande» deve essere un elenco');
    else {
      if (b.domande.length > MAX_DOMANDE) err.push(`al massimo ${MAX_DOMANDE} domande`);
      b.domande.slice(0, MAX_DOMANDE).forEach((d, i) => {
        const q = typeof d === 'string' ? { testo: d } : d;
        if (!isObj(q) || typeof q.testo !== 'string' || !q.testo.trim()) { err.push(`domanda ${i + 1}: serve {"testo": "…"}`); return; }
        if (q.testo.length > MAX_TESTO) { err.push(`domanda ${i + 1}: testo troppo lungo (al massimo ${MAX_TESTO} caratteri)`); return; }
        const extra = Object.keys(q).filter(k => k !== 'testo' && k !== 'grandezza');
        if (extra.length) err.push(`domanda ${i + 1}: campo «${extra[0]}» sconosciuto (ammessi: testo, grandezza)`);
        if (q.grandezza != null && !(typeof q.grandezza === 'string' && v.grandezze.includes(q.grandezza))) {
          err.push(`domanda ${i + 1}: «grandezza» deve essere una tra ${v.grandezze.join(', ')}`); return;
        }
        domande.push({ testo: q.testo.trim(), grandezza: q.grandezza || null });
      });
    }
  }
  // i risultati scritti dal tutor: l'app li confronta con i suoi
  const risultati = [];
  if (b.risultati != null) {
    if (!isObj(b.risultati)) err.push('«risultati» deve essere un oggetto {grandezza: valore}');
    else {
      const voci = Object.entries(b.risultati);
      if (voci.length > MAX_RISULTATI) err.push(`al massimo ${MAX_RISULTATI} risultati`);
      for (const [k, val] of voci.slice(0, MAX_RISULTATI)) {
        if (!v.grandezze.includes(k)) { err.push(`risultato «${k}»: non è una grandezza della scena (ci sono: ${v.grandezze.join(', ')})`); continue; }
        const g = sc.grandezze[k];
        if (g.tipo === 'testo') {
          if (typeof val !== 'string' || val.length > 80) err.push(`risultato «${k}»: serve un testo breve`);
          else risultati.push({ k, testo: val.trim() });
          continue;
        }
        try {
          const x = leggiValore(val, g.dim), r = leggiNumero(val);
          // la tolleranza: mezza unità dell'ultima cifra scritta, nell'unità usata dal tutor (riportata in SI)
          const scr = typeof val === 'number' ? String(val) : String(val).slice(0, String(val).length - r.resto.length).trim();
          const mant = scr.replace(/\s*(?:[eE]|[·×xX*⋅]\s*10).*$/, ''), tutte = mant.replace(/\D/g, '').replace(/^0+/, '');
          // un intero scritto per intero («10», «100», «10 700»): ogni cifra conta, anche gli zeri finali. Prima «10 m/s»
          // valeva da 5 a 15 (una cifra significativa) e 14,9 risultava giusto; ora la tolleranza è l'1 % (o mezza unità)
          const cifre = Number.isInteger(r.n) && tutte === String(Math.abs(r.n)) ? Math.max(1, tutte.length) : cifreScritte(mant);
          const fatt = r.n !== 0 ? x / r.n : 1;
          const mezza = r.n !== 0 ? 0.5 * Math.pow(10, Math.floor(Math.log10(Math.abs(r.n))) - cifre + 1) * Math.abs(fatt) : 0;
          risultati.push({ k, valore: x, scritto: typeof val === 'number' ? `${val} ${unitaDi(g.dim)}`.trim() : val.trim(), mezza });
        } catch (e) { err.push(`risultato «${k}»: ${e.message}`); }
      }
    }
  }
  if (err.length) throw new FisError(err);
  return { scena: sc.id, variante: v.id, sc, v, titolo: titolo || v.titolo || sc.titolo, p, dibase, mostra, domande, risultati, avvisi, dati: b };
}

// ---------------------------------------------------------------- confronto tra i risultati del tutor e quelli dell'app
// riep: i valori calcolati dall'app (nome → numero o testo). Tolleranza: il più grande tra l'1 % e mezza unità
// dell'ultima cifra scritta dal tutor
const normTesto = s => norm(String(s).toLowerCase()).replace(/[^\p{L}\p{N}]/gu, '');
export function confronta(risultati, riep, sc) {
  return risultati.map(r => {
    const g = sc.grandezze[r.k], app = riep[r.k];
    if (app == null || (typeof app === 'number' && !Number.isFinite(app))) return { ...r, nome: g.nome, stato: 'nd' };
    if (r.testo != null) return { ...r, nome: g.nome, app, stato: normTesto(app) === normTesto(r.testo) ? 'ok' : 'diverso' };
    const tol = Math.max(0.01 * Math.abs(app), r.mezza, 1e-12 * Math.abs(r.valore));
    const diff = r.valore - app;
    return { ...r, nome: g.nome, app, diff, rel: app !== 0 ? diff / Math.abs(app) : null, stato: Math.abs(diff) <= tol ? 'ok' : 'diverso' };
  });
}

// la descrizione di partenza di una scena (dalla libreria, senza il tutor): i valori di base
export function sceltaDiBase(cat, scena, variante) {
  const sc = cat.scene.get(scena), v = (variante && sc.var.get(variante)) || sc.varianti[0];
  const { p, dibase } = completa(sc, v, {});
  return { scena: sc.id, variante: v.id, sc, v, titolo: v.titolo || sc.titolo, p, dibase, mostra: { ...(v.mostra || {}) }, domande: [], risultati: [], avvisi: [], dati: { scena: sc.id, variante: v.id } };
}
