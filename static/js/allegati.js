// ============ ALLEGATI DELLA CHAT ============
// Immagini e PDF da incollare, trascinare o scegliere (graffetta; sul telefono anche fotocamera e libreria). Le immagini si
// riducono qui nel browser (lato lungo al massimo 2000 px, JPEG): consumano meno piano, restano nei limiti dei fornitori e
// perdono i metadati (anche la posizione GPS), perché si ridisegnano su una tela. I PDF restano come sono.
// Si caricano sul server solo quando parte il messaggio (POST /api/ai/allegati): il server riconosce il tipo dai primi
// byte e decide nome e cartella. All'AI vanno solo con il messaggio a cui sono allegati.
import { S, api, changed } from './store.js';
import { $, esc, I, modal, toast, fmtSize } from './util.js';
import { openDoc } from './viewer.js';
import { folderPath } from './folders.js';

export const MAX_ALLEGATI = 5;
const MAX_LATO = 2000, QUALITA = 0.85;
const MAX_PDF = 30 * 1024 * 1024, MAX_ORIGINALE = 40 * 1024 * 1024;
const IMG_EST = /\.(png|jpe?g|webp|gif|heic|heif)$/i;
const IMG_TIPI = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
const isImg = f => IMG_TIPI.includes(f.type) || IMG_EST.test(f.name || '');
const isHeic = f => /hei[cf]/i.test(f.type || '') || /\.hei[cf]$/i.test(f.name || '');
const base = n => String(n || 'immagine').replace(/\.[^.]+$/, '').slice(0, 70) || 'immagine';

