// ============ indici dei materiali ============
// L'Assistente usa un indice di ogni materiale (pagine, sezioni, argomenti, ore stimate) per organizzare lo studio di più
// esami. Lo prepara il server in sottofondo, un file alla volta (indici.py): qui si vede l'avanzamento e si dà «Prepara gli
// indici», «Ferma» e «Riprendi». Due posti: Impostazioni → Intelligenza artificiale e la scheda Materiali di ogni esame.
import { S, api, saveSettings, changed, dispositivo } from './store.js';
import { $$, esc, toast } from './util.js';

const NOMI = { senza_testo: 'senza testo (scansioni)', protetto: 'protetti da password', troppo_grande: 'troppo grandi', errore: 'in errore' };
const FINALI = ['pronto', 'senza_testo', 'protetto', 'troppo_grande', 'errore'];
let ultimo = null, timer = null;
const osservatori = new Set();       // [elemento, funzione che lo ridisegna]: si smette di guardare quando l'elemento esce dalla pagina

export async function caricaIndici() {
  try { ultimo = await api('indici'); } catch { /* server non aggiornato: niente indici, la pagina resta com'era */ }
  return ultimo;
}

function giro() {
  for (const o of [...osservatori]) if (!o[0].isConnected) osservatori.delete(o);
  if (!osservatori.size) { clearInterval(timer); timer = null; return; }
  caricaIndici().then(st => { if (st) osservatori.forEach(([el, f]) => el.isConnected && f(st)); });
}
function osserva(el, f) {
  osservatori.add([el, f]);
  if (!timer) timer = setInterval(giro, 2500);
}

const conti = (e = {}) => {
  const tot = Object.values(e).reduce((a, b) => a + b, 0), pronti = e.pronto || 0;
  const finiti = FINALI.reduce((a, k) => a + (e[k] || 0), 0);
  return { tot, pronti, finiti, attesa: (e.attesa || 0) + (e.manca || 0), altri: finiti - pronti };
};
const barra = (a, b) => `<span class="idx-track" role="progressbar" aria-valuemin="0" aria-valuemax="${b}" aria-valuenow="${a}"><i style="width:${b ? Math.round(100 * a / b) : 0}%"></i></span>`;
const lavoro = st => st.in_corso ? `<span class="muted idx-now">Sto leggendo «${esc((st.in_corso.titolo || '').slice(0, 80))}»…</span>` : '';

