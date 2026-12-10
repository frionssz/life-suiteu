// ============ SECONDO CERVELLO: schede, ripasso dilazionato e cattura dal resto dell'app ============
// Le schede stanno sul server (memoria.py, rotte /api/memoria): qui c'è solo l'interfaccia, l'algoritmo FSRS sta là.
// - S.memoria: il riassunto (quante schede da ripassare per esame). Arriva con il bootstrap e si aggiorna con
//   refreshMemoria(); se manca, il server non è ancora stato riavviato dopo l'aggiornamento e tutto resta nascosto
// - cardEditor / openCard: le finestre per creare, modificare e leggere una scheda
// - mountCardList / mountCardStats: l'elenco con ricerca e filtri e le statistiche (scheda «Schede» dell'esame, pagina Memoria)
// - startReview: la sessione di ripasso a tutto schermo (richiamo attivo, quattro voti, Annulla, tasti e gesti)
// - saveCards / proposeCard: salvare flashcard, domande sbagliate dei quiz e risposte del tutor come schede
// - collegamenti (fase 2): [[Titolo]] nel testo (con il completamento), «Collega», «Collegata da», il grafo locale,
//   le proposte del tutor (suggestLinks), le schede da una mappa concettuale (mapToCards)
// Pulsanti che funzionano in qualunque pagina (un solo ascoltatore in fondo al file): [data-rv-start="<esame>"],
// [data-rv-all], [data-sk-new] (data-sk-course, data-sk-topic), [data-sk-open="<id>"], [data-rv-agenda], [data-mem-set]
import { S, api, changed, onChange, courseColor, restoreTrash, saveSettings } from './store.js';
import { $, $$, esc, I, md, mathText, katexReady, modal, toast, confirmBox, debounce, fmtShort, parse, today, guardModal, isolaSchermata } from './util.js';
import { hydrate } from './visual.js';
import { eventForm } from './forms.js';

// ---------------------------------------------------------------- stato condiviso
let ver = 0;   // cresce a ogni modifica: elenchi e statistiche tenuti in memoria si ricaricano
const bump = () => { ver++; };
export const memOn = () => !!S.memoria;
export async function refreshMemoria() {
  try { S.memoria = await api('memoria/oggi'); } catch { return; }
  bump(); changed('memoria');
}
// dati ricaricati (anche da un altro dispositivo), esami o argomenti eliminati: le schede possono essere cambiate
onChange(what => { if (what === 'all' || what === 'courses' || what === 'topics') { bump(); if (what !== 'all' && memOn()) refreshMemoria(); } });

