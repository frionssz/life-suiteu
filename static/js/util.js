// ============ utilità comuni ============
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// un link che si può aprire: solo http(s) e mailto. Un «javascript:…» (da un'importazione o da un'azione dell'AI)
// eseguirebbe codice nella pagina al clic: diventa «#»
export const safeUrl = u => { const s = String(u ?? '').trim(); return /^(https?:\/\/|mailto:)/i.test(s) ? s : '#'; };
// un colore da mettere in uno stile: solo #rgb… esadecimale, altrimenti quello di riserva
export const safeColor = (c, d = '#9a8a83') => { const s = String(c ?? '').trim(); return /^#[0-9a-f]{3,8}$/i.test(s) ? s : d; };

// ---------- date ----------
export const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
export const GIORNI_BREVI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
export const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const fmtLong = d => `${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]} ${d.getFullYear()}`;
export const fmtShort = s => { if (!s) return ''; const d = parse(s); return `${d.getDate()} ${MESI[d.getMonth()].slice(0, 3)}`; };
export const fmtRel = s => {
  if (!s) return '';
  const diff = Math.round((parse(s) - parse(today())) / 86400000);
  if (diff === 0) return 'oggi';
  if (diff === 1) return 'domani';
  if (diff === -1) return 'ieri';
  if (diff > 1 && diff < 7) return GIORNI[parse(s).getDay()];
  return fmtShort(s);
};
export const daysUntil = s => Math.round((parse(s) - parse(today())) / 86400000);
export const nowHM = () => new Date().toTimeString().slice(0, 5);
export const toMin = hm => { if (!hm) return null; const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
export const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));

