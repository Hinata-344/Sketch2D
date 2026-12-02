'use strict';
/* ===== 状態・ドキュメント・幾何ユーティリティ・Undo・書き出し ===== */
const TAU = Math.PI * 2;
const HIDDEN_PTS = new Set([2, 3]);          // 軸用の不可視点 (1=原点)

function newDoc() {
  return {
    nid: 10, dn: 0, notes: { items: [] },
    pts: { 1: { x: 0, y: 0 }, 2: { x: 1, y: 0 }, 3: { x: 0, y: 1 } },
    cu: { 1: { id: 1, type: 'line', a: 1, b: 2, axis: 'x' }, 2: { id: 2, type: 'line', a: 1, b: 3, axis: 'y' } },
    cons: {
      4: { id: 4, type: 'fix', pts: [1], x: 0, y: 0, hid: 1 },
      5: { id: 5, type: 'fix', pts: [2], x: 1, y: 0, hid: 1 },
      6: { id: 6, type: 'fix', pts: [3], x: 0, y: 1, hid: 1 },
    },
  };
}

let doc = newDoc();
const view = { s: 5, ox: 400, oy: 300 };
const S = {
  tool: 'select', T: null, variant: {},
  sel: new Set(), hover: null, constr: false,
  show: { cons: true, dims: true, grid: true, snap: true, pts: true, prof: true },
  status: { dof: 0, ptDef: {}, cuDef: {} },
  undo: [], redo: [], loops: [], fname: '無題',
};

const pp = id => doc.pts[id];
const w2s = (x, y) => [view.ox + x * view.s, view.oy - y * view.s];
const s2w = (sx, sy) => ({ x: (sx - view.ox) / view.s, y: (view.oy - sy) / view.s });
const wrap2 = a => ((a % TAU) + TAU) % TAU;
const isHidCons = c => !!c.hid;
const isAng = d => d.dt === 'ang' || d.dt === 'angH';

function addPt(x, y) { const id = doc.nid++; doc.pts[id] = { x, y }; return id; }
function addCu(o) { o.id = doc.nid++; doc.cu[o.id] = o; return o.id; }
function addCons(o) { o.id = doc.nid++; doc.cons[o.id] = o; return o.id; }
function cuPts(k) {
  switch (k.type) {
    case 'line': return [k.a, k.b];
    case 'circle': return [k.c];
    case 'arc': return [k.c, k.s, k.e];
    case 'ellipse': return [k.c, k.a];
    case 'spline': case 'cspline': return k.pts;
    case 'point': return [k.p];
  }
  return [];
}
const cuLen = k => Math.hypot(pp(k.b).x - pp(k.a).x, pp(k.b).y - pp(k.a).y);

function arcInfo(k) {
  const c = pp(k.c), s = pp(k.s), e = pp(k.e);
  const r = Math.hypot(s.x - c.x, s.y - c.y);
  const a0 = Math.atan2(s.y - c.y, s.x - c.x), a1 = Math.atan2(e.y - c.y, e.x - c.x);
  let sw = wrap2(a1 - a0); if (sw < 1e-9) sw = TAU;
  return { cx: c.x, cy: c.y, r, a0, sw };
}
function curveR(k) { return (k.type === 'circle' || k.type === 'ellipse') ? k.r : arcInfo(k).r; }
function curveCenter(k) { return pp(k.c); }
function inArc(ai, ang, eps) { return wrap2(ang - ai.a0) <= ai.sw + (eps || 0) || wrap2(ai.a0 - ang) <= (eps || 0); }