const courseOf = id => S.courses.find(c => c.id === id);
const topicOf = id => S.topics.find(t => t.id === id);
const ini = n => (n || '?').split(/\s+/).filter(w => w.length > 2 || /\d/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase() || (n || '?').slice(0, 2).toUpperCase();
const VUOTO = { totale: 0, dovute: 0, nuove: 0, nuove_oggi: 0, padroneggiate: 0 };
export const summaryOf = cid => S.memoria?.esami?.[cid] || VUOTO;
export const toDoOf = cid => { const s = summaryOf(cid); return s.dovute + s.nuove_oggi; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// l'intervallo scritto sotto un pulsante: «oggi», «1 g», «12 g», «2,5 mesi», «1 anno»
export function fmtIvl(n) {
  n = +n || 0;
  if (n <= 0) return 'oggi';
  if (n < 31) return `${n} g`;
  const dec = x => String(Math.round(x * 10) / 10).replace('.', ',');
  if (n < 365) { const m = n / 30.4; return `${dec(m)} ${dec(m) === '1' ? 'mese' : 'mesi'}`; }
  const a = n / 365; return `${dec(a)} ${dec(a) === '1' ? 'anno' : 'anni'}`;
}
const STATO = { nuova: ['Nuova', 'var(--blue)'], da_ripassare: ['Da ripassare', 'var(--orange)'], in_corso: ['In corso', 'var(--teal)'], padroneggiata: ['Padroneggiata', 'var(--green)'], sospesa: ['Sospesa', 'var(--gray)'] };
const whenTxt = c => {
  if (!c.due || !['in_corso', 'padroneggiata'].includes(c.status)) return '';
  // M14: le scadenze sono giorni di studio (cambiano alle 4, come dice il server): tra mezzanotte e le 4 «oggi» è ancora
  // il giorno prima. Se il riassunto non è ancora arrivato si usa la data del Mac.
  const base = S.memoria?.giorno || today(), d = Math.round((parse(c.due) - parse(base)) / 86400000);
  return d <= 0 ? 'oggi' : d === 1 ? 'domani' : `tra ${fmtIvl(d)}`;
};
const RATE = { 1: 'Di nuovo', 2: 'Difficile', 3: 'Bene', 4: 'Facile' };
const IMG_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const imgUrl = rel => `/api/memoria/img/${rel.split('/').map(encodeURIComponent).join('/')}`;

// ---------------------------------------------------------------- collegamenti [[Titolo]] (fase 2)
// Nel testo di una scheda (fronte, retro, essenza, contenuto) [[Titolo]] collega un'altra scheda. Il server tiene la
// tabella dei collegamenti (memoria.py: sync_links); qui si disegnano: nella vista della scheda si aprono con un clic
// (quelli che non trovano una scheda si possono creare), nel ripasso e nell'anteprima sono solo evidenziati
const WIKI = /\[\[([^\[\]\n]{1,200}?)\]\]/g;
const keyT = t => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
export const stripWiki = s => String(s ?? '').replace(WIKI, '$1');
function withLinks(render, src, links) {
  const found = [];
  const s = String(src ?? '').replace(/[]/g, '').replace(WIKI, (_, t) => { found.push(t.replace(/\s+/g, ' ').trim()); return `${found.length - 1}`; });
  const html = render(s);
  return found.length ? html.replace(/(\d+)/g, (_, i) => wikiHTML(found[+i], links)) : html;
}
function wikiHTML(t, links) {
  const label = mathText(t);
  if (!links) return `<span class="sk-wl">${label}</span>`;
  const hit = Object.entries(links).find(([k]) => keyT(k) === keyT(t))?.[1];
  return hit ? `<a href="#" class="sk-wl" data-sk-goto="${esc(hit)}" title="Apri la scheda">${label}</a>`
    : `<a href="#" class="sk-wl nuova" data-sk-make="${esc(t)}" title="Questa scheda non c'è ancora: clic per crearla">${label}</a>`;
}

// ---------------------------------------------------------------- come si vede una scheda
// domanda: il fronte; concetto: il titolo (si prova a ricordarne l'essenza). links: vedi withLinks
function qHTML(c, links) {
  return c.kind === 'domanda' && c.front
    ? `<div class="sk-q md">${withLinks(md, c.front, links)}</div>`
    : `<div class="sk-q sk-q-t">${mathText(c.title)}</div>`;
}
// la risposta: il retro (per le domande), l'essenza, il contenuto e l'immagine
function aHTML(c, { img = c.image ? imgUrl(c.image) : '', links } = {}) {
  return `${c.kind === 'domanda' && c.back ? `<div class="sk-back md">${withLinks(md, c.back, links)}</div>` : ''}
    ${c.essence ? `<p class="sk-ess">${withLinks(mathText, c.essence, links)}</p>` : ''}
    ${c.content ? `<div class="sk-content md">${withLinks(md, c.content, links)}</div>` : ''}
    ${img ? `<figure class="sk-img"><img src="${esc(img)}" alt="" loading="lazy" decoding="async"></figure>` : ''}`;
}
const emptyAnswer = c => !(c.kind === 'domanda' && c.back) && !c.essence && !c.content && !c.image;
// per i palazzi della memoria (palazzi.js): le facce della scheda, i voti e l'icona del palazzo (colonne e frontone)
export { qHTML as cardQ, aHTML as cardA, emptyAnswer, RATE };
export const I_PALACE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21v-9M19 21v-9M9.5 21v-9M14.5 21v-9M2.5 10 12 3.5l9.5 6.5z"/></svg>';

// ---------------------------------------------------------------- finestre di attesa e chiusura protetta
function waiting(text) {
  return modal({ title: 'Un momento…', body: `<div class="empty" style="padding:30px 10px"><div class="orb" style="width:56px;height:56px;margin:0 auto 14px;animation:drift 3s ease-in-out infinite"></div><b>${text}</b>Può richiedere fino a un minuto.</div>` });
}
// una finestra con qualcosa di scritto non si chiude per un clic fuori; Esc chiede conferma
// i moduli con modifiche non si chiudono per sbaglio: guardModal in util.js (prima stava qui)
const guard = guardModal;

// ---------------------------------------------------------------- editor
// card: una scheda esistente (con id) oppure i campi da cui partire (esame, argomento, proposta del tutor…)
export function cardEditor(card = {}, { onSaved, title } = {}) {
  if (!S.courses.length) return toast('Prima aggiungi un esame: ogni scheda appartiene a un esame', 'err');
  const isEdit = !!card.id;
  const st = { kind: card.kind === 'domanda' || (!card.kind && card.front) ? 'domanda' : 'concetto', tags: [...(card.tags || [])], file: null, drop: false, sugg: [],
    manual: [], add: [], del: [] };   // collegamenti scelti a mano: quelli che ha, da aggiungere, da togliere (al salvataggio)
  const cid0 = courseOf(card.course_id) ? card.course_id : (S.courses.find(c => !c.passed) || S.courses[0]).id;
  const courseOpts = sel => [...S.courses].sort((a, b) => (a.passed - b.passed) || a.name.localeCompare(b.name)).map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  const topicOpts = (cid, sel) => '<option value="">Nessun argomento</option>' + S.topics.filter(t => t.course_id === cid).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map(t => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.title)}</option>`).join('');
  const m = modal({
    title: title || (isEdit ? 'Modifica scheda' : 'Nuova scheda'), wide: true,
    body: `<div class="sk-ed" data-skk="${st.kind}">
      <div class="sk-ed-top"><div class="seg" data-ed-kind role="radiogroup" aria-label="Tipo di scheda">
          <button type="button" data-k="concetto" class="${st.kind === 'concetto' ? 'on' : ''}">${I.bulb}Concetto</button>
          <button type="button" data-k="domanda" class="${st.kind === 'domanda' ? 'on' : ''}">${I.question}Domanda e risposta</button></div>
        <div class="seg" data-ed-view><button type="button" data-v="w" class="on">Scrivi</button><button type="button" data-v="p">Anteprima</button></div></div>
      <p class="sk-ed-help" data-help-k="concetto">Nel ripasso vedi il titolo e provi a ricordare l'essenza e il contenuto.</p>
      <p class="sk-ed-help" data-help-k="domanda">Nel ripasso vedi la domanda e provi a rispondere prima di girarla.</p>
      <div class="sk-ed-w">
        <label class="f">Titolo<input class="in" name="title" maxlength="200" value="${esc(card.title || '')}" placeholder="Es. Teorema di Fubini" autocomplete="off"></label>
        <label class="f sk-only-q">Fronte · la domanda<textarea class="in" name="front" rows="2" placeholder="Una cosa sola, senza la risposta dentro. Formule tra $…$">${esc(card.front || '')}</textarea></label>
        <label class="f sk-only-q">Retro · la risposta<textarea class="in" name="back" rows="3">${esc(card.back || '')}</textarea></label>
        <label class="f">Essenza · in una frase<input class="in" name="essence" maxlength="600" value="${esc(card.essence || '')}" placeholder="Il cuore del concetto, come lo diresti all'esame" autocomplete="off"></label>
        <label class="f">Contenuto <span class="sk-ed-hint">markdown: **grassetto**, elenchi, formule tra $…$ e $$…$$</span><textarea class="in" name="content" rows="6">${esc(card.content || '')}</textarea></label>
        <div class="fgrid">
          <label class="f">Esame<select class="in" name="course_id">${courseOpts(cid0)}</select></label>
          <label class="f">Argomento<select class="in" name="topic_id">${topicOpts(cid0, card.topic_id)}</select></label>
        </div>
        <div class="f">Tag<div class="sk-tagbox"><span class="sk-chips"></span><input class="sk-tagin" maxlength="40" placeholder="Aggiungi un tag e premi Invio" autocomplete="off"></div><div class="sk-sugg"></div></div>
        <div class="f sk-ed-links">Collegamenti <span class="sk-ed-hint">scrivi [[ nel testo per collegare un'altra scheda (si completa da solo), oppure:</span>
          <div class="sk-ed-lk"><span class="sk-lks" data-ed-lks></span><button type="button" class="btn ghost sm" data-ed-addlink>${I.plus} Collega a una scheda</button>
            <button type="button" class="btn ghost sm" data-ed-suggest title="Il tutor propone le schede dell'esame da collegare: scegli tu">${I.spark} Suggerisci con il tutor</button></div>
          <div data-sksugg></div></div>
        <div class="f">Immagine<div class="sk-imgbox"></div><input type="file" accept="${IMG_TYPES.join(',')}" class="sk-file" hidden></div>
        ${card.source ? `<div class="sk-src">${I.link}Fonte: ${esc(card.source)}</div>` : ''}
      </div>
      <div class="sk-ed-p" hidden></div></div>`,
    footer: `${isEdit ? `<button type="button" class="btn danger left" data-ed-del>${I.trash} Elimina</button>` : ''}<button type="button" class="btn ghost" data-close>Annulla</button>
      ${isEdit ? '' : '<button type="button" class="btn ghost" data-ed-again title="Salva e apri subito una scheda nuova dello stesso esame">Salva e nuova</button>'}
      <button type="button" class="btn accent" data-ed-save title="Salva (⌘ Invio)">Salva</button>`,
  });
  const el = m.el, $f = n => $(`[name=${n}]`, el), box = $('.sk-ed', el);
  const start = JSON.stringify([card.title || '', card.front || '', card.back || '', card.essence || '', card.content || '']);
  const dirty = () => JSON.stringify(['title', 'front', 'back', 'essence', 'content'].map(n => $f(n).value)) !== start || !!st.file || st.add.length > 0 || st.del.length > 0;
  guard(m, dirty);
  ['front', 'back', 'essence', 'content'].forEach(n => attachWikiAC($f(n), { course: () => $f('course_id').value, self: card.id }));
  const linked = () => st.manual.filter(x => !st.del.includes(x.id)).concat(st.add);
  const lkChips = () => {
    $('[data-ed-lks]', el).innerHTML = linked().map(x => `<span class="sk-lk" style="--c:${courseColor(courseOf(x.course_id))}"><span class="sk-lk-t"><i></i>${mathText(x.title)}</span><button type="button" data-ed-unlink="${esc(x.id)}" title="Togli il collegamento" aria-label="Togli il collegamento">${I.x}</button></span>`).join('');
  };
  if (isEdit) {
    const fill = L => { st.manual = (L?.uscenti || []).filter(x => x.how.includes('manuale')).map(x => ({ id: x.id, title: x.title, course_id: x.course_id })); lkChips(); };
    if (card.links) fill(card.links); else api('memoria/cards/' + encodeURIComponent(card.id)).then(r => fill(r.links)).catch(() => { });
  }

  const chips = () => {
    $('.sk-chips', el).innerHTML = st.tags.map((t, i) => `<span class="sk-chip">#${esc(t)}<button type="button" data-tag-x="${i}" aria-label="Togli ${esc(t)}">${I.x}</button></span>`).join('');
    const s = st.sugg.filter(t => !st.tags.some(x => x.toLowerCase() === t.toLowerCase())).slice(0, 10);
    $('.sk-sugg', el).innerHTML = s.length ? `<span>Usati:</span>${s.map(t => `<button type="button" data-tag-add="${esc(t)}">#${esc(t)}</button>`).join('')}` : '';
  };
  const addTag = raw => {
    const t = String(raw || '').trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, 40);
    if (t && !st.tags.some(x => x.toLowerCase() === t.toLowerCase()) && st.tags.length < 20) st.tags.push(t);
    chips();
  };
  const loadSugg = async () => { try { st.sugg = (await api('memoria/tags?course_id=' + encodeURIComponent($f('course_id').value))).map(x => x.tag); } catch { st.sugg = []; } chips(); };
  const imgBox = () => {
    const src = st.file ? URL.createObjectURL(st.file) : !st.drop && card.image ? imgUrl(card.image) : '';
    $('.sk-imgbox', el).innerHTML = src
      ? `<img src="${esc(src)}" alt=""><div class="sk-img-acts"><button type="button" class="btn ghost sm" data-img-pick>${I.image} Cambia</button><button type="button" class="btn ghost sm" data-img-drop>${I.trash} Togli</button></div>`
      : `<button type="button" class="sk-img-add" data-img-pick>${I.image}<span><b>Aggiungi un'immagine</b>Uno schema, una foto del quaderno… puoi anche incollarla o trascinarla qui</span></button>`;
  };
  const setFile = f => {
    if (!f) return;
    if (!IMG_TYPES.includes(f.type) && !/\.(jpe?g|png|webp|gif|avif)$/i.test(f.name || '')) return toast(`«${f.name || 'file'}» non è un'immagine supportata: usa JPG, PNG, WebP, GIF o AVIF${/\.hei[cf]$/i.test(f.name || '') ? ' (le foto HEIC dell\'iPhone vanno prima convertite in JPG)' : ''}`, 'err');
    if (f.size > 15 * 1024 * 1024) return toast(`Immagine troppo grande (${(f.size / 1048576).toFixed(1)} MB): al massimo 15 MB`, 'err');
    st.file = f; st.drop = false; imgBox();
  };
  const value = () => ({
    kind: st.kind, title: $f('title').value.trim(), front: $f('front').value, back: $f('back').value, essence: $f('essence').value,
    content: $f('content').value, course_id: $f('course_id').value, topic_id: $f('topic_id').value || null, tags: st.tags,
    ...(isEdit ? {} : { source: card.source || '', source_ref: card.source_ref || null }),
  });
  const preview = async () => {
    await katexReady();
    const v = value(), p = $('.sk-ed-p', el);
    p.style.setProperty('--c', courseColor(courseOf(v.course_id)));
    const img = st.file ? URL.createObjectURL(st.file) : !st.drop && card.image ? imgUrl(card.image) : '';
    p.innerHTML = `<div class="sk-pv"><span class="sk-pv-l">Nel ripasso vedi</span>${qHTML({ ...v, title: v.title || v.front.split('\n')[0] || 'Senza titolo' })}</div>
      <div class="sk-pv"><span class="sk-pv-l">Poi giri la scheda</span>${emptyAnswer({ ...v, image: img }) ? '<p class="muted">La risposta è vuota: scrivi il retro, l\'essenza o il contenuto.</p>' : aHTML(v, { img })}</div>`;
    hydrate(p, { courseId: v.course_id });
  };
  const view = v => { $$('[data-ed-view] button', el).forEach(b => b.classList.toggle('on', b.dataset.v === v)); $('.sk-ed-w', el).hidden = v === 'p'; $('.sk-ed-p', el).hidden = v !== 'p'; if (v === 'p') preview(); };

  async function save(again = false) {
    if (st.salvando) return;           // I2: ⌘/Ctrl+Invio due volte di fila (o un clic durante il salvataggio): una scheda sola
    st.salvando = true;
    try { await salva(again); } finally { st.salvando = false; }
  }
  async function salva(again) {
    const pending = $('.sk-tagin', el).value; if (pending.trim()) { addTag(pending); $('.sk-tagin', el).value = ''; }
    const v = value();
    if (!v.title && !(v.kind === 'domanda' && v.front.trim())) { view('w'); $f('title').focus(); return toast('Dai un titolo alla scheda', 'err'); }
    $$('[data-ed-save],[data-ed-again]', el).forEach(b => { b.disabled = true; });
    try {
      let saved = isEdit ? await api(`memoria/cards/${card.id}`, { method: 'PUT', body: v }) : await api('memoria/cards', { method: 'POST', body: v });
      try {
        if (st.file) saved = (await api(`memoria/cards/${saved.id}/image`, { method: 'POST', raw: st.file })).card;
        else if (st.drop && saved.image) saved = (await api(`memoria/cards/${saved.id}/image`, { method: 'DELETE' })).card;
      } catch (e) { toast('Scheda salvata, ma l\'immagine no: ' + e.message, 'err'); }
      // i collegamenti scelti a mano: quelli tolti vanno nel cestino
      try {
        for (const x of st.add) await api(`memoria/cards/${saved.id}/links`, { method: 'POST', body: { dst_id: x.id } });
        for (const id of st.del) await api(`memoria/cards/${saved.id}/links/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch (e) { toast('Scheda salvata, ma non tutti i collegamenti: ' + e.message, 'err'); }
      bump();
      m.close();
      refreshMemoria();
      toast(isEdit ? 'Scheda salvata' : 'Scheda creata ✓');
      onSaved?.(saved);
      if (again) cardEditor({ course_id: v.course_id, topic_id: v.topic_id, kind: v.kind, tags: v.tags }, { onSaved });
    } catch (e) { toast(e.message, 'err'); $$('[data-ed-save],[data-ed-again]', el).forEach(b => { b.disabled = false; }); }
  }

  el.addEventListener('click', async e => {
    const t = e.target;
    const k = t.closest('[data-ed-kind] [data-k]');
    if (k) { st.kind = k.dataset.k; box.dataset.skk = st.kind; $$('[data-ed-kind] [data-k]', el).forEach(b => b.classList.toggle('on', b === k)); if (!$('.sk-ed-p', el).hidden) preview(); return; }
    const vw = t.closest('[data-ed-view] [data-v]'); if (vw) return view(vw.dataset.v);
    const tx = t.closest('[data-tag-x]'); if (tx) { st.tags.splice(+tx.dataset.tagX, 1); return chips(); }
    const ta = t.closest('[data-tag-add]'); if (ta) return addTag(ta.dataset.tagAdd);
    if (t.closest('.sk-tagbox') && !t.closest('button')) return $('.sk-tagin', el).focus();
    if (t.closest('[data-img-pick]')) return $('.sk-file', el).click();
    if (t.closest('[data-img-drop]')) { st.file = null; st.drop = true; return imgBox(); }
    if (t.closest('[data-ed-save]')) return save(false);
    if (t.closest('[data-ed-again]')) return save(true);
    if (t.closest('[data-ed-del]')) { m.close(); return deleteCard(card); }
    const ul = t.closest('[data-ed-unlink]');
    if (ul) { const id = ul.dataset.edUnlink; if (st.add.some(x => x.id === id)) st.add = st.add.filter(x => x.id !== id); else st.del.push(id); return lkChips(); }
    const add = x => { if (!x || x.id === card.id) return; st.del = st.del.filter(i => i !== x.id); if (!linked().some(y => y.id === x.id)) st.add.push({ id: x.id, title: x.title, course_id: x.course_id }); lkChips(); };
    if (t.closest('[data-ed-addlink]')) return add(await pickCard({ courseId: $f('course_id').value, exclude: [card.id, ...linked().map(x => x.id)].filter(Boolean) }));
    if (t.closest('[data-ed-suggest]')) return suggestLinks($('[data-sksugg]', el), { ...value(), id: card.id }, { exclude: linked().map(x => x.id), onAccept: async p => add(p) });
  });
  el.addEventListener('change', e => {
    if (e.target.matches('.sk-file')) { setFile(e.target.files[0]); e.target.value = ''; }
    if (e.target.name === 'course_id') { $f('topic_id').innerHTML = topicOpts(e.target.value, null); loadSugg(); }
  });
  el.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); return save(false); }
    if (!e.target.matches('.sk-tagin')) return;
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(e.target.value); e.target.value = ''; }
    else if (e.key === 'Backspace' && !e.target.value && st.tags.length) { st.tags.pop(); chips(); }
  });
  el.addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/')); if (f) { e.preventDefault(); setFile(f); } });
  el.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); $('.sk-imgbox', el).classList.add('over'); } });
  el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) $('.sk-imgbox', el).classList.remove('over'); });
  el.addEventListener('drop', e => { const f = e.dataTransfer?.files?.[0]; if (f) { e.preventDefault(); $('.sk-imgbox', el).classList.remove('over'); setFile(f); } });
  chips(); imgBox(); loadSugg();
  setTimeout(() => (card.title ? (st.kind === 'domanda' ? $f('front') : $f('essence')) : $f('title')).focus(), 80);
  return m;
}

// ---------------------------------------------------------------- leggere, sospendere, eliminare
// Seguendo un collegamento si passa da una scheda all'altra nella stessa finestra: «Indietro» riporta alla precedente
let trail = [];
// I1: un'apertura alla volta (doppio clic o Invio ripetuto su una riga: prima due finestre uguali)
let apreScheda = false;
export async function openCard(id, o = {}) {
  if (apreScheda) return;
  apreScheda = true;
  try { return await apriScheda(id, o); } finally { apreScheda = false; }
}
async function apriScheda(id, { keepTrail = false } = {}) {
  let c;
  try { c = await api('memoria/cards/' + encodeURIComponent(id)); } catch (e) { return toast(e.message, 'err'); }
  if (!keepTrail) trail = [];
  await katexReady();
  const co = courseOf(c.course_id), tp = topicOf(c.topic_id), [lab, col] = STATO[c.status] || STATO.nuova, when = whenTxt(c);
  const wiki = c.links?.wiki || {};
  const m = modal({
    title: `${trail.length ? `<button type="button" class="icon-btn sm sk-backbtn" data-sk-back title="Torna alla scheda di prima" aria-label="Torna alla scheda di prima">${I.left}</button>` : ''}${mathText(c.title)}`, wide: true,
    body: `<div class="sk-meta" style="--c:${courseColor(co)}">
        <span class="sk-course"><i></i>${esc(co?.name || 'Esame')}</span>${tp ? `<span class="pill">${esc(tp.title)}</span>` : ''}
        <span class="pill">${c.kind === 'domanda' ? I.question + 'Domanda' : I.bulb + 'Concetto'}</span>
        <span class="sk-stato" style="--k:${col}"><span>${lab}${when ? ` · ${when}` : ''}</span></span>
        ${(c.tags || []).map(t => `<span class="sk-tag">#${esc(t)}</span>`).join('')}</div>
      <div class="sk-view" style="--c:${courseColor(co)}">
        ${c.kind === 'domanda' && c.front ? `<div class="sk-face"><span class="sk-pv-l">Domanda</span><div class="md">${withLinks(md, c.front, wiki)}</div></div>` : ''}
        <div class="sk-face">${c.kind === 'domanda' ? '<span class="sk-pv-l">Risposta</span>' : ''}${emptyAnswer(c) ? '<p class="muted">Questa scheda non ha ancora una risposta: aggiungi l\'essenza o il contenuto.</p>' : aHTML(c, { links: wiki })}</div></div>
      <section class="sk-links" style="--c:${courseColor(co)}"><div data-sklinks></div><div data-sksugg></div></section>
      <div class="sk-info">${[c.source ? `Fonte: ${esc(c.source)}` : '', `Creata il ${fmtShort(c.created_at.slice(0, 10))}`, c.reps ? `${plural(c.reps, 'ripasso', 'ripassi')}${c.lapses ? `, ${plural(c.lapses, 'volta dimenticata', 'volte dimenticata')}` : ''}` : 'Mai ripassata', c.last_review ? `ultimo il ${fmtShort(c.last_review)}` : ''].filter(Boolean).join(' · ')}</div>`,
    footer: `<button type="button" class="btn danger left" data-del>${I.trash} Elimina</button>
      <button type="button" class="btn ghost" data-susp title="${c.suspended ? 'Torna nei ripassi' : 'Resta tra le schede ma non viene più proposta nei ripassi'}">${c.suspended ? 'Riattiva' : 'Sospendi'}</button>
      <button type="button" class="btn ghost" data-edit>${I.edit} Modifica</button>
      <button type="button" class="btn accent" data-rev>${I.brain} Ripassala ora</button>`,
  });
  const goTo = target => { if (!target || target === c.id) return; trail.push(c.id); m.close(); openCard(target, { keepTrail: true }); };
  const linksBox = $('[data-sklinks]', m.el), suggBox = $('[data-sksugg]', m.el);
  const drawLinks = () => { linksBox.innerHTML = linksHTML(c.links || {}); mountGraph($('[data-skgraph]', linksBox), c.id, { onOpen: goTo }); };
  const reload = async () => {
    try { c.links = (await api('memoria/cards/' + encodeURIComponent(c.id))).links; } catch (e) { return toast(e.message, 'err'); }
    bump(); if (m.el.isConnected) drawLinks();
  };
  drawLinks();
  hydrate($('.sk-view', m.el), { courseId: c.course_id });
  m.el.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('[data-sk-back]')) { const prev = trail.pop(); m.close(); return openCard(prev, { keepTrail: true }); }
    const g = t.closest('[data-sk-goto]'); if (g) { e.preventDefault(); return goTo(g.dataset.skGoto); }
    const mk = t.closest('[data-sk-make]');
    if (mk) { e.preventDefault(); m.close(); return cardEditor({ course_id: c.course_id, topic_id: c.topic_id, title: mk.dataset.skMake }, { onSaved: () => openCard(c.id, { keepTrail: true }) }); }
    if (t.closest('[data-sk-addlink]')) {
      const x = await pickCard({ courseId: c.course_id, exclude: [c.id, ...(c.links?.uscenti || []).map(y => y.id)] });
      if (!x) return;
      try { await api(`memoria/cards/${c.id}/links`, { method: 'POST', body: { dst_id: x.id } }); toast('Schede collegate ✓'); reload(); } catch (err) { toast(err.message, 'err'); }
      return;
    }
    const ul = t.closest('[data-sk-unlink]');
    if (ul) {
      try {
        const r = await api(`memoria/cards/${c.id}/links/${encodeURIComponent(ul.dataset.skUnlink)}`, { method: 'DELETE' });
        reload();
        toast('Collegamento tolto · è nel cestino', '', { action: 'Annulla', onAction: async () => { await restoreTrash(r.trash_id); reload(); } });
      } catch (err) { toast(err.message, 'err'); }
      return;
    }
    if (t.closest('[data-sk-suggest]')) return suggestLinks(suggBox, c, { onAccept: async p => { await api(`memoria/cards/${c.id}/links`, { method: 'POST', body: { dst_id: p.id } }); reload(); } });
    if (t.closest('[data-edit]')) { m.close(); return cardEditor(c, { onSaved: s => openCard(s.id) }); }
    if (t.closest('[data-del]')) { m.close(); return deleteCard(c); }
    if (t.closest('[data-rev]')) { m.close(); return startReview({ cards: [c], title: 'Ripasso di una scheda' }); }
    if (t.closest('[data-susp]')) {
      try { await api(`memoria/cards/${c.id}`, { method: 'PUT', body: { suspended: !c.suspended } }); m.close(); refreshMemoria(); toast(c.suspended ? 'Scheda di nuovo nei ripassi' : 'Scheda sospesa: non compare più nei ripassi'); }
      catch (err) { toast(err.message, 'err'); }
    }
  });
}

// la sezione «Collegamenti» della scheda: grafo, «Collega a» (uscenti), «Collegata da» (entranti), i [[titoli]] ancora
// senza scheda. Solo quelli scelti a mano hanno la ✕: quelli scritti nel testo si tolgono dal testo
function linksHTML(L) {
  const out = L.uscenti || [], inn = L.entranti || [];
  const mancanti = Object.entries(L.wiki || {}).filter(([, v]) => !v).map(([t]) => t);
  const n = new Set([...out, ...inn].map(x => x.id)).size;
  const chip = (x, side) => {
    const co = courseOf(x.course_id), man = (x.how || []).includes('manuale');
    return `<span class="sk-lk" style="--c:${courseColor(co)}"><a href="#" class="sk-lk-t" data-sk-goto="${esc(x.id)}" title="${esc(co?.name || '')}${side === 'out' && !man ? ' · scritto nel testo con [[…]]' : ''}"><i></i>${mathText(x.title)}</a>${side === 'out' && man ? `<button type="button" data-sk-unlink="${esc(x.id)}" title="Togli il collegamento (va nel cestino)" aria-label="Togli il collegamento">${I.x}</button>` : ''}</span>`;
  };
  return `<div class="sk-links-h"><span class="sk-links-t">${I.link}<b>Collegamenti</b><small>${n ? plural(n, 'scheda', 'schede') : 'nessuno ancora'}</small></span>
      <span class="sk-links-acts"><button type="button" class="btn ghost sm" data-sk-addlink>${I.plus} Collega</button><button type="button" class="btn ghost sm" data-sk-suggest title="Il tutor propone le schede dell'esame da collegare: scegli tu">${I.spark} Suggerisci</button></span></div>
    ${n ? '<div class="sk-graph" data-skgraph></div>' : '<p class="sk-links-help">Scrivi <b>[[</b> nel testo della scheda per collegarne un\'altra (anche di un altro esame), oppure usa «Collega».</p>'}
    ${n ? `<div class="sk-lk-cols"><div><span class="sk-pv-l">Collega a</span><div class="sk-lks">${out.map(x => chip(x, 'out')).join('') || '<span class="muted">—</span>'}</div></div>
      <div><span class="sk-pv-l">Collegata da</span><div class="sk-lks">${inn.map(x => chip(x, 'in')).join('') || '<span class="muted">Nessuna scheda la cita</span>'}</div></div></div>` : ''}
    ${mancanti.length ? `<div class="sk-missing"><span class="sk-pv-l">Citate nel testo, ancora da creare</span><div class="sk-lks">${mancanti.map(t => `<button type="button" class="sk-lk nuova" data-sk-make="${esc(t)}" title="Crea questa scheda">${I.plus}<span>${mathText(t)}</span></button>`).join('')}</div></div>` : ''}`;
}

// ---------------------------------------------------------------- grafo locale
// La scheda al centro, i collegamenti diretti in cerchio intorno; «Espandi di un livello» aggiunge i loro, nel settore
// della scheda da cui arrivano. Nodi del colore dell'esame (legenda se gli esami sono più di uno), con la miniatura
// se la scheda ha un'immagine; un clic su un nodo apre quella scheda. Disegnato a mano: linee in SVG, nodi in HTML
// (così i titoli hanno le formule KaTeX). Si ridisegna quando cambia la larghezza
export function mountGraph(root, cid, { onOpen } = {}) {
  if (!root) return;
  let depth = 1, data = null, tok = 0, lastW = 0;
  const load = async () => {
    const t = ++tok;
    try { const g = await api(`memoria/cards/${encodeURIComponent(cid)}/grafo?livelli=${depth}`); if (t === tok) { data = g; draw(true); } }
    catch (e) { root.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  };
  const draw = (force = false) => {
    if (!root.isConnected || !data) return;
    const W = Math.round(root.clientWidth || 600);
    if (!force && W === lastW) return;
    lastW = W;
    const H = Math.round(Math.min(440, Math.max(250, W * (depth > 1 ? 0.64 : 0.48))));
    const nodes = data.nodes, lvlOf = new Map(nodes.map(n => [n.id, n.lvl]));
    const L1 = nodes.filter(n => n.lvl === 1), L2 = nodes.filter(n => n.lvl === 2);
    const cx = W / 2, cy = H / 2 - 8, padX = W > 520 ? 72 : 54;
    const k1 = depth > 1 && L2.length ? 0.5 : 0.82;
    // le etichette stanno sotto i nodi: più spazio in basso che in alto
    const r1x = (W / 2 - padX) * k1, r1y = (H / 2 - 48) * k1, r2x = W / 2 - padX, r2y = H / 2 - 48;
    const pos = new Map([[cid, [cx, cy]]]), ang = new Map();
    L1.forEach((n, i) => { const a = -Math.PI / 2 + 2 * Math.PI * i / L1.length; ang.set(n.id, a); pos.set(n.id, [cx + r1x * Math.cos(a), cy + r1y * Math.sin(a)]); });
    const kids = new Map();
    L2.forEach(n => { if (!kids.has(n.parent)) kids.set(n.parent, []); kids.get(n.parent).push(n); });
    const sector = 2 * Math.PI / Math.max(1, L1.length);
    kids.forEach((list, p) => {
      const a0 = ang.get(p) ?? 0, span = Math.min(sector * 0.85, 1.5);
      list.forEach((n, j) => { const a = list.length === 1 ? a0 : a0 - span / 2 + span * j / (list.length - 1); pos.set(n.id, [cx + r2x * Math.cos(a), cy + r2y * Math.sin(a)]); });
    });
    const lines = data.edges.filter(([a, b]) => pos.has(a) && pos.has(b)).map(([a, b]) => {
      const [x1, y1] = pos.get(a), [x2, y2] = pos.get(b);
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="l${Math.max(lvlOf.get(a), lvlOf.get(b))}"/>`;
    }).join('');
    const node = n => {
      const [x, y] = pos.get(n.id), co = courseOf(n.course_id);
      return `<button type="button" class="sk-gn l${n.lvl}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;--c:${courseColor(co)}" ${n.lvl ? `data-sk-gnode="${esc(n.id)}"` : 'aria-current="true" tabindex="-1"'} title="${esc(stripWiki(n.title))}${co ? ' · ' + esc(co.name) : ''}">
        <span class="sk-gn-d">${n.image ? `<img src="${esc(imgUrl(n.image))}" alt="" loading="lazy" decoding="async">` : n.kind === 'domanda' ? I.question : I.bulb}</span><span class="sk-gn-l">${mathText(n.title)}</span></button>`;
    };
    const corsi = [...new Set(nodes.map(n => n.course_id))].map(courseOf).filter(Boolean);
    root.innerHTML = `<div class="sk-gcanvas" style="height:${H}px"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${lines}</svg>${nodes.filter(n => pos.has(n.id)).map(node).join('')}</div>
      <div class="sk-gbar">${corsi.length > 1 ? `<span class="sk-gleg">${corsi.map(x => `<span style="--c:${courseColor(x)}"><i></i>${esc(x.name)}</span>`).join('')}</span>` : '<span></span>'}
        ${data.more ? '<span class="sk-gmore">ne vedi 60</span>' : ''}
        <button type="button" class="btn ghost sm" data-sk-depth>${depth > 1 ? 'Solo i collegamenti diretti' : 'Espandi di un livello'}</button></div>`;
  };
  root.addEventListener('click', e => {
    const n = e.target.closest('[data-sk-gnode]'); if (n) return onOpen?.(n.dataset.skGnode);
    if (e.target.closest('[data-sk-depth]')) { depth = depth > 1 ? 1 : 2; load(); }
  });
  new ResizeObserver(() => draw()).observe(root);
  load();
}

// ---------------------------------------------------------------- scegliere una scheda da collegare
// cerca per titolo in tutti gli esami (prima quello indicato). Risolve con { id, title, course_id } o null
export function pickCard({ courseId = null, exclude = [], title = 'Collega a una scheda' } = {}) {
  return new Promise(res => {
    let done = false, tok = 0, items = [];
    const m = modal({
      title,
      body: `<label class="search sk-search">${I.search}<input class="in" data-pk-q placeholder="Cerca per titolo, in tutti gli esami…" autocomplete="off" aria-label="Cerca una scheda"></label>
        <div class="sk-pick" data-pk-res><div class="empty">Carico…</div></div>`,
      onClose: () => { if (!done) res(null); },
    });
    const box = $('[data-pk-res]', m.el), inp = $('[data-pk-q]', m.el);
    const load = async () => {
      const t = ++tok;
      try { items = (await api(`memoria/titoli?course_id=${encodeURIComponent(courseId || '')}&q=${encodeURIComponent(inp.value.trim())}&limit=50`)).filter(x => !exclude.includes(x.id)); }
      catch (e) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
      if (t !== tok) return;
      box.innerHTML = items.length ? items.map((x, i) => {
        const co = courseOf(x.course_id);
        return `<button type="button" class="sk-pick-row" data-pk="${i}" style="--c:${courseColor(co)}"><span class="sk-pick-t">${mathText(x.title)}</span><span class="sk-course"><i></i>${esc(co?.name || '')}</span></button>`;
      }).join('') : '<div class="empty">Nessuna scheda con questo titolo.</div>';
    };
    inp.addEventListener('input', debounce(load, 180));
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && items.length) { e.preventDefault(); box.querySelector('[data-pk]')?.click(); } });
    box.addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (!b) return; done = true; m.close(); res(items[+b.dataset.pk]); });
    load();
  });
}