// l'immagine decodificata dal browser (createImageBitmap, o un <img> per i formati che apre solo così, come HEIC su Safari)
async function decodifica(file) {
  try { return await createImageBitmap(file); } catch { }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

// lato lungo al massimo 2000 px, fondo bianco (PNG e GIF trasparenti), JPEG: niente metadati
async function riduci(file) {
  let src;
  try { src = await decodifica(file); }
  catch {
    throw new Error(isHeic(file)
      ? `«${file.name}»: questo browser non apre le foto HEIC. Sul telefono usa «Scegli dalla libreria» (diventa JPEG da sola), oppure convertila prima.`
      : `«${file.name}» non si apre: il file è rovinato o non è un'immagine`);
  }
  const w = src.width || src.naturalWidth, h = src.height || src.naturalHeight;
  if (!w || !h) throw new Error(`«${file.name}» non si apre come immagine`);
  const k = Math.min(1, MAX_LATO / Math.max(w, h));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(src, 0, 0, cv.width, cv.height);
  src.close?.();
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', QUALITA));
  if (!blob) throw new Error(`«${file.name}»: non riesco a preparare l'immagine`);
  return blob;
}

// un file scelto dall'utente → { blob, name, mime, url (anteprima), pdf } oppure un errore che dice perché no
export async function prepara(file) {
  if (isPdf(file)) {
    if (file.size > MAX_PDF) throw new Error(`«${file.name}» è troppo grande (${fmtSize(file.size)}): i PDF si allegano fino a 30 MB`);
    const testa = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    if (String.fromCharCode(...testa) !== '%PDF-') throw new Error(`«${file.name}» non è un PDF vero`);
    return { blob: file, name: file.name || 'documento.pdf', mime: 'application/pdf', url: '', pdf: true, size: file.size };
  }
  if (!isImg(file)) throw new Error(`«${file.name || 'file'}» non si può allegare: solo immagini (PNG, JPEG, WebP, GIF, HEIC) e PDF`);
  if (file.size > MAX_ORIGINALE) throw new Error(`«${file.name}» è troppo grande (${fmtSize(file.size)})`);
  const blob = await riduci(file);
  return { blob, name: `${base(file.name)}.jpg`, mime: 'image/jpeg', url: URL.createObjectURL(blob), pdf: false, size: blob.size };
}

// il caricamento, quando parte il messaggio
export async function carica(scope, a) {
  return api(`ai/allegati?scope=${encodeURIComponent(scope)}`, {
    method: 'POST', raw: a.blob, headers: { 'X-Filename': encodeURIComponent(a.name), 'Content-Type': 'application/octet-stream' },
  });
}

export const urlAllegato = id => `/api/ai/allegati/${encodeURIComponent(id)}`;

// le anteprime sopra il campo di testo (prima dell'invio)
export function anteprimeHTML(lista) {
  return lista.map((a, i) => `<div class="att-prev" title="${esc(a.name)}">
      ${a.pdf ? `<span class="att-pdf">${I.fileText}<b>PDF</b></span>` : `<img src="${esc(a.url)}" alt="">`}
      <span class="att-n">${esc(a.name)}</span>
      <button type="button" class="att-x" data-att-del="${i}" aria-label="Togli ${esc(a.name)}" title="Togli">${I.x}</button></div>`).join('');
}

// le miniature nel messaggio inviato: clic = visualizzatore dell'app; «Salva nei materiali» su ognuna
export function allegatiMsgHTML(att) {
  if (!att?.length) return '';
  return `<div class="att-msg">${att.map(a => {
    const pdf = a.mime === 'application/pdf';
    return `<div class="att-it" data-att-id="${esc(a.id)}">
      <button type="button" class="att-open" data-att-open title="Apri «${esc(a.name)}»">${pdf ? `<span class="att-pdf">${I.fileText}<b>PDF</b></span>` : `<img src="${urlAllegato(a.id)}" alt="${esc(a.name)}" loading="lazy">`}</button>
      <span class="att-n">${esc(a.name)}</span>
      <button type="button" class="att-save" data-att-save title="Salva nei materiali di un esame">${I.save}<span>Salva</span></button></div>`;
  }).join('')}</div>`;
}

export function apriAllegato(a) {
  openDoc({ id: `allegato-${a.id}`, title: a.name, filename: a.name, mime: a.mime, src: urlAllegato(a.id) });
}

// «Salva nei materiali»: l'esame (quello del tutor, già scelto) e la cartella
export function salvaNeiMateriali(a, courseId) {
  const corsi = S.courses || [];
  if (!corsi.length) return toast('Prima crea un esame: gli allegati si salvano nei suoi materiali', 'err');
  const cartelle = cid => `<option value="">Fuori dalle cartelle</option>` + (S.folders || []).filter(f => f.course_id === cid)
    .map(f => ({ id: f.id, p: folderPath(f.id) })).sort((x, y) => x.p.localeCompare(y.p, 'it'))
    .map(f => `<option value="${esc(f.id)}">${esc(f.p)}</option>`).join('');
  const scelto = corsi.some(c => c.id === courseId) ? courseId : corsi[0].id;
  const m = modal({
    title: 'Salva nei materiali',
    body: `<div class="note">«${esc(a.name)}» diventa un materiale dell'esame: lo trovi nella scheda Materiali e lo puoi far leggere al tutor quando vuoi.</div>
      <label class="f">Esame<select class="in" id="as-c">${corsi.map(c => `<option value="${esc(c.id)}" ${c.id === scelto ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="f">Cartella<select class="in" id="as-f">${cartelle(scelto)}</select></label>`,
    footer: `<button class="btn ghost" data-close>Annulla</button><button class="btn accent" data-as-ok>${I.save} Salva</button>`,
  });
  $('#as-c', m.el).addEventListener('change', e => { $('#as-f', m.el).innerHTML = cartelle(e.target.value); });
  $('[data-as-ok]', m.el).addEventListener('click', async e => {
    e.target.disabled = true;
    try {
      const r = await api(`ai/allegati/${encodeURIComponent(a.id)}/materiale`, { method: 'POST', body: { course_id: $('#as-c', m.el).value, folder_id: $('#as-f', m.el).value || null } });
      S.materials.push(r); changed('materials');
      m.close();
      toast('Salvato nei materiali ✓');
    } catch (err) { e.target.disabled = false; toast(err.message, 'err'); }
  });
}
