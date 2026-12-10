// ============ PALAZZI DELLA MEMORIA (fase 3 del secondo cervello) ============
// Un palazzo (di un esame, o generale) è fatto di stanze in ordine. Ogni stanza ha come sfondo una stanza illustrata
// (static/img/stanze) o una tua foto; sopra stanno le postazioni numerate. A ogni postazione colleghi una scheda e
// un'immagine vivida (una tua foto, un disegno del tutor o solo il testo). Il server è palazzi.py (/api/memoria/palazzi…).
// - mountPalaces: l'elenco dei palazzi nella pagina Memoria
// - openPalace: l'editor a tutto schermo (tocca la stanza per mettere una postazione, trascina i numeri per spostarle)
// - startWalk: Passeggiata (di postazione in postazione, con lo zoom e la scheda accanto) e Richiamo (vedi solo la
//   postazione, ricordi, giri e ti valuti con i quattro voti: il voto aggiorna il ripasso di quella scheda)
// Pulsanti che funzionano ovunque (ascoltatore in fondo): [data-pal-new], [data-pal-open], [data-pal-walk],
// [data-pal-recall] (con data-pal-solo="1": solo le postazioni da ripassare oggi)
import { S, api, scritture, courseColor, restoreTrash } from './store.js';
import { $, $$, esc, I, mathText, katexReady, modal, toast, confirmBox, isolaSchermata } from './util.js';
import { memOn, refreshMemoria, pickCard, cardEditor, openCard, fmtIvl, cardQ, cardA, emptyAnswer, RATE, I_PALACE } from './memoria.js';
import { hydrate } from './visual.js';

const P = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = {
  walk: P('<circle cx="13" cy="4" r="2"/><path d="m9 21 2.5-6 2.5 2v4M7.5 12l2.5-4 4 1 3 3M11.5 15l-1.5-3.5"/>'),
  recall: P('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  up: P('<path d="m6 15 6-6 6 6"/>'), down: P('<path d="m6 9 6 6 6-6"/>'),
};
const STANZE = { camera: 'Camera da letto', cucina: 'Cucina', soggiorno: 'Soggiorno', aula: 'Aula', bagno: 'Bagno' };
const courseOf = id => S.courses.find(c => c.id === id);
const imgUrl = rel => `/api/memoria/img/${String(rel).split('/').map(encodeURIComponent).join('/')}`;
const bgUrl = bg => (String(bg || '').startsWith('foto:') ? imgUrl(bg.slice(5)) : `/img/stanze/${encodeURIComponent((STANZE[String(bg || '').slice(7)] ? String(bg).slice(7) : 'camera'))}.svg`);
const ratio = r => (r?.width && r?.height ? r.width / r.height : 1.6);
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const colorOf = p => (p?.course_id && courseOf(p.course_id) ? courseColor(courseOf(p.course_id)) : 'var(--purple)');
const IMG_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

// il disegno del tutor (SVG) si mostra come immagine: dentro un <img> niente codice può partire
const svgCache = new Map();
function svgSrc(text) {
  if (!text) return '';
  if (svgCache.has(text)) return svgCache.get(text);
  let out = '';
  try {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), root = doc.documentElement;
    if (!doc.querySelector('parsererror') && root.nodeName.toLowerCase() === 'svg') {
      root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
      if (!root.getAttribute('width') && vb.length === 4) { root.setAttribute('width', vb[2]); root.setAttribute('height', vb[3]); }
      out = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }));
    }
  } catch { }
  svgCache.set(text, out);
  return out;
}
// l'immagine vivida di una postazione: la foto o il disegno, e il testo che la descrive
function vividHTML(l) {
  const k = l.vivid_kind;
  const src = k === 'foto' && l.vivid_file ? imgUrl(l.vivid_file) : k === 'svg' && l.vivid_svg ? svgSrc(l.vivid_svg) : '';
  return `${src ? `<figure class="pz-viv-img ${k}"><img src="${esc(src)}" alt="Immagine vivida della postazione"></figure>` : ''}${l.vivid_text ? `<p class="pz-viv-t">${mathText(l.vivid_text)}</p>` : ''}`;
}
const checkImage = f => {
  if (!f) return false;
  if (!IMG_TYPES.includes(f.type) && !/\.(jpe?g|png|webp|gif|avif)$/i.test(f.name || '')) { toast(`«${f.name || 'file'}» non è un'immagine supportata: usa JPG, PNG, WebP, GIF o AVIF${/\.hei[cf]$/i.test(f.name || '') ? ' (le foto HEIC dell\'iPhone vanno prima convertite in JPG)' : ''}`, 'err'); return false; }
  if (f.size > 15 * 1024 * 1024) { toast(`Immagine troppo grande (${(f.size / 1048576).toFixed(1)} MB): al massimo 15 MB`, 'err'); return false; }
  return true;
};
// il campo file sta nella pagina (Safari su iPhone non apre la scelta da un campo staccato) e risponde anche se annulli
const pickFile = () => new Promise(res => {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = IMG_TYPES.join(','); inp.hidden = true;
  const done = f => { inp.remove(); res(f); };
  inp.onchange = () => done(inp.files[0] || null);
  inp.addEventListener('cancel', () => done(null));
  document.body.appendChild(inp);
  inp.click();
});
// chiudendo il palazzo (o la passeggiata) si chiudono anche le finestre aperte sopra, come se premessi Annulla: prima
// restavano nella pagina, invisibili, con il loro velo scuro sopra la Suite
const closeAbove = wrap => {
  const later = [];
  for (let n = wrap.nextElementSibling; n; n = n.nextElementSibling) if (n.matches?.('.modal-wrap, .wsheet-wrap')) later.push(n);
  later.reverse().forEach(m => { const x = m.querySelector('[data-close]'); if (x) x.click(); else m.remove(); });
};
async function imageSize(f) {
  const url = URL.createObjectURL(f);
  try { const im = new Image(); im.src = url; await im.decode(); return { w: im.naturalWidth, h: im.naturalHeight }; }
  catch { return {}; } finally { URL.revokeObjectURL(url); }
}

