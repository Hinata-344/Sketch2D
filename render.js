'use strict';
/* ===== 描画 ===== */
const cv = document.getElementById('cv');
const g = cv.getContext('2d');
let CW = 0, CH = 0, dpr = 1, needDraw = false;
let hitItems = [];            // 寸法ラベル・拘束アイコンの当たり判定
// 図面の色。ライト/ダークの外観に合わせて applyTheme() で切り替える
const COL = {};
const THEMES = {
  light: { under: '#1766d6', def: '#161616', sel: '#ff7a00', hover: '#2aa1ff', axisX: '#d9534f', axisY: '#4fae52', dim: '#2b2b2b', dimDriven: '#5f6670',
    bg1: '#e6ebf1', bg2: '#bfc9d5', gridMinor: 'rgba(70,90,120,.12)', gridMajor: 'rgba(70,90,120,.28)', labelBg: 'rgba(255,255,255,.92)',
    glyphBg: 'rgba(255,255,255,.95)', glyphBd: '#7d8591', glyphTx: '#333333', prof: 'rgba(60,140,255,.17)', originFill: '#ffffff' },
  dark: { under: '#6db1ff', def: '#e8eaee', sel: '#ffa24a', hover: '#5cc0ff', axisX: '#ff7a70', axisY: '#6fd17a', dim: '#d8dce3', dimDriven: '#9aa1ac',
    bg1: '#2c3138', bg2: '#1f2328', gridMinor: 'rgba(255,255,255,.05)', gridMajor: 'rgba(255,255,255,.13)', labelBg: 'rgba(38,42,49,.92)',
    glyphBg: 'rgba(44,48,56,.96)', glyphBd: '#7a828e', glyphTx: '#e8eaee', prof: 'rgba(90,160,255,.20)', originFill: '#2c3138' },
};
const DARKMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const isDark = () => !!(DARKMQ && DARKMQ.matches);
function applyTheme() { Object.assign(COL, THEMES[isDark() ? 'dark' : 'light']); if (typeof requestDraw === 'function') requestDraw(); }
applyTheme();
if (DARKMQ && DARKMQ.addEventListener) DARKMQ.addEventListener('change', applyTheme);

function resizeCanvas() {
  const r = cv.parentElement.getBoundingClientRect();
  dpr = window.devicePixelRatio || 1;
  CW = r.width; CH = r.height;
  cv.width = Math.round(CW * dpr); cv.height = Math.round(CH * dpr);
  cv.style.width = CW + 'px'; cv.style.height = CH + 'px';
  requestDraw();
}
function requestDraw() { if (!needDraw) { needDraw = true; requestAnimationFrame(() => { needDraw = false; draw(); }); } }

function gridSteps() {
  let minor = 1;
  outer: for (let e = -4; e <= 7; e++) for (const m of [1, 2, 5]) { const c = m * Math.pow(10, e); if (c * view.s >= 10) { minor = c; break outer; } }
  const major = Math.pow(10, Math.floor(Math.log10(minor) + 1e-9) + 1);
  return { minor, major };
}

function draw() {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const gr = g.createLinearGradient(0, 0, 0, CH);
  gr.addColorStop(0, COL.bg1); gr.addColorStop(1, COL.bg2);
  g.fillStyle = gr; g.fillRect(0, 0, CW, CH);
  hitItems = [];
  if (S.show.grid) drawGrid();
  drawNoteImages();
  drawProfiles();
  drawCurves();
  drawPoints();
  if (S.show.dims) drawDims();
  if (S.show.cons) drawGlyphs();
  drawNotes();
  if (S.T && S.T.draw) S.T.draw();
  if (S.box) drawBox();
}

function drawGrid() {
  const { minor, major } = gridSteps();
  const a = s2w(0, CH), b = s2w(CW, 0);
  const line = (x0, y0, x1, y1) => { g.moveTo(x0, y0); g.lineTo(x1, y1); };
  g.lineWidth = 1;
  for (const pass of [0, 1]) {
    const st = pass ? major : minor;
    g.beginPath();
    g.strokeStyle = pass ? COL.gridMajor : COL.gridMinor;
    for (let x = Math.ceil(a.x / st) * st; x <= b.x; x += st) {
      if (!pass && Math.abs(Math.round(x / major) * major - x) < st * 1e-6) continue;
      const sx = Math.round(w2s(x, 0)[0]) + 0.5; line(sx, 0, sx, CH);
    }
    for (let y = Math.ceil(a.y / st) * st; y <= b.y; y += st) {
      if (!pass && Math.abs(Math.round(y / major) * major - y) < st * 1e-6) continue;
      const sy = Math.round(w2s(0, y)[1]) + 0.5; line(0, sy, CW, sy);
    }
    g.stroke();
  }
}