// 楕円・スプラインのサンプル点 (描画・当たり判定・書き出し用)。P: 点 id -> {x,y}
function curveSamples(k, P) {
  if (k.type === 'ellipse') {
    const c = P(k.c), a = P(k.a), ux = a.x - c.x, uy = a.y - c.y, A = Math.hypot(ux, uy) || 1e-9, B = k.r, cs = ux / A, sn = uy / A, out = [];
    for (let i = 0; i <= 96; i++) { const t = i / 96 * TAU, x = A * Math.cos(t), y = B * Math.sin(t); out.push({ x: c.x + x * cs - y * sn, y: c.y + x * sn + y * cs }); }
    return out;
  }
  const pts = k.pts.map(P), n = pts.length, out = [];
  if (n < 2) return pts;
  if (k.type === 'spline') {   // 通過点スプライン (centripetal Catmull-Rom)
    const closed = !!k.closed && n > 2;
    const get = i => {
      if (closed) return pts[((i % n) + n) % n];
      if (i < 0) return { x: 2 * pts[0].x - pts[1].x, y: 2 * pts[0].y - pts[1].y };
      if (i >= n) return { x: 2 * pts[n - 1].x - pts[n - 2].x, y: 2 * pts[n - 1].y - pts[n - 2].y };
      return pts[i];
    };
    const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
      const d = (a, b) => Math.max(Math.pow(Math.hypot(b.x - a.x, b.y - a.y), 0.5), 1e-6);
      const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
      for (let s = 0; s < 18; s++) {
        const t = t1 + (t2 - t1) * s / 18;
        const A1 = lerp(p0, p1, (t - t0) / (t1 - t0)), A2 = lerp(p1, p2, (t - t1) / (t2 - t1)), A3 = lerp(p2, p3, (t - t2) / (t3 - t2));
        const B1 = lerp(A1, A2, (t - t0) / (t2 - t0)), B2 = lerp(A2, A3, (t - t1) / (t3 - t1));
        out.push(lerp(B1, B2, (t - t1) / (t2 - t1)));
      }
    }
    out.push(closed ? out[0] : pts[n - 1]);
    return out;
  }
  // 制御点スプライン (一様3次Bスプライン。開いている場合は両端を通る)
  const closed = !!k.closed && n > 2;
  const ctrl = closed ? [...pts, pts[0], pts[1], pts[2]] : [pts[0], pts[0], ...pts, pts[n - 1], pts[n - 1]];
  const m = ctrl.length;
  for (let i = 0; i + 3 < m; i++) {
    for (let s = 0; s < 14; s++) {
      const t = s / 14, t2 = t * t, t3 = t2 * t;
      const b0 = (1 - t) ** 3 / 6, b1 = (3 * t3 - 6 * t2 + 4) / 6, b2 = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, b3 = t3 / 6;
      out.push({ x: b0 * ctrl[i].x + b1 * ctrl[i + 1].x + b2 * ctrl[i + 2].x + b3 * ctrl[i + 3].x, y: b0 * ctrl[i].y + b1 * ctrl[i + 1].y + b2 * ctrl[i + 2].y + b3 * ctrl[i + 3].y });
    }
  }
  out.push(closed ? out[0] : pts[n - 1]);
  return out;
}
function nearestOnPoly(S2, x, y) {
  let best = null;
  for (let i = 0; i + 1 < S2.length; i++) {
    const a = S2[i], b = S2[i + 1], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2)), qx = a.x + dx * t, qy = a.y + dy * t, d = Math.hypot(qx - x, qy - y);
    if (!best || d < best.d) best = { x: qx, y: qy, d };
  }
  return best || { x, y, d: 1e18 };
}