function cardHTML(st) {
  const tot = { ...st.stati, manca: st.senza_indice };
  const c = conti(tot);
  const altri = Object.entries(NOMI).filter(([k]) => st.stati[k]).map(([k, n]) => `${st.stati[k]} ${n}`).join(' · ');
  const inCoda = c.attesa;
  return `<div class="idx-card">
    <div class="idx-top"><b>${c.pronti} pronti su ${c.tot}</b> <span class="muted">materiali${inCoda ? ` · ${inCoda} da preparare` : ''}</span></div>
    ${c.tot ? barra(c.finiti, c.tot) : ''}
    ${altri ? `<div class="muted idx-altri">${esc(altri)}. Sono indici con solo titolo e pagine: l'Assistente sa che ci sono, ma non cosa contengono.</div>` : ''}
    ${st.messaggio ? `<div class="tk-warn" role="status">${esc(st.messaggio)}</div>` : lavoro(st)}
    ${st.pausa && inCoda ? `<div class="muted idx-altri">In pausa: ${inCoda} materiali aspettano.</div>` : ''}
    <div class="row">
      ${inCoda || st.senza_indice ? `<button type="button" class="btn dark sm" data-idx="avvia">${st.pausa ? 'Riprendi' : 'Prepara gli indici'}${inCoda ? ` (${inCoda})` : ''}</button>` : `<button type="button" class="btn ghost sm" data-idx="avvia" ${c.tot ? '' : 'disabled'}>Ricontrolla i materiali</button>`}
      ${st.attivo && inCoda ? '<button type="button" class="btn ghost sm" data-idx="ferma">Ferma</button>' : ''}
    </div>
    <label class="switch"><span>Migliora gli indici con l'AI<small class="muted" style="display:block;font-weight:500">Spento di base: gli indici si ricavano dai file senza AI. Acceso, un modello riscrive argomenti e riassunto di ogni materiale.</small></span><input type="checkbox" id="s-idx-ai" ${st.migliora_ai ? 'checked' : ''}></label>
    <div class="note" id="s-idx-nota">${st.migliora_ai
      ? '<b>L\'AI è accesa per gli indici.</b> Con Claude e Gemini il testo dei tuoi materiali (un campione di al massimo 20.000 caratteri per file) <b>va al fornitore</b> scelto sopra per «Indici dei materiali»; con Ollama resta sul tuo ' + dispositivo() + '. Se quel fornitore non risponde, gli indici aspettano: non passano mai a un altro.'
      : 'Con l\'AI spenta niente lascia il tuo ' + dispositivo() + '. Se la accendi, il testo dei materiali va al fornitore scelto per «Indici dei materiali» (sopra, di base Haiku): con Claude e Gemini esce dal ' + dispositivo() + ', con Ollama no.'}
      Gli indici sono dati ricavati dai file: non finiscono nelle esportazioni né nei backup scaricati e si rifanno quando servono.</div>
  </div>`;
}

async function azione(cosa, corso, muto = false) {
  try {
    const st = await api('indici/' + cosa, { method: 'POST', body: corso ? { course_id: corso } : {} });
    ultimo = st; S.settings = { ...S.settings, indici: { ...S.settings.indici, pausa: st.pausa } }; changed('settings');
    if (cosa === 'avvia' && !muto) toast(st.in_coda ? `Preparo ${st.in_coda} indic${st.in_coda === 1 ? 'e' : 'i'} in sottofondo` : 'Gli indici sono già tutti aggiornati');
    if (cosa === 'ferma') toast('Indici fermi: li riprendi quando vuoi');
    return st;
  } catch (e) { toast(e.message || 'Non ci sono riuscito', 'error'); }
}

// Impostazioni → Intelligenza artificiale
export async function montaIndici(box) {
  if (!box) return;
  const disegna = st => { if (st) box.innerHTML = cardHTML(st); };
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-idx]'); if (!b) return;
    const st = await azione(b.dataset.idx === 'avvia' ? 'avvia' : b.dataset.idx); disegna(st);
  });
  box.addEventListener('change', async e => {
    if (e.target.id !== 's-idx-ai') return;
    const acceso = e.target.checked;
    await saveSettings({ indici: { migliora_ai: acceso } });
    toast(acceso ? 'Gli indici nuovi useranno l\'AI: il testo dei materiali va al fornitore scelto' : 'Indici senza AI: niente lascia il ' + dispositivo());
    disegna(await caricaIndici());
  });
  disegna(await caricaIndici());
  if (!ultimo) box.innerHTML = '<div class="note">Gli indici dei materiali ci saranno dopo il prossimo riavvio della Life SuiteU.</div>';
  else osserva(box, disegna);
}

// la scheda Materiali di un esame: una riga con l'avanzamento di quell'esame
function rigaHTML(st, cid) {
  const c = conti(st.per_esame?.[cid]);
  if (!c.tot) return '';
  const lavora = st.attivo && st.in_corso && st.in_corso.corso === cid;
  return `<span class="idx-ic" aria-hidden="true">≡</span><span class="idx-txt"><b>Indici per l'Assistente:</b> ${c.pronti} pronti su ${c.tot}${c.altri ? ` <span class="muted">(${c.altri} senza testo o non leggibili)</span>` : ''}${c.attesa ? ` · ${c.attesa} da preparare` : ''}${lavora ? ` · <span class="muted">leggo «${esc((st.in_corso.titolo || '').slice(0, 50))}»</span>` : ''}</span>
    ${c.attesa && st.attivo ? '' : c.attesa ? '<span class="muted">in pausa</span>' : ''}
    ${c.attesa ? `<button type="button" class="btn ghost sm" data-idx="avvia" data-corso="${esc(cid)}">${st.pausa ? 'Riprendi' : 'Prepara gli indici'}</button>` : ''}
    ${c.attesa && st.attivo ? '<button type="button" class="btn ghost sm" data-idx="ferma">Ferma</button>' : ''}`;
}
export function montaRigaIndici(radice) {
  for (const el of $$('[data-idx-corso]', radice)) {
    const cid = el.dataset.idxCorso;
    const disegna = st => { if (st) { const h = rigaHTML(st, cid); el.innerHTML = h; el.hidden = !h; } };
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-idx]'); if (!b) return;
      disegna(await azione(b.dataset.idx, b.dataset.corso));
    });
    el.hidden = true;
    caricaIndici().then(st => { if (st) { disegna(st); osserva(el, disegna); } });
  }
}
export const rigaIndiciHTML = cid => `<div class="idx-bar" data-idx-corso="${esc(cid)}" hidden></div>`;

// sotto la risposta dell'Assistente, quando per il piano mancano gli indici di alcuni materiali (evento «indici» della chat):
// un pulsante che li prepara in sottofondo. Non parte mai da solo.
export function offertaIndiciHTML(ev) {
  const n = Math.max(0, Math.floor(+ev?.mancanti || 0));
  if (!n) return '';
  const mat = `${n} material${n === 1 ? 'e' : 'i'}`;
  return `<div class="idx-bar idx-offer" data-idx-offer><span class="idx-ic" aria-hidden="true">≡</span><span class="idx-txt">Non ho gli indici di <b>${mat}</b>: senza, il piano si basa solo su titoli e argomenti. Non li preparo da solo.</span><button type="button" class="btn dark sm" data-idx-prepara>Prepara gli indici (${mat})</button></div>`;
}
export function montaOffertaIndici(radice, ev) {
  const el = radice.querySelector('[data-idx-offer]');
  if (!el) return;
  const esami = (Array.isArray(ev.esami) ? ev.esami : []).filter(x => typeof x === 'string');
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-idx-prepara]'); if (!b) return;
    b.disabled = true;
    let st = null;
    for (const cid of esami) st = (await azione('avvia', cid, true)) || st;
    if (!st) { b.disabled = false; return; }
    const resta = x => esami.reduce((a, cid) => a + conti(x.per_esame?.[cid]).attesa, 0);
    const disegna = x => {
      const r = resta(x);
      el.innerHTML = '<span class="idx-ic" aria-hidden="true">≡</span><span class="idx-txt">' + (r
        ? `Preparo gli indici: ne mancano ${r}. Puoi seguire l'avanzamento in Impostazioni → Intelligenza artificiale.`
        : 'Gli indici sono pronti: chiedimi di nuovo il piano e li userò.') + '</span>';
    };
    disegna(st);
    osserva(el, disegna);
  });
}