// ---------------------------------------------------------------- proposte del tutor
// card: la scheda (anche non ancora salvata: i campi dell'editor). Il tutor sceglie tra le schede dello stesso esame;
// ogni proposta ha «Collega» (onAccept) e il motivo. Niente viene collegato senza il tuo clic
export async function suggestLinks(box, card, opzioni = {}) {
  if (box.dataset.busy) return;        // I15: un doppio clic non fa due chiamate all'AI
  box.dataset.busy = '1';
  try { await suggestLinksInner(box, card, opzioni); } finally { delete box.dataset.busy; }
}
async function suggestLinksInner(box, card, { exclude = [], onAccept } = {}) {
  box.innerHTML = '<div class="sk-sg-wait"><span class="sk-dots"><i></i><i></i><i></i></span>Il tutor cerca le schede da collegare…</div>';
  let r;
  try {
    r = await api('memoria/suggerisci', { method: 'POST', body: { course_id: card.course_id, card_id: card.id || null, title: card.title || '', front: card.front || '', back: card.back || '', essence: card.essence || '', content: card.content || '', escludi: exclude } });
  } catch (e) { box.innerHTML = `<div class="note sk-sg-note">${esc(e.message)}</div>`; return; }
  const list = r.proposte || [];
  if (!list.length) {
    box.innerHTML = `<div class="note sk-sg-note">${r.candidati ? 'Il tutor non ha trovato schede davvero collegate a questa.' : 'In questo esame non ci sono altre schede da collegare.'}</div>`;
    return;
  }
  box.innerHTML = `<div class="sk-sg-box"><div class="sk-sg-h"><span class="sk-pv-l">Proposte del tutor</span><span class="grow"></span>
      ${list.length > 1 ? '<button type="button" class="btn ghost sm" data-sg-all>Collega tutte</button>' : ''}<button type="button" class="icon-btn sm" data-sg-x title="Chiudi le proposte" aria-label="Chiudi le proposte">${I.x}</button></div>
    ${list.map((p, i) => `<div class="sk-sg" data-sg="${i}" style="--c:${courseColor(courseOf(p.course_id))}"><div class="grow"><b>${mathText(p.title)}</b>${p.motivo ? `<small>${mathText(p.motivo)}</small>` : ''}</div>
      <button type="button" class="btn tint sm" data-sg-ok="${i}">${I.link} Collega</button></div>`).join('')}</div>`;
  box.onclick = async e => {
    if (e.target.closest('[data-sg-x]')) { box.innerHTML = ''; return; }
    const all = e.target.closest('[data-sg-all]'), one = e.target.closest('[data-sg-ok]');
    const idx = all ? list.map((_, i) => i) : one ? [+one.dataset.sgOk] : [];
    for (const i of idx) {
      const row = $(`[data-sg="${i}"]`, box);
      if (!row || row.classList.contains('done')) continue;
      try { await onAccept?.(list[i]); row.classList.add('done'); row.querySelector('[data-sg-ok]').outerHTML = `<span class="sk-sg-ok">${I.check} Collegata</span>`; }
      catch (err) { toast(err.message, 'err'); break; }
    }
    if (all) all.remove();
  };
}