// ---------------------------------------------------------------- elenco dei palazzi (pagina Memoria)
let cache = null, cacheQuando = 0, cacheScritture = -1, inCorso = null;
const CACHE_PALAZZI_MS = 30000;   // l'elenco non si riscarica a ogni ridisegno della pagina: solo se hai scritto qualcosa o è vecchio (I14)
export const palacesHTML = () => '<div class="pz-list" data-pal-list></div>';
export async function mountPalaces(root) {
  if (!root) return;
  const draw = list => {
    if (!root.isConnected) return;
    root.innerHTML = list.map(p => {
      const co = courseOf(p.course_id);
      return `<article class="pz-card" style="--c:${colorOf(p)}">
        <button type="button" class="pz-cover" data-pal-open="${esc(p.id)}" title="Apri il palazzo"><img src="${esc(bgUrl(p.copertina))}" alt="" loading="lazy"><span class="pz-badge">${I_PALACE}</span></button>
        <div class="pz-info"><b>${esc(p.title)}</b><small>${co ? `<span class="sk-course"><i></i>${esc(co.name)}</span>` : '<span class="sk-course pz-gen"><i></i>Generale</span>'}
          ${plural(p.n_stanze, 'stanza', 'stanze')} · ${plural(p.n_postazioni, 'postazione', 'postazioni')}</small></div>
        <div class="pz-acts"><button type="button" class="btn ghost sm" data-pal-open="${esc(p.id)}">${I.edit} Modifica</button>
          <button type="button" class="btn ghost sm" data-pal-walk="${esc(p.id)}" ${p.n_schede ? '' : 'disabled'}>${IC.walk} Passeggiata</button>
          <button type="button" class="btn ${p.da_fare ? 'accent' : 'ghost'} sm" data-pal-recall="${esc(p.id)}" ${p.da_fare ? 'data-pal-solo="1"' : ''} ${p.n_schede ? '' : 'disabled'}>${IC.recall} Richiamo${p.da_fare ? ` <span class="rip-n">${p.da_fare}</span>` : ''}</button></div>
      </article>`;
    }).join('') + `<button type="button" class="pz-card pz-new" data-pal-new>${I.plus}<b>Nuovo palazzo</b><span>Una casa, la tua camera, la strada per l'università: ogni postazione tiene un concetto</span></button>`;
  };
  if (cache) draw(cache);
  if (cache && cacheScritture === scritture.n && Date.now() - cacheQuando < CACHE_PALAZZI_MS) return;
  try {
    // due ridisegni ravvicinati fanno una richiesta sola
    if (!inCorso) {
      const n = scritture.n;
      inCorso = api('memoria/palazzi').then(l => { cache = l; cacheQuando = Date.now(); cacheScritture = n; return l; }).finally(() => { inCorso = null; });
    }
    draw(await inCorso);
  } catch (e) { if (root.isConnected) root.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

// ---------------------------------------------------------------- nuovo palazzo
function newPalace(courseId = '') {
  const m = modal({
    title: 'Nuovo palazzo della memoria',
    body: `<label class="f">Nome<input class="in" name="t" maxlength="120" placeholder="Es. Casa dei nonni, Camera mia, Via per il Poli" autocomplete="off"></label>
      <label class="f">Esame<select class="in" name="c"><option value="">Generale (schede di tutti gli esami)</option>${[...S.courses].sort((a, b) => a.name.localeCompare(b.name)).map(c => `<option value="${c.id}" ${c.id === courseId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <div class="f">La prima stanza<div class="pz-pickroom">${Object.entries(STANZE).map(([k, n], i) => `<label><input type="radio" name="st" value="${k}" ${i ? '' : 'checked'}><img src="/img/stanze/${k}.svg" alt=""><span>${n}</span></label>`).join('')}</div>
        <span class="sk-ed-hint">Poi puoi cambiarla con una tua foto e aggiungere altre stanze.</span></div>`,
    footer: '<button type="button" class="btn ghost" data-close>Annulla</button><button type="button" class="btn accent" data-ok>Crea il palazzo</button>',
  });
  $('[data-ok]', m.el).onclick = async () => {
    try {
      const p = await api('memoria/palazzi', { method: 'POST', body: { title: $('[name=t]', m.el).value, course_id: $('[name=c]', m.el).value || null, stanza: $('[name=st]:checked', m.el).value } });
      m.close(); cache = null; refreshMemoria(); openPalace(p.id);
    } catch (e) { toast(e.message, 'err'); }
  };
}

// ---------------------------------------------------------------- editor del palazzo
let editing = null;
// I1: un'apertura alla volta anche mentre si aspetta il server (prima due clic aprivano due palazzi uno sopra l'altro)
let apre = false;
export async function openPalace(pid) {
  if (apre || editing?.isConnected) return;
  apre = true;
  try { return await apriPalazzo(pid); } finally { apre = false; }
}
async function apriPalazzo(pid) {   // (la schermata del PIN chiude le finestre senza passare da close: allora si riapre)
  let P0;
  try { P0 = await api('memoria/palazzi/' + encodeURIComponent(pid)); } catch (e) { return toast(e.message, 'err'); }
  await katexReady();
  const st = { p: P0, room: P0.rooms[0]?.id || null, locus: null };
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap pz-wrap';
  wrap.innerHTML = `<div class="pz" role="dialog" aria-modal="true" aria-label="Palazzo della memoria"><div class="pz-top"></div><div class="pz-body">
    <aside class="pz-rooms" aria-label="Stanze"></aside><main class="pz-main"></main><aside class="pz-side" aria-label="Postazioni"></aside></div></div>`;
  document.body.appendChild(wrap);
  isolaSchermata(wrap);
  editing = wrap;
  const room = () => st.p.rooms.find(r => r.id === st.room) || st.p.rooms[0];
  const locus = () => room()?.loci.find(l => l.id === st.locus) || null;
  const reload = async () => {
    try { st.p = await api('memoria/palazzi/' + encodeURIComponent(st.p.id)); } catch (e) { return toast(e.message, 'err'); }
    if (!st.p.rooms.some(r => r.id === st.room)) st.room = st.p.rooms[0]?.id || null;
    if (!room()?.loci.some(l => l.id === st.locus)) st.locus = null;
    draw();
  };
  const close = () => { closeAbove(wrap); wrap.remove(); editing = null; document.removeEventListener('keydown', onKey, true); cache = null; refreshMemoria(); };
  const onKey = e => {
    // M1: con la schermata del PIN sopra (palazzo nascosto) i tasti vanno al PIN
    if (wrap.style.display === 'none' || document.querySelector('.modal-wrap:last-of-type') !== wrap) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (document.activeElement?.matches('input, textarea, select')) document.activeElement.blur(); else close(); return; }
    if (!e.target.matches?.('input, textarea, select') && !e.metaKey && !e.ctrlKey && !e.altKey) e.stopImmediatePropagation();
  };
  document.addEventListener('keydown', onKey, true);

  // ---- disegno
  const drawTop = () => {
    const p = st.p, n = p.rooms.reduce((a, r) => a + r.loci.filter(l => l.card).length, 0);
    $('.pz-top', wrap).innerHTML = `<button type="button" class="icon-btn sm" data-pz-x title="Chiudi (Esc)" aria-label="Chiudi">${I.x}</button>
      <span class="sb-ic sb-sm sb-violet pz-ic" aria-hidden="true">${I_PALACE}</span>
      <input class="pz-title" data-pz-ptitle value="${esc(p.title)}" maxlength="120" aria-label="Nome del palazzo">
      <select class="in pz-course" data-pz-course aria-label="Esame del palazzo"><option value="">Generale</option>${[...S.courses].sort((a, b) => a.name.localeCompare(b.name)).map(c => `<option value="${c.id}" ${c.id === p.course_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <span class="grow"></span>
      <button type="button" class="btn ghost sm" data-pz-walk ${n ? '' : 'disabled title="Collega prima delle schede alle postazioni"'}>${IC.walk} Passeggiata</button>
      <button type="button" class="btn accent sm" data-pz-recall ${n ? '' : 'disabled title="Collega prima delle schede alle postazioni"'}>${IC.recall} Richiamo</button>
      <button type="button" class="icon-btn sm" data-pz-del title="Elimina il palazzo (va nel cestino)" aria-label="Elimina il palazzo">${I.trash}</button>`;
  };
  const drawRooms = () => {
    $('.pz-rooms', wrap).innerHTML = `<span class="sk-pv-l">Stanze, in ordine</span>` + st.p.rooms.map((r, i) => `<div class="pz-room ${r.id === st.room ? 'on' : ''}" data-pz-room="${esc(r.id)}" role="button" tabindex="0">
        <img src="${esc(bgUrl(r.bg))}" alt="" loading="lazy"><span class="pz-room-t"><b>${i + 1}. ${esc(r.title)}</b><small>${plural(r.loci.length, 'postazione', 'postazioni')}</small></span>
        <span class="pz-ord"><button type="button" data-pz-rmove="-1" ${i ? '' : 'disabled'} title="Prima" aria-label="Sposta prima">${IC.up}</button><button type="button" data-pz-rmove="1" ${i < st.p.rooms.length - 1 ? '' : 'disabled'} title="Dopo" aria-label="Sposta dopo">${IC.down}</button></span></div>`).join('')
      + `<button type="button" class="btn ghost sm pz-addroom" data-pz-addroom>${I.plus} Stanza</button>`;
  };
  const drawMain = () => {
    const r = room();
    if (!r) { $('.pz-main', wrap).innerHTML = '<div class="empty big-empty"><b>Nessuna stanza</b><span>Aggiungi la prima stanza a sinistra.</span></div>'; return; }
    $('.pz-main', wrap).innerHTML = `<div class="pz-hint">Tocca un punto della stanza per mettere una postazione; trascina i numeri per spostarle.</div>
      <div class="pz-stage" data-pz-stage style="aspect-ratio:${ratio(r)};--r:${ratio(r)};--c:${colorOf(st.p)}"><img src="${esc(bgUrl(r.bg))}" alt="${esc(r.title)}" draggable="false">
        ${r.loci.map((l, i) => `<button type="button" class="pz-pin ${l.id === st.locus ? 'on' : ''} ${l.card ? '' : 'vuota'}" data-pz-pin="${esc(l.id)}" style="left:${l.x * 100}%;top:${l.y * 100}%" title="${esc(l.name)}">${i + 1}<span>${esc(l.name)}</span></button>`).join('')}</div>
      <div class="pz-roombar"><label class="f">Nome della stanza<input class="in" data-pz-rtitle value="${esc(r.title)}" maxlength="80"></label>
        <label class="f">Sfondo<select class="in" data-pz-rbg>${String(r.bg).startsWith('foto:') ? '<option value="" selected>La tua foto</option>' : ''}${Object.entries(STANZE).map(([k, n]) => `<option value="stanza:${k}" ${r.bg === 'stanza:' + k ? 'selected' : ''}>${n} (disegnata)</option>`).join('')}</select></label>
        <span class="pz-roombtns"><button type="button" class="btn ghost sm" data-pz-rphoto>${I.image} ${String(r.bg).startsWith('foto:') ? 'Cambia la foto' : 'Usa una tua foto'}</button>
        <button type="button" class="btn ghost sm" data-pz-rdel>${I.trash} Elimina la stanza</button></span></div>`;
  };
  const drawSide = () => {
    const r = room(), l = locus();
    if (!r) { $('.pz-side', wrap).innerHTML = ''; return; }
    const list = r.loci.map((x, i) => `<button type="button" class="pz-lrow ${x.id === st.locus ? 'on' : ''}" data-pz-pick="${esc(x.id)}"><span class="pz-n">${i + 1}</span>
      <span class="pz-lrow-t"><b>${esc(x.name)}</b><small>${x.card ? mathText(x.card.title) : 'senza scheda'}</small></span>${x.vivid_kind === 'foto' || x.vivid_kind === 'svg' ? `<span class="pz-has" title="Ha un'immagine vivida">${I.image}</span>` : ''}</button>`).join('');
    let panel = '';
    if (l) {
      const i = r.loci.indexOf(l), co = l.card && courseOf(l.card.course_id);
      panel = `<div class="pz-panel" data-pz-panel>
        <div class="pz-panel-h"><span class="pz-n big">${i + 1}</span><input class="in" data-pz-lname value="${esc(l.name)}" maxlength="80" aria-label="Nome della postazione">
          <button type="button" class="icon-btn sm" data-pz-lmove="-1" ${i ? '' : 'disabled'} title="Prima" aria-label="Sposta prima">${IC.up}</button><button type="button" class="icon-btn sm" data-pz-lmove="1" ${i < r.loci.length - 1 ? '' : 'disabled'} title="Dopo" aria-label="Sposta dopo">${IC.down}</button>
          <button type="button" class="icon-btn sm" data-pz-ldel title="Elimina la postazione (va nel cestino)" aria-label="Elimina la postazione">${I.trash}</button></div>
        <span class="sk-pv-l">La scheda da ricordare qui</span>
        ${l.card ? `<div class="pz-card-link" style="--c:${courseColor(co)}"><a href="#" data-pz-open-card="${esc(l.card.id)}"><i></i>${mathText(l.card.title)}</a>
            <button type="button" class="icon-btn sm" data-pz-unlink title="Togli la scheda dalla postazione" aria-label="Togli la scheda">${I.x}</button></div>`
          : '<p class="pz-none">Nessuna scheda: collegane una che esiste o creane una nuova.</p>'}
        <div class="pz-row-btns"><button type="button" class="btn ghost sm" data-pz-pickcard>${I.link} ${l.card ? 'Cambia scheda' : 'Collega una scheda'}</button><button type="button" class="btn ghost sm" data-pz-newcard>${I.plus} Nuova scheda</button></div>
        <span class="sk-pv-l">L'immagine vivida</span>
        <div class="seg pz-vk" data-pz-vk>${[['testo', 'Solo testo'], ['svg', 'Disegno'], ['foto', 'Foto']].map(([k, n]) => `<button type="button" data-k="${k}" class="${(l.vivid_kind || 'testo') === k ? 'on' : ''}">${n}</button>`).join('')}</div>
        <textarea class="in" data-pz-vtext rows="3" placeholder="Strana, esagerata, concreta, e deve toccare la postazione: «apri il cassetto e ne esce…»">${esc(l.vivid_text || '')}</textarea>
        ${(l.vivid_kind === 'svg' && l.vivid_svg) || (l.vivid_kind === 'foto' && l.vivid_file) ? `<div class="pz-viv">${vividHTML({ ...l, vivid_text: '' })}</div>` : ''}
        <div class="pz-row-btns">${l.vivid_kind === 'foto' ? `<button type="button" class="btn ghost sm" data-pz-vphoto>${I.image} ${l.vivid_file ? 'Cambia la foto' : 'Carica una foto'}</button>${l.vivid_file ? `<button type="button" class="btn ghost sm" data-pz-vphoto-x>${I.trash} Togli la foto</button>` : ''}` : ''}
          <button type="button" class="btn tint sm" data-pz-vask ${l.card ? '' : 'disabled title="Collega prima una scheda"'}>${I.spark} Chiedi al tutor</button></div>
        <div data-pz-vprop></div></div>`;
    }
    $('.pz-side', wrap).innerHTML = `<span class="sk-pv-l">Postazioni di «${esc(r.title)}»</span>
      <div class="pz-llist">${list || '<p class="pz-none">Nessuna postazione: tocca un punto della stanza.</p>'}</div>${panel || (r.loci.length ? '<p class="pz-none">Scegli una postazione per collegare la scheda e l\'immagine vivida.</p>' : '')}`;
  };
  const draw = () => { drawTop(); drawRooms(); drawMain(); drawSide(); };
  draw();

  // ---- salvataggi
  const put = async (path, body) => { try { return await api(path, { method: 'PUT', body }); } catch (e) { toast(e.message, 'err'); return null; } };
  const trashed = (r, label) => { if (r?.trash_id) toast(`${label} · è nel cestino`, '', { action: 'Annulla', onAction: async () => { await restoreTrash(r.trash_id); reload(); } }); };
  const move = async (arr, i, d, path) => {
    const ids = arr.map(x => x.id), j = i + d; if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try { await api(path, { method: 'POST', body: { ids } }); } catch (e) { toast(e.message, 'err'); }
    reload();
  };

  wrap.addEventListener('change', async e => {
    const t = e.target;
    if (t.matches('[data-pz-ptitle]')) { await put(`memoria/palazzi/${st.p.id}`, { title: t.value }); return reload(); }
    if (t.matches('[data-pz-course]')) { await put(`memoria/palazzi/${st.p.id}`, { course_id: t.value || null }); return reload(); }
    if (t.matches('[data-pz-rtitle]')) { await put(`memoria/stanze/${room().id}`, { title: t.value }); return reload(); }
    if (t.matches('[data-pz-rbg]') && t.value) {
      const r = await put(`memoria/stanze/${room().id}`, { bg: t.value });
      trashed(r, 'La foto di prima della stanza'); return reload();
    }
    if (t.matches('[data-pz-lname]')) { await put(`memoria/postazioni/${st.locus}`, { name: t.value }); return reload(); }
    if (t.matches('[data-pz-vtext]')) { await put(`memoria/postazioni/${st.locus}`, { vivid_text: t.value }); return reload(); }
  });
  wrap.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input.in, .pz-title')) e.target.blur(); });
  wrap.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('[data-pz-x]')) return close();
    if (t.closest('[data-pz-del]')) {
      if (!await confirmBox(`Eliminare il palazzo «${esc(st.p.title)}» con le sue stanze e postazioni? Va nel cestino: le schede restano.`, { ok: 'Elimina' })) return;
      try { const r = await api(`memoria/palazzi/${st.p.id}`, { method: 'DELETE' }); close(); toast('Palazzo nel cestino', '', { action: 'Annulla', onAction: async () => { await restoreTrash(r.trash_id); cache = null; refreshMemoria(); } }); }
      catch (err) { toast(err.message, 'err'); }
      return;
    }
    if (t.closest('[data-pz-walk]')) { const id = st.p.id; close(); return startWalk(id, { mode: 'walk' }); }
    if (t.closest('[data-pz-recall]')) { const id = st.p.id; close(); return startWalk(id, { mode: 'recall' }); }
    const rm = t.closest('[data-pz-rmove]'); if (rm) { e.stopPropagation(); const i = st.p.rooms.findIndex(x => x.id === rm.closest('[data-pz-room]').dataset.pzRoom); return move(st.p.rooms, i, +rm.dataset.pzRmove, `memoria/palazzi/${st.p.id}/ordine`); }
    const ro = t.closest('[data-pz-room]'); if (ro) { st.room = ro.dataset.pzRoom; st.locus = null; return draw(); }
    if (t.closest('[data-pz-addroom]')) {
      const m = modal({
        title: 'Nuova stanza', body: `<div class="pz-pickroom">${Object.entries(STANZE).map(([k, n], i) => `<label><input type="radio" name="st" value="${k}" ${i ? '' : 'checked'}><img src="/img/stanze/${k}.svg" alt=""><span>${n}</span></label>`).join('')}</div>
          <span class="sk-ed-hint">Dopo puoi sostituirla con una tua foto («Usa una tua foto» sotto la stanza).</span>`,
        footer: '<button type="button" class="btn ghost" data-close>Annulla</button><button type="button" class="btn accent" data-ok>Aggiungi</button>',
      });
      $('[data-ok]', m.el).onclick = async () => {
        try { const p = await api(`memoria/palazzi/${st.p.id}/stanze`, { method: 'POST', body: { bg: 'stanza:' + $('[name=st]:checked', m.el).value } }); m.close(); st.p = p; st.room = p.rooms.at(-1).id; st.locus = null; draw(); }
        catch (err) { toast(err.message, 'err'); }
      };
      return;
    }
    if (t.closest('[data-pz-rphoto]')) {
      const f = await pickFile(); if (!checkImage(f)) return;
      const d = await imageSize(f), prima = ratio(room()), conPostazioni = !!room()?.loci?.length;
      try {
        const r = await api(`memoria/stanze/${room().id}/foto`, { method: 'POST', raw: f, headers: { 'X-Width': d.w || '', 'X-Height': d.h || '' } });
        trashed(r, 'La foto di prima della stanza');
        // M12: le postazioni sono segnate in proporzione alla foto: con altre proporzioni restano dove erano, e non è più il punto giusto
        if (conPostazioni && Math.abs(ratio(r.room) / prima - 1) > 0.03) toast('La nuova foto ha altre proporzioni: le postazioni sono rimaste negli stessi punti, controlla che siano ancora al loro posto', '', { ms: 8000 });
      }
      catch (err) { toast(err.message, 'err'); }
      return reload();
    }
    if (t.closest('[data-pz-rdel]')) {
      const r = room(); if (!r) return;
      if (!await confirmBox(`Eliminare la stanza «${esc(r.title)}»${r.loci.length ? ` con le sue ${r.loci.length} postazioni` : ''}? Va nel cestino.`, { ok: 'Elimina' })) return;
      try { const x = await api(`memoria/stanze/${r.id}`, { method: 'DELETE' }); trashed(x, 'Stanza eliminata'); } catch (err) { toast(err.message, 'err'); }
      st.room = null; return reload();
    }
    const pk = t.closest('[data-pz-pick]'); if (pk) { st.locus = pk.dataset.pzPick; drawMain(); drawSide(); return; }
    const lm = t.closest('[data-pz-lmove]'); if (lm) { const r = room(); return move(r.loci, r.loci.indexOf(locus()), +lm.dataset.pzLmove, `memoria/stanze/${r.id}/ordine`); }
    if (t.closest('[data-pz-ldel]')) {
      try { const x = await api(`memoria/postazioni/${st.locus}`, { method: 'DELETE' }); trashed(x, 'Postazione eliminata'); } catch (err) { toast(err.message, 'err'); }
      st.locus = null; return reload();
    }
    const oc = t.closest('[data-pz-open-card]'); if (oc) { e.preventDefault(); return openCard(oc.dataset.pzOpenCard); }
    if (t.closest('[data-pz-unlink]')) { await put(`memoria/postazioni/${st.locus}`, { card_id: null }); return reload(); }
    if (t.closest('[data-pz-pickcard]')) {
      const x = await pickCard({ courseId: st.p.course_id, title: 'La scheda di questa postazione' });
      if (x) { await put(`memoria/postazioni/${st.locus}`, { card_id: x.id }); reload(); }
      return;
    }
    if (t.closest('[data-pz-newcard]')) {
      const lid = st.locus;
      return cardEditor({ course_id: st.p.course_id || undefined }, { title: 'Nuova scheda per la postazione', onSaved: async c => { await put(`memoria/postazioni/${lid}`, { card_id: c.id }); reload(); } });
    }
    const vk = t.closest('[data-pz-vk] [data-k]'); if (vk) { await put(`memoria/postazioni/${st.locus}`, { vivid_kind: vk.dataset.k }); return reload(); }
    if (t.closest('[data-pz-vphoto]')) {
      const f = await pickFile(); if (!checkImage(f)) return;
      try { const r = await api(`memoria/postazioni/${st.locus}/foto`, { method: 'POST', raw: f }); trashed(r, 'La foto di prima della postazione'); } catch (err) { toast(err.message, 'err'); }
      return reload();
    }
    if (t.closest('[data-pz-vphoto-x]')) {
      try { const r = await api(`memoria/postazioni/${st.locus}/foto`, { method: 'DELETE' }); trashed(r, 'Foto della postazione tolta'); } catch (err) { toast(err.message, 'err'); }
      return reload();
    }
    if (t.closest('[data-pz-vask]')) return askVivid(st.locus, $('[data-pz-vprop]', wrap), reload);
  });

  // ---- la stanza: tocca per mettere una postazione, trascina i numeri per spostarle
  let drag = null;
  wrap.addEventListener('pointerdown', e => {
    const pin = e.target.closest('[data-pz-pin]'), stage = e.target.closest('[data-pz-stage]');
    if (!stage || e.button > 0) return;
    // I16: preventDefault toglie al campo in cui stai scrivendo il modo di «uscire»: il nome (o il testo dell'immagine
    // vivida) si salverebbe tardi, sulla postazione sbagliata, o si perderebbe. Prima si esce dal campo (il salvataggio
    // parte subito, con la postazione di adesso), poi si cambia postazione
    const campo = document.activeElement;
    if (campo && wrap.contains(campo) && campo.matches('input, textarea, select')) campo.blur();
    e.preventDefault();
    drag = { pin, stage, id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false };
    try { (pin || stage).setPointerCapture(e.pointerId); } catch { }
  });
  wrap.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id || !drag.pin) return;
    if (!drag.moved && Math.abs(e.clientX - drag.x0) + Math.abs(e.clientY - drag.y0) < 5) return;
    drag.moved = true;
    const r = drag.stage.getBoundingClientRect();
    drag.x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); drag.y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    drag.pin.style.left = drag.x * 100 + '%'; drag.pin.style.top = drag.y * 100 + '%';
    drag.pin.classList.add('drag');
  });
  const up = async e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (e.type === 'pointercancel') return;
    if (d.pin) {
      const lid = d.pin.dataset.pzPin;
      if (d.moved) { await put(`memoria/postazioni/${lid}`, { x: d.x, y: d.y }); const l = room().loci.find(x => x.id === lid); if (l) { l.x = d.x; l.y = d.y; } d.pin.classList.remove('drag'); }
      st.locus = lid; drawMain(); drawSide();
      return;
    }
    if (Math.abs(e.clientX - d.x0) + Math.abs(e.clientY - d.y0) > 6) return;
    const r = d.stage.getBoundingClientRect();
    try {
      const l = await api(`memoria/stanze/${room().id}/postazioni`, { method: 'POST', body: { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } });
      st.locus = l.id; await reload();
      setTimeout(() => { const n = $('[data-pz-lname]', wrap); n?.focus(); n?.select(); }, 30);
    } catch (err) { toast(err.message, 'err'); }
  };
  wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
}

