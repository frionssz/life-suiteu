// ============ Impostazioni › Widget: il layout della Suite dal computer ============
// In alto lo schema della Suite in piccolo; «Widget attivi» si riordinano trascinando, con misura, opzioni e rimuovi;
// «Aggiungi widget» è la galleria con le anteprime vere; «Ripristina predefinito» chiede conferma. Si può sistemare
// il layout del Mac o quello del telefono. Ogni modifica si salva subito e la Suite dietro si aggiorna da sola.
// In fondo «Borsa»: la fonte dei dati dei widget Titoli e Grafico titolo (chiave di Twelve Data, Yahoo Finance spento di base).
import { S, dispositivo } from './store.js';
import { $, $$, esc, I, confirmBox, toast } from './util.js';
import { chiaveHTML, bindFonte } from './borsa.js';
import { TIPI, NOME_MISURA, layout, layoutSalvato, misureDi, salvaLayout, aggiorna, togliConAnnulla, apriOpzioni, galleriaHTML, bindGalleria, tipoSchermo, salvabile, usabile } from './widgets.js';

let kSel = null;
const COLORI = { orange: 'var(--sb-orange)', red: 'var(--sb-red)', violet: 'var(--sb-violet)', amber: 'var(--sb-amber)', blue: 'var(--sb-blue)' };

// una riga di riassunto delle opzioni (la città del meteo, i titoli…) sotto il nome
const riassunto = w => {
  const d = TIPI[w.tipo];
  try { return d.riassunto ? d.riassunto(w.opzioni || {}) : d.desc || ''; } catch { return ''; }
};

