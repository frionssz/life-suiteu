// ============ LE SCENE DEL LABORATORIO FISICA ============
// Ogni scena del catalogo ha qui la sua fisica: simula(descrizione) → moto (vedi motore.js). Una prova controlla che
// ogni scena del catalogo abbia la sua fisica e viceversa.
import { simula as piano } from './piano.js';
import { simula as proiettile } from './proiettile.js';
import { simMolla, simPendolo, simOscillatore } from './oscillazioni.js';
import { simAtwood, simBlocchi, simCircolare, simGiro, simCurva } from './dinamica.js';
import { simUrti } from './urti.js';
import { simRotazione, simMomentoAngolare } from './rotazioni.js';
import { simOrbita } from './gravita.js';
import { simCariche, simDipolo, simGauss, simCondensatore } from './elettro.js';
import { simFili, simForzaFili, simSpira, simSolenoide, simHall } from './magneto.js';
import { simCaricaE, simCaricaB, simSelettore, simCiclotrone, simSpettrometro } from './lorentz.js';
import { simBarra, simSpiraCampo, simAlternatore } from './induzione.js';

export const FISICA = {
  piano_inclinato: (p, v) => piano(p, v),
  proiettile: p => proiettile(p),
  molla: (p, v) => simMolla(p, v),
  pendolo: (p, v) => simPendolo(p, v),
  oscillatore: (p, v) => simOscillatore(p, v),
  atwood: (p, v) => simAtwood(p, v),
  blocchi_contatto: (p, v) => simBlocchi(p, v),
  circolare: (p, v) => simCircolare(p, v),
  giro_della_morte: (p, v) => simGiro(p, v),
  curva_sopraelevata: p => simCurva(p),
  urti: (p, v) => simUrti(p, v),
  rotazione_asse: (p, v) => simRotazione(p, v),
  momento_angolare: (p, v) => simMomentoAngolare(p, v),
  orbita: (p, v) => simOrbita(p, v),
  cariche: p => simCariche(p),
  dipolo: (p, v) => simDipolo(p, v),
  gauss: (p, v) => simGauss(p, v),
  condensatore: (p, v) => simCondensatore(p, v),
  fili: p => simFili(p),
  forza_fili: p => simForzaFili(p),
  spira: p => simSpira(p),
  solenoide: p => simSolenoide(p),
  effetto_hall: p => simHall(p),
  carica_E: p => simCaricaE(p),
  carica_B: p => simCaricaB(p),
  selettore_velocita: p => simSelettore(p),
  ciclotrone: p => simCiclotrone(p),
  spettrometro: p => simSpettrometro(p),
  barra_binari: (p, v) => simBarra(p, v),
  spira_campo: (p, v) => simSpiraCampo(p, v),
  alternatore: (p, v) => simAlternatore(p, v),
};

// d: la descrizione letta da blocco.js (scena, variante, p)
export function simula(d) {
  const f = FISICA[d.scena];
  if (!f) throw new Error(`la scena «${d.scena}» non ha ancora la sua fisica`);
  return f(d.p, d.variante);
}
