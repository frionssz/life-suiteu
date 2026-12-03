// ============ LABORATORIO FISICA: IL DIAGRAMMA DELLE FORZE (corpo libero) ============
// Come all'esame: il corpo al centro, le forze che agiscono su di lui con il modulo scritto accanto, gli assi scelti
// (orizzontale e verticale, oppure lungo il piano e perpendicolare) e, se le vuoi, le componenti tratteggiate con il
// loro valore. Le forze partono dal punto dove agiscono (contatto, perno) quando conta per la rotazione, altrimenti dal
// centro. La scala è la stessa per tutto il moto (le frecce cambiano lunghezza solo se cambia la forza).
import { esc } from '../util.js';
import { fmt } from './unita.js';
import { freccia, letteraSVG, letteraTesto, VETTORI, pt, svgAutonomo, assiScena } from './vista2d.js';

const n2 = x => (Math.round(x * 100) / 100).toString();
export const NOMI_CORPI = {
  blocco: 'blocco', corpo: 'corpo', b1: 'corpo 1', b2: 'corpo 2', b3: 'corpo 3', palla: 'proiettile', massa: 'massa', ruota: 'corpo che ruota', auto: 'auto', satellite: 'satellite',
  q1: 'carica q₁', q2: 'carica q₂', q3: 'carica q₃', q4: 'carica q₄', q5: 'carica q₅', q6: 'carica q₆', dipolo: 'dipolo', lastra: 'lastra di dielettrico',
  particella: 'particella', portatore: 'portatore di carica', filo1: 'filo 1', filo2: 'filo 2', filo3: 'filo 3', filo4: 'filo 4',
  ione1: 'ione 1', ione2: 'ione 2', ione3: 'ione 3', ione4: 'ione 4', barra: 'barra', spira: 'spira',
};

// i corpi che hanno forze, nell'ordine in cui compaiono
export const corpiDi = S => [...new Set((S.forze || []).filter(f => f.fbd !== false).map(f => f.corpo))];