// «Chiedi al tutor»: un'immagine vivida a parole e un disegno; la salvi tu (Usa questa) o la scarti
async function askVivid(lid, box, done) {
  if (box.dataset.busy) return;        // I15: un doppio clic non fa due chiamate all'AI
  box.dataset.busy = '1';
  try { await askVividInner(lid, box, done); } finally { delete box.dataset.busy; }
}
async function askVividInner(lid, box, done) {
  box.innerHTML = '<div class="sk-sg-wait"><span class="sk-dots"><i></i><i></i><i></i></span>Il tutor immagina la scena…</div>';
  let r;
  try { r = await api('memoria/vivido', { method: 'POST', body: { locus_id: lid } }); }
  catch (e) { box.innerHTML = `<div class="note sk-sg-note">${esc(e.message)}</div>`; return; }
  box.innerHTML = `<div class="sk-sg-box pz-prop"><div class="sk-sg-h"><span class="sk-pv-l">Proposta del tutor</span><span class="grow"></span><button type="button" class="icon-btn sm" data-pv-x aria-label="Scarta">${I.x}</button></div>
    ${r.svg ? `<figure class="pz-viv-img svg"><img src="${esc(svgSrc(r.svg))}" alt="Disegno del tutor"></figure>` : ''}<p class="pz-viv-t">${mathText(r.testo || '')}</p>
    <div class="pz-row-btns"><button type="button" class="btn accent sm" data-pv-ok>${I.check} Usa questa</button>${r.svg ? '<button type="button" class="btn ghost sm" data-pv-text>Usa solo il testo</button>' : ''}<button type="button" class="btn ghost sm" data-pv-again>${I.refresh} Un'altra</button></div></div>`;
  box.onclick = async e => {
    if (e.target.closest('[data-pv-x]')) { box.innerHTML = ''; return; }
    if (e.target.closest('[data-pv-again]')) return askVivid(lid, box, done);
    const ok = e.target.closest('[data-pv-ok]'), txt = e.target.closest('[data-pv-text]');
    if (!ok && !txt) return;
    try {
      await api(`memoria/postazioni/${lid}`, { method: 'PUT', body: ok && r.svg ? { vivid_kind: 'svg', vivid_svg: r.svg, vivid_text: r.testo } : { vivid_kind: 'testo', vivid_text: r.testo } });
      toast('Immagine vivida salvata ✓'); done();
    } catch (err) { toast(err.message, 'err'); }
  };
}