function hk() { return S.hover ? S.hover.k + S.hover.id : null; }

function curveColor(k) {
  const key = 'C' + k.id;
  if (S.sel.has(key)) return COL.sel;
  if (hk() === key) return COL.hover;
  if (k.axis) return k.axis === 'x' ? COL.axisX : COL.axisY;
  return S.status.cuDef[k.id] ? COL.def : COL.under;
}

function pathCurve(k) {
  if (k.type === 'line') {
    const a = pp(k.a), b = pp(k.b);
    if (k.axis) {
      if (k.axis === 'x') { const y = w2s(0, 0)[1]; g.moveTo(0, y); g.lineTo(CW, y); }
      else { const x = w2s(0, 0)[0]; g.moveTo(x, 0); g.lineTo(x, CH); }
      return;
    }
    const [x0, y0] = w2s(a.x, a.y), [x1, y1] = w2s(b.x, b.y);
    g.moveTo(x0, y0); g.lineTo(x1, y1);
  } else if (k.type === 'circle') {
    const c = pp(k.c), [cx, cy] = w2s(c.x, c.y), r = k.r * view.s;
    g.moveTo(cx + r, cy); g.arc(cx, cy, r, 0, TAU);
  } else if (k.type === 'ellipse') {
    const c = pp(k.c), a = pp(k.a), A = Math.hypot(a.x - c.x, a.y - c.y), rot = -Math.atan2(a.y - c.y, a.x - c.x), [cx, cy] = w2s(c.x, c.y);
    g.moveTo(cx + Math.cos(rot) * A * view.s, cy + Math.sin(rot) * A * view.s);
    g.ellipse(cx, cy, Math.max(0.5, A * view.s), Math.max(0.5, k.r * view.s), rot, 0, TAU);
  } else if (k.type === 'spline' || k.type === 'cspline') {
    curveSamples(k, pp).forEach((p, i) => { const [x, y] = w2s(p.x, p.y); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
  } else if (k.type === 'arc') {
    const ai = arcInfo(k), [cx, cy] = w2s(ai.cx, ai.cy);
    const s = w2s(pp(k.s).x, pp(k.s).y);
    g.moveTo(s[0], s[1]);
    g.arc(cx, cy, ai.r * view.s, -ai.a0, -(ai.a0 + ai.sw), true);
  }
}

function drawProfiles() {
  if (!S.show.prof || !S.loops.length) return;
  g.beginPath();
  for (const lp of S.loops) {
    if (lp.circle) {
      const k = doc.cu[lp.circle]; if (!k) continue;
      const c = pp(k.c), [cx, cy] = w2s(c.x, c.y), r = k.r * view.s;
      g.moveTo(cx + r, cy); g.arc(cx, cy, r, 0, TAU, true);
    } else if (lp.ellipse) {
      const k = doc.cu[lp.ellipse]; if (!k) continue;
      const c = pp(k.c), a = pp(k.a), A = Math.hypot(a.x - c.x, a.y - c.y), rot = -Math.atan2(a.y - c.y, a.x - c.x), [cx, cy] = w2s(c.x, c.y);
      g.moveTo(cx + Math.cos(rot) * A * view.s, cy + Math.sin(rot) * A * view.s);
      g.ellipse(cx, cy, A * view.s, Math.max(0.5, k.r * view.s), rot, 0, TAU, true);
    } else if (lp.spline) {
      const k = doc.cu[lp.spline]; if (!k) continue;
      let sm = curveSamples(k, pp), ar = 0;
      for (let i = 0; i + 1 < sm.length; i++) ar += sm[i].x * sm[i + 1].y - sm[i + 1].x * sm[i].y;
      if (ar < 0) sm = sm.slice().reverse();
      sm.forEach((p, i) => { const [x, y] = w2s(p.x, p.y); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.closePath();
    } else if (lp.segs) {
      lp.segs.forEach((sg, i) => {
        if (sg.t === 'L') {
          const [x0, y0] = w2s(sg.x0, sg.y0), [x1, y1] = w2s(sg.x1, sg.y1);
          if (!i) g.moveTo(x0, y0);
          g.lineTo(x1, y1);
        } else {
          const [cx, cy] = w2s(sg.cx, sg.cy), r = sg.r * view.s, e = sg.a0 + sg.sw;
          const sa = sg.dir > 0 ? sg.a0 : e;
          if (!i) g.moveTo(cx + r * Math.cos(sa), cy - r * Math.sin(sa));
          if (sg.dir > 0) g.arc(cx, cy, r, -sg.a0, -e, true);
          else g.arc(cx, cy, r, -e, -sg.a0, false);
        }
      });
      g.closePath();
    }
  }
  g.fillStyle = COL.prof;
  g.fill('nonzero');
}

function drawCurves() {
  g.lineCap = 'round'; g.lineJoin = 'round';
  const list = Object.values(doc.cu).filter(k => k.type !== 'point');
  // 通常→構築線→選択/ホバーの順 (上に来るように)
  const rank = k => (S.sel.has('C' + k.id) ? 3 : hk() === 'C' + k.id ? 2 : 0);
  list.sort((a, b) => rank(a) - rank(b));
  for (const k of list) {
    const col = curveColor(k), r = rank(k);
    g.beginPath(); pathCurve(k);
    g.strokeStyle = col;
    g.lineWidth = k.axis ? 1.4 : (r ? 2.6 : 1.7);
    if (k.con) { g.setLineDash([7, 4]); g.lineWidth = r ? 2.2 : 1.3; } else g.setLineDash([]);
    g.stroke();
    if (k.type === 'cspline' && (r || S.tool === 'cspline')) {   // 制御ポリゴン
      g.save(); g.strokeStyle = 'rgba(90,100,120,.7)'; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath();
      k.pts.forEach((id, i) => { const [x, y] = w2s(pp(id).x, pp(id).y); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke(); g.restore();
    }
  }
  g.setLineDash([]);
}

function drawPoints() {
  if (!S.show.pts) return;
  const used = new Set();
  for (const id in doc.cu) { const k = doc.cu[id]; if (!k.axis) cuPts(k).forEach(p => used.add(p)); }
  used.add(1);
  for (const id of used) {
    if (HIDDEN_PTS.has(id)) continue;
    const p = pp(id); if (!p) continue;
    const [x, y] = w2s(p.x, p.y);
    if (x < -10 || y < -10 || x > CW + 10 || y > CH + 10) continue;
    const key = 'P' + id, sel = S.sel.has(key), hov = hk() === key;
    const col = sel ? COL.sel : hov ? COL.hover : (S.status.ptDef[id] ? COL.def : COL.under);
    const sz = sel || hov ? 4.5 : 3;
    g.fillStyle = id === 1 ? COL.originFill : col; g.strokeStyle = col; g.lineWidth = 1.4;
    g.beginPath();
    if (id === 1) { g.arc(x, y, 4, 0, TAU); g.fill(); g.stroke(); }
    else { g.rect(x - sz, y - sz, sz * 2, sz * 2); g.fill(); }
  }
  // 単独の点
  for (const id in doc.cu) {
    const k = doc.cu[id]; if (k.type !== 'point') continue;
    const p = pp(k.p), [x, y] = w2s(p.x, p.y), key = 'C' + id;
    const col = S.sel.has(key) ? COL.sel : hk() === key || hk() === 'P' + k.p ? COL.hover : (S.status.ptDef[k.p] ? COL.def : COL.under);
    g.strokeStyle = col; g.lineWidth = 1.6; g.beginPath();
    g.moveTo(x - 5, y); g.lineTo(x + 5, y); g.moveTo(x, y - 5); g.lineTo(x, y + 5); g.stroke();
  }
}

/* ---- 寸法 ---- */
function footOnLine(p, k) {
  const a = pp(k.a), b = pp(k.b), dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-12;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2;
  return { x: a.x + dx * t, y: a.y + dy * t, t, dx, dy };
}
function angleVertex(c) {
  const k1 = doc.cu[c.cus[0]], k2 = doc.cu[c.cus[1]];
  const r = rawInter(geoOf(k1), geoOf(k2));
  if (r.length) return r[0];
  const a = pp(k1.a), b = pp(k1.b); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
function dimAnchor(c) {
  if (c.dt === 'dist') { const p = pp(c.pts[0]), q = pp(c.pts[1]); return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; }
  if (c.dt === 'distPL') { const p = pp(c.pts[0]), f = footOnLine(p, doc.cu[c.cus[0]]); return { x: (p.x + f.x) / 2, y: (p.y + f.y) / 2 }; }
  if (c.dt === 'rad') { const k = doc.cu[c.cus[0]]; return { x: pp(k.c).x, y: pp(k.c).y }; }
  if (c.dt === 'angH') { const a = pp(doc.cu[c.cus[0]].a); return { x: a.x, y: a.y }; }
  return angleVertex(c);
}
function dimGeom(c) {
  const G = { segs: [], arrows: [], arcs: [], label: null };
  const off = c.off || { x: 0, y: 0 }, ext = 7 / view.s;
  if (c.dt === 'dist') {
    const p = pp(c.pts[0]), q = pp(c.pts[1]);
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
    let t, n;
    if (c.mode === 'h') { t = { x: q.x >= p.x ? 1 : -1, y: 0 }; n = { x: 0, y: 1 }; }
    else if (c.mode === 'v') { t = { x: 0, y: q.y >= p.y ? 1 : -1 }; n = { x: 1, y: 0 }; }
    else { const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1; t = { x: dx / L, y: dy / L }; n = { x: -t.y, y: t.x }; }
    const base = mx * n.x + my * n.y + off.x * n.x + off.y * n.y;
    const P2 = { x: p.x + n.x * (base - (p.x * n.x + p.y * n.y)), y: p.y + n.y * (base - (p.x * n.x + p.y * n.y)) };
    const Q2 = { x: q.x + n.x * (base - (q.x * n.x + q.y * n.y)), y: q.y + n.y * (base - (q.x * n.x + q.y * n.y)) };
    const sgn = (base - (p.x * n.x + p.y * n.y)) >= 0 ? 1 : -1;
    const sgq = (base - (q.x * n.x + q.y * n.y)) >= 0 ? 1 : -1;
    G.segs.push([p.x, p.y, P2.x + n.x * ext * sgn, P2.y + n.y * ext * sgn], [q.x, q.y, Q2.x + n.x * ext * sgq, Q2.y + n.y * ext * sgq]);
    const Ls = Math.hypot(Q2.x - P2.x, Q2.y - P2.y) * view.s;
    const flip = Ls < 40, tail = 16 / view.s;
    if (flip) {
      G.segs.push([P2.x - t.x * tail, P2.y - t.y * tail, Q2.x + t.x * tail, Q2.y + t.y * tail]);
      G.arrows.push([P2.x, P2.y, t.x, t.y], [Q2.x, Q2.y, -t.x, -t.y]);
    } else {
      G.segs.push([P2.x, P2.y, Q2.x, Q2.y]);
      G.arrows.push([P2.x, P2.y, -t.x, -t.y], [Q2.x, Q2.y, t.x, t.y]);
    }
    const along = off.x * t.x + off.y * t.y;
    G.label = { x: (P2.x + Q2.x) / 2 + (flip ? 0 : t.x * along), y: (P2.y + Q2.y) / 2 + (flip ? 0 : t.y * along) };
    if (flip) { G.label.x += n.x * 12 / view.s * sgn; G.label.y += n.y * 12 / view.s * sgn; }
  } else if (c.dt === 'distPL') {
    const p = pp(c.pts[0]), k = doc.cu[c.cus[0]], f = footOnLine(p, k);
    const L = Math.hypot(f.dx, f.dy) || 1, t = { x: f.dx / L, y: f.dy / L };
    const vx = p.x - f.x, vy = p.y - f.y, d = Math.hypot(vx, vy);
    const u = d > 1e-9 ? { x: vx / d, y: vy / d } : { x: -t.y, y: t.x };
    const along = off.x * t.x + off.y * t.y;
    const P2 = { x: p.x + t.x * along, y: p.y + t.y * along }, F2 = { x: f.x + t.x * along, y: f.y + t.y * along };
    G.segs.push([p.x, p.y, P2.x + t.x * ext * Math.sign(along || 1), P2.y + t.y * ext * Math.sign(along || 1)],
                [f.x, f.y, F2.x + t.x * ext * Math.sign(along || 1), F2.y + t.y * ext * Math.sign(along || 1)],
                [P2.x, P2.y, F2.x, F2.y]);
    const small = d * view.s < 40;
    G.arrows.push([P2.x, P2.y, small ? -u.x : u.x, small ? -u.y : u.y], [F2.x, F2.y, small ? u.x : -u.x, small ? u.y : -u.y]);
    G.label = { x: (P2.x + F2.x) / 2 + (small ? t.x * 20 / view.s : 0), y: (P2.y + F2.y) / 2 + (small ? t.y * 20 / view.s : 0) };
  } else if (c.dt === 'rad') {
    const k = doc.cu[c.cus[0]], C = pp(k.c);
    let r = curveR(k);
    let d = Math.hypot(off.x, off.y);
    let u = d > 1e-9 ? { x: off.x / d, y: off.y / d } : { x: Math.SQRT1_2, y: Math.SQRT1_2 };
    if (k.type === 'ellipse') {
      const a = pp(k.a), A = Math.hypot(a.x - C.x, a.y - C.y) || 1e-9, e = c.axis === 'a' ? { x: (a.x - C.x) / A, y: (a.y - C.y) / A } : { x: -(a.y - C.y) / A, y: (a.x - C.x) / A };
      r = c.axis === 'a' ? A : k.r;
      const sg = (off.x * e.x + off.y * e.y) >= 0 ? 1 : -1; u = { x: e.x * sg, y: e.y * sg };
    }
    if (d <= 1e-9) d = r * 0.5;
    const R = { x: C.x + u.x * r, y: C.y + u.y * r };
    if (c.dia) {
      const R2 = { x: C.x - u.x * r, y: C.y - u.y * r };
      const far = d > r;
      G.segs.push([R2.x, R2.y, far ? C.x + u.x * d : R.x, far ? C.y + u.y * d : R.y]);
      G.arrows.push([R.x, R.y, u.x, u.y], [R2.x, R2.y, -u.x, -u.y]);
      G.label = far ? { x: C.x + u.x * (d + 12 / view.s), y: C.y + u.y * (d + 12 / view.s) } : { x: C.x + u.x * d * 0.6 - u.y * 0, y: C.y + u.y * d * 0.6 };
      if (!far) G.label = { x: C.x + u.x * d, y: C.y + u.y * d };
    } else {
      const far = d > r;
      G.segs.push([C.x, C.y, far ? C.x + u.x * d : R.x, far ? C.y + u.y * d : R.y]);
      G.arrows.push([R.x, R.y, u.x, u.y]);
      G.label = far ? { x: C.x + u.x * (d + 12 / view.s), y: C.y + u.y * (d + 12 / view.s) } : { x: C.x + u.x * d, y: C.y + u.y * d };
    }
  } else if (c.dt === 'angH') {
    const k = doc.cu[c.cus[0]], V = pp(k.a), b = pp(k.b);
    const th = wrap2(Math.atan2(b.y - V.y, b.x - V.x));
    let rho = Math.hypot(off.x, off.y); if (rho < 1e-9) rho = 40 / view.s;
    G.arcs.push([V.x, V.y, rho, 0, th]);
    G.segs.push([V.x, V.y, V.x + rho * 1.06, V.y, 'thin']);
    G.segs.push([V.x, V.y, V.x + Math.cos(th) * rho * 1.06, V.y + Math.sin(th) * rho * 1.06, 'thin']);
    G.arrows.push([V.x + Math.cos(th) * rho, V.y + Math.sin(th) * rho, -Math.sin(th), Math.cos(th)]);
    G.label = { x: V.x + Math.cos(th / 2) * (rho + 14 / view.s), y: V.y + Math.sin(th / 2) * (rho + 14 / view.s) };
  } else if (c.dt === 'ang') {
    const k1 = doc.cu[c.cus[0]], k2 = doc.cu[c.cus[1]], V = angleVertex(c);
    const a1 = pp(k1.a), b1 = pp(k1.b), a2 = pp(k2.a), b2 = pp(k2.b);
    const D1 = { x: (b1.x - a1.x) * c.s1, y: (b1.y - a1.y) * c.s1 }, D2 = { x: (b2.x - a2.x) * c.s2, y: (b2.y - a2.y) * c.s2 };
    const th = wrap2(Math.atan2(D1.x * D2.y - D1.y * D2.x, D1.x * D2.x + D1.y * D2.y));
    const ang1 = Math.atan2(D1.y, D1.x);
    let rho = Math.hypot(off.x, off.y); if (rho < 1e-9) rho = 40 / view.s;
    G.arcs.push([V.x, V.y, rho, ang1, ang1 + th]);
    const e1 = { x: V.x + Math.cos(ang1) * rho * 1.06, y: V.y + Math.sin(ang1) * rho * 1.06 };
    const e2 = { x: V.x + Math.cos(ang1 + th) * rho * 1.06, y: V.y + Math.sin(ang1 + th) * rho * 1.06 };
    G.segs.push([V.x, V.y, e1.x, e1.y, 'thin'], [V.x, V.y, e2.x, e2.y, 'thin']);
    G.arrows.push([V.x + Math.cos(ang1) * rho, V.y + Math.sin(ang1) * rho, Math.sin(ang1), -Math.cos(ang1)],
                  [V.x + Math.cos(ang1 + th) * rho, V.y + Math.sin(ang1 + th) * rho, -Math.sin(ang1 + th), Math.cos(ang1 + th)]);
    const am = ang1 + th / 2;
    G.label = { x: V.x + Math.cos(am) * (rho + 14 / view.s), y: V.y + Math.sin(am) * (rho + 14 / view.s) };
  }
  return G;
}

function drawArrow(x, y, dx, dy, col) {
  const [sx, sy] = w2s(x, y), ux = dx, uy = -dy, L = Math.hypot(ux, uy) || 1;
  const nx = ux / L, ny = uy / L, s = 9, w = 3.2;
  g.fillStyle = col; g.beginPath();
  g.moveTo(sx, sy); g.lineTo(sx - nx * s + ny * w, sy - ny * s - nx * w); g.lineTo(sx - nx * s - ny * w, sy - ny * s + nx * w);
  g.closePath(); g.fill();
}
function drawDimShape(c, G, col) {
  g.strokeStyle = col; g.lineWidth = 1; g.setLineDash([]);
  g.beginPath();
  for (const s of G.segs) {
    const a = w2s(s[0], s[1]), b = w2s(s[2], s[3]);
    g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
  }
  for (const a of G.arcs) { const [cx, cy] = w2s(a[0], a[1]); g.moveTo(cx + Math.cos(a[3]) * a[2] * view.s, cy - Math.sin(a[3]) * a[2] * view.s); g.arc(cx, cy, a[2] * view.s, -a[3], -a[4], true); }
  g.stroke();
  for (const a of G.arrows) drawArrow(a[0], a[1], a[2], a[3], col);
}
function drawDims() {
  g.font = '12px -apple-system, "Segoe UI", "Hiragino Sans", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const c of dimsList()) {
    if (c.q) continue;
    const key = 'K' + c.id, sel = S.sel.has(key), hov = hk() === key;
    const col = sel ? COL.sel : hov ? COL.hover : c.driven ? COL.dimDriven : COL.dim;
    const G = dimGeom(c);
    drawDimShape(c, G, col);
    if (G.label) drawDimLabel(G.label, dimText(c), col, key, sel || hov);
  }
}
function drawDimLabel(lab, text, col, key, strong) {
  const [x, y] = w2s(lab.x, lab.y), w = g.measureText(text).width + 12, h = 20;
  g.fillStyle = COL.labelBg; g.strokeStyle = col; g.lineWidth = strong ? 1.6 : 0.8;
  g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 3); g.fill(); g.stroke();
  g.fillStyle = col; g.fillText(text, x, y + 0.5);
  if (key) hitItems.push({ key, x: x - w / 2, y: y - h / 2, w, h });
}
// 仮寸法 (ツール用)
function drawTmpDim(c, text) {
  const G = dimGeom(c);
  drawDimShape(c, G, COL.dim);
  g.font = '12px -apple-system, "Segoe UI", "Hiragino Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (G.label) drawDimLabel(G.label, text, COL.dim, null, false);
}

/* ---- 拘束アイコン ---- */
function glyphSpecs() {
  const specs = [];
  const mid = k => {
    if (k.type === 'line') { const a = pp(k.a), b = pp(k.b); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, tx: b.x - a.x, ty: b.y - a.y }; }
    if (k.type === 'circle') { const c = pp(k.c); return { x: c.x + k.r * Math.SQRT1_2, y: c.y + k.r * Math.SQRT1_2, tx: -1, ty: 1 }; }
    const ai = arcInfo(k), am = ai.a0 + ai.sw / 2;
    return { x: ai.cx + Math.cos(am) * ai.r, y: ai.cy + Math.sin(am) * ai.r, tx: -Math.sin(am), ty: Math.cos(am) };
  };
  for (const id in doc.cons) {
    const c = doc.cons[id];
    if (c.hid || c.type === 'dim') continue;
    const T = c.type;
    if (T === 'horizontal' || T === 'vertical') {
      const a = pp(c.pts[0]), b = pp(c.pts[1]);
      specs.push({ c, grp: 'h' + c.pts.slice().sort().join('-'), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, tx: b.x - a.x, ty: b.y - a.y, line: 1 });
    } else if (['parallel', 'perpendicular', 'equal', 'collinear', 'tangent', 'tangentAt'].includes(T)) {
      for (const cid of c.cus) { const k = doc.cu[cid]; if (k.axis) continue; const m = mid(k); specs.push({ c, grp: 'c' + cid, x: m.x, y: m.y, tx: m.tx, ty: m.ty, line: 1 }); }
    } else {
      const pts = T === 'symmetric' ? c.pts : [c.pts[0]];
      for (const pid of pts) { const p = pp(pid); specs.push({ c, grp: 'p' + pid, x: p.x, y: p.y, pt: 1 }); }
    }
  }
  return specs;
}
function drawGlyphs() {
  const specs = glyphSpecs(), groups = {};
  for (const s of specs) (groups[s.grp] = groups[s.grp] || []).push(s);
  for (const grp in groups) {
    const list = groups[grp], n = list.length;
    list.forEach((s, i) => {
      const [px, py] = w2s(s.x, s.y);
      let x, y;
      if (s.pt) { x = px + 16 + i * 23; y = py - 16; }
      else {
        let tx = s.tx, ty = -s.ty; const L = Math.hypot(tx, ty) || 1; tx /= L; ty /= L;
        let nx = -ty, ny = tx; if (ny > 0) { nx = -nx; ny = -ny; }   // 画面上側へ
        const sh = (i - (n - 1) / 2) * 23;
        x = px + nx * 17 + tx * sh; y = py + ny * 17 + ty * sh;
      }
      if (x < -20 || y < -20 || x > CW + 20 || y > CH + 20) return;
      drawGlyph(s.c.type, x, y, 'K' + s.c.id);
    });
  }
}
function drawGlyph(type, x, y, key) {
  const sel = S.sel.has(key), hov = hk() === key;
  const col = sel ? COL.sel : hov ? COL.hover : COL.glyphTx;
  g.fillStyle = COL.glyphBg; g.strokeStyle = sel || hov ? col : COL.glyphBd; g.lineWidth = sel || hov ? 1.5 : 1;
  g.beginPath(); g.roundRect(x - 10, y - 10, 20, 20, 4); g.fill(); g.stroke();
  hitItems.push({ key, x: x - 10, y: y - 10, w: 20, h: 20 });
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1.3; g.setLineDash([]);
  g.beginPath();
  switch (type) {
    case 'horizontal': g.moveTo(x - 5, y); g.lineTo(x + 5, y); break;
    case 'vertical': g.moveTo(x, y - 5); g.lineTo(x, y + 5); break;
    case 'parallel': g.moveTo(x - 4, y + 5); g.lineTo(x - 0.5, y - 5); g.moveTo(x + 0.5, y + 5); g.lineTo(x + 4, y - 5); break;
    case 'perpendicular': g.moveTo(x - 5, y + 4); g.lineTo(x + 5, y + 4); g.moveTo(x, y + 4); g.lineTo(x, y - 5); break;
    case 'equal': g.moveTo(x - 5, y - 2); g.lineTo(x + 5, y - 2); g.moveTo(x - 5, y + 2); g.lineTo(x + 5, y + 2); break;
    case 'tangent': case 'tangentAt': g.arc(x, y + 1.5, 3.5, 0, TAU); g.moveTo(x - 6, y - 2); g.lineTo(x + 6, y - 2); break;
    case 'concentric': g.arc(x, y, 2.2, 0, TAU); g.moveTo(x + 5, y); g.arc(x, y, 5, 0, TAU); break;
    case 'midpoint': g.moveTo(x - 5, y + 4); g.lineTo(x + 5, y + 4); g.lineTo(x, y - 5); g.closePath(); break;
    case 'collinear': g.moveTo(x - 6, y); g.lineTo(x - 1.5, y); g.moveTo(x + 1.5, y); g.lineTo(x + 6, y); break;
    case 'fix': g.rect(x - 4, y - 1, 8, 6); g.moveTo(x - 2.5, y - 1); g.arc(x, y - 1, 2.5, Math.PI, 0); break;
    case 'symmetric': g.moveTo(x, y - 6); g.lineTo(x, y + 6); g.moveTo(x - 2, y - 3); g.lineTo(x - 6, y); g.lineTo(x - 2, y + 3); g.moveTo(x + 2, y - 3); g.lineTo(x + 6, y); g.lineTo(x + 2, y + 3); break;
    case 'pointOn': g.moveTo(x - 5, y + 4); g.lineTo(x + 5, y - 4); g.stroke(); g.beginPath(); g.fillStyle = '#e8590c'; g.arc(x, y, 2.3, 0, TAU); g.fill(); return;
    case 'coincident': g.fillStyle = '#e8590c'; g.arc(x, y, 3, 0, TAU); g.fill(); return;
  }
  g.stroke();
}

function drawSnapMarker(s) {
  if (!s) return;
  if (s.guides) for (const gd of s.guides) {
    const a = w2s(gd[0], gd[1]), b = w2s(gd[2], gd[3]);
    g.strokeStyle = 'rgba(232,89,12,.8)'; g.lineWidth = 1; g.setLineDash([4, 4]);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.setLineDash([]);
  }
  const [x, y] = w2s(s.x, s.y);
  g.lineWidth = 1.8;
  const orange = '#e8590c', green = '#12a150';
  if (s.pt) { g.strokeStyle = orange; g.strokeRect(x - 6, y - 6, 12, 12); }
  else if (s.kind === '交点') { g.strokeStyle = orange; g.beginPath(); g.moveTo(x - 6, y - 6); g.lineTo(x + 6, y + 6); g.moveTo(x + 6, y - 6); g.lineTo(x - 6, y + 6); g.stroke(); }
  else if (s.kind === '垂線') { g.strokeStyle = green; g.beginPath(); g.moveTo(x - 7, y + 6); g.lineTo(x + 7, y + 6); g.moveTo(x, y + 6); g.lineTo(x, y - 7); g.moveTo(x, y - 1); g.lineTo(x + 6, y - 1); g.lineTo(x + 6, y + 6); g.stroke(); }
  else if (s.kind === '四半円点') { g.strokeStyle = orange; g.beginPath(); g.arc(x, y, 6, 0, TAU); g.moveTo(x, y - 6); g.lineTo(x, y + 6); g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.stroke(); }
  else if (s.cu) {
    g.strokeStyle = s.mid ? green : orange; g.beginPath();
    if (s.mid) { g.moveTo(x - 6, y + 5); g.lineTo(x + 6, y + 5); g.lineTo(x, y - 6); g.closePath(); }
    else { g.moveTo(x, y - 6); g.lineTo(x + 6, y); g.lineTo(x, y + 6); g.lineTo(x - 6, y); g.closePath(); }
    g.stroke();
  } else {
    g.fillStyle = 'rgba(232,89,12,.9)'; g.beginPath(); g.arc(x, y, 2.5, 0, TAU); g.fill();
  }
  if (s.kind) {   // スナップの種類を小さく表示
    g.font = '11px -apple-system, "Hiragino Sans", sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    const w = g.measureText(s.kind).width + 10;
    g.fillStyle = 'rgba(30,34,40,.9)'; g.beginPath(); g.roundRect(x + 10, y - 26, w, 18, 4); g.fill();
    g.fillStyle = '#fff'; g.fillText(s.kind, x + 15, y - 16.5);
  }
}
function drawBox() {
  const b = S.box, x = Math.min(b.x0, b.x1), y = Math.min(b.y0, b.y1), w = Math.abs(b.x1 - b.x0), h = Math.abs(b.y1 - b.y0);
  const cross = b.x1 < b.x0;
  g.fillStyle = cross ? 'rgba(60,180,100,.12)' : 'rgba(40,120,255,.12)';
  g.strokeStyle = cross ? '#2e9e5b' : '#2a78e4'; g.lineWidth = 1; g.setLineDash(cross ? [5, 3] : []);
  g.fillRect(x, y, w, h); g.strokeRect(x + 0.5, y + 0.5, w, h); g.setLineDash([]);
}
// ツール用: 文字ラベル (画面座標)
function drawTag(text, sx, sy) {
  g.font = '12px -apple-system, "Segoe UI", "Hiragino Sans", sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
  const w = g.measureText(text).width + 10;
  g.fillStyle = 'rgba(30,34,40,.88)'; g.beginPath(); g.roundRect(sx + 14, sy + 12, w, 20, 4); g.fill();
  g.fillStyle = '#fff'; g.fillText(text, sx + 19, sy + 22.5);
}

/* ---- ビュー操作 ---- */
function zoomAt(sx, sy, f) {
  const w = s2w(sx, sy);
  view.s = Math.max(0.05, Math.min(3000, view.s * f));
  view.ox = sx - w.x * view.s; view.oy = sy + w.y * view.s;
  requestDraw();
}
function fitView() {
  let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
  const ext = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const k of Object.values(doc.cu)) {
    if (k.axis) continue;
    if (k.type === 'circle') { const c = pp(k.c); ext(c.x - k.r, c.y - k.r); ext(c.x + k.r, c.y + k.r); }
    else if (k.type === 'arc') { const ai = arcInfo(k); ext(ai.cx - ai.r, ai.cy - ai.r); ext(ai.cx + ai.r, ai.cy + ai.r); }
    else if (k.type === 'ellipse' || k.type === 'spline' || k.type === 'cspline') curveSamples(k, pp).forEach(p => ext(p.x, p.y));
    else cuPts(k).forEach(p => ext(pp(p).x, pp(p).y));
  }
  for (const it of ((doc.notes && doc.notes.items) || [])) {
    const b = noteBounds(it); if (b) { ext(b.x0, b.y0); ext(b.x1, b.y1); }
  }
  if (x0 > x1) { x0 = -40; x1 = 80; y0 = -30; y1 = 50; }
  const w = Math.max(x1 - x0, 5), h = Math.max(y1 - y0, 5);
  view.s = Math.min((CW - 160) / w, (CH - 160) / h, 400);
  view.ox = CW / 2 - (x0 + x1) / 2 * view.s; view.oy = CH / 2 + (y0 + y1) / 2 * view.s;
  requestDraw();
}