// 曲線上の最近点
function nearestOnCurve(k, x, y) {
  if (k.type === 'ellipse' || k.type === 'spline' || k.type === 'cspline') return nearestOnPoly(curveSamples(k, pp), x, y);
  if (k.type === 'point') { const p = pp(k.p); return { x: p.x, y: p.y, d: Math.hypot(p.x - x, p.y - y) }; }
  if (k.type === 'line') {
    const a = pp(k.a), b = pp(k.b), dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-12;
    let t = ((x - a.x) * dx + (y - a.y) * dy) / L2;
    if (!k.axis) t = Math.max(0, Math.min(1, t));
    const qx = a.x + dx * t, qy = a.y + dy * t;
    return { x: qx, y: qy, d: Math.hypot(qx - x, qy - y), t };
  }
  const c = pp(k.c);
  const ang = Math.atan2(y - c.y, x - c.x);
  if (k.type === 'circle') {
    const qx = c.x + Math.cos(ang) * k.r, qy = c.y + Math.sin(ang) * k.r;
    return { x: qx, y: qy, d: Math.abs(Math.hypot(x - c.x, y - c.y) - k.r) };
  }
  const ai = arcInfo(k);
  if (inArc(ai, ang)) {
    const qx = c.x + Math.cos(ang) * ai.r, qy = c.y + Math.sin(ang) * ai.r;
    return { x: qx, y: qy, d: Math.abs(Math.hypot(x - c.x, y - c.y) - ai.r) };
  }
  let best = null;
  for (const id of [k.s, k.e]) {
    const p = pp(id), d = Math.hypot(p.x - x, p.y - y);
    if (!best || d < best.d) best = { x: p.x, y: p.y, d };
  }
  return best;
}

/* ---- 交点 (トリム用) ---- */
function geoOf(k) {
  if (k.type === 'line') { const a = pp(k.a), b = pp(k.b); return { t: 'L', ax: a.x, ay: a.y, bx: b.x, by: b.y }; }
  const c = pp(k.c); return { t: 'C', cx: c.x, cy: c.y, r: curveR(k) };
}
function rawInter(g1, g2) {
  const out = [];
  if (g1.t === 'L' && g2.t === 'L') {
    const d1x = g1.bx - g1.ax, d1y = g1.by - g1.ay, d2x = g2.bx - g2.ax, d2y = g2.by - g2.ay;
    const den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-12) return out;
    const t = ((g2.ax - g1.ax) * d2y - (g2.ay - g1.ay) * d2x) / den;
    out.push({ x: g1.ax + d1x * t, y: g1.ay + d1y * t });
  } else if (g1.t === 'L' && g2.t === 'C') {
    const dx = g1.bx - g1.ax, dy = g1.by - g1.ay, fx = g1.ax - g2.cx, fy = g1.ay - g2.cy;
    const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - g2.r * g2.r;
    if (A < 1e-12) return out;
    const tm = -B / (2 * A), mx = g1.ax + dx * tm - g2.cx, my = g1.ay + dy * tm - g2.cy, dmin = Math.hypot(mx, my);   // 中心から線までの最短距離
    if (dmin > g2.r + 1e-7) return out;
    if (Math.abs(dmin - g2.r) < 1e-7) { out.push({ x: g1.ax + dx * tm, y: g1.ay + dy * tm }); return out; }   // 接する
    const D = B * B - 4 * A * C, sq = Math.sqrt(Math.max(0, D));
    for (const t of [(-B - sq) / (2 * A), (-B + sq) / (2 * A)]) out.push({ x: g1.ax + dx * t, y: g1.ay + dy * t });
  } else if (g1.t === 'C' && g2.t === 'L') {
    return rawInter(g2, g1);
  } else {
    const dx = g2.cx - g1.cx, dy = g2.cy - g1.cy, d = Math.hypot(dx, dy);
    if (d < 1e-9 || d > g1.r + g2.r + 1e-9 || d < Math.abs(g1.r - g2.r) - 1e-9) return out;
    const a = (g1.r * g1.r - g2.r * g2.r + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, g1.r * g1.r - a * a));
    const mx = g1.cx + dx * a / d, my = g1.cy + dy * a / d;
    out.push({ x: mx + h * dy / d, y: my - h * dx / d });
    if (h > 1e-9) out.push({ x: mx - h * dy / d, y: my + h * dx / d });
  }
  return out;
}
function onSeg(k, x, y, eps) {
  eps = eps || 1e-7;
  if (k.type === 'line') {
    const a = pp(k.a), b = pp(k.b), dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-12;
    const t = ((x - a.x) * dx + (y - a.y) * dy) / L2;
    return t >= -eps && t <= 1 + eps;
  }
  if (k.type === 'circle') return true;
  if (k.type === 'arc') { const ai = arcInfo(k); return inArc(ai, Math.atan2(y - ai.cy, x - ai.cx), 1e-7); }
  return false;
}
function curveIntersections(k1, k2) {
  const ok = k => k.type === 'line' || k.type === 'circle' || k.type === 'arc';
  if (!ok(k1) || !ok(k2)) return [];
  return rawInter(geoOf(k1), geoOf(k2)).filter(p => onSeg(k1, p.x, p.y) && onSeg(k2, p.x, p.y));
}

