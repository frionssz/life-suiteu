// ============ mappa concettuale SVG (layout a due lati, pan & zoom) ============
import { esc } from './util.js';

const PALETTE = ['#e0705a', '#7b61ff', '#2a7de1', '#3f9c74', '#e2962f', '#d4508a', '#1f9fb0', '#8a6d3b'];
const GAP_Y = 12, DX = 230, NODE_H = 34;

const textW = (s, size = 13) => Math.min(260, Math.max(60, [...String(s)].length * size * 0.56 + 28));

function normalize(n, depth = 0) {
  const label = n.label || n.title || n.name || '…';
  const kids = (n.children || []).filter(Boolean).map(c => normalize(typeof c === 'string' ? { label: c } : c, depth + 1));
  return { label: String(label).slice(0, 60), note: n.note || n.description || '', children: depth >= 4 ? [] : kids };
}

function measure(n) {
  if (!n.children.length) return (n.h = NODE_H);
  n.h = Math.max(NODE_H, n.children.reduce((s, c) => s + measure(c), 0) + GAP_Y * (n.children.length - 1));
  return n.h;
}

function place(n, x, yTop, dir, depth, color, out) {
  n.x = x; n.y = yTop + n.h / 2; n.w = textW(n.label, depth === 1 ? 14 : 13); n.dir = dir; n.depth = depth; n.color = color;
  out.push(n);
  let y = yTop + (n.h - (n.children.reduce((s, c) => s + c.h, 0) + GAP_Y * Math.max(0, n.children.length - 1))) / 2;
  for (const c of n.children) { place(c, x + dir * DX, y, dir, depth + 1, color, out); y += c.h + GAP_Y; }
}

export function layout(data) {
  const root = normalize({ label: data.title || data.label || 'Mappa', note: data.note, children: data.children || [] });
  const right = [], left = [];
  root.children.forEach((c, i) => (i % 2 === 0 ? right : left).push(c));
  // bilancia per altezza
  const all = [...right, ...left]; all.forEach(measure);
  right.length = 0; left.length = 0; let hr = 0, hl = 0;
  [...all].sort((a, b) => b.h - a.h).forEach(c => { if (hr <= hl) { right.push(c); hr += c.h + GAP_Y; } else { left.push(c); hl += c.h + GAP_Y; } });
  const nodes = [];
  root.x = 0; root.y = 0; root.w = textW(root.label, 17) + 20; root.depth = 0; root.color = '#1f1714';
  nodes.push(root);
  const side = (arr, dir) => {
    const total = arr.reduce((s, c) => s + c.h, 0) + GAP_Y * Math.max(0, arr.length - 1);
    let y = -total / 2;
    arr.forEach(c => { const col = PALETTE[root.children.indexOf(c) % PALETTE.length]; place(c, dir * DX * 1.05, y, dir, 1, col, nodes); y += c.h + GAP_Y; });
  };
  side(right, 1); side(left, -1);
  root.children = [...right, ...left];
  return { root, nodes };
}

function edges(n, out = []) {
  for (const c of n.children) {
    const x1 = n.x + (c.dir || 1) * n.w / 2, y1 = n.y, x2 = c.x - (c.dir || 1) * c.w / 2, y2 = c.y, mx = (x1 + x2) / 2;
    out.push(`<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="${c.color}" stroke-opacity="${c.depth === 1 ? .7 : .45}" stroke-width="${c.depth === 1 ? 3 : 2}"/>`);
    edges(c, out);
  }
  return out;
}

export function toSVG(data, { dark = false } = {}) {
  const { root, nodes } = layout(data);
  const xs = nodes.flatMap(n => [n.x - n.w / 2, n.x + n.w / 2]), ys = nodes.flatMap(n => [n.y - 30, n.y + 30]);
  const pad = 40, minX = Math.min(...xs) - pad, minY = Math.min(...ys) - pad, W = Math.max(...xs) - minX + pad, H = Math.max(...ys) - minY + pad;
  const ink = dark ? '#f6efec' : '#1f1714';
  const body = nodes.map((n, i) => {
    const h = n.depth === 0 ? 50 : NODE_H, r = h / 2;
    const fill = n.depth === 0 ? (dark ? '#ffffff' : '#1f1714') : n.depth === 1 ? n.color : (dark ? '#28282e' : '#ffffff');
    const tc = n.depth === 0 ? (dark ? '#1f1714' : '#ffffff') : n.depth === 1 ? '#ffffff' : ink;
    const stroke = n.depth >= 2 ? `stroke="${n.color}" stroke-opacity=".55" stroke-width="1.5"` : '';
    return `<g class="mm-node" data-i="${i}" style="cursor:pointer"><title>${esc(n.note || n.label)}</title>
      <rect x="${n.x - n.w / 2}" y="${n.y - h / 2}" width="${n.w}" height="${h}" rx="${r}" fill="${fill}" ${stroke}/>
      <text x="${n.x}" y="${n.y}" text-anchor="middle" dominant-baseline="central" font-family="-apple-system, BlinkMacSystemFont, system-ui, sans-serif" font-size="${n.depth === 0 ? 17 : n.depth === 1 ? 14 : 13}" font-weight="${n.depth <= 1 ? 700 : 500}" fill="${tc}">${esc(n.label)}</text></g>`;
  }).join('');
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${W} ${H}" preserveAspectRatio="xMidYMid meet">${edges(root).join('')}${body}</svg>`, nodes, box: [minX, minY, W, H] };
}

export function mount(container, data, { dark = false, onNode } = {}) {
  const { svg, nodes, box } = toSVG(data, { dark });
  container.innerHTML = svg;
  const el = container.querySelector('svg');
  let [x, y, w, h] = box;
  const set = () => el.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
  const zoom = (f, cx = .5, cy = .5) => { const nw = Math.min(box[2] * 4, Math.max(120, w * f)), nh = nw * h / w; x += (w - nw) * cx; y += (h - nh) * cy; w = nw; h = nh; set(); };
  container.addEventListener('wheel', e => { e.preventDefault(); const r = el.getBoundingClientRect(); zoom(e.deltaY > 0 ? 1.12 : 0.89, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }, { passive: false });
  let drag = null;
  container.addEventListener('pointerdown', e => { if (e.button !== 0) return; drag = { px: e.clientX, py: e.clientY, x, y, moved: false }; container.setPointerCapture(e.pointerId); });
  container.addEventListener('pointermove', e => {
    if (!drag) return; const r = el.getBoundingClientRect(), s = Math.max(w / r.width, h / r.height);
    if (Math.abs(e.clientX - drag.px) + Math.abs(e.clientY - drag.py) > 3) drag.moved = true;
    x = drag.x - (e.clientX - drag.px) * s; y = drag.y - (e.clientY - drag.py) * s; set();
  });
  container.addEventListener('pointerup', e => {
    if (drag && !drag.moved && onNode) { const g = document.elementFromPoint(e.clientX, e.clientY)?.closest('.mm-node'); if (g) onNode(nodes[+g.dataset.i]); }
    drag = null;
  });
  return { zoomIn: () => zoom(0.8), zoomOut: () => zoom(1.25), reset: () => { [x, y, w, h] = box; set(); }, svg };
}

export function download(data, filename) {
  const { svg } = toSVG(data);
  const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n` + svg.replace('<svg ', '<svg style="background:#fbf6f3" ')], { type: 'image/svg+xml' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