// ---------------------------------------------------------------- completamento di [[ nei campi dell'editor
// Scrivendo [[ compare l'elenco delle schede (prima quelle dell'esame scelto): frecce, Invio o Tab per scegliere,
// Esc per chiudere. Si inserisce [[Titolo]]
function attachWikiAC(field, { course, self } = {}) {
  if (!field) return;
  const wrap = field.closest('label') || field.parentElement;
  const box = document.createElement('div');
  box.className = 'sk-ac'; box.hidden = true; box.setAttribute('role', 'listbox');
  wrap.appendChild(box);
  let items = [], sel = 0, start = -1, tok = 0;
  const hide = () => { box.hidden = true; items = []; start = -1; };
  const query = () => {
    const pos = field.selectionStart ?? field.value.length, before = field.value.slice(0, pos);
    const m = before.match(/\[\[([^\[\]\n]{0,80})$/);
    return m ? { q: m[1], start: pos - m[1].length - 2, pos } : null;
  };
  const render = () => {
    box.innerHTML = items.length ? items.map((x, i) => {
      const co = courseOf(x.course_id);
      return `<button type="button" class="sk-ac-i ${i === sel ? 'on' : ''}" data-ac="${i}" role="option" aria-selected="${i === sel}" style="--c:${courseColor(co)}"><span class="sk-ac-t">${mathText(x.title)}</span>${x.course_id !== course?.() ? `<span class="sk-course"><i></i>${esc(co?.name || '')}</span>` : ''}</button>`;
    }).join('') : '<div class="sk-ac-none">Nessuna scheda con questo titolo: il collegamento resterà «da creare»</div>';
  };
  const look = debounce(async () => {
    const q = query();
    if (!q) return hide();
    start = q.start;
    const t = ++tok;
    let r = [];
    try { r = await api(`memoria/titoli?course_id=${encodeURIComponent(course?.() || '')}&q=${encodeURIComponent(q.q.trim())}&limit=8`); } catch { return hide(); }
    if (t !== tok || !field.isConnected) return;
    items = r.filter(x => x.id !== self); sel = 0;
    box.hidden = false; render();
  }, 120);
  const choose = i => {
    const x = items[i], q = query(); if (!x || !q) return hide();
    const after = field.value.slice(q.pos).replace(/^\]\]/, '');
    const ins = `[[${x.title}]]`;
    field.value = field.value.slice(0, q.start) + ins + after;
    const caret = q.start + ins.length;
    field.setSelectionRange(caret, caret);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    hide();
  };
  field.addEventListener('input', () => { if (query()) look(); else hide(); });
  field.addEventListener('click', () => { if (query()) look(); else hide(); });
  field.addEventListener('blur', () => setTimeout(hide, 150));
  field.addEventListener('keydown', e => {
    if (box.hidden || !items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; render(); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); choose(sel); }
  });
  // Esc chiude solo l'elenco, non la finestra (ascolta prima di tutti gli altri, sulla window)
  const onEsc = e => {
    if (!field.isConnected) return removeEventListener('keydown', onEsc, true);
    if (e.key === 'Escape' && !box.hidden && document.activeElement === field) { e.preventDefault(); e.stopImmediatePropagation(); hide(); }
  };
  addEventListener('keydown', onEsc, true);
  box.addEventListener('mousedown', e => { e.preventDefault(); const b = e.target.closest('[data-ac]'); if (b) choose(+b.dataset.ac); });
}