/* ---- 点群/曲線の取得 ---- */
function pointsOfSel() {
  const set = new Set();
  for (const key of S.sel) {
    if (key[0] === 'P') set.add(+key.slice(1));
    else if (key[0] === 'C') { const k = doc.cu[key.slice(1)]; if (k && !k.axis) cuPts(k).forEach(p => set.add(p)); }
  }
  return [...set];
}

/* ---- ガベージコレクション ---- */
function gc() {
  const used = new Set([1, 2, 3]);
  for (const id in doc.cu) cuPts(doc.cu[id]).forEach(p => used.add(p));
  for (const id in doc.pts) if (!used.has(+id)) delete doc.pts[id];
  for (const id in doc.cons) {
    const c = doc.cons[id];
    if ((c.pts || []).some(p => !doc.pts[p]) || (c.cus || []).some(i => !doc.cu[i])) delete doc.cons[id];
  }
}
function deleteSelection() {
  if (!S.sel.size) return;
  act(() => {
    for (const key of [...S.sel]) {
      const id = +key.slice(1);
      if (key[0] === 'K') { const c = doc.cons[id]; if (c && !c.hid) delete doc.cons[id]; }
    }
    for (const key of [...S.sel]) {
      const id = +key.slice(1);
      if (key[0] === 'C') { const k = doc.cu[id]; if (k && !k.axis) delete doc.cu[id]; }
      else if (key[0] === 'P' && id !== 1) {
        for (const cid in doc.cu) { const k = doc.cu[cid]; if (!k.axis && cuPts(k).includes(id)) delete doc.cu[cid]; }
      }
    }
  });
  S.sel.clear(); updateAll();
}

/* ---- 式 ---- */
function evalExpr(s, scope) {
  s = String(s).replace(/mm|deg|°/g, '').replace(/\^/g, '**');
  if (!s.trim() || !/^[\w\s+\-*/().,]*$/.test(s)) return NaN;
  let bad = false;
  const js = s.replace(/[A-Za-z_]\w*/g, m => {
    if (Object.prototype.hasOwnProperty.call(scope, m)) return 'S["' + m + '"]';
    if (m === 'pi') return 'Math.PI';
    if (['sin', 'cos', 'tan', 'sqrt', 'abs', 'min', 'max', 'atan', 'round', 'floor', 'ceil'].includes(m)) return 'Math.' + m;
    bad = true; return '0';
  });
  if (bad) return NaN;
  try { const v = Function('S', '"use strict";return (' + js + ')')(scope); return typeof v === 'number' ? v : NaN; } catch (e) { return NaN; }
}
function dimDisp(c) {
  if (isAng(c)) return wrap2(c.value) * 180 / Math.PI;
  if (c.dt === 'rad') return c.dia ? c.value * 2 : c.value;
  return c.value;
}
function setDimFromDisp(c, v) {
  c.value = isAng(c) ? v * Math.PI / 180 : (c.dt === 'rad' && c.dia ? v / 2 : v);
}
function dimsList() { return Object.values(doc.cons).filter(c => c.type === 'dim'); }
function dimScope() { const sc = {}; for (const d of dimsList()) sc[d.name] = dimDisp(d); return sc; }
function evalExprs() {
  const dims = dimsList();
  for (let pass = 0; pass < 4; pass++) {
    const sc = dimScope();
    for (const d of dims) {
      if (d.driven || d.expr == null) continue;
      const v = evalExpr(d.expr, sc);
      if (isFinite(v) && (isAng(d) || v > 0)) setDimFromDisp(d, v);
    }
  }
}
function fmtNum(v, dp) { dp = dp == null ? 3 : dp; return (+v.toFixed(dp)).toString(); }
function dimText(c) {
  const v = fmtNum(dimDisp(c));
  let t = isAng(c) ? v + '°' : c.dt === 'rad' ? (c.dia ? '⌀' : 'R') + v : v;
  if (c.driven) return '(' + t + ')';
  if (c.expr != null && !/^\s*[\d.]+\s*$/.test(c.expr)) t = 'fx: ' + t;
  return t;
}