// ---------- icone ----------
const P = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
export const I = {
  home: P('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
  // i widget di borsa: una linea che sale su due assi
  chart: P('<path d="M3 3v18h18"/><path d="m7 15 4-5 3 3 5-6"/>'),
  // i widget della Suite: quattro riquadri di misure diverse, come la schermata Home
  widgets: P('<rect x="3" y="3" width="8" height="8" rx="2.2"/><rect x="13" y="3" width="8" height="8" rx="2.2"/><rect x="3" y="13" width="18" height="8" rx="2.2"/>'),
  menu: P('<path d="M4 6.5h16M4 12h16M4 17.5h16"/>'),
  sidebar: P('<rect x="3" y="3.5" width="18" height="17" rx="3"/><path d="M9.5 3.5v17"/>'),
  timer: P('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V10M10 2.5h4M18.4 6.6l1.4-1.4"/>'),
  playFill: P('<path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z" fill="currentColor"/>'),
  pause: P('<rect x="6.5" y="5" width="3.5" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="3.5" height="14" rx="1" fill="currentColor"/>'),
  stop: P('<rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/>'),
  cal: P('<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>'),
  book: P('<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 21.5A2.5 2.5 0 0 1 6.5 19H20v3H6.5"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>', 'stroke-width="2.4"'),
  gear: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  spark: P('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>'),
  lock: P('<rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  x: P('<path d="M18 6 6 18M6 6l12 12"/>'),
  eye: P('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  image: P('<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="m21 15-5-5L5 21"/>'),
  swap: P('<path d="M7 4 3 8l4 4"/><path d="M3 8h14"/><path d="m17 20 4-4-4-4"/><path d="M21 16H7"/>'),
  check: P('<path d="M20 6 9 17l-5-5"/>', 'stroke-width="3"'),
  send: P('<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>'),
  left: P('<path d="m15 18-6-6 6-6"/>'), right: P('<path d="m9 18 6-6-6-6"/>'),
  search: P('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  pin: P('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  clock: P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  // la puntina: «Fissa in cima» nella cronologia delle chat
  puntina: P('<path d="M12 17v5"/><path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9a2 2 0 0 1-1.1-1.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>'),
  link: P('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
  note: P('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>'),
  edit: P('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  trash: P('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>'),
  copy: P('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
  ext: P('<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'),
  upload: P('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>'),
  download: P('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>'),
  target: P('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>'),
  flag: P('<path d="M4 22V4M4 4h13l-2 4 2 4H4"/>'),
  refresh: P('<path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"/>'),
  user: P('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  palette: P('<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2a10 10 0 0 0 0 20c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A5.6 5.6 0 0 0 22 9.8C22 5.5 17.5 2 12 2z"/>'),
  shield: P('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
  db: P('<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.7-4 3-9 3s-9-1.3-9-3M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/>'),
  map: P('<circle cx="12" cy="12" r="3"/><circle cx="4" cy="5" r="2"/><circle cx="20" cy="5" r="2"/><circle cx="4" cy="19" r="2"/><circle cx="20" cy="19" r="2"/><path d="m6 6 4 4M18 6l-4 4M6 18l4-4M18 18l-4-4"/>'),
  chat: P('<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z"/>'),
  sun: P('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  video: P('<rect x="2" y="6" width="14" height="12" rx="3"/><path d="m16 10 6-3v10l-6-3z"/>'),
  bookOpen: P('<path d="M2 4.5h6a4 4 0 0 1 4 4V21a3 3 0 0 0-3-3H2z"/><path d="M22 4.5h-6a4 4 0 0 0-4 4V21a3 3 0 0 1 3-3h7z"/>'),
  fileText: P('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8M8 9h2"/>'),
  code: P('<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>'),
  terminal: P('<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>'),
  play: P('<circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z"/>'),
  calCheck: P('<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M9 15l2 2 4-4"/>'),
  pencil: P('<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/><path d="m15 5 4 4"/>'),
  filter: P('<path d="M22 3H2l8 9.5V19l4 2v-8.5z"/>'),
  bolt: P('<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>'),
  circuit: P('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M11 9h4a2 2 0 0 0 2-2V3M7 21v-4a2 2 0 0 1 2-2h4"/><circle cx="9" cy="9" r="2"/><circle cx="15" cy="15" r="2"/>'),
  cube: P('<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>'),
  // tre atomi legati (Laboratorio molecole)
  molecule: P('<circle cx="12" cy="5.5" r="2.6"/><circle cx="5.5" cy="17" r="2.6"/><circle cx="18.5" cy="17" r="2.6"/><path d="m10.7 7.8-3.9 6.9M13.3 7.8l3.9 6.9M8.1 17h7.8"/>'),
  // la tavola periodica: le due colonne alte ai lati, il blocco d in mezzo, sotto le due righe di lantanidi e attinidi
  ptable: P('<path d="M3 4h4v5h10V4h4v11H3z"/><path d="M7 9v6M17 9v6M6 18.5h12M6 21.5h12"/>'),
  listCheck: P('<path d="m3 6 2 2 3-3M3 13l2 2 3-3M3 20l2 2 3-3M11 6h10M11 13h10M11 20h10"/>'),
  grad: P('<path d="M22 10 12 5 2 10l10 5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>'),
  chevDown: P('<path d="m6 9 6 6 6-6"/>'),
  // ingrandire o rimpicciolire in altezza (i pannelli del laboratorio circuiti)
  growV: P('<path d="M4 12h16M12 9V3M9 6l3-3 3 3M12 15v6M9 18l3 3 3-3"/>'), shrinkV: P('<path d="M4 12h16M12 3v6M9 6l3 3 3-3M12 21v-6M9 18l3-3 3 3"/>'),
  undo: P('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
  archive: P('<rect x="2" y="3" width="20" height="5" rx="1.5"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>'),
  folder: P('<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>'),
  folderPlus: P('<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><path d="M12 11v6M9 14h6"/>'),
  folderMove: P('<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><path d="M8.5 14h7m-2.5-2.5 2.5 2.5-2.5 2.5"/>'),
  save: P('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>'),
  // allegati della chat: la graffetta e la fotocamera (sul telefono)
  graffetta: P('<path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>'),
  fotocamera: P('<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3.5"/>'),
  mic: P('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8"/>'),
  memory: P('<path d="M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18"/>'),
  // barra laterale: il foglio con le righe dello Studio AI e la stella a quattro punte (con due stelline) dell'Assistente
  sheet: P('<path d="M6.5 2.5h11a2 2 0 0 1 2 2v11.5l-5 5.5H6.5a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2z"/><path d="M14.5 21.5v-3.5a2 2 0 0 1 2-2h3M8.5 7.5h7M8.5 11h7M8.5 14.5h4"/>'),
  sparkAi: P('<path d="M10.5 4.5c.7 3.9 2.6 5.8 6.5 6.5-3.9.7-5.8 2.6-6.5 6.5-.7-3.9-2.6-5.8-6.5-6.5 3.9-.7 5.8-2.6 6.5-6.5z"/><path d="M18.5 2.5v3M17 4h3M18.5 16.5v3M17 18h3" stroke-width="1.6"/>'),
  // secondo cervello: il cervello della pagina Memoria (due emisferi), le schede impilate, il concetto (lampadina) e la domanda
  brain: P('<path d="M12 5.2a3 3 0 0 0-5.6-1.3A3 3 0 0 0 4 7.5a3.2 3.2 0 0 0-1 5.4 3.3 3.3 0 0 0 2.6 4.9A3.2 3.2 0 0 0 12 19z"/><path d="M12 5.2a3 3 0 0 1 5.6-1.3A3 3 0 0 1 20 7.5a3.2 3.2 0 0 1 1 5.4 3.3 3.3 0 0 1-2.6 4.9A3.2 3.2 0 0 1 12 19z"/><path d="M12 5.2V19M8.5 9.5a2.5 2.5 0 0 1 2.2 1.8M15.5 9.5a2.5 2.5 0 0 0-2.2 1.8M7 14.5h2.5M17 14.5h-2.5"/>'),
  cards: P('<rect x="3" y="7.5" width="13" height="13.5" rx="2.5"/><path d="M7.5 7.5V5.5A2.5 2.5 0 0 1 10 3h8.5A2.5 2.5 0 0 1 21 5.5V14a2.5 2.5 0 0 1-2.5 2.5H16"/>'),
  bulb: P('<path d="M9 18h6M10 21.5h4"/><path d="M12 2.5a6.5 6.5 0 0 0-3.8 11.8c.5.4.8 1 .8 1.6V16h6v-.1c0-.6.3-1.2.8-1.6A6.5 6.5 0 0 0 12 2.5z"/>'),
  question: P('<circle cx="12" cy="12" r="9.5"/><path d="M9.3 9.2a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.4-2.7 4.1"/><path d="M12 17.6v.1" stroke-width="2.6"/>'),
};

// ---------- icone del meteo (barra laterale): disegni pieni, gli stessi codici WMO delle emoji qui sotto ----------
const WX_CLOUD = (y = 0) => `<path transform="translate(0 ${y})" d="M7.2 19h10.3a4.2 4.2 0 0 0 .5-8.4 5.6 5.6 0 0 0-10.7 1.5A3.5 3.5 0 0 0 7.2 19z" fill="var(--wx-cloud)"/>`;
const WX_SUN = '<circle cx="12" cy="12" r="4.4" fill="var(--wx-sun)"/><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.4 5.4 7 7M17 17l1.6 1.6M5.4 18.6 7 17M17 7l1.6-1.6" stroke="var(--wx-sun)" stroke-width="2" stroke-linecap="round"/>';
const WX_MOON = '<path d="M19.6 14.3A8 8 0 0 1 9.7 4.4a8 8 0 1 0 9.9 9.9z" fill="var(--wx-sun)"/>';
const WX_SMALL = day => `<g transform="translate(-2.2 -2.6) scale(.72)">${day ? WX_SUN : WX_MOON}</g>`;
export function wxSvg(code, isDay = 1) {
  const k = code === 0 ? 'clear' : code <= 2 ? 'part' : code === 3 ? 'cloud' : code <= 48 ? 'fog' : code >= 95 || code === 82 ? 'storm'
    : (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snow' : 'rain';
  const body = {
    clear: isDay ? WX_SUN : WX_MOON,
    part: WX_SMALL(isDay) + WX_CLOUD(1.5),
    cloud: WX_CLOUD(),
    fog: '<path d="M4 8.5h16M6 12.5h12M4 16.5h16" stroke="var(--wx-cloud)" stroke-width="2.2" stroke-linecap="round"/>',
    rain: WX_CLOUD(-3) + '<path d="M8.5 18.5l-1 2.5M12.5 18.5l-1 2.5M16.5 18.5l-1 2.5" stroke="var(--wx-rain)" stroke-width="2" stroke-linecap="round"/>',
    snow: WX_CLOUD(-3) + '<g fill="var(--wx-snow)"><circle cx="8.5" cy="20" r="1.3"/><circle cx="12.5" cy="21.2" r="1.3"/><circle cx="16.5" cy="20" r="1.3"/></g>',
    storm: WX_CLOUD(-3) + '<path d="M12.8 15.5 10 19.6h3l-1.6 3.4" stroke="var(--wx-sun)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  }[k];
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
}

// ---------- meteo WMO ----------
const WMO = {
  0: ['☀️', 'Sereno'], 1: ['🌤️', 'Prevalentemente sereno'], 2: ['⛅', 'Parzialmente nuvoloso'], 3: ['☁️', 'Coperto'],
  45: ['🌫️', 'Nebbia'], 48: ['🌫️', 'Nebbia con brina'], 51: ['🌦️', 'Pioggerella leggera'], 53: ['🌦️', 'Pioggerella'], 55: ['🌧️', 'Pioggerella intensa'],
  56: ['🌧️', 'Pioggerella gelata'], 57: ['🌧️', 'Pioggerella gelata'], 61: ['🌦️', 'Pioggia debole'], 63: ['🌧️', 'Pioggia'], 65: ['🌧️', 'Pioggia forte'],
  66: ['🌧️', 'Pioggia gelata'], 67: ['🌧️', 'Pioggia gelata forte'], 71: ['🌨️', 'Neve debole'], 73: ['🌨️', 'Neve'], 75: ['❄️', 'Neve forte'], 77: ['🌨️', 'Granelli di neve'],
  80: ['🌦️', 'Rovesci deboli'], 81: ['🌧️', 'Rovesci'], 82: ['⛈️', 'Rovesci violenti'], 85: ['🌨️', 'Rovesci di neve'], 86: ['❄️', 'Rovesci di neve forti'],
  95: ['⛈️', 'Temporale'], 96: ['⛈️', 'Temporale con grandine'], 99: ['⛈️', 'Temporale con grandine'],
};
export const wmo = (code, isDay = 1) => {
  const [e, t] = WMO[code] || ['🌡️', '—'];
  if (!isDay && (code === 0 || code === 1)) return ['🌙', t];
  return [e, t];
};

// ---------- toast ----------
export function toast(msg, type = '', { action, onAction, ms } = {}) {
  const el = document.createElement('div');
  el.className = 'toast ' + type + (action ? ' has-action' : '');
  el.textContent = msg;
  if (action) {
    const b = document.createElement('button');
    b.className = 'toast-act'; b.textContent = action;
    b.onclick = () => { el.remove(); onAction && onAction(); };
    el.appendChild(b);
  }
  $('#toasts').appendChild(el);
  const life = ms || (action ? 7000 : 2600);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, life);
  setTimeout(() => el.remove(), life + 400);
}

// ---------- modali ----------
export function modal({ title, body, footer = '', wide = false, onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal glass ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
    <div class="modal-h"><h2>${title}</h2><button class="x-btn" data-close aria-label="Chiudi">${I.x}</button></div>
    <div class="modal-b">${body}</div>${footer ? `<div class="modal-f">${footer}</div>` : ''}</div>`;
  // ogni finestra si apre SOPRA quelle già aperte (anche il palazzo e il ripasso a tutto schermo, z-index 90): prima
  // una conferma aperta da lì restava nascosta dietro, e ogni clic ne apriva un'altra scurendo lo schermo
  const tops = [...document.querySelectorAll('.modal-wrap, .wsheet-wrap')].map(w => parseInt(getComputedStyle(w).zIndex, 10) || 0);
  wrap.style.zIndex = Math.min(119, Math.max(80, ...tops.map(z => z + 1)));   // sempre sotto i toast (120) e il PIN (200)
  let closed = false;
  const close = () => { if (closed) return; closed = true; wrap.remove(); document.removeEventListener('keydown', onKey); onClose && onClose(); };
  // nascosto dietro la schermata del PIN (style.display = 'none'): Esc non lo chiude
  const onKey = e => { if (e.key === 'Escape' && wrap.style.display !== 'none' && document.querySelector('.modal-wrap:last-of-type') === wrap) close(); };
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  wrap.addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(wrap);
  const first = wrap.querySelector('input:not([type=hidden]),textarea,select');
  if (first) setTimeout(() => first.focus(), 60);
  return { el: wrap, close };
}

// I13: una schermata a tutto schermo (ripasso, palazzo, passeggiata, galleria dei widget) isola il resto della pagina:
// con `inert` Tab e i lettori di schermo non finiscono più sotto, e il focus entra nella schermata (alla chiusura torna
// dov'era). Restano attivi la schermata del PIN, i messaggi e le finestre che si aprono sopra dopo (conferme, schede).
// Si libera da sola quando la schermata viene tolta dalla pagina.
const isolati = new Map();      // elemento → da quante schermate è isolato (due schermate una sull'altra)
export function isolaSchermata(wrap) {
  const prima = document.activeElement;
  const sotto = [...document.body.children].filter(e => e !== wrap && e.matches('#app, #drawer, .modal-wrap, .wsheet-wrap'));
  for (const e of sotto) { isolati.set(e, (isolati.get(e) || 0) + 1); e.inert = true; }
  wrap.tabIndex = -1;
  wrap.focus({ preventScroll: true });
  let libera = false;
  const rilascia = () => {
    if (libera) return;
    libera = true; obs.disconnect();
    for (const e of sotto) { const n = (isolati.get(e) || 1) - 1; if (n > 0) isolati.set(e, n); else { isolati.delete(e); e.inert = false; } }
    const a = document.activeElement;
    if (prima?.isConnected && prima !== document.body && (!a || a === document.body)) prima.focus({ preventScroll: true });
  };
  const obs = new MutationObserver(() => { if (!wrap.isConnected) rilascia(); });
  obs.observe(document.body, { childList: true });
  return rilascia;
}

// U3: un modulo con delle modifiche non si chiude per sbaglio. Toccando fuori dal riquadro (anche per chiudere la
// tastiera del telefono) resta aperto; con Esc chiede prima. Annulla e la X chiudono come sempre
export function guardModal(m, dirty) {
  m.el.addEventListener('mousedown', e => { if (e.target === m.el && dirty()) e.stopImmediatePropagation(); }, true);
  const onKey = async e => {
    if (e.key !== 'Escape' || !m.el.isConnected || m.el.style.display === 'none' || document.querySelector('.modal-wrap:last-of-type') !== m.el || !dirty()) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (await confirmBox('Chiudere senza salvare? Quello che hai scritto si perde.', { ok: 'Chiudi senza salvare' })) m.close();
  };
  document.addEventListener('keydown', onKey, true);
  const obs = new MutationObserver(() => { if (!m.el.isConnected) { document.removeEventListener('keydown', onKey, true); obs.disconnect(); } });
  obs.observe(document.body, { childList: true });
}
// lo stato di tutti i campi di un modulo, per sapere se qualcosa è cambiato dall'apertura
const campi = root => JSON.stringify([...root.querySelectorAll('input,textarea,select')].map(el => (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value)));
export function guardForm(m) { const prima = campi(m.el); guardModal(m, () => campi(m.el) !== prima); }

// U5: un pulsante che salva non parte due volte (doppio clic con la rete lenta = doppioni)
export function unaVolta(fn, btn) {
  let occupato = false;
  return async (...a) => {
    if (occupato) return;
    occupato = true; if (btn) btn.disabled = true;
    try { return await fn(...a); } finally { occupato = false; if (btn) btn.disabled = false; }
  };
}

// una conferma alla volta: un secondo clic mentre è aperta non ne apre un'altra (e risponde «no», così l'azione non
// parte due volte). OK chiude con la stessa pulizia di Annulla (toglie anche l'ascolto di Esc)
let confirmOpen = false;
export function confirmBox(text, { ok = 'Conferma', danger = true } = {}) {
  if (confirmOpen) return Promise.resolve(false);
  confirmOpen = true;
  return new Promise(res => {
    const m = modal({
      title: 'Sei sicuro?', body: `<p style="line-height:1.5">${text}</p>`,
      footer: `<button class="btn ghost" data-close>Annulla</button><button class="btn ${danger ? 'danger' : 'accent'}" data-ok>${ok}</button>`,
      onClose: () => { confirmOpen = false; res(false); },
    });
    m.el.querySelector('[data-ok]').onclick = () => { res(true); m.close(); };
  });
}

// ---------- markdown minimale e sicuro ----------
function inline(s) {
  return s
    .replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|\W)_([^_\n]+)_(?=\W|$)/g, '$1<em>$2</em>')
    // link [testo](url) e indirizzi scritti nel testo in un solo passaggio: un link dentro l'altro non può più finire
    // dentro un attributo href (prima un secondo passaggio ci creava un altro <a> e ne rompeva le virgolette)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(^|[\s(])(https?:\/\/[^\s<)]+)/g, (m, t, u, pre, u2) => t != null
      ? `<a href="${u}" target="_blank" rel="noopener">${t}</a>` : `${pre}<a href="${u2}" target="_blank" rel="noopener">${u2}</a>`);
}
// Formule LaTeX ($…$, $$…$$, \(…\), \[…\]): tolte dal testo prima del markdown, che altrimenti rovinerebbe _ e *,
// e rimesse alla fine già impaginate da KaTeX. Il codice (```…``` e `…`) resta com'è.
const MATH_RE = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$\w])\$(?![\s$])((?:\\.|[^$\n\\])+?)(?<!\s)\$(?![\w$])/g;
function protectMath(src) {
  const tex = [];
  const out = src.split(/(```[\s\S]*?(?:```|$)|`[^`\n]+`)/g).map((part, i) => (i % 2 ? part : part.replace(MATH_RE, (_, a, b, c, d) => {
    tex.push({ t: (a ?? b ?? c ?? d).trim(), display: a != null || b != null });
    return `${tex.length - 1}`;
  }))).join('');
  return { out, tex };
}
function renderTex({ t, display }) {
  if (window.katex) {
    try { return window.katex.renderToString(t, { displayMode: display, throwOnError: false, strict: 'ignore', trust: false, output: 'html' }); } catch { }
  }
  return `<code>${esc(t)}</code>`;
}
// Testo semplice con formule (domande e risposte dei quiz, flashcard): il testo viene reso sicuro (esc) e le formule
// $…$, $$…$$, \(…\) e \[…\] sono impaginate da KaTeX, come in chat ma senza markdown. Senza KaTeX (non ancora
// caricata) restano come codice leggibile. Il risultato è HTML già sicuro.
// i due caratteri dell'area privata che segnano dove rimettere le formule: se arrivano già nel testo (es. copiato da un
// PDF) confonderebbero il conto e fermerebbero la pagina, quindi vengono tolti prima
const noMarks = s => String(s ?? '').replace(/[\uE000\uE001]/g, '');
export function mathText(s) {
  const { out, tex } = protectMath(noMarks(s));
  const html = esc(out);
  return tex.length ? html.replace(/\uE000(\d+)\uE001/g, (_, n) => renderTex(tex[n])) : html;
}
// aspetta (al massimo un paio di secondi) che KaTeX sia caricata: lo script è «defer», quindi di solito c'è già
export async function katexReady(ms = 2500) {
  for (let t = 0; !window.katex && t < ms; t += 50) await new Promise(r => setTimeout(r, 50));
  return !!window.katex;
}
// blocchi che il tutor usa per disegnare: diventano grafici e schemi veri (vedi visual.js)
const VIZ = { grafico: 'grafico', svg: 'svg', schema: 'svg', disegno: 'svg', circuito: 'circuito', circuit: 'circuito', molecola: 'molecola', molecule: 'molecola', fisica: 'fisica', physics: 'fisica' };
const VIZ_WAIT = { grafico: '📈 Sto preparando il grafico…', circuito: '⚡ Sto preparando il circuito…', svg: '✏️ Sto preparando il disegno…', molecola: '⚗️ Sto preparando la molecola…', fisica: '🧲 Sto preparando la scena…' };

export function md(src, { live = false } = {}) {
  const { out: safe, tex } = protectMath(noMarks(src));
  const lines = esc(safe).split('\n');
  let out = '', i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) {
      const lang = l.slice(3).trim().toLowerCase(), buf = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      const closed = i < lines.length; i++;
      if (VIZ[lang]) {
        const what = VIZ_WAIT[VIZ[lang]];
        out += live ? `<div class="viz-wait">${what}</div>`
          : closed ? `<pre class="viz-src" data-viz="${VIZ[lang]}"><code>${buf.join('\n')}</code></pre>`
            : '<div class="viz-wait">Il disegno è arrivato incompleto: chiedi al tutor di rifarlo.</div>';
        continue;
      }
      out += `<pre${/^[\w+#.-]{1,20}$/.test(lang) ? ` data-lang="${lang}"` : ''}><code>${buf.join('\n')}</code></pre>`; continue;
    }
    if (/^#{1,4}\s/.test(l)) { const n = l.match(/^#+/)[0].length; out += `<h${n + 1}>${inline(l.replace(/^#+\s/, ''))}</h${n + 1}>`; i++; continue; }
    if (/^\s*([-*•])\s+/.test(l)) {
      out += '<ul>';
      while (i < lines.length && /^\s*([-*•])\s+/.test(lines[i])) out += `<li>${inline(lines[i++].replace(/^\s*[-*•]\s+/, ''))}</li>`;
      out += '</ul>'; continue;
    }
    if (/^\s*\d+[.)]\s+/.test(l)) {
      out += '<ol>';
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) out += `<li>${inline(lines[i++].replace(/^\s*\d+[.)]\s+/, ''))}</li>`;
      out += '</ol>'; continue;
    }
    if (/^&gt;\s?/.test(l)) {
      const buf = [];
      // dentro un riquadro gli elenchi diventano righe con il pallino
      while (i < lines.length && /^&gt;\s?/.test(lines[i])) buf.push(inline(lines[i++].replace(/^&gt;\s?/, '').replace(/^\s*[-*•]\s+/, '• ')));
      // come nel markdown standard, una riga attaccata senza ">" (es. la formula $$…$$ sotto) resta nel riquadro
      while (i < lines.length && lines[i].trim() && !/^(```|#{1,4}\s|\s*[-*•]\s+|\s*\d+[.)]\s+|\||-{3,}\s*$)/.test(lines[i])) buf.push(inline(lines[i++]));
      out += `<blockquote>${buf.join('<br>')}</blockquote>`; continue;
    }
    if (/^\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim()));
      out += '<table><tr>' + cells(l).map(c => `<th>${c}</th>`).join('') + '</tr>';
      i += 2;
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) out += '<tr>' + cells(lines[i++]).map(c => `<td>${c}</td>`).join('') + '</tr>';
      out += '</table>'; continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(l.trim())) { out += '<hr>'; i++; continue; }
    if (!l.trim()) { i++; continue; }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !/^(```|#{1,4}\s|\s*[-*•]\s+|\s*\d+[.)]\s+|&gt;|\|)/.test(lines[i])) buf.push(inline(lines[i++]));
    if (buf.length) out += `<p>${buf.join('<br>')}</p>`; else { out += `<p>${inline(l)}</p>`; i++; }
  }
  return tex.length ? out.replace(/(\d+)/g, (_, n) => renderTex(tex[n])) : out;
}

// U7 · errori che nessuno ha gestito: con il server spento o un errore del server, un pulsante senza `catch` non diceva niente.
// `erroreInToast` mostra il motivo (una sola volta ogni 3 s, così una raffica non copre la pagina); `sicuro(fn)` avvolge un
// gestore asincrono; `ascoltaErroriNonGestiti()` è la rete di sicurezza per tutti quelli che restano senza `catch`.
let ultimoErrore = { msg: '', t: 0 };
export function erroreInToast(e, prefisso = '') {
  if (e && (e.name === 'AbortError' || e.aborted)) return;
  if (document.getElementById('lock')?.hidden === false) return;   // schermata del PIN: l'errore è il blocco stesso
  let msg = typeof e === 'string' ? e : e?.message;
  msg = String(msg || '').trim() || 'Qualcosa non ha funzionato: riprova';
  const ora = Date.now();
  if (msg === ultimoErrore.msg && ora - ultimoErrore.t < 3000) return;
  ultimoErrore = { msg, t: ora };
  toast(prefisso + msg, 'err');
}
export const sicuro = fn => async (...a) => { try { return await fn(...a); } catch (e) { erroreInToast(e); } };
let ascoltoErrori = false;
export function ascoltaErroriNonGestiti() {
  if (ascoltoErrori) return; ascoltoErrori = true;
  window.addEventListener('unhandledrejection', ev => {
    if (!ev.reason) return;
    erroreInToast(ev.reason, 'Non riuscito: ');
  });
}
// flush(): esegue subito il salvataggio in attesa (se c'è) e ne restituisce la promessa, così un'altra scrittura non lo supera
export const debounce = (fn, ms = 500) => {
  let t = null, args = null;
  const d = (...a) => { clearTimeout(t); args = a; t = setTimeout(() => { t = null; fn(...a); }, ms); };
  d.flush = () => { if (t === null) return Promise.resolve(); clearTimeout(t); t = null; return Promise.resolve(fn(...args)); };
  return d;
};
export const fmtSize = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
export const hexA = (hex, a) => { const h = (hex || '#888888').replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