export function widgetPane() {
  const k = kSel || (kSel = tipoSchermo()), lista = layout(k), ignoti = layoutSalvato(k).filter(w => !usabile(w.tipo)).length;
  const salvato = Array.isArray(S_widgets()?.[k]);
  return `<div class="wset" data-wset>
    ${salvabile() ? '' : '<div class="note">Il layout dei widget si potrà salvare dopo il riavvio del server della Life SuiteU. Per ora la Suite mostra quello predefinito.</div>'}
    <div class="wset-top"><div class="seg" data-wk>${[['mac', dispositivo()], ['telefono', 'Telefono']].map(([v, l]) => `<button type="button" data-v="${v}" class="${v === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <span class="muted" style="font-size:12.5px">${k === 'mac' ? 'Computer e tablet: 6 colonne (4 in una finestra stretta)' : 'Telefono: due colonne di quadrati'}${salvato ? '' : ' · layout predefinito'}</span></div>
    <div class="wset-map ${k}" style="--mc:${k === 'mac' ? 6 : 2}">${lista.map(w => {
      const d = TIPI[w.tipo];
      return `<i class="m-${w.misura}" style="--c:${COLORI[d.colore] || COLORI.blue}" title="${esc(d.nome)} · ${NOME_MISURA[w.misura]}">${d.icona}<span>${esc(d.nome)}</span></i>`;
    }).join('') || '<span class="muted" style="grid-column:1/-1;font-size:12.5px;padding:8px">Nessun widget: la Suite è vuota.</span>'}</div>
    <h4>Widget attivi <small class="h4-sub">trascina ${I.menu.replace('<svg', '<svg width="12" height="12" style="vertical-align:-2px"')} per cambiare l'ordine</small></h4>
    <div class="wlist" data-wlist>${lista.map(w => {
      const d = TIPI[w.tipo], ms = misureDi(w.tipo, k);
      return `<div class="wrow" data-wrow="${esc(w.id)}">
        <span class="grip" data-wgrip title="Trascina per spostarlo" aria-label="Sposta">${I.menu}</span>
        <span class="sb-ic sb-sm sb-${d.colore || 'blue'}">${d.icona}</span>
        <span class="wrow-t"><b>${esc(d.nome)}</b><small>${esc(riassunto(w))}</small></span>
        ${ms.length > 1 ? `<select class="in" data-wmis aria-label="Misura">${ms.map(m => `<option value="${m}" ${m === w.misura ? 'selected' : ''}>${NOME_MISURA[m]}</option>`).join('')}</select>` : `<span class="pill">${NOME_MISURA[w.misura]}</span>`}
        <button type="button" class="btn ghost sm" data-wopz title="Opzioni e misura">${I.gear}<span class="hide-sm">Opzioni</span></button>
        <button type="button" class="x-btn" data-wdel title="Togli dalla Suite" aria-label="Togli ${esc(d.nome)}">${I.x}</button></div>`;
    }).join('')}</div>
    ${ignoti ? `<div class="muted" style="font-size:12px">${ignoti === 1 ? 'Un widget salvato non è disponibile' : `${ignoti} widget salvati non sono disponibili`} in questa versione (o la funzione è spenta): resta salvato e non si vede.</div>` : ''}
    <h4>Aggiungi widget <small class="h4-sub">scegli la misura e premi «Aggiungi widget»</small></h4>
    ${galleriaHTML(k, { scala: 0.42 })}
    <div class="row" style="margin-top:4px"><button type="button" class="btn ghost" data-wreset>${I.undo} Ripristina predefinito</button></div>
    <h4>Borsa <small class="h4-sub">da dove arrivano i dati dei widget Titoli e Grafico titolo</small></h4>
    <div class="wset-borsa" data-bfonte>${chiaveHTML({ aperto: true })}</div>
  </div>`;
}
const S_widgets = () => S.settings?.widgets;

function misuraMappa(pane) {
  const map = $('.wset-map', pane); if (!map) return;
  const c = map.classList.contains('mac') ? 6 : 2, w = map.clientWidth - 20;
  map.style.setProperty('--mcell', Math.max(24, Math.floor((w - 5 * (c - 1)) / c)) + 'px');
}

// collega i comandi una volta sola (il pannello delle impostazioni resta lo stesso cambiando scheda)
export function montaWidgetPane(pane) {
  const ridisegna = () => { if (!$('[data-wset]', pane)) return; const y = pane.scrollTop; pane.innerHTML = widgetPane(); misuraMappa(pane); pane.scrollTop = y; };
  if (pane.dataset.wsetBound) return misuraMappa(pane);
  pane.dataset.wsetBound = '1';
  bindFonte(pane);
  // impostazioni appena aperte: si parte dal layout del dispositivo che stai usando
  if (kSel !== tipoSchermo()) { kSel = tipoSchermo(); pane.innerHTML = widgetPane(); }
  misuraMappa(pane);
  const dentro = e => e.target.closest('[data-wset]');
  bindGalleria(pane, () => kSel, () => setTimeout(ridisegna, 30));   // la galleria segue il dispositivo scelto
  pane.addEventListener('click', async e => {
    if (!dentro(e)) return;
    const wk = e.target.closest('[data-wk] button');
    if (wk) { kSel = wk.dataset.v; return ridisegna(); }
    const row = e.target.closest('[data-wrow]');
    if (row && e.target.closest('[data-wopz]')) return apriOpzioni(kSel, row.dataset.wrow, { dopo: () => setTimeout(ridisegna, 30) });
    if (row && e.target.closest('[data-wdel]')) return togliConAnnulla(kSel, row.dataset.wrow, ridisegna), setTimeout(ridisegna, 30);
    if (e.target.closest('[data-wreset]')) {
      if (!(await confirmBox('Rimettere i widget predefiniti? Il layout attuale del ' + (kSel === 'mac' ? dispositivo() : 'telefono') + ' si perde.', { ok: 'Ripristina' }))) return;
      if (await salvaLayout(kSel, null)) toast('Widget predefiniti ripristinati');
      return ridisegna();
    }
  });
  pane.addEventListener('change', e => {
    if (!dentro(e) || !e.target.matches('[data-wmis]')) return;
    aggiorna(kSel, e.target.closest('[data-wrow]').dataset.wrow, { misura: e.target.value });
    setTimeout(ridisegna, 30);
  });
  // riordino trascinando la maniglia (mouse, dito o penna): la riga segue il puntatore, le altre si spostano
  pane.addEventListener('pointerdown', e => {
    const grip = e.target.closest('[data-wgrip]'); if (!grip || !dentro(e)) return;
    const row = grip.closest('[data-wrow]'), list = row.parentElement;
    e.preventDefault();
    try { grip.setPointerCapture(e.pointerId); } catch { }
    row.classList.add('drag');
    const y0 = e.clientY;
    const move = ev => {
      row.style.transform = `translateY(${ev.clientY - y0 - (row.offsetTop - row._top0 || 0)}px)`;
      const rows = $$('[data-wrow]', list).filter(r => r !== row);
      const dopo = rows.find(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
      if (dopo !== row.nextElementSibling) { list.insertBefore(row, dopo || null); }
    };
    row._top0 = row.offsetTop;
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      row.classList.remove('drag'); row.style.transform = '';
      const ordine = $$('[data-wrow]', list).map(r => r.dataset.wrow), cur = layout(kSel);
      if (ordine.join() !== cur.map(w => w.id).join()) salvaLayout(kSel, ordine.map(id => cur.find(w => w.id === id)).filter(Boolean)).then(ridisegna);
    };
    // sulla finestra, non sulla maniglia: il puntatore resta agganciato anche se esce dalla riga
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });
}