/* ---- 解く・解析 ---- */
function solveDoc() {
  evalExprs();
  const ctx = Solver.buildCtx(doc), eqs = Solver.buildEqs(ctx);
  const r = Solver.solve(ctx, eqs);
  if (r.ok) {
    Solver.writeBack(ctx);
    const A = Solver.access(ctx);
    for (const d of dimsList()) if (d.driven) {
      const m = Solver.measureDim(d, A);
      d.value = isAng(d) ? wrap2(m) : Math.abs(m);
    }
  }
  return r;
}
function analyzeDoc() {
  const ctx = Solver.buildCtx(doc), eqs = Solver.buildEqs(ctx);
  const a = Solver.analyze(ctx, eqs), free = a.free;
  const ptDef = {}, cuDef = {};
  for (const id in ctx.pi) ptDef[id] = !free[ctx.pi[id]] && !free[ctx.pi[id] + 1];
  for (const id in doc.cu) {
    const k = doc.cu[id];
    let d = cuPts(k).every(p => ptDef[p]);
    if (k.type === 'circle' || k.type === 'ellipse') d = d && !free[ctx.ri[id]];
    cuDef[id] = d;
  }
  S.status = { dof: a.dof, ptDef, cuDef };
}
function dofNow() { const ctx = Solver.buildCtx(doc); return Solver.analyze(ctx, Solver.buildEqs(ctx)).dof; }
function measureNow(d) { const ctx = Solver.buildCtx(doc); return Solver.measureDim(d, Solver.access(ctx)); }

/* ---- プロファイル (閉じた領域の塗り) ----
 * 線・円・円弧を交点で分割して平面グラフを作り、囲まれた領域(面)をすべて取り出す。
 * 端点がつながっていなくても、線が円に触れているだけで領域になる (Fusion と同じ)。
 */