export function creaFBD(host) {
  const el = document.createElement('div');
  el.className = 'fbd';
  el.innerHTML = '<svg class="fbd-svg f2-svg" xmlns="http://www.w3.org/2000/svg" role="img"></svg>';
  host.appendChild(el);
  const svg = el.firstElementChild;
  let W = 0, H = 0, ultimo = null;
  const v = {
    el,
    // S: lo stato all'istante t; st: { moto, camp, opz }; o: { corpo, assi, componenti }
    mostra(S, st, o) { ultimo = [S, st, o]; disegna(); },
    svgAutonomo() { return svgAutonomo(svg, W, H); },
    dispose() { ro.disconnect(); el.remove(); },
  };
  function disegna() {
    if (!ultimo) return;
    const r = el.getBoundingClientRect();
    W = Math.round(r.width); H = Math.round(r.height);
    if (!W || !H) return;
    const [S, st, o] = ultimo;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const corpo = o.corpo && corpiDi(S).includes(o.corpo) ? o.corpo : corpiDi(S)[0];
    const forze = (S.forze || []).filter(f => f.corpo === corpo && f.fbd !== false);
    svg.setAttribute('aria-label', `Diagramma delle forze, ${NOMI_CORPI[corpo] || corpo}: ${forze.map(f => `${VETTORI[f.tipo]?.nome} ${fmt(Math.hypot(...f.F), 'N')}`).join(', ') || 'nessuna forza'}`);
    if (!forze.length) { svg.innerHTML = `<text class="f2-nota" x="${W / 2}" y="${H / 2}" text-anchor="middle">Nessuna forza su questo corpo</text>`; return; }
    const cx = W / 2, cy = H / 2 + 6, lato = Math.min(W, H);
    const geo = st.moto.geo, rotondo = geo.tipo === 'rotola' || corpo === 'palla' || corpo === 'ruota' || corpo === 'satellite' || geo.tipo === 'giro' || geo.tipo === 'circolare' || (corpo === 'massa' && /pendolo/.test(geo.tipo)) || /^q\d$/.test(corpo);
    const R0 = Math.max(14, Math.min(24, lato * 0.07));
    // gli assi: quelli della scena (lungo il piano, tangente e normale…) oppure orizzontale e verticale
    const A = o.assi === 'lungo_il_piano' ? assiScena(st, S) : null, incl = !!A && (Math.abs(A.u[1]) > 1e-9 || A.u[0] < 0);
    const ux = incl ? A.u : [1, 0], uy = incl ? A.n : [0, 1], nomiAssi = incl ? A.nomi || ['x', 'y'] : ['x', 'y'];
    const k = (st.camp.max.F > 0 ? lato * 0.34 / st.camp.max.F : 0);
    const out = [];
    const ax = lato * 0.44;
    for (const [u, nome] of [[ux, nomiAssi[0]], [uy, nomiAssi[1]]]) {
      out.push(`<line class="fbd-asse" x1="${n2(cx - u[0] * ax)}" y1="${n2(cy + u[1] * ax)}" x2="${n2(cx + u[0] * ax)}" y2="${n2(cy - u[1] * ax)}"/>`);
      out.push(freccia(cx + u[0] * (ax - 8), cy - u[1] * (ax - 8), cx + u[0] * ax, cy - u[1] * ax, { cls: 'fbd-assef', spessore: 1 }));
      out.push(`<text class="fbd-assen" x="${n2(cx + u[0] * (ax + 9))}" y="${n2(cy - u[1] * (ax + 9) + 4)}" text-anchor="middle">${nome}</text>`);
    }
    // il corpo (una carica: tonda, con il suo colore e il segno)
    const qc = S.corpi[corpo]?.q, Ic = S.corpi[corpo]?.I;
    // un filo: in sezione (⊙ la corrente esce, ⊗ entra) o di lato (un tratto orizzontale con il verso della corrente)
    if (Ic != null && S.corpi[corpo].lato) out.push(`<line class="f2-filol" x1="${n2(cx - 2.2 * R0)}" y1="${n2(cy)}" x2="${n2(cx + 2.2 * R0)}" y2="${n2(cy)}"/>${Ic ? freccia(cx - Math.sign(Ic) * R0, cy - 9, cx + Math.sign(Ic) * R0, cy - 9, { cls: 'fv-I', spessore: 1.6 }) : ''}`);
    else if (Ic != null) out.push(`<circle class="f2-filo" cx="${n2(cx)}" cy="${n2(cy)}" r="${n2(R0 * 0.8)}"/>${Ic > 0 ? `<circle class="f2-filos pieno" cx="${n2(cx)}" cy="${n2(cy)}" r="3"/>` : Ic < 0 ? `<path class="f2-filos" d="M ${pt(cx - 6, cy - 6)} L ${pt(cx + 6, cy + 6)} M ${pt(cx - 6, cy + 6)} L ${pt(cx + 6, cy - 6)}"/>` : ''}`);
    else if (qc != null) out.push(`<circle class="fq ${qc > 0 ? 'pos' : qc < 0 ? 'neg' : 'zero'}" cx="${n2(cx)}" cy="${n2(cy)}" r="${n2(R0)}"/><text class="fq-s" x="${n2(cx)}" y="${n2(cy + 5)}" text-anchor="middle">${qc > 0 ? '+' : qc < 0 ? '−' : '0'}</text>`);
    else if (rotondo) out.push(`<circle class="f2-corpo2" cx="${n2(cx)}" cy="${n2(cy)}" r="${n2(R0)}"/>`);
    else {
      const ang = incl ? -Math.atan2(ux[1], ux[0]) * 180 / Math.PI : 0;
      out.push(`<rect class="f2-corpo" x="${n2(cx - R0)}" y="${n2(cy - R0)}" width="${n2(2 * R0)}" height="${n2(2 * R0)}" rx="3" transform="rotate(${n2(-ang)} ${n2(cx)} ${n2(cy)})"/>`);
    }
    // il centro del corpo nel mondo (per capire dove agisce ogni forza)
    const c = S.corpi[corpo]?.centro || forze[0].da;
    const etich = [];
    const metti = (x, y, testo, cls) => {
      for (let i = 0; i < 8 && etich.some(([ex, ey, ew]) => Math.abs(ex - x) < (ew + testo.length * 6.4) / 2 && Math.abs(ey - y) < 14); i++) y += 14;
      etich.push([x, y, testo.length * 6.4]);
      return `<text class="${cls}" x="${n2(x)}" y="${n2(y)}" text-anchor="middle">${esc(testo)}</text>`;
    };
    for (const f of forze) {
      const off = [f.da[0] - c[0], f.da[1] - c[1]], lo = Math.hypot(...off), mod = Math.hypot(...f.F);
      const x0 = lo > 1e-9 ? cx + off[0] / lo * R0 : cx, y0 = lo > 1e-9 ? cy - off[1] / lo * R0 : cy;
      const vx = f.F[0] * k, vy = -f.F[1] * k, cls = 'fv-' + f.tipo;
      if (o.componenti) {
        for (const [u, nome] of [[ux, nomiAssi[0]], [uy, nomiAssi[1]]]) {
          const comp = f.F[0] * u[0] + f.F[1] * u[1];
          if (Math.abs(comp) < 1e-9 * mod || Math.abs(Math.abs(comp) - mod) < 1e-9 * mod) continue;
          const ex = x0 + u[0] * comp * k, ey = y0 - u[1] * comp * k;
          out.push(freccia(x0, y0, ex, ey, { cls, tratteggio: true, spessore: 1.3 }));
          const primo = nome === nomiAssi[0];
          out.push(metti(ex + (ex - x0) * 0.08, ey + (primo ? 15 : -4), `${letteraTesto(f).replace('_', '')}${nome} = ${fmt(comp, 'N')}`, 'fbd-comp'));
        }
      }
      out.push(freccia(x0, y0, x0 + vx, y0 + vy, { cls, spessore: 2.4 }));
      const L = Math.hypot(vx, vy) || 1, lx = x0 + vx + vx / L * 14, ly = y0 + vy + vy / L * 14 + 4;
      out.push(`<text class="fv-t" x="${n2(lx)}" y="${n2(ly)}" text-anchor="middle">${letteraSVG(f)}</text>`);
      out.push(metti(lx, ly + 14, fmt(mod, 'N'), 'fbd-val'));
    }
    // l'angolo tra il peso e l'asse y (con gli assi inclinati è θ)
    if (incl && geo.G && forze.some(f => f.tipo === 'P')) {
      const r = R0 + 22, a0 = Math.PI / 2, a1 = Math.PI / 2 + geo.G.th;
      out.push(`<path class="f2-ang" d="M ${pt(cx + r * Math.cos(-a0 + Math.PI), cy + r * Math.sin(a0))} A ${n2(r)} ${n2(r)} 0 0 ${geo.G.th > 0 ? 1 : 0} ${pt(cx - r * Math.sin(geo.G.th), cy + r * Math.cos(geo.G.th))}"/>`);
      out.push(`<text class="f2-nota" x="${n2(cx - (r + 10) * Math.sin(geo.G.th / 2))}" y="${n2(cy + (r + 12) * Math.cos(geo.G.th / 2))}" text-anchor="middle">θ</text>`);
      void a1;
    }
    out.push(`<text class="f2-legt" x="10" y="16">${esc(NOMI_CORPI[corpo] || corpo)}${st.moto.statico ? '' : ` · t = ${esc(fmt(S.t, 's'))}`}</text>`);
    svg.innerHTML = out.join('');
  }
  const ro = new ResizeObserver(disegna);
  ro.observe(el);
  return v;
}