// ---------------------------------------------------------------- schede da una mappa concettuale
// ogni ramo della mappa (scelto da te) diventa una scheda «concetto»: etichetta = titolo, nota = essenza, e nel contenuto
// «Fa parte di [[ramo sopra]]», così le schede nascono già collegate come nella mappa
export function mapToCards(map) {
  if (!map?.data) return;
  const items = [];
  const walk = (n, parent, depth) => {
    const label = String(n?.label || n?.title || '').replace(/\s+/g, ' ').trim();
    if (!label) return;
    items.push({ label, note: String(n.note || '').trim(), parent, depth });
    (Array.isArray(n.children) ? n.children : []).forEach(k => walk(k, label, depth + 1));
  };
  walk({ label: map.data.title || map.title, children: map.data.children }, null, 0);
  if (!items.length) return toast('La mappa è vuota', 'err');
  const m = modal({
    title: 'Crea schede dalla mappa', wide: true,
    body: `<p class="sk-ed-help">Ogni concetto scelto diventa una scheda «concetto» di questo esame, collegata al concetto da cui parte. Quelle che ci sono già non vengono duplicate.</p>
      <div class="sk-mapl">${items.map((x, i) => `<label class="sk-mapi" style="--lvl:${x.depth}"><input type="checkbox" data-mi="${i}" checked><span><b>${mathText(x.label)}</b>${x.note ? `<small>${mathText(x.note)}</small>` : ''}</span></label>`).join('')}</div>`,
    footer: `<button type="button" class="btn ghost left" data-mi-none>Togli tutte</button><button type="button" class="btn ghost" data-close>Annulla</button><button type="button" class="btn accent" data-mi-go></button>`,
  });
  const scelte = () => $$('[data-mi]', m.el).filter(c => c.checked).map(c => items[+c.dataset.mi]);
  const sync = () => { const n = scelte().length, b = $('[data-mi-go]', m.el); b.disabled = !n; b.textContent = n ? `Crea ${plural(n, 'scheda', 'schede')}` : 'Scegli almeno un concetto'; };
  m.el.addEventListener('change', sync);
  $('[data-mi-none]', m.el).onclick = () => { $$('[data-mi]', m.el).forEach(c => { c.checked = false; }); sync(); };
  $('[data-mi-go]', m.el).onclick = async () => {
    const cards = scelte().map(x => ({ kind: 'concetto', title: x.label, essence: x.note, content: x.parent ? `Fa parte di [[${x.parent}]].` : '' }));
    $('[data-mi-go]', m.el).disabled = true;
    const r = await saveCards(map.course_id, cards, { source: `da mappa «${String(map.title || 'Mappa').slice(0, 120)}»`, topicId: map.topic_id });
    if (r) m.close(); else sync();
  };
  sync();
}

export async function deleteCard(c) {
  try {
    const r = await api(`memoria/cards/${c.id}`, { method: 'DELETE' });
    refreshMemoria();
    toast(`Scheda «${c.title.length > 40 ? c.title.slice(0, 39) + '…' : c.title}» nel cestino`, '', { action: 'Annulla', onAction: async () => { await restoreTrash(r.trash_id); refreshMemoria(); } });
  } catch (e) { toast(e.message, 'err'); }
}

// ---------------------------------------------------------------- elenco con ricerca e filtri
// Lo stato di ogni elenco (filtri e risultati) resta qui: la pagina si ridisegna spesso, l'elenco riparte da dove era.
// scope = id dell'esame, oppure '*' per tutte le schede (pagina Memoria)
const lists = new Map();
const tagCache = new Map();
export const cardListHTML = scope => `<div class="sk-list" data-sklist="${esc(scope)}"></div>`;

