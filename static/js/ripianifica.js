// ============ Agenda → «Ripianifica lo studio» ============
// Il server (agenda_ai.ripianifica) ridistribuisce le sessioni di studio non fatte di tutti gli esami negli spazi liberi
// di Impostazioni → Studio, cambiando il meno possibile. Qui: l'anteprima «prima → dopo» con il motivo, poi «Applica»
// sposta tutto insieme e la notifica offre un solo «Annulla» che rimette ogni sessione dov'era.
import { S, api, changed } from './store.js';
import { $, esc, I, modal, toast, parse } from './util.js';

const quando = o => {
  const d = parse(o.date).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${d} ${o.start}–${o.end}`;
};

function rigaHTML(x, dopo = true) {
  return `<div class="rp-row"><div class="rp-t"><b>${esc(x.title)}</b>${x.course ? `<small class="muted">${esc(x.course)}</small>` : ''}</div>
    <div class="rp-when"><span>${esc(quando(x.prima))}</span>${dopo ? `<span class="rp-arrow" aria-label="diventa">→</span><b>${esc(quando(x.dopo))}</b>` : ''}</div>
    <small class="muted">${esc(x.motivo.charAt(0).toUpperCase() + x.motivo.slice(1))}</small></div>`;
}

function corpoHTML(r) {
  const n = r.spostamenti.length;
  let h = `<p class="rp-sum">${n ? `<b>${n}</b> ${n === 1 ? 'sessione da spostare' : 'sessioni da spostare'}` : 'Nessuna sessione da spostare'}${r.restano ? ` · ${r.restano} ${r.restano === 1 ? 'resta dov\'è' : 'restano dove sono'}` : ''}${r.senza_posto.length ? ` · ${r.senza_posto.length} senza posto` : ''}.</p>`;
  if (n) h += `<div class="rp-list">${r.spostamenti.map(x => rigaHTML(x)).join('')}</div>`;
  if (r.senza_posto.length) h += `<h4>Senza uno spazio libero <small class="h4-sub">restano dove sono</small></h4><div class="rp-list">${r.senza_posto.map(x => rigaHTML(x, false)).join('')}</div>`;
  if (!n && !r.restano && !r.senza_posto.length) h += `<div class="note">Non ci sono sessioni di studio future non fatte: sono gli eventi di categoria «Studio» con un orario.</div>`;
  return h;
}

// aggiorna gli eventi in memoria con quelli rimandati dal server
function aggiorna(evs) {
  for (const e of evs) { const i = S.events.findIndex(x => x.id === e.id); if (i >= 0) S.events[i] = e; }
  changed('events');
}

async function applica(spostamenti) {
  return api('agenda/ripianifica/applica', { method: 'POST', body: { spostamenti } });
}

export function apriRipianifica() {
  let piano = null;
  const m = modal({
    title: 'Ripianifica lo studio', wide: true,
    body: `<div class="note">Le sessioni di studio non fatte (eventi di categoria «Studio») restano dove sono se vanno bene. Si spostano quelle sopra altri impegni, oltre il massimo di ore del giorno, alla vigilia di un altro esame o dopo il loro esame: vanno nel primo spazio libero delle fasce di Impostazioni → Studio. Prima vedi cosa cambia.</div>
      <label class="switch rp-opt"><span>Includi le sessioni non fatte degli ultimi 14 giorni</span><input type="checkbox" id="rp-passate"></label>
      <div id="rp-body" aria-live="polite"><div class="muted">Calcolo…</div></div>`,
    footer: `<button class="btn ghost" data-close>Chiudi</button><button class="btn accent" id="rp-ok" disabled>${I.check} Applica</button>`,
  });
  const body = $('#rp-body', m.el), ok = $('#rp-ok', m.el);
  const calcola = async () => {
    body.innerHTML = '<div class="muted">Calcolo…</div>'; ok.disabled = true;
    try {
      piano = await api('agenda/ripianifica', { method: 'POST', body: { includi_passate: $('#rp-passate', m.el).checked } });
      body.innerHTML = corpoHTML(piano);
      ok.disabled = !piano.spostamenti.length;
      ok.innerHTML = `${I.check} Applica${piano.spostamenti.length ? ` (${piano.spostamenti.length})` : ''}`;
    } catch (err) { body.innerHTML = `<span style="color:var(--bad)">${esc(err.message)}</span>`; }
  };
  $('#rp-passate', m.el).addEventListener('change', calcola);
  ok.addEventListener('click', async () => {
    if (!piano?.spostamenti.length) return;
    ok.disabled = true;
    const sp = piano.spostamenti.map(x => ({ id: x.id, prima: x.prima, dopo: x.dopo }));
    try {
      const r = await applica(sp);
      aggiorna(r.events); m.close();
      const fatti = new Set(r.events.map(e => e.id));
      const indietro = sp.filter(x => fatti.has(x.id)).map(x => ({ id: x.id, prima: x.dopo, dopo: x.prima }));
      toast(`${r.events.length === 1 ? 'Spostata 1 sessione' : `Spostate ${r.events.length} sessioni`}${r.saltati.length ? ` (${r.saltati.length} cambiate nel frattempo: lasciate com'erano)` : ''}`, '', {
        ms: 10000, action: 'Annulla', onAction: async () => {
          try { const u = await applica(indietro); aggiorna(u.events); toast('Sessioni rimesse dov\'erano'); }
          catch (err) { toast('Non riesco ad annullare: ' + err.message, 'err'); }
        },
      });
    } catch (err) { ok.disabled = false; toast(err.message, 'err'); }
  });
  calcola();
}
