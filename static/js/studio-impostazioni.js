// ============ Impostazioni → Studio ============
// Le fasce orarie di studio per ogni giorno della settimana, i periodi liberi, il massimo di ore al giorno e la pausa
// tra due impegni. Il server le controlla (agenda_ai.pulisci_studio) e le usa per calcolare gli spazi liberi che
// arrivano al tutor e all'Assistente quando chiedi un piano di studio, e per «Sposta nel primo spazio libero».
import { S, saveSettings } from './store.js';
import { $, esc, I, toast, debounce, fmtShort } from './util.js';

const GIORNI = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
const PAUSE = [0, 5, 10, 15, 20, 30, 45, 60];
const copia = () => JSON.parse(JSON.stringify(S.settings.studio || { fasce: {}, liberi: [], max_ore: 6, pausa_min: 15 }));

function fasciaHTML(g, i, [a, b]) {
  return `<span class="st-fascia" data-g="${g}" data-i="${i}">
    <input class="in" type="time" step="900" value="${esc(a)}" data-st-a aria-label="${GIORNI[g]}, inizio della fascia ${i + 1}">
    <span class="muted">–</span>
    <input class="in" type="time" step="900" value="${esc(b)}" data-st-b aria-label="${GIORNI[g]}, fine della fascia ${i + 1}">
    <button type="button" class="x-btn" data-st-del title="Togli questa fascia" aria-label="Togli la fascia ${i + 1} di ${GIORNI[g]}">${I.x}</button></span>`;
}

export function studioPane() {
  const st = copia();
  const ore = (st.fasce || {});
  return `<div class="note">Quando chiedi un piano di studio al tutor o all'Assistente, l'app calcola gli spazi liberi da queste fasce, togliendo gli eventi in agenda e le pause, e l'AI mette le sessioni solo lì. Le sessioni di studio sono gli eventi di categoria «Studio».</div>
    <h4>Fasce di studio</h4>
    <div class="st-giorni" id="st-giorni">${GIORNI.map((n, g) => `<div class="st-giorno"><b>${n}</b><div class="st-fasce">${(ore[g] || []).map((f, i) => fasciaHTML(g, i, f)).join('') || '<span class="muted st-libero">giorno libero</span>'}
      <button type="button" class="btn ghost sm" data-st-add="${g}">${I.plus} Fascia</button></div></div>`).join('')}</div>
    <button type="button" class="btn ghost sm" id="st-copia" style="align-self:flex-start">Copia le fasce del lunedì su martedì-venerdì</button>
    <h4>Periodi liberi <small class="h4-sub">vacanze, giorni senza studio</small></h4>
    <div class="list" id="st-liberi">${(st.liberi || []).map((p, i) => `<div class="st-periodo" data-i="${i}"><input class="in" type="date" value="${esc(p.da)}" data-st-da aria-label="Periodo libero ${i + 1}, dal"><span class="muted">al</span><input class="in" type="date" value="${esc(p.a)}" data-st-al aria-label="Periodo libero ${i + 1}, al"><button type="button" class="x-btn" data-st-pdel title="Togli questo periodo" aria-label="Togli il periodo libero ${i + 1}">${I.trash}</button></div>`).join('') || '<div class="muted" style="font-size:13px">Nessun periodo libero.</div>'}</div>
    <button type="button" class="btn ghost sm" id="st-padd" style="align-self:flex-start">${I.plus} Aggiungi un periodo libero</button>
    <div class="fgrid">
      <label class="f">Massimo di ore di studio al giorno<input class="in" type="number" id="st-max" min="0.5" max="16" step="0.5" value="${esc(st.max_ore)}"></label>
      <label class="f">Pausa tra due impegni<select class="in" id="st-pausa">${PAUSE.map(p => `<option value="${p}" ${+st.pausa_min === p ? 'selected' : ''}>${p ? p + ' minuti' : 'nessuna'}</option>`).join('')}</select></label>
    </div>`;
}

// gli eventi del riquadro: collegati una volta sola al pannello delle impostazioni (che ridisegna i suoi riquadri);
// le modifiche vanno in S.settings.studio e si salvano (il server le controlla e rimanda quelle valide)
export function montaStudioPane(pane, ridisegna) {
  if (pane.dataset.stBound) return;
  pane.dataset.stBound = '1';
  const st = () => (S.settings.studio ||= copia());
  const dentro = e => e.target.closest('.st-giorni, .st-periodo, #st-liberi, #st-copia, #st-padd, #st-max, #st-pausa');
  const salva = debounce(async () => {
    try { await saveSettings({ studio: st() }); toast('Salvato'); }
    catch (err) { toast('Non riesco a salvarlo: ' + err.message, 'err'); }
  }, 500);
  // aggiunte e tolte: si salva subito e il riquadro si ridisegna con quello che il server ha tenuto
  const subito = async () => { try { await saveSettings({ studio: st() }); } catch (err) { toast(err.message, 'err'); } ridisegna(); };
  pane.addEventListener('change', e => {
    if (!dentro(e)) return;
    const f = e.target.closest('.st-fascia');
    if (f) {
      const v = st().fasce[f.dataset.g][+f.dataset.i];
      if (e.target.matches('[data-st-a]')) v[0] = e.target.value; else v[1] = e.target.value;
      if (!v[0] || !v[1] || v[0] >= v[1]) return toast('La fascia deve finire dopo l\'inizio: correggila per salvarla', 'err');
      return salva();
    }
    const p = e.target.closest('.st-periodo');
    if (p) {
      const v = st().liberi[+p.dataset.i];
      if (e.target.matches('[data-st-da]')) { v.da = e.target.value; if (!v.a || v.a < v.da) v.a = v.da; } else v.a = e.target.value;
      return subito();
    }
    if (e.target.id === 'st-max') { st().max_ore = +e.target.value || 6; return salva(); }
    if (e.target.id === 'st-pausa') { st().pausa_min = +e.target.value; return salva(); }
  });
  pane.addEventListener('click', e => {
    if (!dentro(e)) return;
    const s = st();
    const add = e.target.closest('[data-st-add]');
    if (add) {
      const l = (s.fasce[add.dataset.stAdd] ||= []), last = l[l.length - 1], da = last ? last[1] : '09:00';
      if (da >= '22:00') return toast('Non c\'è più posto dopo l\'ultima fascia', 'err');
      const h = Math.min(24, +da.slice(0, 2) + 2);
      l.push([da, h === 24 ? '23:59' : `${String(h).padStart(2, '0')}:${da.slice(3)}`]);
      return subito();
    }
    const del = e.target.closest('[data-st-del]');
    if (del) { const f = del.closest('.st-fascia'); s.fasce[f.dataset.g].splice(+f.dataset.i, 1); return subito(); }
    if (e.target.closest('#st-copia')) { for (const g of ['1', '2', '3', '4']) s.fasce[g] = JSON.parse(JSON.stringify(s.fasce['0'] || [])); toast('Fasce copiate da lunedì a venerdì'); return subito(); }
    if (e.target.closest('#st-padd')) {
      const o = new Date(), d = `${o.getFullYear()}-${String(o.getMonth() + 1).padStart(2, '0')}-${String(o.getDate()).padStart(2, '0')}`;
      s.liberi.push({ da: d, a: d }); toast(`Periodo libero aggiunto (${fmtShort(d)}): scegli le date`); return subito();
    }
    const pd = e.target.closest('[data-st-pdel]');
    if (pd) { s.liberi.splice(+pd.closest('.st-periodo').dataset.i, 1); return subito(); }
  });
}