export function mountCardList(root, { courseId = null } = {}) {
  if (!root) return;
  const key = courseId || '*';
  if (!lists.has(key)) lists.set(key, { f: { q: '', topic_id: '', tag: '', stato: '', ordine: 'recenti', course_id: '' }, items: [], total: 0, ver: -1, fk: '', tok: 0 });
  const s = lists.get(key);
  const cid = courseId || s.f.course_id;
  const tags = tagCache.get(cid || '*');
  const sel = (k, opts, label) => `<label class="sk-sel" title="${label}"><span class="sr">${label}</span><select class="in" data-skf="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${s.f[k] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const topics = cid ? S.topics.filter(t => t.course_id === cid).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)) : [];
  root.innerHTML = `<div class="sk-tools">
      <label class="search sk-search">${I.search}<input class="in" data-skq placeholder="Cerca nelle schede…" value="${esc(s.f.q)}" autocomplete="off" aria-label="Cerca nelle schede"></label>
      ${courseId ? '' : sel('course_id', [['', 'Tutti gli esami'], ...[...S.courses].sort((a, b) => a.name.localeCompare(b.name)).map(c => [c.id, c.name])], 'Esame')}
      ${topics.length ? sel('topic_id', [['', 'Tutti gli argomenti'], ...topics.map(t => [t.id, t.title])], 'Argomento') : ''}
      ${tags?.length ? sel('tag', [['', 'Tutti i tag'], ...tags.map(t => [t.tag, `#${t.tag} (${t.n})`])], 'Tag') : ''}
      ${sel('stato', [['', 'Ogni stato'], ['da_ripassare', 'Da ripassare'], ['nuove', 'Nuove'], ['in_corso', 'In corso'], ['padroneggiate', 'Padroneggiate'], ['sospese', 'Sospese']], 'Stato del ripasso')}
      ${sel('ordine', [['recenti', 'Modificate di recente'], ['create', 'Create di recente'], ['ripasso', 'Prossimo ripasso'], ['titolo', 'Titolo A–Z']], 'Ordine')}
    </div><div class="sk-res" aria-live="polite"></div>`;
  const res = $('.sk-res', root);
  const filtered = () => !!(s.f.q || s.f.topic_id || s.f.tag || s.f.stato || (!courseId && s.f.course_id));
  const draw = () => {
    if (!root.isConnected) return;
    if (s.err) { res.innerHTML = `<div class="empty">${esc(s.err)}</div>`; return; }
    if (!s.items.length) {
      res.innerHTML = filtered()
        ? `<div class="empty big-empty"><span class="empty-ic">${I.search}</span><b>Nessuna scheda trovata</b><span>Prova a cambiare la ricerca o i filtri.</span><div class="empty-act"><button type="button" class="btn ghost sm" data-skclear>Togli i filtri</button></div></div>`
        : `<div class="empty big-empty"><span class="empty-ic">${I.cards}</span><b>Ancora nessuna scheda</b><span>Crea una scheda per ogni concetto da ricordare, oppure salva come schede le risposte del tutor, le flashcard e le domande sbagliate dei quiz.</span><div class="empty-act"><button type="button" class="btn accent sm" data-sk-new ${courseId ? `data-sk-course="${courseId}"` : ''}>${I.plus} Nuova scheda</button></div></div>`;
      return;
    }
    const left = s.total - s.items.length;
    res.innerHTML = `<div class="sk-count">${plural(s.total, 'scheda', 'schede')}${filtered() ? ' trovate' : ''}</div>
      <div class="sk-rows">${s.items.map(c => rowHTML(c, !courseId)).join('')}</div>
      ${left > 0 ? `<button type="button" class="btn ghost sm sk-more" data-skmore>Mostra altre ${Math.min(100, left)} (ne restano ${left})</button>` : ''}`;
  };
  // «Mostra altre»: si aggiungono in coda solo le righe nuove, senza rifare (e rimisurare) tutte quelle già a schermo (I14)
  const accoda = (nuove, prima) => {
    const rows = $('.sk-rows', res);
    if (!rows || rows.children.length !== prima || !nuove.length) return false;
    rows.insertAdjacentHTML('beforeend', nuove.map(c => rowHTML(c, !courseId)).join(''));
    const left = s.total - s.items.length, btn = $('[data-skmore]', res);
    if (left <= 0) btn?.remove();
    else if (btn) btn.textContent = `Mostra altre ${Math.min(100, left)} (ne restano ${left})`;
    else return false;
    return true;
  };
  const load = async (more = false) => {
    const tok = ++s.tok, myVer = ver;
    const f = { ...s.f, course_id: courseId || s.f.course_id, offset: more ? s.items.length : 0, limit: 100 };
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, String(v)]));
    try {
      const r = await api('memoria/cards?' + qs);
      if (tok !== s.tok) return;
      const prima = s.items.length;
      s.items = more ? s.items.concat(r.items) : r.items; s.total = r.total; s.ver = myVer; s.fk = JSON.stringify(s.f); s.err = '';
      if (more && accoda(r.items, prima)) return;
    } catch (e) { if (tok !== s.tok) return; s.err = e.message; }
    draw();
  };
  const loadTags = async () => {
    const k = cid || '*', before = JSON.stringify(tagCache.get(k) || []);
    try { tagCache.set(k, await api('memoria/tags' + (cid ? '?course_id=' + encodeURIComponent(cid) : ''))); } catch { return; }
    // compaiono (o spariscono) dei tag: si ridisegna la barra dei filtri, senza toccare un campo in cui stai scrivendo
    if (JSON.stringify(tagCache.get(k)) !== before && root.isConnected && !root.contains(document.activeElement)) mountCardList(root, { courseId });
  };
  if (s.ver === ver && s.fk === JSON.stringify(s.f)) draw();
  else { if (s.items.length) draw(); else res.innerHTML = '<div class="empty">Carico le schede…</div>'; load(); loadTags(); }

  const typed = debounce(() => load(), 220);
  // M2: ogni montaggio toglie gli ascolti del montaggio di prima (prima si sommavano: Invio apriva due finestre e ogni
  // cambio di filtro raddoppiava le richieste)
  root._skAscolti?.abort();
  const ascolti = root._skAscolti = new AbortController(), sig = { signal: ascolti.signal };
  root.addEventListener('input', e => { if (e.target.matches('[data-skq]')) { s.f.q = e.target.value; typed(); } }, sig);
  root.addEventListener('change', e => {
    const k = e.target.dataset.skf; if (!k) return;
    s.f[k] = e.target.value;
    if (k === 'course_id') { s.f.topic_id = ''; s.f.tag = ''; mountCardList(root, { courseId }); return; }
    load();
  }, sig);
  root.addEventListener('click', e => {
    if (e.target.closest('[data-skmore]')) return load(true);
    if (e.target.closest('[data-skclear]')) { Object.assign(s.f, { q: '', topic_id: '', tag: '', stato: '', course_id: '' }); return mountCardList(root, { courseId }); }
    const tg = e.target.closest('[data-sktag]'); if (tg) { e.stopPropagation(); s.f.tag = tg.dataset.sktag; return mountCardList(root, { courseId }); }
  }, sig);
  root.addEventListener('keydown', e => { const r = e.target.closest('.sk-row'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openCard(r.dataset.skOpen); } }, sig);
}

function rowHTML(c, showCourse) {
  const co = courseOf(c.course_id), tp = topicOf(c.topic_id), [lab, col] = STATO[c.status] || STATO.nuova, when = whenTxt(c);
  const sub = stripWiki(c.kind === 'domanda' && c.front && c.front.trim() !== c.title.trim() ? c.front : c.essence);
  return `<div class="sk-row" role="button" tabindex="0" data-sk-open="${c.id}" style="--c:${courseColor(co)}">
    <span class="sk-ic ${c.kind === 'domanda' ? 'q' : 'k'}" title="${c.kind === 'domanda' ? 'Domanda e risposta' : 'Concetto'}">${c.kind === 'domanda' ? I.question : I.bulb}</span>
    <span class="sk-main"><b>${mathText(c.title)}</b>${sub ? `<small>${mathText(sub.replace(/\s+/g, ' ').slice(0, 220))}</small>` : ''}
      <span class="sk-tags">${showCourse && co ? `<span class="sk-course"><i></i>${esc(co.name)}</span>` : ''}${tp ? `<span>${esc(tp.title)}</span>` : ''}${(c.tags || []).slice(0, 4).map(t => `<button type="button" class="sk-tag" data-sktag="${esc(t)}" title="Solo le schede con #${esc(t)}">#${esc(t)}</button>`).join('')}${c.image ? `<span class="sk-hasimg" title="Ha un'immagine">${I.image}</span>` : ''}${c.n_links ? `<span class="sk-nl" title="${plural(c.n_links, 'collegamento', 'collegamenti')}">${I.link}${c.n_links}</span>` : ''}</span></span>
    <span class="sk-stato" style="--k:${col}"><span>${lab}</span>${when ? `<small>${when}</small>` : ''}</span></div>`;
}

// ---------------------------------------------------------------- statistiche (un esame, o tutte le schede)
const statsCache = new Map();
export function mountCardStats(root, courseId = null) {
  if (!root) return;
  const key = courseId || '*', hit = statsCache.get(key);
  const draw = s => {
    if (!root.isConnected) return;
    const sum = courseId ? summaryOf(courseId) : null;
    const nuoveOggi = courseId ? sum.nuove_oggi : (S.memoria ? Object.values(S.memoria.esami).reduce((a, x) => a + x.nuove_oggi, 0) : 0);
    const pct = s.totale ? Math.round(s.padroneggiate / s.totale * 100) : 0;
    const max = Math.max(1, ...s.ultimi_30.map(d => d.n)), tot30 = s.ultimi_30.reduce((a, d) => a + d.n, 0);
    const ritenzione = s.ritenzione_30 == null ? '' : ` · ricordate ${Math.round(s.ritenzione_30 * 100)}%`;
    root.innerHTML = `<div class="sk-stats">
      <div class="sk-stat"><span>Schede</span><b>${s.totale}</b><small>${plural(s.nuove, 'nuova', 'nuove')}${s.sospese ? `, ${s.sospese} sospes${s.sospese === 1 ? 'a' : 'e'}` : ''}</small></div>
      <div class="sk-stat" style="--c:var(--orange)"><span>Da ripassare</span><b>${s.da_ripassare}</b><small>${nuoveOggi ? `più ${plural(nuoveOggi, 'nuova', 'nuove')} oggi` : 'nessuna nuova oggi'}</small></div>
      <div class="sk-stat" style="--c:var(--green)"><span>Padroneggiate</span><b>${s.padroneggiate}</b><small>${pct}% · intervallo da 3 settimane</small></div>
      <div class="sk-stat" style="--c:var(--red)"><span>Giorni di fila</span><b>${s.serie.giorni}</b><small>${s.serie.oggi ? 'oggi hai già ripassato' : s.serie.giorni ? 'ripassa oggi per continuare' : 'comincia oggi'}</small></div>
      <figure class="sk-spark" aria-label="Ripassi negli ultimi 30 giorni: ${tot30} in totale, ${s.fatti_oggi} oggi">
        <figcaption>Ripassi negli ultimi 30 giorni <span>${tot30}${ritenzione}</span></figcaption>
        <div class="sk-bars">${s.ultimi_30.map(d => `<span class="sk-bar${d.giorno === s.ultimi_30[29].giorno ? ' oggi' : ''}" title="${fmtShort(d.giorno)}: ${plural(d.n, 'ripasso', 'ripassi')}"><i style="height:${d.n ? Math.max(6, d.n / max * 100) : 0}%"></i></span>`).join('')}</div>
      </figure></div>`;
  };
  if (hit) draw(hit.s);
  else root.innerHTML = '<div class="sk-stats sk-stats-wait"></div>';
  if (!hit || hit.ver !== ver) {
    const myVer = ver;
    api('memoria/stats' + (courseId ? '?course_id=' + encodeURIComponent(courseId) : '')).then(s => { statsCache.set(key, { s, ver: myVer }); draw(s); })
      // I12: senza server le statistiche non restano vuote e senza un perché
      .catch(e => { if (!hit && root.isConnected) root.innerHTML = `<div class="empty">Statistiche non disponibili: ${esc(e.message)}</div>`; });
  }
}

// ---------------------------------------------------------------- «Ripasso di oggi» (Suite e pagina Memoria)
// le righe degli esami con schede: quante da ripassare e quante nuove, e «Inizia». all = anche gli esami già finiti oggi
export function todayRowsHTML({ all = false } = {}) {
  return examRowsHTML({ all }) + palaceRowsHTML();
}
// i palazzi con postazioni da ripassare (la loro scheda è da ripassare o nuova): «Richiamo» li percorre in ordine
function palaceRowsHTML() {
  return (S.memoria?.palazzi || []).map(p => {
    const co = courseOf(p.course_id);
    return `<div class="rip-row pz-row" style="--c:${co ? courseColor(co) : 'var(--purple)'}"><span class="rip-badge pz">${I_PALACE}</span>
      <a class="rip-txt" href="#/memoria" data-pal-open="${esc(p.id)}" title="Apri il palazzo"><b>${esc(p.title)}</b><small>${plural(p.da_fare, 'postazione', 'postazioni')} da ripassare${co ? ' · ' + esc(co.name) : ''}</small></a>
      <button type="button" class="btn tint sm" data-pal-recall="${esc(p.id)}" data-pal-solo="1">Richiamo <span class="rip-n">${p.da_fare}</span></button></div>`;
  }).join('');
}
function examRowsHTML({ all = false } = {}) {
  const rows = S.courses.map(c => ({ c, s: summaryOf(c.id) })).filter(x => x.s.totale && (all || x.s.dovute + x.s.nuove_oggi))
    .sort((a, b) => (b.s.dovute + b.s.nuove_oggi) - (a.s.dovute + a.s.nuove_oggi) || a.c.name.localeCompare(b.c.name));
  return rows.map(({ c, s }) => {
    const n = s.dovute + s.nuove_oggi;
    const txt = n ? [s.dovute ? `${s.dovute} da ripassare` : '', s.nuove_oggi ? plural(s.nuove_oggi, 'nuova', 'nuove') : ''].filter(Boolean).join(' · ') : `fatto per oggi · ${plural(s.totale, 'scheda', 'schede')}`;
    return `<div class="rip-row ${n ? '' : 'done'}" style="--c:${courseColor(c)}"><span class="rip-badge">${esc(ini(c.name))}</span>
      <a class="rip-txt" href="#/studio/${c.id}/schede" title="Le schede di ${esc(c.name)}"><b>${esc(c.name)}</b><small>${txt}</small></a>
      ${n ? `<button type="button" class="btn tint sm" data-rv-start="${c.id}">Inizia <span class="rip-n">${n}</span></button>` : `<span class="rip-ok" title="Fatto per oggi">${I.check}</span>`}</div>`;
  }).join('');
}
export const totalToDo = () => (S.memoria ? S.memoria.da_fare : 0);
export const totalCards = () => (S.memoria ? Object.values(S.memoria.esami).reduce((a, x) => a + x.totale, 0) : 0);

// ---------------------------------------------------------------- sessione di ripasso
let session = null;
// I1: il controllo «già aperto» vale anche mentre si aspetta il server (prima due clic veloci aprivano due sessioni)
let apreRipasso = false;
export async function startReview(o = {}) {
  if (apreRipasso || session?.el?.isConnected) return;   // la schermata del PIN chiude la sessione senza close(): allora se ne apre un'altra
  apreRipasso = true;
  try { return await apriRipasso(o); } finally { apreRipasso = false; }
}
async function apriRipasso({ courseId = null, cards = null, title = '' } = {}) {
  let queue;
  if (cards) queue = cards.map(c => ({ ...c }));
  else {
    try { queue = (await api('memoria/sessione' + (courseId ? '?course_id=' + encodeURIComponent(courseId) : ''))).cards; }
    catch (e) { return toast(e.message, 'err'); }
  }
  if (!queue.length) { refreshMemoria(); return toast('Niente da ripassare adesso: tutto fatto per oggi ✓'); }
  await katexReady();
  const co = courseId && courseOf(courseId);
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap rv-wrap';   // modal-wrap: i tasti dell'app tacciono e il blocco col PIN la chiude
  wrap.innerHTML = `<div class="rv" role="dialog" aria-modal="true" aria-label="Ripasso delle schede">
    <div class="rv-top"><button type="button" class="icon-btn sm" data-rv-x title="Esci (Esc)" aria-label="Esci dal ripasso">${I.x}</button>
      <div class="rv-t"><b>${esc(title || co?.name || 'Ripasso di oggi')}</b><span data-rv-n></span></div>
      <button type="button" class="icon-btn sm" data-rv-edit title="Modifica questa scheda (E)" aria-label="Modifica questa scheda">${I.edit}</button>
      <button type="button" class="icon-btn sm" data-rv-undo title="Annulla l'ultima valutazione (Z)" aria-label="Annulla l'ultima valutazione" disabled>${I.undo}</button></div>
    <div class="rv-prog" aria-hidden="true"><i></i></div>
    <div class="rv-stage" data-rv-stage></div>
    <div class="rv-bar" data-rv-bar></div></div>`;
  document.body.appendChild(wrap);
  isolaSchermata(wrap);
  const stage = $('[data-rv-stage]', wrap), bar = $('[data-rv-bar]', wrap), undoBtn = $('[data-rv-undo]', wrap), editBtn = $('[data-rv-edit]', wrap);
  const S2 = session = { el: wrap, pos: 0, done: 0, counts: { 1: 0, 2: 0, 3: 0, 4: 0 }, hist: [], open: false, busy: false, t0: Date.now(), ended: false };
  const cur = () => queue[S2.pos];

  const progress = () => {
    const left = queue.length - S2.pos;
    $('[data-rv-n]', wrap).textContent = S2.ended ? `${plural(S2.done, 'valutazione', 'valutazioni')}` : `${S2.done} fatte · ${left} da fare`;
    $('.rv-prog i', wrap).style.width = `${S2.done + left ? S2.done / (S2.done + left) * 100 : 100}%`;
    undoBtn.disabled = !S2.hist.length; editBtn.hidden = S2.ended;
  };
  const show = () => {
    S2.ended = false;
    const c = cur(), cc = courseOf(c.course_id), tp = topicOf(c.topic_id);
    stage.innerHTML = `<article class="rv-card ${S2.open ? 'open' : ''}" style="--c:${courseColor(cc)}">
      <div class="rv-meta"><span class="sk-course"><i></i>${esc(cc?.name || '')}</span>${tp ? `<span>${esc(tp.title)}</span>` : ''}
        <span>${c.kind === 'domanda' ? 'Domanda' : 'Concetto'}</span>${c.srs_state === 'nuova' ? '<span class="rv-new">Nuova</span>' : ''}</div>
      <div class="rv-q">${qHTML(c)}</div>
      ${S2.open ? `<div class="rv-a">${emptyAnswer(c) ? '<p class="muted">Questa scheda non ha ancora una risposta: premi la matita in alto per scriverla.</p>' : aHTML(c)}</div>`
        : `<div class="rv-hint">${c.kind === 'domanda' ? 'Prova a rispondere' : 'Prova a ricordare l\'essenza e il contenuto'}, poi gira la scheda</div>`}</article>`;
    bar.innerHTML = S2.open
      ? `<div class="rv-gs">${[1, 2, 3, 4].map(g => `<button type="button" class="rv-g rk${g}" data-rv-g="${g}"><b>${RATE[g]}</b><small>${fmtIvl(c.preview?.[g])}</small><kbd>${g}</kbd></button>`).join('')}</div>
        <div class="rv-swipe">Scorri la scheda: ← Di nuovo · Bene →</div>`
      : `<button type="button" class="btn accent rv-show" data-rv-show>Mostra la risposta <kbd>spazio</kbd></button>`;
    hydrate(stage, { courseId: c.course_id });
    stage.scrollTop = 0;
    progress();
    (S2.open ? $('[data-rv-g="3"]', bar) : $('[data-rv-show]', bar))?.focus({ preventScroll: true });
  };
  const reveal = () => { if (S2.open || S2.ended) return; S2.open = true; show(); };
  async function rate(g) {
    if (!S2.open || S2.busy || S2.ended) return;
    S2.busy = true;
    const c = cur();
    try {
      const r = await api(`memoria/cards/${c.id}/review`, { method: 'POST', body: { rating: g, mode: 'schede' } });
      S2.hist.push({ rid: r.review_id, queue: queue.slice(), pos: S2.pos, done: S2.done, counts: { ...S2.counts } });
      S2.done++; S2.counts[g]++;
      // «Di nuovo»: la scheda torna in questa sessione, dopo qualche altra
      if (r.again) queue.splice(Math.min(queue.length, S2.pos + 4), 0, r.card);
      S2.pos++; S2.open = false;
      S2.pos < queue.length ? show() : finish();
    } catch (e) { toast(e.message, 'err'); }
    finally { S2.busy = false; }
  }
  async function undo() {
    const h = S2.hist.at(-1); if (!h || S2.busy) return;
    S2.busy = true;
    try {
      const r = await api(`memoria/reviews/${h.rid}/undo`, { method: 'POST' });
      S2.hist.pop();
      queue = h.queue; S2.pos = h.pos; S2.done = h.done; S2.counts = h.counts; queue[S2.pos] = r.card; S2.open = false;
      show(); toast('Valutazione annullata');
    } catch (e) { toast(e.message, 'err'); }
    finally { S2.busy = false; }
  }
  function finish() {
    S2.ended = true;
    const min = Math.max(1, Math.round((Date.now() - S2.t0) / 60000));
    stage.innerHTML = `<div class="rv-end"><span class="rv-end-ic">${I.check}</span><h2>Ripasso finito</h2>
      <p>${plural(S2.done, 'valutazione', 'valutazioni')} in ${plural(min, 'minuto', 'minuti')}</p>
      <div class="rv-sum">${[1, 2, 3, 4].map(g => `<span class="rk${g}"><b>${S2.counts[g]}</b>${RATE[g]}</span>`).join('')}</div>
      <p class="rv-streak" data-rv-streak></p></div>`;
    bar.innerHTML = `<button type="button" class="btn ghost" data-rv-undo>${I.undo} Annulla l'ultima</button><button type="button" class="btn accent" data-rv-x>Fine</button>`;
    progress();
    $('[data-rv-x]', bar).focus({ preventScroll: true });
    refreshMemoria().then(() => { const s = S.memoria?.serie, el = $('[data-rv-streak]', wrap); if (s && el) el.textContent = s.giorni > 1 ? `${s.giorni} giorni di fila: continua così` : 'Primo giorno della serie: torna domani per allungarla'; });
  }
  function close() {
    wrap.remove(); document.removeEventListener('keydown', onKey, true); session = null;
    if (S2.done) refreshMemoria();
  }
  // tasti: spazio o Invio gira la scheda (poi vale «Bene»), 1-4 i voti, Z o ⌫ annulla, E modifica, Esc esce.
  // Con un'altra finestra sopra (la modifica della scheda) i tasti vanno a lei
  const onKey = e => {
    // M1: nascosto dalla schermata del PIN (display: none) i tasti vanno al PIN, non al ripasso che sta sotto
    if (wrap.style.display === 'none' || document.querySelector('.modal-wrap:last-of-type') !== wrap || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return close(); }
    if (e.target.matches?.('input, textarea, select')) return;
    e.stopImmediatePropagation();
    if (S2.ended) { if (k === 'Enter' || k === ' ') { e.preventDefault(); close(); } else if (k === 'z' || k === 'Z' || k === 'Backspace') { e.preventDefault(); undo(); } return; }
    if (k === ' ' || k === 'Enter') { e.preventDefault(); return S2.open ? rate(3) : reveal(); }
    if (/^[1-4]$/.test(k)) { e.preventDefault(); return S2.open ? rate(+k) : reveal(); }
    if (k === 'z' || k === 'Z' || k === 'Backspace') { e.preventDefault(); return undo(); }
    if (k === 'e' || k === 'E') { e.preventDefault(); return edit(); }
  };
  document.addEventListener('keydown', onKey, true);
  const edit = () => { if (S2.ended) return; const c = cur(); cardEditor(c, { onSaved: s => { queue[S2.pos] = { ...s }; show(); } }); };

  wrap.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('[data-rv-x]')) return close();
    if (t.closest('[data-rv-undo]')) return undo();
    if (t.closest('[data-rv-edit]')) return edit();
    if (t.closest('[data-rv-show]')) return reveal();
    const g = t.closest('[data-rv-g]'); if (g) return rate(+g.dataset.rvG);
  });
  // gesti: un tocco sulla scheda la gira; girata, scorrerla a sinistra vale «Di nuovo», a destra «Bene»
  let drag = null;
  stage.addEventListener('pointerdown', e => {
    const card = e.target.closest('.rv-card'); if (!card || e.button > 0 || e.target.closest('a, button, .viz, .katex-display, pre')) return;
    drag = { x: e.clientX, y: e.clientY, card, id: e.pointerId, dx: 0, h: false };
  });
  stage.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id || !S2.open) return;
    drag.dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.h && Math.abs(drag.dx) > 12 && Math.abs(drag.dx) > Math.abs(dy) * 1.3) { drag.h = true; try { drag.card.setPointerCapture(drag.id); } catch { } }
    if (drag.h) {
      drag.card.style.transform = `translateX(${drag.dx}px) rotate(${drag.dx / 40}deg)`;
      drag.card.dataset.swipe = drag.dx < -90 ? 'again' : drag.dx > 90 ? 'good' : '';
    }
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (d.h) {
      d.card.style.transform = ''; d.card.dataset.swipe = '';
      if (e.type === 'pointerup' && Math.abs(d.dx) > 90) rate(d.dx < 0 ? 1 : 3);
      return;
    }
    const moved = Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y);
    if (e.type === 'pointerup' && moved < 8 && !S2.open && !getSelection()?.toString()) reveal();
  };
  stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  show();
}