// ---------------------------------------------------------------- Passeggiata e Richiamo
// La stanza riempie lo spazio e lo zoom va sulla postazione; accanto la scheda. Passeggiata: tutte le postazioni, con
// immagine e scheda visibili (frecce, spazio, scorrere). Richiamo: solo le postazioni con una scheda (solo: quelle da
// ripassare oggi); vedi la postazione evidenziata, ricordi, «Mostra» e ti valuti con i quattro voti (tasti 1-4)
let walking = null;
export async function startWalk(pid, o = {}) {
  if (apre || walking?.isConnected) return;
  apre = true;
  try { return await apriPasseggiata(pid, o); } finally { apre = false; }
}
async function apriPasseggiata(pid, { mode = 'walk', solo = false } = {}) {
  let data;
  try { data = await api(`memoria/palazzi/${encodeURIComponent(pid)}/passeggiata${solo && mode === 'recall' ? '?solo=1' : ''}`); } catch (e) { return toast(e.message, 'err'); }
  // M13: nel Richiamo le schede sospese non si valutano (la passeggiata le mostra, sono solo da guardare)
  const sospese = mode === 'recall' ? data.steps.filter(s => s.card?.suspended).length : 0;
  let steps = mode === 'recall' ? data.steps.filter(s => s.card && !s.card.suspended) : data.steps;
  if (!steps.length) return toast(mode === 'recall' ? (solo ? 'Niente da ripassare in questo palazzo oggi ✓' : sospese ? 'Le schede di questo palazzo sono sospese: riattivale per ripassarle' : 'Collega prima delle schede alle postazioni') : 'Il palazzo non ha ancora postazioni');
  await katexReady();
  const rooms = [...new Map(data.steps.map(s => [s.room.id, s.room])).values()];
  const lociOf = rid => data.steps.filter(s => s.room.id === rid);
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap pz-wrap pz-go';
  wrap.innerHTML = `<div class="pzg" role="dialog" aria-modal="true" aria-label="${mode === 'recall' ? 'Richiamo' : 'Passeggiata'} nel palazzo">
    <div class="pzg-top"><button type="button" class="icon-btn sm" data-g-x title="Esci (Esc)" aria-label="Esci">${I.x}</button>
      <div class="rv-t"><b>${esc(data.palace.title)} · ${mode === 'recall' ? 'Richiamo' : 'Passeggiata'}</b><span data-g-n></span></div>
      ${mode === 'recall' ? `<button type="button" class="icon-btn sm" data-g-undo title="Annulla l'ultimo voto (Z)" aria-label="Annulla l'ultimo voto" disabled>${I.undo}</button>` : '<span style="width:30px"></span>'}</div>
    <div class="rv-prog" aria-hidden="true"><i></i></div>
    <div class="pzg-body"><div class="pzg-view" data-g-view style="--c:${colorOf(data.palace)}"><div class="pzg-img" data-g-img></div></div><div class="pzg-panel" data-g-panel></div></div></div>`;
  document.body.appendChild(wrap);
  isolaSchermata(wrap);
  walking = wrap;
  const G = { i: 0, open: false, busy: false, hist: [], counts: { 1: 0, 2: 0, 3: 0, 4: 0 }, done: 0, ended: false, curRoom: null };
  const view = $('[data-g-view]', wrap), box = $('[data-g-img]', wrap), panel = $('[data-g-panel]', wrap);
  const step = () => steps[G.i];

  const placeRoom = r => {
    if (G.curRoom === r.id) return;
    G.curRoom = r.id;
    const others = mode === 'walk' ? lociOf(r.id) : [];
    box.innerHTML = `<img src="${esc(bgUrl(r.bg))}" alt="${esc(r.title)}" draggable="false">${others.map(s => `<span class="pz-pin dim" data-g-pin="${esc(s.locus.id)}" style="left:${s.locus.x * 100}%;top:${s.locus.y * 100}%">${s.locus.n}</span>`).join('')}
      <span class="pz-pin cur" data-g-cur></span>`;
  };
  const zoom = () => {
    const s = step(), r = s.room, vw = view.clientWidth, vh = view.clientHeight, rr = ratio(r);
    let iw = vw, ih = vw / rr;
    if (ih > vh) { ih = vh; iw = vh * rr; }
    const k = Math.min(2.4, Math.max(1.4, Math.min(vw / iw, vh / ih) * 2));
    const W = iw * k, H = ih * k;
    let tx = vw / 2 - s.locus.x * W, ty = vh / 2 - s.locus.y * H;
    tx = W > vw ? Math.min(0, Math.max(vw - W, tx)) : (vw - W) / 2;
    ty = H > vh ? Math.min(0, Math.max(vh - H, ty)) : (vh - H) / 2;
    box.style.width = iw + 'px'; box.style.height = ih + 'px';
    box.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`;
    const cur = $('[data-g-cur]', box);
    cur.style.left = s.locus.x * 100 + '%'; cur.style.top = s.locus.y * 100 + '%';
    cur.textContent = s.locus.n;
    $$('[data-g-pin]', box).forEach(p => { p.hidden = p.dataset.gPin === s.locus.id; });
  };
  const roomInfo = () => { const s = step(), ri = rooms.findIndex(r => r.id === s.room.id) + 1, inRoom = lociOf(s.room.id); return `Stanza ${ri}/${rooms.length} «${esc(s.room.title)}» · postazione ${inRoom.findIndex(x => x.locus.id === s.locus.id) + 1}/${inRoom.length}`; };
  const progress = () => {
    $('[data-g-n]', wrap).innerHTML = G.ended ? `${plural(G.done, 'valutazione', 'valutazioni')}` : mode === 'recall' ? `${G.done} fatte · ${steps.length - G.i} da fare` : `${G.i + 1} di ${steps.length}`;
    $('.rv-prog i', wrap).style.width = `${(G.ended ? 1 : (mode === 'recall' ? G.i : G.i + 1) / steps.length) * 100}%`;
    const u = $('[data-g-undo]', wrap); if (u) u.disabled = !G.hist.length;
  };
  const show = () => {
    G.ended = false;
    const s = step(), c = s.card, L = s.locus;
    placeRoom(s.room);
    requestAnimationFrame(zoom);
    const head = `<div class="pzg-where">${roomInfo()}</div><h3 class="pzg-name"><span class="pz-n big">${L.n}</span>${esc(L.name || 'Postazione')}</h3>`;
    if (mode === 'walk') {
      panel.innerHTML = `${head}${vividHTML(L)}${c ? `<div class="pzg-card" style="--c:${courseColor(courseOf(c.course_id))}">${cardQ(c)}${emptyAnswer(c) ? '' : `<div class="rv-a">${cardA(c)}</div>`}</div>` : '<p class="pz-none">Nessuna scheda su questa postazione.</p>'}
        <div class="pzg-nav"><button type="button" class="btn ghost" data-g-prev ${G.i ? '' : 'disabled'}>${I.left} Indietro</button><button type="button" class="btn accent" data-g-next>${G.i < steps.length - 1 ? `Avanti ${I.right}` : 'Fine'}</button></div>
        <div class="rv-swipe">Scorri la stanza: ← indietro · avanti →</div>`;
    } else if (!G.open) {
      panel.innerHTML = `${head}<p class="pzg-ask">Cosa c'è qui? Ricorda l'immagine vivida e il concetto della scheda, poi mostra.</p>
        <button type="button" class="btn accent rv-show" data-g-show>Mostra <kbd>spazio</kbd></button>`;
    } else {
      panel.innerHTML = `${head}${vividHTML(L)}<div class="pzg-card" style="--c:${courseColor(courseOf(c.course_id))}">${cardQ(c)}<div class="rv-a">${emptyAnswer(c) ? '' : cardA(c)}</div></div>
        <div class="rv-gs">${[1, 2, 3, 4].map(g => `<button type="button" class="rv-g rk${g}" data-g-g="${g}"><b>${RATE[g]}</b><small>${fmtIvl(c.preview?.[g])}</small><kbd>${g}</kbd></button>`).join('')}</div>`;
    }
    hydrate(panel, { courseId: c?.course_id });
    panel.scrollTop = 0;
    progress();
  };
  const finish = () => {
    G.ended = true;
    if (mode === 'walk') return close();
    panel.innerHTML = `<div class="rv-end"><span class="rv-end-ic">${I.check}</span><h2>Richiamo finito</h2><p>${plural(G.done, 'postazione', 'postazioni')} ripassate</p>
      <div class="rv-sum">${[1, 2, 3, 4].map(g => `<span class="rk${g}"><b>${G.counts[g]}</b>${RATE[g]}</span>`).join('')}</div>
      <div class="pzg-nav"><button type="button" class="btn ghost" data-g-undo2>${I.undo} Annulla l'ultimo</button><button type="button" class="btn accent" data-g-x>Fine</button></div></div>`;
    progress(); refreshMemoria();
  };
  const go = d => { const j = G.i + d; if (j < 0) return; if (j >= steps.length) return finish(); G.i = j; G.open = false; show(); };
  async function rate(g) {
    if (mode !== 'recall' || !G.open || G.busy || G.ended) return;
    G.busy = true;
    const s = step();
    try {
      const r = await api(`memoria/cards/${s.card.id}/review`, { method: 'POST', body: { rating: g, mode: 'palazzo' } });
      G.hist.push({ rid: r.review_id, i: G.i, card: s.card, counts: { ...G.counts }, done: G.done });
      s.card = r.card; G.counts[g]++; G.done++;
      go(1);
    } catch (e) { toast(e.message, 'err'); }
    finally { G.busy = false; }
  }
  async function undo() {
    const h = G.hist.at(-1); if (!h || G.busy) return;
    G.busy = true;
    try {
      const r = await api(`memoria/reviews/${h.rid}/undo`, { method: 'POST' });
      G.hist.pop(); G.i = h.i; steps[G.i].card = r.card; G.counts = h.counts; G.done = h.done; G.open = false; G.curRoom = null;
      show(); toast('Voto annullato');
    } catch (e) { toast(e.message, 'err'); }
    finally { G.busy = false; }
  }
  const close = () => { closeAbove(wrap); wrap.remove(); walking = null; document.removeEventListener('keydown', onKey, true); removeEventListener('resize', onResize); if (G.done) refreshMemoria(); cache = null; };
  const onResize = () => { if (!G.ended) zoom(); };
  addEventListener('resize', onResize);
  const onKey = e => {
    if (wrap.style.display === 'none' || document.querySelector('.modal-wrap:last-of-type') !== wrap || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return close(); }
    e.stopImmediatePropagation();
    if (G.ended) { if (k === 'Enter' || k === ' ') { e.preventDefault(); close(); } else if (k === 'z' || k === 'Z') undo(); return; }
    if (mode === 'walk') {
      if (k === 'ArrowRight' || k === ' ' || k === 'Enter') { e.preventDefault(); go(1); }
      else if (k === 'ArrowLeft') { e.preventDefault(); go(-1); }
      return;
    }
    if (k === ' ' || k === 'Enter') { e.preventDefault(); if (!G.open) { G.open = true; show(); } else rate(3); }
    else if (/^[1-4]$/.test(k)) { e.preventDefault(); if (G.open) rate(+k); else { G.open = true; show(); } }
    else if (k === 'z' || k === 'Z' || k === 'Backspace') { e.preventDefault(); undo(); }
  };
  document.addEventListener('keydown', onKey, true);
  wrap.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('[data-g-x]')) return close();
    if (t.closest('[data-g-undo], [data-g-undo2]')) return undo();
    if (t.closest('[data-g-next]')) return go(1);
    if (t.closest('[data-g-prev]')) return go(-1);
    if (t.closest('[data-g-show]')) { G.open = true; return show(); }
    const g = t.closest('[data-g-g]'); if (g) return rate(+g.dataset.gG);
  });
  // sul telefono, nella Passeggiata: scorrere la stanza a sinistra va avanti, a destra torna indietro
  let sw = null;
  view.addEventListener('pointerdown', e => { sw = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
  view.addEventListener('pointerup', e => {
    if (!sw || e.pointerId !== sw.id) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y; sw = null;
    if (mode === 'walk' && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.3) go(dx < 0 ? 1 : -1);
    else if (mode === 'recall' && !G.open && Math.abs(dx) + Math.abs(dy) < 8) { G.open = true; show(); }
  });
  show();
}

// ---------------------------------------------------------------- pulsanti comuni
document.addEventListener('click', e => {
  const t = e.target.closest?.('[data-pal-new],[data-pal-open],[data-pal-walk],[data-pal-recall]');
  if (!t || !memOn() || t.disabled) return;
  e.preventDefault();
  if (t.matches('[data-pal-new]')) return newPalace(t.dataset.palCourse || '');
  if (t.matches('[data-pal-open]')) return openPalace(t.dataset.palOpen);
  if (t.matches('[data-pal-walk]')) return startWalk(t.dataset.palWalk, { mode: 'walk' });
  if (t.matches('[data-pal-recall]')) return startWalk(t.dataset.palRecall, { mode: 'recall', solo: t.dataset.palSolo === '1' });
});