function computeProfiles() {
  const loops = [];
  const curves = Object.values(doc.cu).filter(k => !k.con && !k.axis && (k.type === 'line' || k.type === 'circle' || k.type === 'arc'));
  const TOL = 1e-6, nodes = [], hash = new Map(), CELL = 1e-3;
  const nodeId = (x, y) => {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = hash.get((cx + i) + ',' + (cy + j));
      if (l) for (const id of l) if (Math.hypot(nodes[id].x - x, nodes[id].y - y) < TOL) return id;
    }
    const id = nodes.length; nodes.push({ x, y, out: [] });
    const key = cx + ',' + cy; if (!hash.has(key)) hash.set(key, []); hash.get(key).push(id); return id;
  };
  // 交点で分割
  const splits = new Map(curves.map(k => [k.id, []]));
  for (let i = 0; i < curves.length; i++) for (let j = i + 1; j < curves.length; j++) {
    for (const p of curveIntersections(curves[i], curves[j])) { splits.get(curves[i].id).push(p); splits.get(curves[j].id).push(p); }
  }
  const edges = [];
  for (const k of curves) {
    const sp = splits.get(k.id);
    if (k.type === 'line') {
      const a = pp(k.a), b = pp(k.b), dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-12;
      const ts = [0, 1, ...sp.map(p => ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2).filter(t => t > 0 && t < 1)].sort((p, q) => p - q);
      for (let i = 0; i + 1 < ts.length; i++) {
        if (ts[i + 1] - ts[i] < 1e-9) continue;
        const n0 = nodeId(a.x + dx * ts[i], a.y + dy * ts[i]), n1 = nodeId(a.x + dx * ts[i + 1], a.y + dy * ts[i + 1]);
        if (n0 !== n1) edges.push({ t: 'L', n0, n1, x0: nodes[n0].x, y0: nodes[n0].y, x1: nodes[n1].x, y1: nodes[n1].y });
      }
    } else {
      const c = pp(k.c), r = curveR(k), a0 = k.type === 'arc' ? arcInfo(k).a0 : 0, sw = k.type === 'arc' ? arcInfo(k).sw : TAU;
      const us = sp.map(p => wrap2(Math.atan2(p.y - c.y, p.x - c.x) - a0)).filter(u => k.type === 'circle' ? true : (u > 1e-9 && u < sw - 1e-9)).sort((p, q) => p - q);
      let list = us.filter((u, i) => !i || u - us[i - 1] > 1e-9);
      if (k.type === 'circle') {
        if (!list.length) { loops.push({ circle: k.id }); continue; }
        list = [...list, list[0] + TAU];
      } else list = [0, ...list, sw];
      for (let i = 0; i + 1 < list.length; i++) {
        const u0 = list[i], u1 = list[i + 1];
        if (u1 - u0 < 1e-9) continue;
        const A0 = a0 + u0, A1 = a0 + u1;
        const n0 = nodeId(c.x + r * Math.cos(A0), c.y + r * Math.sin(A0)), n1 = nodeId(c.x + r * Math.cos(A1), c.y + r * Math.sin(A1));
        edges.push({ t: 'A', n0, n1, cx: c.x, cy: c.y, r, a0: A0, sw: u1 - u0 });
      }
    }
  }
  // 半辺
  const hes = [];
  edges.forEach((e, i) => {
    const f = { e, i, dir: 1, from: e.n0, to: e.n1 }, b = { e, i, dir: -1, from: e.n1, to: e.n0 };
    if (e.t === 'L') { f.ang = Math.atan2(e.y1 - e.y0, e.x1 - e.x0); b.ang = f.ang + Math.PI; f.curv = b.curv = 0; }
    else { f.ang = e.a0 + Math.PI / 2; b.ang = e.a0 + e.sw - Math.PI / 2; f.curv = 1 / e.r; b.curv = -1 / e.r; }
    f.ang = wrap2(f.ang); b.ang = wrap2(b.ang);
    f.twin = b; b.twin = f; hes.push(f, b); nodes[f.from].out.push(f); nodes[b.from].out.push(b);
  });
  for (const n of nodes) {
    n.out.sort((p, q) => (Math.abs(p.ang - q.ang) > 1e-7 && Math.abs(Math.abs(p.ang - q.ang) - TAU) > 1e-7) ? p.ang - q.ang : p.curv - q.curv);
    n.out.forEach((h, i) => { h.idx = i; });
  }
  const area = segs => {   // 符号付き面積 (反時計回りが正)
    let s2 = 0;
    for (const sg of segs) {
      const pts = [];
      if (sg.t === 'L') pts.push([sg.x0, sg.y0], [sg.x1, sg.y1]);
      else { const n = Math.max(4, Math.ceil(sg.sw / 0.2)); for (let i = 0; i <= n; i++) { const a = sg.a0 + sg.sw * i / n; pts.push([sg.cx + sg.r * Math.cos(a), sg.cy + sg.r * Math.sin(a)]); } if (sg.dir < 0) pts.reverse(); }
      for (let i = 0; i + 1 < pts.length; i++) s2 += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
    }
    return s2 / 2;
  };
  const used = new Set();
  for (const h0 of hes) {
    if (used.has(h0)) continue;
    const segs = []; let h = h0, ok = true;
    for (let guard = 0; guard < 5000; guard++) {
      used.add(h);
      const e = h.e;
      segs.push(e.t === 'L' ? { t: 'L', x0: h.dir > 0 ? e.x0 : e.x1, y0: h.dir > 0 ? e.y0 : e.y1, x1: h.dir > 0 ? e.x1 : e.x0, y1: h.dir > 0 ? e.y1 : e.y0 }
                            : { t: 'A', cx: e.cx, cy: e.cy, r: e.r, a0: e.a0, sw: e.sw, dir: h.dir });
      const nlist = nodes[h.to].out, m = nlist.length, tw = h.twin;
      h = nlist[(tw.idx - 1 + m) % m];
      if (h === h0) break;
      if (used.has(h)) { ok = false; break; }
    }
    if (ok && segs.length && area(segs) > 1e-9) loops.push({ segs });
  }
  // 楕円・スプライン (単独の閉じた図形)
  for (const k of Object.values(doc.cu)) {
    if (k.con || k.axis) continue;
    if (k.type === 'ellipse') loops.push({ ellipse: k.id });
    else if ((k.type === 'spline' || k.type === 'cspline') && k.closed) loops.push({ spline: k.id });
  }
  S.loops = loops;
}