// ---------------------------------------------------------------- cattura dal resto dell'app
// molte schede insieme (flashcard, domande sbagliate di un quiz): il server salta quelle già presenti nell'esame
export async function saveCards(courseId, cards, { source = '', topicId = null } = {}) {
  try {
    const r = await api('memoria/cards/batch', { method: 'POST', body: { course_id: courseId, topic_id: topicId || null, source, cards } });
    refreshMemoria();
    const n = r.cards.length;
    toast(n ? `${plural(n, 'scheda salvata', 'schede salvate')}${r.skipped ? ` · ${r.skipped} c'era${r.skipped === 1 ? '' : 'no'} già` : ''}` : `Erano già tutte tra le schede`, '', { action: 'Vedi', onAction: () => { location.hash = `#/studio/${courseId}/schede`; } });
    return r;
  } catch (e) { toast(e.message, 'err'); return null; }
}
// una flashcard (formato delle schede: title, front, back, essence) → scheda «domanda»
export const flashToCard = f => ({ kind: 'domanda', title: f.title || '', front: f.front || '', back: f.back || '', essence: f.essence || '' });

// «Salva come scheda» nel tutor: il tutor propone titolo, essenza, tipo e il resto, poi controlli tu e salvi
let proponendo = false;
export async function proposeCard(courseId, { text = '', context = '', topicId = null } = {}) {
  text = String(text || '').trim(); if (!text || proponendo) return;   // I15: un doppio clic non fa due chiamate all'AI
  proponendo = true;
  try { await proposeCardInner(courseId, { text, context, topicId }); } finally { proponendo = false; }
}
async function proposeCardInner(courseId, { text, context, topicId }) {
  const extra = context && context.trim() !== text
    ? `Parte scelta dall'utente (la scheda riguarda solo questa):\n${text}\n\nMessaggio completo da cui viene, solo per le formule esatte e il contesto:\n${context}`
    : text;
  const L = waiting('Il tutor prepara la scheda');
  try {
    const r = await api('ai/generate', { method: 'POST', body: { kind: 'card', course_id: courseId, topic_id: topicId, extra } });
    L.close();
    cardEditor({ ...r.data, course_id: courseId, topic_id: topicId, source: 'dal tutor' }, { title: 'Salva come scheda · proposta del tutor' });
  } catch (e) {
    L.close();
    toast('Il tutor non è riuscito a proporre la scheda: compilala tu (' + e.message + ')', 'err', { ms: 6000 });
    cardEditor({ course_id: courseId, topic_id: topicId, kind: 'concetto', content: text.slice(0, 50000), source: 'dal tutor' }, { title: 'Salva come scheda' });
  }
}

// ---------------------------------------------------------------- impostazioni del ripasso
export function memSettings() {
  const c = S.memoria?.impostazioni || S.settings.memoria || { nuove_al_giorno: 20, ritenzione: 0.9, max_intervallo: 365 };
  const opt = (list, cur) => list.map(([v, l]) => `<option value="${v}" ${+v === +cur ? 'selected' : ''}>${l}</option>`).join('');
  const rit = [[0.85, '85% · meno ripassi, qualcosa in più si dimentica'], [0.9, '90% · consigliata'], [0.95, '95% · più ripassi, quasi niente si dimentica']];
  if (!rit.some(([v]) => +v === +c.ritenzione)) rit.push([c.ritenzione, `${Math.round(c.ritenzione * 100)}%`]);
  const maxi = [[30, '1 mese'], [90, '3 mesi'], [180, '6 mesi'], [365, '1 anno'], [730, '2 anni'], [3650, '10 anni']];
  if (!maxi.some(([v]) => v === +c.max_intervallo)) maxi.push([c.max_intervallo, `${c.max_intervallo} giorni`]);
  const m = modal({
    title: 'Impostazioni del ripasso',
    body: `<label class="f">Schede nuove al giorno, per ogni esame<input class="in" type="number" min="0" max="500" step="1" id="ms-new" value="${c.nuove_al_giorno}"></label>
      <label class="f">Quanto vuoi ricordare<select class="in" id="ms-ret">${opt(rit, c.ritenzione)}</select></label>
      <label class="f">Intervallo più lungo tra due ripassi<select class="in" id="ms-max">${opt(maxi, c.max_intervallo)}</select></label>
      <div class="note">Ogni scheda torna quando la probabilità di ricordarla scende alla percentuale scelta (algoritmo FSRS, lo stesso di Anki). Le schede nuove entrano nei ripassi poche al giorno, così il carico non esplode. Le modifiche valgono dal prossimo ripasso.</div>`,
    footer: '<button type="button" class="btn ghost" data-close>Annulla</button><button type="button" class="btn accent" data-ok>Salva</button>',
  });
  $('[data-ok]', m.el).onclick = async () => {
    try {
      await saveSettings({ memoria: { nuove_al_giorno: +$('#ms-new', m.el).value || 0, ritenzione: +$('#ms-ret', m.el).value, max_intervallo: +$('#ms-max', m.el).value } });
      m.close(); refreshMemoria(); toast('Impostazioni del ripasso salvate');
    } catch (e) { toast(e.message, 'err'); }
  };
}

// ---------------------------------------------------------------- pulsanti comuni a tutte le pagine
document.addEventListener('click', e => {
  const t = e.target.closest?.('[data-rv-start],[data-rv-all],[data-sk-new],[data-sk-open],[data-rv-agenda],[data-mem-set]');
  if (!t || !memOn()) return;
  if (t.matches('[data-sk-open]')) { if (e.target.closest('[data-sktag]')) return; return openCard(t.dataset.skOpen); }
  e.preventDefault();
  if (t.matches('[data-rv-start]')) return startReview({ courseId: t.dataset.rvStart });
  if (t.matches('[data-rv-all]')) return startReview({ title: 'Ripasso di oggi · tutti gli esami' });
  if (t.matches('[data-sk-new]')) return cardEditor({ course_id: t.dataset.skCourse || undefined, topic_id: t.dataset.skTopic || undefined });
  if (t.matches('[data-mem-set]')) return memSettings();
  if (t.matches('[data-rv-agenda]')) {
    const cat = S.settings.categories.find(c => c.name === 'Studio') || S.settings.categories.find(c => c.name === 'Università') || S.settings.categories[0];
    return eventForm(null, { title: `Ripasso delle schede (${plural(totalToDo(), 'scheda', 'schede')})`, date: today(), category: cat?.name, notes: 'Apri la pagina Memoria della Life SuiteU e premi «Ripassa tutto».' });
  }
});