/* ---- Undo / 変更反映 ---- */
function snapshot() { return JSON.stringify(doc); }
function pushUndo(snap) { S.undo.push(snap); if (S.undo.length > 300) S.undo.shift(); S.redo.length = 0; }
function afterChange() { analyzeDoc(); computeProfiles(); updateAll(); autosave(); }
function act(fn) {
  const snap = snapshot();
  let ok = true;
  try { fn(); gc(); } catch (e) { console.error(e); ok = false; }
  if (ok) ok = solveDoc().ok;
  if (!ok) { doc = JSON.parse(snap); toast('拘束が競合するため、操作を取り消しました'); afterChange(); return false; }
  pushUndo(snap); afterChange();
  return true;
}
function undo() {
  if (!S.undo.length) return;
  S.redo.push(snapshot()); doc = JSON.parse(S.undo.pop()); S.sel.clear(); S.nsel.clear(); afterChange();
}
function redo() {
  if (!S.redo.length) return;
  S.undo.push(snapshot()); doc = JSON.parse(S.redo.pop()); S.sel.clear(); S.nsel.clear(); afterChange();
}
function loadDoc(d) { ensureNotes(d); doc = d; S.nsel.clear(); S.sel.clear(); S.undo.length = 0; S.redo.length = 0; solveDoc(); afterChange(); fitView(); }

/* ---- 書き出し ---- */
const TAURI = () => (window.__TAURI__ && window.__TAURI__.core) ? window.__TAURI__.core : null;
function download(name, text, mime) {
  const T = TAURI();
  if (T) {   // アプリ版: 保存ダイアログで保存先を選ぶ
    T.invoke('save_text', { name, content: text })
      .then(ok => { if (ok) toast('保存しました: ' + name); })
      .catch(e => toast('保存に失敗しました: ' + e));
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function realCurves(includeConstruction) {
  return Object.values(doc.cu).filter(k => !k.axis && k.type !== 'point' && (includeConstruction || !k.con));
}
function exportDXF() {
  const o = ['0', 'SECTION', '2', 'ENTITIES'];
  const f = v => (+v).toFixed(6);
  for (const k of realCurves(false)) {
    if (k.type === 'line') {
      const a = pp(k.a), b = pp(k.b);
      o.push('0', 'LINE', '8', '0', '10', f(a.x), '20', f(a.y), '30', '0', '11', f(b.x), '21', f(b.y), '31', '0');
    } else if (k.type === 'circle') {
      const c = pp(k.c);
      o.push('0', 'CIRCLE', '8', '0', '10', f(c.x), '20', f(c.y), '30', '0', '40', f(k.r));
    } else if (k.type === 'ellipse') {
      const c = pp(k.c), a = pp(k.a), ax = a.x - c.x, ay = a.y - c.y, A = Math.hypot(ax, ay) || 1e-9;
      o.push('0', 'ELLIPSE', '8', '0', '10', f(c.x), '20', f(c.y), '30', '0', '11', f(ax), '21', f(ay), '31', '0', '40', f(k.r / A), '41', '0', '42', f(TAU));
    } else if (k.type === 'spline' || k.type === 'cspline') {
      const sm = curveSamples(k, pp);
      o.push('0', 'LWPOLYLINE', '8', '0', '90', String(sm.length), '70', k.closed ? '1' : '0');
      for (const p of sm) o.push('10', f(p.x), '20', f(p.y));
    } else if (k.type === 'arc') {
      const ai = arcInfo(k);
      o.push('0', 'ARC', '8', '0', '10', f(ai.cx), '20', f(ai.cy), '30', '0', '40', f(ai.r),
        '50', f(wrap2(ai.a0) * 180 / Math.PI), '51', f(wrap2(ai.a0 + ai.sw) * 180 / Math.PI));
    }
  }
  o.push('0', 'ENDSEC', '0', 'EOF');
  download(S.fname + '.dxf', o.join('\n') + '\n');
}
function exportSVG() {
  const cs = realCurves(false);
  if (!cs.length) { toast('書き出す図形がありません'); return; }
  let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
  const ext = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  const body = [];
  for (const k of cs) {
    if (k.type === 'line') {
      const a = pp(k.a), b = pp(k.b); ext(a.x, a.y); ext(b.x, b.y);
      body.push(`<line x1="${a.x}" y1="${-a.y}" x2="${b.x}" y2="${-b.y}"/>`);
    } else if (k.type === 'circle') {
      const c = pp(k.c); ext(c.x - k.r, c.y - k.r); ext(c.x + k.r, c.y + k.r);
      body.push(`<circle cx="${c.x}" cy="${-c.y}" r="${k.r}"/>`);
    } else if (k.type === 'ellipse') {
      const c = pp(k.c), a = pp(k.a), A = Math.hypot(a.x - c.x, a.y - c.y) || 1e-9, deg = Math.atan2(a.y - c.y, a.x - c.x) * 180 / Math.PI;
      ext(c.x - A, c.y - A); ext(c.x + A, c.y + A);
      body.push(`<ellipse cx="${c.x}" cy="${-c.y}" rx="${A}" ry="${k.r}" transform="rotate(${-deg} ${c.x} ${-c.y})"/>`);
    } else if (k.type === 'spline' || k.type === 'cspline') {
      const sm = curveSamples(k, pp); sm.forEach(p => ext(p.x, p.y));
      body.push(`<path d="M ${sm.map(p => p.x + ' ' + (-p.y)).join(' L ')}${k.closed ? ' Z' : ''}"/>`);
    } else {
      const ai = arcInfo(k), s = pp(k.s), e = pp(k.e);
      ext(ai.cx - ai.r, ai.cy - ai.r); ext(ai.cx + ai.r, ai.cy + ai.r);
      body.push(`<path d="M ${s.x} ${-s.y} A ${ai.r} ${ai.r} 0 ${ai.sw > Math.PI ? 1 : 0} 0 ${e.x} ${-e.y}"/>`);
    }
  }
  const m = 2, w = x1 - x0 + 2 * m, h = y1 - y0 + 2 * m;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="${x0 - m} ${-y1 - m} ${w} ${h}" fill="none" stroke="#000" stroke-width="0.25">\n${body.join('\n')}\n</svg>\n`;
  download(S.fname + '.svg', svg, 'image/svg+xml');
}
function saveJSON() { download(S.fname + '.sketch2d.json', JSON.stringify({ app: 'sketch2d', v: 1, doc }, null, 1), 'application/json'); }
