'use strict';
/* ===== 選択・スナップ・ツール・入力イベント ===== */
const sign = v => v >= 0 ? 1 : -1;
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/* ---------- ピック ---------- */
function visiblePts() {
  const used = new Set([1]);
  for (const id in doc.cu) { const k = doc.cu[id]; if (!k.axis) cuPts(k).forEach(p => used.add(p)); }
  return [...used].filter(id => doc.pts[id] && !HIDDEN_PTS.has(id));
}
function pick(sx, sy, o) {
  o = o || {};
  if (!o.noK) {
    for (let i = hitItems.length - 1; i >= 0; i--) {
      const h = hitItems[i];
      if (sx >= h.x && sx <= h.x + h.w && sy >= h.y && sy <= h.y + h.h) return { k: 'K', id: +h.key.slice(1) };
    }
  }
  const w = s2w(sx, sy);
  if (!o.noP && o.only !== 'C') {
    let best = null, bd = 8;
    for (const id of visiblePts()) {
      const [px, py] = w2s(pp(id).x, pp(id).y), d = Math.hypot(px - sx, py - sy);
      if (d < bd) { bd = d; best = { k: 'P', id }; }
    }
    if (best) return best;
  }
  if (!o.noC && o.only !== 'P') {
    let best = null, bd = 7;
    for (const id in doc.cu) {
      const k = doc.cu[id];
      if (k.type === 'point') continue;
      if (o.filter && !o.filter(k)) continue;
      const d = nearestOnCurve(k, w.x, w.y).d * view.s + (k.axis ? 2 : 0);
      if (d < bd) { bd = d; best = { k: 'C', id: +id }; }
    }
    if (best) return best;
  }
  return null;
}

/* ---------- スナップ ---------- */
/* ---------- スナップ ---------- */
S.snap = { obj: true, pt: true, mid: true, int: true, quad: true, cu: true, perp: true, guide: true, ang: false };
try { const sv = JSON.parse(localStorage.getItem('sketch2d-snap') || '{}'); Object.assign(S.snap, sv); if (typeof sv.grid === 'boolean') S.show.snap = sv.grid; } catch (e) { /* ignore */ }
function saveSnapPrefs() { try { localStorage.setItem('sketch2d-snap', JSON.stringify(Object.assign({}, S.snap, { grid: S.show.snap }))); } catch (e) { /* ignore */ } }
const SNAP_OFF = { obj: false, pt: false, mid: false, int: false, quad: false, cu: false, perp: false, guide: false, ang: false };
function ptKind(id) {
  if (id === 1) return '原点';
  for (const k of Object.values(doc.cu)) if ((k.type === 'circle' || k.type === 'arc' || k.type === 'ellipse') && k.c === id) return '中心';
  return '端点';
}
const onSegX = (k, x, y) => k.axis || onSeg(k, x, y);
function snapAt(sx, sy, o) {
  o = o || {};
  const w = s2w(sx, sy), res = { x: w.x, y: w.y }, SN = S.snap.obj === false ? Object.assign({}, S.snap, SNAP_OFF, { ang: S.snap.ang }) : S.snap;
  const excl = new Set(o.excl || []);
  if (o.from && o.from.pt) excl.add(o.from.pt);
  // 1. 端点・中心・原点
  if (!o.noPt && SN.pt) {
    let bd = 10;
    for (const id of visiblePts()) {
      if (excl.has(id)) continue;
      const [px, py] = w2s(pp(id).x, pp(id).y), d = Math.hypot(px - sx, py - sy);
      if (d < bd) { bd = d; res.pt = id; }
    }
    if (res.pt) { res.x = pp(res.pt).x; res.y = pp(res.pt).y; res.kind = ptKind(res.pt); return res; }
  }
  if (!o.noCu) {
    const geo = k => k.type === 'line' || k.type === 'circle' || k.type === 'arc';
    const near = Object.values(doc.cu).filter(k => geo(k) && !excl.has('c' + k.id) && nearestOnCurve(k, w.x, w.y).d * view.s < 70);
    // 2. 交点
    if (SN.int) {
      let bd = 10, hit = null;
      for (let i = 0; i < near.length && i < 14; i++) for (let j = i + 1; j < near.length && j < 14; j++) {
        for (const p of rawInter(geoOf(near[i]), geoOf(near[j]))) {
          if (!onSegX(near[i], p.x, p.y) || !onSegX(near[j], p.x, p.y)) continue;
          const [px, py] = w2s(p.x, p.y), d = Math.hypot(px - sx, py - sy);
          if (d < bd) { bd = d; hit = { p, a: near[i].id, b: near[j].id }; }
        }
      }
      if (hit) { res.x = hit.p.x; res.y = hit.p.y; res.cu = hit.a; res.cu2 = hit.b; res.kind = '交点'; return res; }
    }
    // 3. 四半円点
    if (SN.quad) {
      let bd = 10, hit = null;
      for (const k of near) {
        if (k.type === 'line') continue;
        const c = pp(k.c), r = curveR(k), ai = k.type === 'arc' ? arcInfo(k) : null;
        for (let q = 0; q < 4; q++) {
          const a = q * Math.PI / 2;
          if (ai && !inArc(ai, a, 1e-6)) continue;
          const x = c.x + r * Math.cos(a), y = c.y + r * Math.sin(a), [px, py] = w2s(x, y), d = Math.hypot(px - sx, py - sy);
          if (d < bd) { bd = d; hit = { x, y, id: k.id }; }
        }
      }
      if (hit) { res.x = hit.x; res.y = hit.y; res.cu = hit.id; res.kind = '四半円点'; return res; }
    }
    // 4. 中点
    if (SN.mid) {
      let bd = 9, bk = null;
      for (const k of near) {
        if (k.type !== 'line' || k.axis) continue;
        const a = pp(k.a), b = pp(k.b), [mx, my] = w2s((a.x + b.x) / 2, (a.y + b.y) / 2), d = Math.hypot(mx - sx, my - sy);
        if (d < bd) { bd = d; bk = { k, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
      }
      if (bk) { res.cu = bk.k.id; res.mid = true; res.x = bk.x; res.y = bk.y; res.kind = '中点'; return res; }
    }
    // 5. 垂線の足 (直前の点から線へ)
    if (SN.perp && o.from) {
      let bd = 9, hit = null;
      for (const k of near) {
        if (k.type !== 'line') continue;
        const a = pp(k.a), b = pp(k.b), dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-9;
        const t = ((o.from.x - a.x) * dx + (o.from.y - a.y) * dy) / L2;
        if (!k.axis && (t < 0 || t > 1)) continue;
        const x = a.x + dx * t, y = a.y + dy * t;
        if (Math.hypot(x - o.from.x, y - o.from.y) < 1e-6) continue;
        const [px, py] = w2s(x, y), d = Math.hypot(px - sx, py - sy);
        if (d < bd) { bd = d; hit = { x, y, id: k.id }; }
      }
      if (hit) { res.x = hit.x; res.y = hit.y; res.cu = hit.id; res.perp = hit.id; res.kind = '垂線'; return res; }
    }
    // 6. 曲線上
    if (SN.cu) {
      let bd = 7, bk = null;
      for (const k of Object.values(doc.cu)) {
        if (k.type === 'point' || k.type === 'spline' || k.type === 'cspline' || excl.has('c' + k.id)) continue;
        const n = nearestOnCurve(k, w.x, w.y), d = n.d * view.s;
        if (d < bd) { bd = d; bk = { k, n }; }
      }
      if (bk) { res.cu = bk.k.id; res.x = bk.n.x; res.y = bk.n.y; res.kind = '曲線上'; return res; }
    }
  }
  // 整列ガイド
  const al = [];
  let axl = false, ayl = false;
  if (!o.noGuide && SN.guide) for (const id of visiblePts()) {
    if (excl.has(id)) continue;
    const p = pp(id), [px, py] = w2s(p.x, p.y);
    if (!axl && Math.abs(px - sx) < 6) { res.x = p.x; axl = true; al.push(p); }
    if (!ayl && Math.abs(py - sy) < 6) { res.y = p.y; ayl = true; al.push(p); }
  }
  if (S.show.snap) {
    const st = gridSteps().minor;
    if (!axl) res.x = Math.round(w.x / st) * st;
    if (!ayl) res.y = Math.round(w.y / st) * st;
  }
  if (o.from) {
    const [fx, fy] = w2s(o.from.x, o.from.y), [cx, cy] = w2s(res.x, res.y);
    if (!ayl && Math.abs(cy - fy) < 5 && Math.abs(cx - fx) > 8) { res.y = o.from.y; res.hv = 'h'; res.kind = '水平'; }
    else if (!axl && Math.abs(cx - fx) < 5 && Math.abs(cy - fy) > 8) { res.x = o.from.x; res.hv = 'v'; res.kind = '垂直'; }
    else if (SN.ang && !axl && !ayl) {   // 角度スナップ (15°きざみ)
      const dx = w.x - o.from.x, dy = w.y - o.from.y, L = Math.hypot(dx, dy);
      if (L * view.s > 20) {
        const deg = Math.atan2(dy, dx) * 180 / Math.PI, m = Math.round(deg / 15) * 15;
        if (Math.abs(deg - m) < 3.5) {
          let LL = L; if (S.show.snap) { const st = gridSteps().minor; LL = Math.max(st, Math.round(L / st) * st); }
          res.x = o.from.x + LL * Math.cos(m * Math.PI / 180); res.y = o.from.y + LL * Math.sin(m * Math.PI / 180);
          res.kind = `${((m % 360) + 360) % 360}°`; res.angSnap = m;
        }
      }
    }
  }
  if (al.length) res.guides = al.map(p => [p.x, p.y, res.x, res.y]);
  return res;
}
function ptFromSnap(s) {
  if (s.pt) return s.pt;
  const id = addPt(s.x, s.y);
  if (s.cu) addCons({ type: s.mid ? 'midpoint' : 'pointOn', pts: [id], cus: [s.cu] });
  if (s.cu2) addCons({ type: 'pointOn', pts: [id], cus: [s.cu2] });
  return id;
}
function newArc(c, s, e, con) {
  const id = addCu({ type: 'arc', c, s, e, con: !!con });
  addCons({ type: 'arcR', cus: [id], hid: 1 });
  return id;
}
function leftDist(p, k) {
  const a = pp(k.a), b = pp(k.b), dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1e-9;
  return (dx * (p.y - a.y) - dy * (p.x - a.x)) / L;
}

/* ---------- 値入力ボックス ---------- */
function askValue(sx, sy, init, label, cb, cancel) {
  const box = document.getElementById('valbox'), inp = box.querySelector('input'), lab = box.querySelector('span');
  lab.textContent = label; inp.value = init;
  box.style.left = Math.max(4, Math.min(CW - 200, sx)) + 'px';
  box.style.top = Math.max(4, Math.min(CH - 44, sy)) + 'px';
  box.classList.add('show'); S.asking = true;
  const close = () => { box.classList.remove('show'); S.asking = false; inp.onkeydown = null; inp.onblur = null; };
  setTimeout(() => {   // クリック直後のフォーカス移動が終わってからフォーカスする
    if (!S.asking) return;
    inp.focus(); inp.select();
    inp.onblur = () => { if (S.asking) { close(); if (cancel) cancel(); } };
  }, 30);
  inp.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') { const v = inp.value; close(); cb(v); }
    else if (e.key === 'Escape') { close(); if (cancel) cancel(); }
  };
}
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ---------- 寸法 ---------- */
function distDim(pts, w) {
  const p = pp(pts[0]), q = pp(pts[1]);
  const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y);
  const inX = w.x > x0 && w.x < x1, inY = w.y > y0 && w.y < y1;
  const mode = inX && !inY ? 'h' : inY && !inX ? 'v' : 'a';
  return { dt: 'dist', pts: pts.slice(), mode, sg: mode === 'h' ? sign(q.x - p.x) : mode === 'v' ? sign(q.y - p.y) : 1 };
}
function distPLDim(pid, lid) {
  const left = leftDist(pp(pid), doc.cu[lid]);
  if (Math.abs(left) < 1e-9) return null;
  return { dt: 'distPL', pts: [pid], cus: [lid], sg: sign(left) };
}
function lineLineDim(a, b, w) {
  const k1 = doc.cu[a.id], k2 = doc.cu[b.id];
  const d1 = { x: pp(k1.b).x - pp(k1.a).x, y: pp(k1.b).y - pp(k1.a).y }, d2 = { x: pp(k2.b).x - pp(k2.a).x, y: pp(k2.b).y - pp(k2.a).y };
  const l1 = Math.hypot(d1.x, d1.y) || 1, l2 = Math.hypot(d2.x, d2.y) || 1;
  d1.x /= l1; d1.y /= l1; d2.x /= l2; d2.y /= l2;
  if (Math.abs(d1.x * d2.y - d1.y * d2.x) < 0.01) return distPLDim(k1.a, b.id) || distPLDim(k1.b, b.id);
  const V = rawInter(geoOf(k1), geoOf(k2))[0] || { x: 0, y: 0 };
  const u = { x: w.x - V.x, y: w.y - V.y }, ul = Math.hypot(u.x, u.y) || 1;
  let best = null, bs = -2;
  for (const s1 of [1, -1]) for (const s2 of [1, -1]) {
    const B = { x: s1 * d1.x + s2 * d2.x, y: s1 * d1.y + s2 * d2.y }, bl = Math.hypot(B.x, B.y);
    if (bl < 1e-6) continue;
    const sc = (u.x * B.x + u.y * B.y) / (ul * bl);
    if (sc > bs) { bs = sc; best = { s1, s2 }; }
  }
  let ids = [a.id, b.id], { s1, s2 } = best;
  const th = Math.atan2((s1 * d1.x) * (s2 * d2.y) - (s1 * d1.y) * (s2 * d2.x), s1 * s2 * (d1.x * d2.x + d1.y * d2.y));
  if (th < 0) { ids = [b.id, a.id]; [s1, s2] = [s2, s1]; }
  return { dt: 'ang', cus: ids, s1, s2 };
}
function makeDim(picks, w) {
  const isL = k => k.type === 'line', isR = k => k.type === 'circle' || k.type === 'arc';
  const ent = picks.map(h => h.k === 'P' ? { p: h.id } : { k: doc.cu[h.id], id: h.id });
  let d = null;
  if (ent.length === 1) {
    const e = ent[0];
    if (e.k) {
      if (isL(e.k) && !e.k.axis) d = distDim([e.k.a, e.k.b], w);
      else if (e.k.type === 'circle') d = { dt: 'rad', cus: [e.id], dia: true };
      else if (e.k.type === 'arc') d = { dt: 'rad', cus: [e.id], dia: false };
      else if (e.k.type === 'ellipse') {   // カーソルに近い軸 (長軸/短軸) の寸法
        const c = pp(e.k.c), a = pp(e.k.a), A = Math.hypot(a.x - c.x, a.y - c.y) || 1e-9;
        const along = Math.abs(((w.x - c.x) * (a.x - c.x) + (w.y - c.y) * (a.y - c.y)) / A), across = Math.abs((-(w.x - c.x) * (a.y - c.y) + (w.y - c.y) * (a.x - c.x)) / A);
        d = { dt: 'rad', cus: [e.id], dia: true, axis: along >= across ? 'a' : 'b' };
      }
    }
  } else if (ent.length === 2) {
    const [a, b] = ent;
    if (a.p && b.p) { if (a.p !== b.p) d = distDim([a.p, b.p], w); }
    else if (a.p && b.k && isL(b.k)) d = distPLDim(a.p, b.id);
    else if (a.k && isL(a.k) && b.p) d = distPLDim(b.p, a.id);
    else if (a.k && b.k && isL(a.k) && isL(b.k) && a.id !== b.id) d = lineLineDim(a, b, w);
    else if (a.p && b.k && isR(b.k)) d = distDim([a.p, b.k.c], w);
    else if (a.k && isR(a.k) && b.p) d = distDim([b.p, a.k.c], w);
    else if (a.k && b.k && isR(a.k) && isR(b.k) && a.id !== b.id) d = distDim([a.k.c, b.k.c], w);
  }
  if (!d) return null;
  d.type = 'dim';
  d.value = 1; d.value = Math.abs(measureNow(d));
  if (d.dt === 'ang') d.value = wrap2(measureNow(d));
  const an = dimAnchor(d);
  d.off = { x: w.x - an.x, y: w.y - an.y };
  return d;
}
function commitDim(d, txt) {
  const v = evalExpr(txt, dimScope());
  if (!isFinite(v) || (!isAng(d) && v <= 0)) { toast('値が正しくありません'); return false; }
  return act(() => {
    d.name = 'd' + (++doc.dn);
    const before = dofNow();
    addCons(d);
    if (dofNow() >= before) { d.driven = true; toast('すでに拘束されているため、参照寸法 ( ) になりました'); }
    else d.expr = txt;
  });
}
function editDim(c) {
  if (c.driven) { toast('参照寸法は編集できません'); return; }
  const G = dimGeom(c), [sx, sy] = w2s(G.label.x, G.label.y);
  askValue(sx - 40, sy + 12, c.expr != null ? c.expr : fmtNum(dimDisp(c)), c.name, txt => {
    const v = evalExpr(txt, dimScope());
    if (!isFinite(v) || (!isAng(c) && v <= 0)) { toast('値が正しくありません'); return; }
    act(() => { c.expr = txt; });
  });
}

/* ---------- 拘束の適用 ---------- */
// 端点を共有している曲線どうしなら、その点の id を返す
function sharedEndpoint(k1, k2) {
  const ends = k => k.type === 'line' ? [k.a, k.b] : k.type === 'arc' ? [k.s, k.e] : [];
  for (const p of ends(k1)) for (const q of ends(k2)) if (p === q || dist2(pp(p), pp(q)) < 1e-6) return p;
  return null;
}
function makeTangent(i1, i2) {
  let k1 = doc.cu[i1], k2 = doc.cu[i2];
  if (k1.type !== 'line' && k2.type === 'line') { [i1, i2] = [i2, i1]; [k1, k2] = [k2, k1]; }
  { const sh = (k1.type === 'line' || k1.type === 'arc') && k2.type === 'arc' ? sharedEndpoint(k1, k2) : null;   // 端点で接する場合は、退化しない式を使う
    if (sh != null) return { type: 'tangentAt', pts: [sh], cus: [i1, i2] }; }
  if (k1.type === 'line') return { type: 'tangent', cus: [i1, i2], sg: sign(leftDist(pp(k2.c), k1)) };
  const d = dist2(pp(k1.c), pp(k2.c)), r1 = curveR(k1), r2 = curveR(k2);
  let a = 1, b = 1;
  if (Math.abs(d - Math.abs(r1 - r2)) < Math.abs(d - (r1 + r2))) { if (r1 >= r2) { a = 1; b = -1; } else { a = -1; b = 1; } }
  return { type: 'tangent', cus: [i1, i2], k1: a, k2: b };
}
function consTry(type, picks) {
  const P = picks.filter(h => h.k === 'P'), Cs = picks.filter(h => h.k === 'C');
  const K = Cs.map(h => doc.cu[h.id]), n = picks.length;
  const isL = k => k && k.type === 'line', isR = k => k && (k.type === 'circle' || k.type === 'arc');
  const add = o => { act(() => addCons(o)); return 'done'; };
  const two = (ok, o) => (Cs[0].id !== Cs[1].id && ok) ? add(o) : 'bad';
  switch (type) {
    case 'coincident':
      if (P.length >= 2) return P[0].id === P[1].id ? 'bad' : add({ type: 'coincident', pts: [P[0].id, P[1].id] });
      if (P.length === 1 && Cs.length === 1) return (K[0].type === 'point' || K[0].type === 'spline' || K[0].type === 'cspline') ? 'bad' : add({ type: 'pointOn', pts: [P[0].id], cus: [Cs[0].id] });
      return n >= 2 ? 'bad' : 'more';
    case 'collinear': case 'parallel': case 'perpendicular':
      if (P.length) return 'bad';
      if (n < 2) return isL(K[0]) ? 'more' : 'bad';
      return two(isL(K[1]), { type, cus: [Cs[0].id, Cs[1].id] });
    case 'equal':
      if (P.length) return 'bad';
      if (n < 2) return isL(K[0]) || isR(K[0]) ? 'more' : 'bad';
      return two((isL(K[0]) && isL(K[1])) || (isR(K[0]) && isR(K[1])), { type, cus: [Cs[0].id, Cs[1].id] });
    case 'concentric':
      if (P.length) return 'bad';
      if (n < 2) return isR(K[0]) ? 'more' : 'bad';
      return two(isR(K[1]), { type, pts: [K[0].c, K[1].c] });
    case 'midpoint':
      if (n < 2) return 'more';
      return P.length === 1 && isL(K[0]) ? add({ type, pts: [P[0].id], cus: [Cs[0].id] }) : 'bad';
    case 'fix': {
      const ids = P.length ? [P[0].id] : (K[0].axis ? [] : cuPts(K[0]));
      if (!ids.length) return 'bad';
      const ex = Object.values(doc.cons).filter(c => c.type === 'fix' && !c.hid && ids.includes(c.pts[0]));
      act(() => {
        if (ex.length >= ids.length) ex.forEach(c => delete doc.cons[c.id]);
        else for (const id of ids) if (!ex.some(c => c.pts[0] === id)) addCons({ type: 'fix', pts: [id], x: pp(id).x, y: pp(id).y });
      });
      return 'done';
    }
    case 'hv': {
      let a, b;
      if (n === 1 && isL(K[0]) && !K[0].axis) { a = K[0].a; b = K[0].b; }
      else if (P.length === 2 && P[0].id !== P[1].id) { a = P[0].id; b = P[1].id; }
      else return n === 1 && P.length === 1 ? 'more' : 'bad';
      const dx = Math.abs(pp(b).x - pp(a).x), dy = Math.abs(pp(b).y - pp(a).y);
      return add({ type: dx >= dy ? 'horizontal' : 'vertical', pts: [a, b] });
    }
    case 'tangent':
      if (P.length) return 'bad';
      if (n < 2) return isL(K[0]) || isR(K[0]) ? 'more' : 'bad';
      if (Cs[0].id === Cs[1].id || (isL(K[0]) && isL(K[1]))) return 'bad';
      return add(makeTangent(Cs[0].id, Cs[1].id));
    case 'symmetric':
      if (n < 3) return 'more';
      return P.length === 2 && isL(K[0]) ? add({ type, pts: [P[0].id, P[1].id], cus: [Cs[0].id] }) : 'bad';
  }
  return 'bad';
}
const CONS_HINT = {
  coincident: '点と点、または点と曲線を選択', collinear: '同一線上にする2本の線分を選択', concentric: '同心にする2つの円/円弧を選択',
  midpoint: '点と線分を選択', fix: '固定する点または図形を選択 (もう一度で解除)', parallel: '平行にする2本の線分を選択',
  perpendicular: '垂直にする2本の線分を選択', hv: '線分、または2点を選択 (水平/垂直を自動判定)', tangent: '正接にする線分と円/円弧、または円弧同士を選択',
  equal: '等しくする2つの線分、または2つの円/円弧を選択', symmetric: '2点と対称軸の線分を選択',
};

/* ---------- ツール ---------- */
const TOOLS = {};
let spaceDown = false, panning = null, lastMouse = { sx: 0, sy: 0 };

/* --- 選択 --- */
TOOLS.select = () => {
  let drag = null;
  const W = 0.2;
  function dragSolve(tg) {
    const ctx = Solver.buildCtx(doc), eqs = Solver.buildEqs(ctx), soft = [];
    for (const t of tg) {
      if (t.pt) { const i = ctx.pi[t.pt]; soft.push(Solver.softEq(ctx, i, t.x, W), Solver.softEq(ctx, i + 1, t.y, W)); }
      else soft.push(Solver.softEq(ctx, ctx.ri[t.r], t.v, W));
    }
    Solver.solve(ctx, eqs.concat(soft), { maxIt: 30 });
    const r = Solver.solve(ctx, eqs, { maxIt: 60 });
    if (r.ok) Solver.writeBack(ctx);
    return r.ok;
  }
  return {
    hint: () => 'クリックで選択 / ドラッグで移動 / 枠選択 (左→右: 内包, 右→左: 交差) / Shift: 追加 / Del: 削除 / ダブルクリック: 寸法編集',
    move(sx, sy) {
      if (drag) return doDrag(sx, sy);
      const h = pick(sx, sy);
      if ((h ? h.k + h.id : null) !== hk()) { S.hover = h; requestDraw(); }
    },
    down(sx, sy, e) {
      const h = pick(sx, sy);
      if (h) {
        const key = h.k + h.id;
        if (e.shiftKey) { S.sel.has(key) ? S.sel.delete(key) : S.sel.add(key); return; }
        if (!S.sel.has(key)) { S.sel.clear(); S.sel.add(key); }
        drag = { sx0: sx, sy0: sy, w0: s2w(sx, sy), snap0: snapshot(), moved: false, h };
        if (h.k === 'K') { const c = doc.cons[h.id]; if (c && c.type === 'dim') drag.type = 'dim', drag.c = c; else drag = null; }
        else if (h.k === 'C' && doc.cu[h.id].axis) drag = null;
        else if (h.k === 'C' && doc.cu[h.id].type === 'circle' && S.sel.size === 1) drag.type = 'radius';
        else {
          drag.type = 'move';
          drag.movers = pointsOfSel().filter(p => !HIDDEN_PTS.has(p) && p !== 1);
          drag.orig = drag.movers.map(p => ({ x: pp(p).x, y: pp(p).y }));
        }
      } else {
        if (!e.shiftKey) S.sel.clear();
        drag = { type: 'box', sx0: sx, sy0: sy };
        S.box = { x0: sx, y0: sy, x1: sx, y1: sy };
      }
    },
    up(sx, sy, e) {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.type === 'box') {
        const b = S.box; S.box = null;
        if (Math.hypot(b.x1 - b.x0, b.y1 - b.y0) > 3) boxSelect(b, e.shiftKey);
        requestDraw(); return;
      }
      if (!d.moved) return;
      if (d.type === 'dim') { pushUndo(d.snap0); afterChange(); return; }
      let extra = null;
      if (d.join) {
        const id = d.movers[0], sn = d.join;
        extra = () => {
          if (sn.pt && sn.pt !== id) addCons({ type: 'coincident', pts: [id, sn.pt] });
          else if (sn.cu && !cuPts(doc.cu[sn.cu]).includes(id)) { addCons({ type: 'pointOn', pts: [id], cus: [sn.cu] }); if (sn.cu2) addCons({ type: 'pointOn', pts: [id], cus: [sn.cu2] }); }
        };
      }
      if (extra) {
        const cur = snapshot();
        try { extra(); } catch (err) { /* ignore */ }
        if (!solveDoc().ok) { doc = JSON.parse(cur); toast('拘束が競合するため結合できませんでした'); }
      }
      pushUndo(d.snap0); afterChange();
    },
    dbl(sx, sy) {
      const h = pick(sx, sy);
      if (h && h.k === 'K') { const c = doc.cons[h.id]; if (c && c.type === 'dim') editDim(c); }
    },
    draw() { if (drag && drag.join) drawSnapMarker(drag.join); },
    cancel() {
      if (drag && drag.moved && drag.snap0 && drag.type !== 'box') { doc = JSON.parse(drag.snap0); afterChange(); }
      drag = null; S.box = null;
    },
  };
  function doDrag(sx, sy) {
    const d = drag;
    if (d.type === 'box') { S.box.x1 = sx; S.box.y1 = sy; requestDraw(); return; }
    const w = s2w(sx, sy);
    if (d.type === 'dim') {
      const an = dimAnchor(d.c); d.c.off = { x: w.x - an.x, y: w.y - an.y }; d.moved = true; requestDraw(); return;
    }
    if (!d.moved && Math.hypot(sx - d.sx0, sy - d.sy0) < 4) return;
    d.moved = true;
    if (d.type === 'radius') {
      const k = doc.cu[d.h.id], c = pp(k.c);
      dragSolve([{ r: k.id, v: Math.max(0.01, Math.hypot(w.x - c.x, w.y - c.y)) }]);
    } else {
      const tg = [];
      d.join = null;
      if (d.movers.length === 1 && d.h.k === 'P') {
        const sn = snapAt(sx, sy, { excl: [d.movers[0]] });
        if (sn.pt || sn.cu) d.join = sn;
        tg.push({ pt: d.movers[0], x: sn.x, y: sn.y });
      } else {
        const dx = w.x - d.w0.x, dy = w.y - d.w0.y;
        d.movers.forEach((p, i) => tg.push({ pt: p, x: d.orig[i].x + dx, y: d.orig[i].y + dy }));
      }
      dragSolve(tg);
    }
    requestDraw();
  }
};
function boxSelect(b, add) {
  const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
  const cross = b.x1 < b.x0;
  const inR = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  if (!add) S.sel.clear();
  for (const id of visiblePts()) { const [x, y] = w2s(pp(id).x, pp(id).y); if (inR(x, y)) S.sel.add('P' + id); }
  for (const id in doc.cu) {
    const k = doc.cu[id]; if (k.axis || k.type === 'point') continue;
    const samples = [];
    if (k.type === 'line') { const a = pp(k.a), b2 = pp(k.b); for (let i = 0; i <= 16; i++) samples.push([a.x + (b2.x - a.x) * i / 16, a.y + (b2.y - a.y) * i / 16]); }
    else if (k.type === 'ellipse' || k.type === 'spline' || k.type === 'cspline') curveSamples(k, pp).forEach(p => samples.push([p.x, p.y]));
    else if (k.type === 'circle') { const c = pp(k.c); for (let i = 0; i < 48; i++) samples.push([c.x + k.r * Math.cos(i * TAU / 48), c.y + k.r * Math.sin(i * TAU / 48)]); }
    else { const ai = arcInfo(k); for (let i = 0; i <= 32; i++) { const a = ai.a0 + ai.sw * i / 32; samples.push([ai.cx + ai.r * Math.cos(a), ai.cy + ai.r * Math.sin(a)]); } }
    const ins = samples.map(s => { const p = w2s(s[0], s[1]); return inR(p[0], p[1]); });
    if (cross ? ins.some(v => v) : ins.every(v => v)) S.sel.add('C' + id);
  }
  for (const h of hitItems) if (h.x >= x0 && h.x + h.w <= x1 && h.y >= y0 && h.y + h.h <= y1) S.sel.add(h.key);
}

/* --- Tab 入力 (描画中に数値で指定) --- */
function addTypedDim(d, text, off) {
  d.type = 'dim'; d.name = d.name || 'd' + (++doc.dn); d.value = 1; d.off = off || { x: 0, y: 0 };
  const m = measureNow(d);
  d.value = isAng(d) ? wrap2(m) : Math.abs(m);
  d.expr = text;
  return addCons(d);
}
function openEntry(fields, onPrev, onCommit) {
  const box = document.getElementById('entry');
  box.innerHTML = '';
  const inputs = fields.map(f => {
    const row = document.createElement('label');
    row.innerHTML = `<span>${f.label}</span><input type="text" spellcheck="false" autocomplete="off"><em>${f.unit || ''}</em>`;
    const inp = row.querySelector('input'); inp.value = f.val;
    box.appendChild(row); return inp;
  });
  box.style.left = Math.max(4, Math.min(CW - 230, lastMouse.sx + 24)) + 'px';
  box.style.top = Math.max(4, Math.min(CH - 30 - fields.length * 30, lastMouse.sy + 24)) + 'px';
  box.classList.add('show'); S.asking = true;
  const vals = () => inputs.map(inp => ({ text: inp.value.trim(), v: evalExpr(inp.value, dimScope()), touched: inp.dataset.t === '1' }));
  const close = () => { box.classList.remove('show'); S.asking = false; S.entryClose = null; };
  S.entryClose = () => { close(); onPrev(null); requestDraw(); };
  inputs.forEach((inp, i) => {
    inp.oninput = () => { inp.dataset.t = '1'; onPrev(vals()); requestDraw(); };
    inp.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Tab') {
        e.preventDefault();
        const n = inputs[(i + (e.shiftKey ? inputs.length - 1 : 1)) % inputs.length]; n.focus(); n.select();
      } else if (e.key === 'Enter') {
        e.preventDefault(); const v = vals();
        if (v.some(x => !isFinite(x.v))) { toast('値が正しくありません'); return; }
        close(); onCommit(v);
      } else if (e.key === 'Escape') { e.preventDefault(); S.entryClose(); }
    };
  });
  onPrev(vals());
  setTimeout(() => { inputs[0].focus(); inputs[0].select(); }, 20);
}

/* --- 線分 --- */
TOOLS.line = () => {
  let start = null, chain0 = null, cur = null, ent = null;
  const reset = () => { start = null; chain0 = null; ent = null; };
  const endOf = () => ent && isFinite(ent.L) && isFinite(ent.th)
    ? { x: start.x + ent.L * Math.cos(ent.th * Math.PI / 180), y: start.y + ent.L * Math.sin(ent.th * Math.PI / 180) } : cur;
  return {
    hint: () => start ? '次の点をクリック / Tab: 長さ・角度を数値入力 / Esc・ダブルクリックで終了' : '始点をクリック',
    move(sx, sy) { cur = snapAt(sx, sy, { from: start }); requestDraw(); },
    down(sx, sy) {
      const s = snapAt(sx, sy, { from: start });
      if (!start) { start = s; return; }
      if (dist2(s, start) < 1e-6 || (s.pt && s.pt === start.pt)) return;
      let a, b;
      const ok = act(() => {
        a = ptFromSnap(start); b = ptFromSnap(s);
        const lid = addCu({ type: 'line', a, b, con: S.constr });
        if (s.perp) addCons({ type: 'perpendicular', cus: [lid, s.perp] });
        if (s.hv === 'h') addCons({ type: 'horizontal', pts: [a, b] });
        else if (s.hv === 'v') addCons({ type: 'vertical', pts: [a, b] });
      });
      if (!ok) return;
      if (chain0 == null) chain0 = a;
      if (b === chain0) { reset(); return; }
      start = { x: pp(b).x, y: pp(b).y, pt: b };
    },
    tab() {
      if (!start || !cur) return;
      const L0 = dist2(start, cur), th0 = wrap2(Math.atan2(cur.y - start.y, cur.x - start.x)) * 180 / Math.PI;
      openEntry([{ label: '長さ', val: fmtNum(L0, 2), unit: 'mm' }, { label: '角度', val: fmtNum(th0, 1), unit: '°' }],
        v => { ent = v ? { L: v[0].v, th: v[1].v } : null; },
        v => {
          const L = v[0].v, th = v[1].v * Math.PI / 180;
          if (!(L > 0)) { toast('長さは正の値にしてください'); ent = null; return; }
          const ex = start.x + L * Math.cos(th), ey = start.y + L * Math.sin(th);
          let a, b;
          const ok = act(() => {
            a = ptFromSnap(start); b = addPt(ex, ey);
            const lid = addCu({ type: 'line', a, b, con: S.constr });
            if (v[0].touched) addTypedDim({ dt: 'dist', pts: [a, b], mode: 'a', sg: 1 }, v[0].text, { x: -Math.sin(th) * 20 / view.s, y: Math.cos(th) * 20 / view.s });
            if (v[1].touched) {
              const m = ((v[1].v % 180) + 180) % 180;
              if (m < 1e-9) addCons({ type: 'horizontal', pts: [a, b] });
              else if (Math.abs(m - 90) < 1e-9) addCons({ type: 'vertical', pts: [a, b] });
              else addTypedDim({ dt: 'angH', cus: [lid] }, v[1].text, { x: 42 / view.s, y: 0 });
            }
          });
          ent = null;
          if (!ok) return;
          if (chain0 == null) chain0 = a;
          start = { x: pp(b).x, y: pp(b).y, pt: b };
        });
    },
    dbl() { reset(); requestDraw(); },
    escape() { if (start) { reset(); return true; } return false; },
    cancel: reset,
    draw() {
      if (start && cur) {
        const e = endOf();
        const a = w2s(start.x, start.y), b = w2s(e.x, e.y);
        g.strokeStyle = COL.under; g.lineWidth = 1.7; g.setLineDash(S.constr ? [7, 4] : []);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.setLineDash([]);
        const L = dist2(start, e), ang = Math.atan2(e.y - start.y, e.x - start.x) * 180 / Math.PI;
        drawTag(fmtNum(L, 2) + ' mm   ∠ ' + fmtNum(wrap2(ang * Math.PI / 180) * 180 / Math.PI, 1) + '°', b[0], b[1]);
      }
      drawSnapMarker(ent ? null : cur);
    },
  };
};

/* --- 長方形 --- */
function makeRect(c1, c2, center, dt) {
  const A = center ? { x: 2 * c1.x - c2.x, y: 2 * c1.y - c2.y } : c1, C = c2;
  if (Math.abs(A.x - C.x) < 1e-6 || Math.abs(A.y - C.y) < 1e-6) return false;
  return act(() => {
    const p0 = center ? addPt(A.x, A.y) : ptFromSnap(A), p2 = ptFromSnap(C);
    const p1 = addPt(C.x, A.y), p3 = addPt(A.x, C.y);
    [[p0, p1], [p1, p2], [p2, p3], [p3, p0]].forEach((l, i) => {
      addCu({ type: 'line', a: l[0], b: l[1], con: S.constr });
      addCons({ type: i % 2 ? 'vertical' : 'horizontal', pts: [l[0], l[1]] });
    });
    if (center) {
      const m = ptFromSnap(c1);
      const d1 = addCu({ type: 'line', a: p0, b: p2, con: true }), d2 = addCu({ type: 'line', a: p1, b: p3, con: true });
      addCons({ type: 'midpoint', pts: [m], cus: [d1] }); addCons({ type: 'midpoint', pts: [m], cus: [d2] });
    }
    if (dt) {
      const s = 22 / view.s;
      if (dt.w) addTypedDim({ dt: 'dist', pts: [p0, p1], mode: 'h', sg: sign(C.x - A.x) }, dt.w, { x: 0, y: C.y > A.y ? -s : s });
      if (dt.h) addTypedDim({ dt: 'dist', pts: [p1, p2], mode: 'v', sg: sign(C.y - A.y) }, dt.h, { x: C.x > A.x ? s : -s, y: 0 });
    }
  });
}
TOOLS.rect = v => {
  if (v === '3pt') return rect3Tool();
  const center = v === 'center';
  let c1 = null, cur = null, ent = null;
  const corner = () => {
    if (ent && isFinite(ent.w) && isFinite(ent.h)) { const f = center ? 0.5 : 1; return { x: c1.x + ent.sx * ent.w * f, y: c1.y + ent.sy * ent.h * f }; }
    return cur;
  };
  return {
    hint: () => c1 ? (center ? '角をクリック' : '対角の点をクリック') + ' / Tab: 幅・高さを数値入力' : (center ? '中心点をクリック' : '1つ目の角をクリック'),
    move(sx, sy) { cur = snapAt(sx, sy); requestDraw(); },
    down(sx, sy) {
      const s = snapAt(sx, sy);
      if (!c1) { c1 = s; return; }
      if (makeRect(c1, s, center)) c1 = null;
    },
    tab() {
      if (!c1 || !cur) return;
      const f = center ? 2 : 1, sx = cur.x >= c1.x ? 1 : -1, sy = cur.y >= c1.y ? 1 : -1;
      openEntry([{ label: '幅', val: fmtNum(Math.abs(cur.x - c1.x) * f, 2), unit: 'mm' }, { label: '高さ', val: fmtNum(Math.abs(cur.y - c1.y) * f, 2), unit: 'mm' }],
        vv => { ent = vv ? { w: vv[0].v, h: vv[1].v, sx, sy } : null; },
        vv => {
          const w = vv[0].v, h = vv[1].v; ent = null;
          if (!(w > 0 && h > 0)) { toast('幅と高さは正の値にしてください'); return; }
          const ff = center ? 0.5 : 1;
          const C = { x: c1.x + sx * w * ff, y: c1.y + sy * h * ff };
          if (makeRect(c1, C, center, { w: vv[0].touched ? vv[0].text : null, h: vv[1].touched ? vv[1].text : null })) c1 = null;
        });
    },
    escape() { if (c1) { c1 = null; ent = null; return true; } return false; },
    cancel() { c1 = null; ent = null; },
    draw() {
      if (c1 && cur) {
        const C = corner();
        const A = center ? { x: 2 * c1.x - C.x, y: 2 * c1.y - C.y } : c1;
        const a = w2s(A.x, A.y), b = w2s(C.x, C.y);
        g.strokeStyle = COL.under; g.lineWidth = 1.7;
        g.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
        drawTag(fmtNum(Math.abs(C.x - A.x), 2) + ' × ' + fmtNum(Math.abs(C.y - A.y), 2) + ' mm', b[0], b[1]);
      }
      drawSnapMarker(ent ? null : cur);
    },
  };
};

/* --- 円 --- */
TOOLS.circle = v => {
  if (v && v !== 'center') return circleVariant(v);
  let c1 = null, cur = null, ent = null;
  const radius = () => ent && isFinite(ent.d) && ent.d > 0 ? ent.d / 2 : dist2(c1, cur);
  return {
    hint: () => c1 ? '半径をクリックで確定 / Tab: 直径を数値入力' : '中心点をクリック',
    move(sx, sy) { cur = snapAt(sx, sy, { noCu: !!c1 }); requestDraw(); },
    down(sx, sy) {
      const s = snapAt(sx, sy, { noCu: !!c1 });
      if (!c1) { c1 = s; return; }
      const r = dist2(c1, s);
      if (r < 1e-6) return;
      if (act(() => { addCu({ type: 'circle', c: ptFromSnap(c1), r, con: S.constr }); })) c1 = null;
    },
    tab() {
      if (!c1 || !cur) return;
      openEntry([{ label: '直径', val: fmtNum(dist2(c1, cur) * 2, 2), unit: 'mm' }],
        vv => { ent = vv ? { d: vv[0].v } : null; },
        vv => {
          const d = vv[0].v; ent = null;
          if (!(d > 0)) { toast('直径は正の値にしてください'); return; }
          if (act(() => {
            const cid = addCu({ type: 'circle', c: ptFromSnap(c1), r: d / 2, con: S.constr });
            addTypedDim({ dt: 'rad', cus: [cid], dia: true }, vv[0].text, { x: d * 0.45, y: d * 0.45 });
          })) c1 = null;
        });
    },
    escape() { if (c1) { c1 = null; ent = null; return true; } return false; },
    cancel() { c1 = null; ent = null; },
    draw() {
      if (c1 && cur) {
        const [cx, cy] = w2s(c1.x, c1.y), r = radius();
        g.strokeStyle = COL.under; g.lineWidth = 1.7; g.setLineDash(S.constr ? [7, 4] : []);
        g.beginPath(); g.arc(cx, cy, r * view.s, 0, TAU); g.stroke(); g.setLineDash([]);
        const b = w2s(cur.x, cur.y);
        g.strokeStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.moveTo(cx, cy); g.lineTo(b[0], b[1]); g.stroke();
        drawTag('⌀ ' + fmtNum(r * 2, 2) + ' mm', b[0], b[1]);
      }
      drawSnapMarker(ent ? null : cur);
    },
  };
};

/* --- 円弧 --- */
function circum(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  const ux = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const uy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { x: ux, y: uy, r: Math.hypot(a.x - ux, a.y - uy) };
}
function arc3(s, e, m) {
  const c = circum(s, e, m); if (!c) return null;
  const as = Math.atan2(s.y - c.y, s.x - c.x), ae = Math.atan2(e.y - c.y, e.x - c.x), am = Math.atan2(m.y - c.y, m.x - c.x);
  return { c, a0: wrap2(am - as) <= wrap2(ae - as) ? as : ae, sw: wrap2(am - as) <= wrap2(ae - as) ? wrap2(ae - as) : wrap2(as - ae), swapped: wrap2(am - as) > wrap2(ae - as) };
}
TOOLS.arc = v => {
  if (v === 'tan') return tanArcTool();
  const center = v === 'center';
  let p = [], cur = null, acc = 0, lastA = null, ent = null, rtext = null;
  const ang = (c, s) => Math.atan2(s.y - c.y, s.x - c.x);
  const sweepNow = () => ent && isFinite(ent.sw) ? ent.sw : acc;
  function create3(a, rt) {
    return act(() => {
      const sp = ptFromSnap(p[0]), ep = ptFromSnap(p[1]), cp = addPt(a.c.x, a.c.y);
      const id = a.swapped ? newArc(cp, ep, sp, S.constr) : newArc(cp, sp, ep, S.constr);
      if (rt) addTypedDim({ dt: 'rad', cus: [id], dia: false }, rt, { x: a.c.r * 0.7, y: a.c.r * 0.7 });
    });
  }
  function createC(c, st, r, a0, sw, rt) {
    const ea = a0 + sw, ex = c.x + r * Math.cos(ea), ey = c.y + r * Math.sin(ea);
    return act(() => {
      const cp = ptFromSnap(c), sp = st.pt || st.cu ? ptFromSnap(st) : addPt(st.x, st.y), ep = addPt(ex, ey);
      const id = sw > 0 ? newArc(cp, sp, ep, S.constr) : newArc(cp, ep, sp, S.constr);
      if (rt) addTypedDim({ dt: 'rad', cus: [id], dia: false }, rt, { x: r * 0.7, y: r * 0.7 });
    });
  }
  return {
    hint: () => (center ? (['中心点をクリック', '始点(半径)をクリック', '終点をクリック (マウスの回転方向が円弧の向き)'][p.length])
      : (['始点をクリック', '終点をクリック', '円弧上の点をクリック'][p.length])) + (p.length >= (center ? 1 : 2) ? ' / Tab: 数値入力' : ''),
    move(sx, sy) {
      cur = snapAt(sx, sy, { noCu: center && p.length === 2 });
      if (center && p.length === 2) {
        const a = ang(p[0], cur);
        if (lastA != null) { let d = Solver.wrapPi(a - lastA); acc = Math.max(-TAU + 0.02, Math.min(TAU - 0.02, acc + d)); }
        lastA = a;
      }
      requestDraw();
    },
    down(sx, sy) {
      const s = snapAt(sx, sy, { noCu: center && p.length === 2 });
      if (p.length < 2) { p.push(s); if (center && p.length === 2) { acc = 0; lastA = ang(p[0], p[1]); } return; }
      if (center) {
        const c = p[0], st = p[1], r = dist2(c, st), a0 = ang(c, st);
        if (r < 1e-6 || Math.abs(acc) < 0.01) return;
        if (createC(c, st, r, a0, acc, rtext)) { p = []; rtext = null; }
      } else {
        const a = arc3(p[0], p[1], s);
        if (!a) { toast('3点が一直線上にあるため円弧を作れません'); return; }
        if (create3(a, null)) p = [];
      }
    },
    tab() {
      if (!cur) return;
      if (center && p.length === 1) {            // 半径 + 開始角
        const c = p[0];
        openEntry([{ label: '半径', val: fmtNum(dist2(c, cur), 2), unit: 'mm' }, { label: '開始角', val: fmtNum(wrap2(ang(c, cur)) * 180 / Math.PI, 1), unit: '°' }],
          vv => { ent = vv ? { r: vv[0].v, a: vv[1].v, sw: NaN } : null; },
          vv => {
            const r = vv[0].v, a = vv[1].v * Math.PI / 180; ent = null;
            if (!(r > 0)) { toast('半径は正の値にしてください'); return; }
            p.push({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
            acc = 0; lastA = a; rtext = vv[0].touched ? vv[0].text : null;
          });
      } else if (center && p.length === 2) {     // 掃引角
        const c = p[0], st = p[1], r = dist2(c, st), a0 = ang(c, st), dir = acc >= 0 ? 1 : -1;
        openEntry([{ label: '角度', val: fmtNum(Math.abs(acc) * 180 / Math.PI, 1), unit: '°' }],
          vv => { ent = vv ? { sw: dir * vv[0].v * Math.PI / 180 } : null; },
          vv => {
            const sw = dir * vv[0].v * Math.PI / 180; ent = null;
            if (!(Math.abs(sw) > 0.01 && Math.abs(sw) < TAU - 0.01)) { toast('角度は 0°〜360° の範囲にしてください'); return; }
            if (createC(c, st, r, a0, sw, rtext)) { p = []; rtext = null; }
          });
      } else if (!center && p.length === 2) {    // 半径
        const s0 = p[0], e0 = p[1], a = arc3(s0, e0, cur);
        if (!a) return;
        const chord = dist2(s0, e0), mid = { x: (s0.x + e0.x) / 2, y: (s0.y + e0.y) / 2 };
        const nrm = { x: -(e0.y - s0.y) / chord, y: (e0.x - s0.x) / chord };
        const curSide = sign((cur.x - mid.x) * nrm.x + (cur.y - mid.y) * nrm.y);
        const cSide = sign((a.c.x - mid.x) * nrm.x + (a.c.y - mid.y) * nrm.y);
        const build = R => {
          if (!(R >= chord / 2 - 1e-9)) return null;
          const h = Math.sqrt(Math.max(0, R * R - chord * chord / 4));
          const C = { x: mid.x + nrm.x * cSide * h, y: mid.y + nrm.y * cSide * h };
          return arc3(s0, e0, { x: C.x + nrm.x * curSide * R, y: C.y + nrm.y * curSide * R });
        };
        openEntry([{ label: '半径', val: fmtNum(a.c.r, 2), unit: 'mm' }],
          vv => { ent = vv ? { arc: build(vv[0].v) } : null; },
          vv => {
            ent = null;
            const a2 = build(vv[0].v);
            if (!a2) { toast('半径が小さすぎます (弦の半分以上が必要です)'); return; }
            if (create3(a2, vv[0].touched ? vv[0].text : null)) p = [];
          });
      }
    },
    escape() { if (p.length) { p = []; ent = null; rtext = null; return true; } return false; },
    cancel() { p = []; ent = null; rtext = null; },
    draw() {
      g.strokeStyle = COL.under; g.lineWidth = 1.7; g.setLineDash(S.constr ? [7, 4] : []);
      if (cur) {
        if (center && p.length === 1) {
          const c = p[0], a = w2s(c.x, c.y);
          const e = ent && isFinite(ent.r) ? { x: c.x + ent.r * Math.cos(ent.a * Math.PI / 180), y: c.y + ent.r * Math.sin(ent.a * Math.PI / 180) } : cur;
          const b = w2s(e.x, e.y);
          g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
          drawTag('R ' + fmtNum(dist2(c, e), 2), b[0], b[1]);
        } else if (center && p.length === 2) {
          const c = p[0], r = dist2(c, p[1]), a0 = ang(c, p[1]), [cx, cy] = w2s(c.x, c.y), sw = sweepNow();
          g.beginPath(); g.arc(cx, cy, r * view.s, -a0, -(a0 + sw), sw > 0); g.stroke();
          drawTag('∠ ' + fmtNum(Math.abs(sw) * 180 / Math.PI, 1) + '°', ...w2s(cur.x, cur.y));
        } else if (!center && p.length === 1) {
          const a = w2s(p[0].x, p[0].y), b = w2s(cur.x, cur.y);
          g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        } else if (!center && p.length === 2) {
          const a = ent && ent.arc ? ent.arc : arc3(p[0], p[1], cur);
          if (a) {
            const [cx, cy] = w2s(a.c.x, a.c.y);
            g.beginPath(); g.arc(cx, cy, a.c.r * view.s, -a.a0, -(a.a0 + a.sw), true); g.stroke();
            drawTag('R ' + fmtNum(a.c.r, 2), ...w2s(cur.x, cur.y));
          }
        }
      }
      g.setLineDash([]);
      drawSnapMarker(ent ? null : cur);
    },
  };
};

/* --- 点 --- */
TOOLS.point = () => {
  let cur = null;
  return {
    hint: () => '点を置く位置をクリック',
    move(sx, sy) { cur = snapAt(sx, sy); requestDraw(); },
    down(sx, sy) {
      const s = snapAt(sx, sy);
      if (s.pt) return;
      act(() => { addCu({ type: 'point', p: ptFromSnap(s), con: false }); });
    },
    cancel() { cur = null; },
    draw() { drawSnapMarker(cur); },
  };
};

/* --- フィレット --- */
function filletLines(i1, i2, r) {
  const k1 = doc.cu[i1], k2 = doc.cu[i2];
  const same = (p, q) => p === q || dist2(pp(p), pp(q)) < 1e-6;
  let P1 = null, P2 = null, f1, f2;
  for (const a of ['a', 'b']) for (const b of ['a', 'b']) if (same(k1[a], k2[b])) { P1 = k1[a]; P2 = k2[b]; f1 = a; f2 = b; }
  if (P1 == null) { toast('2本の線分が端点で接していません'); return false; }
  const O1 = k1[f1 === 'a' ? 'b' : 'a'], O2 = k2[f2 === 'a' ? 'b' : 'a'];
  const p = pp(P1), o1 = pp(O1), o2 = pp(O2);
  const L1 = dist2(p, o1), L2 = dist2(p, o2);
  const u = { x: (o1.x - p.x) / L1, y: (o1.y - p.y) / L1 }, v = { x: (o2.x - p.x) / L2, y: (o2.y - p.y) / L2 };
  const phi = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)));
  if (phi < 1e-3 || phi > Math.PI - 1e-3) { toast('2本の線分が平行なためフィレットできません'); return false; }
  const t = r / Math.tan(phi / 2);
  if (t >= L1 - 1e-6 || t >= L2 - 1e-6) { toast('半径が大きすぎます'); return false; }
  const ta = { x: p.x + u.x * t, y: p.y + u.y * t }, tb = { x: p.x + v.x * t, y: p.y + v.y * t };
  let bx = u.x + v.x, by = u.y + v.y; const bl = Math.hypot(bx, by); bx /= bl; by /= bl;
  const cd = r / Math.sin(phi / 2), ctr = { x: p.x + bx * cd, y: p.y + by * cd };
  return act(() => {
    const A = addPt(ta.x, ta.y), B = addPt(tb.x, tb.y), Cc = addPt(ctr.x, ctr.y);
    k1[f1] = A; k2[f2] = B;
    for (const c of Object.values(doc.cons)) {
      if (c.type !== 'horizontal' && c.type !== 'vertical') continue;
      if (c.pts.includes(P1) && c.pts.includes(O1)) c.pts = c.pts.map(x => x === P1 ? A : x);
      else if (c.pts.includes(P2) && c.pts.includes(O2)) c.pts = c.pts.map(x => x === P2 ? B : x);
    }
    const crs = (ta.x - ctr.x) * (tb.y - ctr.y) - (ta.y - ctr.y) * (tb.x - ctr.x);
    const arcId = newArc(Cc, crs > 0 ? A : B, crs > 0 ? B : A, false);
    addCons({ type: 'tangent', cus: [i1, arcId], sg: sign(leftDist(ctr, k1)) });
    addCons({ type: 'tangent', cus: [i2, arcId], sg: sign(leftDist(ctr, k2)) });
    addCons({ type: 'dim', dt: 'rad', cus: [arcId], dia: false, value: r, expr: String(r), name: 'd' + (++doc.dn), off: { x: -bx * r * 1.8, y: -by * r * 1.8 } });
  });
}
TOOLS.fillet = () => {
  let first = null;
  const isL = k => k.type === 'line' && !k.axis;
  const go = (i1, i2, sx, sy) => {
    askValue(sx, sy, S.filletR || '5', '半径', txt => {
      const r = evalExpr(txt, dimScope());
      if (!isFinite(r) || r <= 0) { toast('半径が正しくありません'); return; }
      S.filletR = txt; filletLines(i1, i2, r); first = null;
    }, () => { first = null; });
  };
  return {
    hint: () => first ? '2本目の線分を選択' : 'フィレットする2本の線分、または角の点を選択',
    move(sx, sy) { S.hover = pick(sx, sy, { noK: true, filter: isL }); requestDraw(); },
    down(sx, sy) {
      const h = pick(sx, sy, { noK: true, filter: isL });
      if (!h) return;
      if (h.k === 'P') {
        const ls = Object.values(doc.cu).filter(k => isL(k) && (k.a === h.id || k.b === h.id));
        if (ls.length === 2) go(ls[0].id, ls[1].id, sx, sy);
        return;
      }
      if (first == null) { first = h.id; S.sel.clear(); S.sel.add('C' + h.id); }
      else if (h.id !== first) { S.sel.clear(); go(first, h.id, sx, sy); }
    },
    escape() { if (first != null) { first = null; S.sel.clear(); return true; } return false; },
    cancel() { first = null; S.sel.clear(); },
  };
};

/* --- トリム --- */
function trimPlan(k, w) {
  const cuts = [];
  for (const o of Object.values(doc.cu)) {
    if (o.id === k.id || o.axis || o.type === 'point') continue;
    for (const p of curveIntersections(k, o)) cuts.push({ x: p.x, y: p.y, w: o.id });
  }
  const eps = 1e-6;
  const merge = list => { const out = []; for (const c of list) if (!out.length || Math.abs(c.u - out[out.length - 1].u) > 1e-7) out.push(c); return out; };
  if (k.type === 'line') {
    const a = pp(k.a), b = pp(k.b), dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-12;
    cuts.forEach(c => c.u = ((c.x - a.x) * dx + (c.y - a.y) * dy) / L2);
    const ts = merge(cuts.filter(c => c.u > eps && c.u < 1 - eps).sort((p, q) => p.u - q.u));
    const uq = Math.max(0, Math.min(1, ((w.x - a.x) * dx + (w.y - a.y) * dy) / L2));
    let lo = null, hi = null;
    for (const c of ts) { if (c.u <= uq) lo = c; else { hi = c; break; } }
    return { kind: 'line', k, ts, lo, hi };
  }
  const c0 = pp(k.c), ai = k.type === 'arc' ? arcInfo(k) : { cx: c0.x, cy: c0.y, r: k.r, a0: 0, sw: TAU };
  cuts.forEach(c => c.u = wrap2(Math.atan2(c.y - ai.cy, c.x - ai.cx) - ai.a0));
  const uq = wrap2(Math.atan2(w.y - ai.cy, w.x - ai.cx) - ai.a0);
  if (k.type === 'circle') {
    const ts = merge(cuts.sort((p, q) => p.u - q.u));
    if (ts.length < 2) return { kind: 'delete', k, ts, ai };
    let lo = null, hi = null;
    for (const c of ts) { if (c.u <= uq) lo = c; else if (!hi) hi = c; }
    if (!lo) lo = ts[ts.length - 1];
    if (!hi) hi = ts[0];
    return { kind: 'circle', k, ts, lo, hi, ai };
  }
  const ts = merge(cuts.filter(c => c.u > 1e-6 && c.u < ai.sw - 1e-6).sort((p, q) => p.u - q.u));
  let lo = null, hi = null;
  for (const c of ts) { if (c.u <= uq) lo = c; else { hi = c; break; } }
  return { kind: 'arc', k, ts, lo, hi, ai };
}
function cutPoint(c) {   // 切断位置の点を用意 (既存の点があれば共有)
  for (const id in doc.cu) {
    if (+id === c.w || id == c.w) {
      for (const p of cuPts(doc.cu[id])) if (!HIDDEN_PTS.has(p) && dist2(pp(p), c) < 1e-6) return p;
    }
  }
  const id = addPt(c.x, c.y);
  addCons({ type: 'pointOn', pts: [id], cus: [c.w] });
  return id;
}
function doTrim(pl) {
  const k = pl.k;
  act(() => {
    if (pl.kind === 'delete' || (pl.kind === 'line' && !pl.ts.length) || (pl.kind === 'arc' && !pl.ts.length)) { delete doc.cu[k.id]; return; }
    if (pl.kind === 'line') {
      if (pl.lo && pl.hi) {
        const oldB = k.b, X1 = cutPoint(pl.lo), X2 = cutPoint(pl.hi);
        k.b = X1; addCu({ type: 'line', a: X2, b: oldB, con: k.con });
        for (const c of Object.values(doc.cons)) if ((c.type === 'horizontal' || c.type === 'vertical') && c.pts.includes(k.a) && c.pts.includes(oldB)) {
          c.pts = [k.a, X1]; addCons({ type: c.type, pts: [X2, oldB] });
        }
      } else if (pl.lo) k.b = cutPoint(pl.lo);
      else if (pl.hi) k.a = cutPoint(pl.hi);
    } else if (pl.kind === 'arc') {
      if (pl.lo && pl.hi) {
        const oldE = k.e, X1 = cutPoint(pl.lo), X2 = cutPoint(pl.hi);
        k.e = X1; newArc(k.c, X2, oldE, k.con);
      } else if (pl.lo) k.e = cutPoint(pl.lo);
      else if (pl.hi) k.s = cutPoint(pl.hi);
    } else if (pl.kind === 'circle') {
      const s = cutPoint(pl.hi), e = cutPoint(pl.lo);
      const aid = newArc(k.c, s, e, k.con);
      delete doc.cu[k.id];
      for (const c of Object.values(doc.cons)) if (c.cus) c.cus = c.cus.map(i => i === k.id ? aid : i);
    }
  });
}
function trimSegment(pl) {   // プレビュー用: 削除される区間
  if (pl.kind === 'line') {
    const a = pp(pl.k.a), b = pp(pl.k.b), f = pl.lo ? pl.lo : a, t = pl.hi ? pl.hi : b;
    return { line: [pl.ts.length ? f : a, pl.ts.length ? t : b] };
  }
  const ai = pl.ai;
  if (pl.kind === 'delete') return { arc: [ai.cx, ai.cy, ai.r, 0, TAU] };
  if (pl.kind === 'circle') { const a0 = ai.a0 + pl.lo.u, sw = wrap2(pl.hi.u - pl.lo.u); return { arc: [ai.cx, ai.cy, ai.r, a0, sw] }; }
  const u0 = pl.lo ? pl.lo.u : 0, u1 = pl.hi ? pl.hi.u : ai.sw;
  return { arc: [ai.cx, ai.cy, ai.r, ai.a0 + u0, u1 - u0] };
}
TOOLS.trim = () => {
  let pl = null;
  return {
    hint: () => '削除する部分をクリック (他の曲線との交点までを切り取ります)',
    move(sx, sy) {
      const h = pick(sx, sy, { noK: true, noP: true, filter: k => !k.axis && (k.type === 'line' || k.type === 'circle' || k.type === 'arc') });
      S.hover = null; pl = null;
      if (h) pl = trimPlan(doc.cu[h.id], s2w(sx, sy));
      requestDraw();
    },
    down(sx, sy) {
      const h = pick(sx, sy, { noK: true, noP: true, filter: k => !k.axis && (k.type === 'line' || k.type === 'circle' || k.type === 'arc') });
      if (!h) return;
      doTrim(trimPlan(doc.cu[h.id], s2w(sx, sy))); pl = null;
    },
    cancel() { pl = null; },
    draw() {
      if (!pl) return;
      const sg = trimSegment(pl);
      g.strokeStyle = '#e03131'; g.lineWidth = 3.4; g.lineCap = 'round'; g.beginPath();
      if (sg.line) { const a = w2s(sg.line[0].x, sg.line[0].y), b = w2s(sg.line[1].x, sg.line[1].y); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
      else { const [cx, cy] = w2s(sg.arc[0], sg.arc[1]); g.arc(cx, cy, sg.arc[2] * view.s, -sg.arc[3], -(sg.arc[3] + sg.arc[4]), true); }
      g.stroke();
    },
  };
};

/* --- ミラー --- */
function mirrorDo(curveIds, axisId) {
  const ax = doc.cu[axisId], a = pp(ax.a), b = pp(ax.b);
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
  const refl = p => { const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, fx = a.x + dx * t, fy = a.y + dy * t; return { x: 2 * fx - p.x, y: 2 * fy - p.y, d: Math.hypot(p.x - fx, p.y - fy) }; };
  return act(() => {
    const map = {};
    const m = id => {
      if (map[id] != null) return map[id];
      const r = refl(pp(id));
      if (r.d < 1e-7) return map[id] = id;
      const nid = addPt(r.x, r.y);
      addCons({ type: 'symmetric', pts: [id, nid], cus: [axisId] });
      return map[id] = nid;
    };
    for (const cid of curveIds) {
      const k = doc.cu[cid]; if (!k || k.axis) continue;
      if (k.type === 'line') addCu({ type: 'line', a: m(k.a), b: m(k.b), con: k.con });
      else if (k.type === 'circle') { const n = addCu({ type: 'circle', c: m(k.c), r: k.r, con: k.con }); addCons({ type: 'equal', cus: [cid, n] }); }
      else if (k.type === 'arc') newArc(m(k.c), m(k.e), m(k.s), k.con);
      else if (k.type === 'point') addCu({ type: 'point', p: m(k.p), con: false });
      else if (k.type === 'ellipse') addCu({ type: 'ellipse', c: m(k.c), a: m(k.a), r: k.r, con: k.con });
      else if (k.type === 'spline' || k.type === 'cspline') addCu({ type: k.type, pts: k.pts.map(m), closed: k.closed, con: k.con });
    }
  });
}
TOOLS.mirror = () => {
  let items = [], phase = 0;
  const lines = () => [...S.sel].filter(k => k[0] === 'C' && !doc.cu[k.slice(1)].axis).map(k => +k.slice(1));
  if (lines().length) { items = lines(); phase = 1; }
  return {
    hint: () => phase === 0 ? 'ミラーする図形を選択し、Enter で確定' : '対称軸にする線分をクリック',
    move(sx, sy) { S.hover = pick(sx, sy, { noK: true, only: 'C' }); requestDraw(); },
    down(sx, sy, e) {
      const h = pick(sx, sy, { noK: true, only: 'C' });
      if (!h) return;
      if (phase === 0) { const key = 'C' + h.id; S.sel.has(key) ? S.sel.delete(key) : S.sel.add(key); return; }
      if (doc.cu[h.id].type !== 'line') { toast('対称軸には線分を選んでください'); return; }
      if (items.includes(h.id)) { toast('対称軸は、ミラー対象以外の線分を選んでください'); return; }
      mirrorDo(items, h.id); S.sel.clear(); setTool('select');
    },
    key(e) {
      if (e.key === 'Enter' && phase === 0) {
        items = lines();
        if (!items.length) { toast('先に図形を選択してください'); return true; }
        phase = 1; S.sel.clear(); items.forEach(i => S.sel.add('C' + i)); return true;
      }
      return false;
    },
    cancel() {},
  };
};

/* --- 拘束 --- */
TOOLS.cons = type => {
  let picks = [];
  return {
    hint: () => CONS_HINT[type] + (picks.length ? ` (${picks.length}個選択済み)` : ''),
    move(sx, sy) { S.hover = pick(sx, sy, { noK: true }); requestDraw(); },
    down(sx, sy) {
      const h = pick(sx, sy, { noK: true });
      if (!h) return;
      const key = h.k + h.id;
      if (picks.some(p => p.k + p.id === key)) return;
      picks.push(h); S.sel.add(key);
      const r = consTry(type, picks);
      if (r === 'bad') toast('この組み合わせには適用できません');
      if (r !== 'more') { picks = []; S.sel.clear(); }
    },
    escape() { if (picks.length) { picks = []; S.sel.clear(); return true; } return false; },
    cancel() { picks = []; S.sel.clear(); },
  };
};

/* --- 寸法 --- */
TOOLS.dim = () => {
  let picks = [], tmp = null, cur = null;
  const ready = () => picks.length === 2 || (picks.length === 1 && picks[0].k === 'C' && !doc.cu[picks[0].id].axis && doc.cu[picks[0].id].type !== 'point');
  function place(w, sx, sy) {
    const d = makeDim(picks, w);
    if (!d) { toast('この組み合わせでは寸法を付けられません'); picks = []; S.sel.clear(); return; }
    const G = dimGeom(d), [lx, ly] = w2s(G.label.x, G.label.y);
    askValue(lx - 40, ly + 12, fmtNum(dimDisp(d)), '寸法', txt => { commitDim(d, txt); picks = []; S.sel.clear(); tmp = null; requestDraw(); },
      () => { picks = []; S.sel.clear(); tmp = null; requestDraw(); });
  }
  return {
    hint: () => !picks.length ? '寸法を付ける点・線・円を選択' : (ready() ? '寸法の位置をクリック (2つ目の要素を選ぶと距離・角度寸法になります)' : '2つ目の要素を選択'),
    move(sx, sy) {
      cur = s2w(sx, sy);
      S.hover = pick(sx, sy, { noK: true });
      tmp = ready() ? makeDim(picks, cur) : null;
      requestDraw();
    },
    down(sx, sy) {
      const w = s2w(sx, sy), h = pick(sx, sy, { noK: true });
      const same = h && picks.some(p => p.k === h.k && p.id === h.id);
      if (picks.length === 0) { if (h) { picks.push(h); S.sel.add(h.k + h.id); } return; }
      if (picks.length === 1 && h && !same && makeDim([...picks, h], w)) { picks.push(h); S.sel.add(h.k + h.id); return; }
      if (ready() && !(picks.length === 1 && h && !same && picks[0].k === 'P')) place(w, sx, sy);
      else if (picks.length === 1 && picks[0].k === 'P' && h && !same) { toast('この組み合わせでは寸法を付けられません'); }
    },
    escape() { if (picks.length) { picks = []; S.sel.clear(); tmp = null; return true; } return false; },
    cancel() { picks = []; S.sel.clear(); tmp = null; },
    draw() {
      if (tmp) drawTmpDim(tmp, dimText({ ...tmp, driven: false, expr: null }));
    },
  };
};

/* --- オフセット --- */
function chainOf(startId) {
  const par = {};
  const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (const id in doc.pts) par[id] = +id;
  for (const id in doc.cons) { const c = doc.cons[id]; if (c.type === 'coincident') { const a = find(c.pts[0]), b = find(c.pts[1]); if (a !== b) par[a] = b; } }
  const E = {}, adj = {};
  for (const id in doc.cu) {
    const k = doc.cu[id]; if (k.axis || k.con) continue;
    let n = null;
    if (k.type === 'line') n = [find(k.a), find(k.b)]; else if (k.type === 'arc') n = [find(k.s), find(k.e)];
    if (!n || n[0] === n[1]) continue;
    E[id] = { n }; n.forEach(x => (adj[x] = adj[x] || []).push(+id));
  }
  const k0 = doc.cu[startId];
  if (k0.type === 'circle') return { path: [{ id: startId, fwd: true }], closed: true };
  if (!E[startId]) return null;
  const path = [{ id: +startId, fwd: true }], used = new Set([+startId]);
  let closed = false, node = E[startId].n[1];
  while (adj[node] && adj[node].length === 2) {
    const o = adj[node].find(e => e !== path[path.length - 1].id);
    if (o === path[0].id) { closed = true; break; }
    if (o == null || used.has(o)) break;
    const fwd = E[o].n[0] === node; path.push({ id: o, fwd }); used.add(o); node = fwd ? E[o].n[1] : E[o].n[0];
  }
  if (!closed) {
    node = E[startId].n[0];
    while (adj[node] && adj[node].length === 2) {
      const o = adj[node].find(e => e !== path[0].id);
      if (o == null || used.has(o)) break;
      const fwd = E[o].n[1] === node; path.unshift({ id: o, fwd }); used.add(o); node = fwd ? E[o].n[0] : E[o].n[1];
    }
  }
  return { path, closed };
}
// d: 進行方向の左側を正とするオフセット量
function offsetPlan(ch, d) {
  const edges = ch.path.map(e => {
    const k = doc.cu[e.id];
    if (k.type === 'line') {
      const P0 = pp(e.fwd ? k.a : k.b), P1 = pp(e.fwd ? k.b : k.a), L = dist2(P0, P1) || 1e-9;
      const u = { x: (P1.x - P0.x) / L, y: (P1.y - P0.y) / L }, n = { x: -u.y, y: u.x };
      const a = { x: P0.x + n.x * d, y: P0.y + n.y * d }, b = { x: P1.x + n.x * d, y: P1.y + n.y * d };
      return { k, e, line: true, geo: { t: 'L', ax: a.x, ay: a.y, bx: b.x, by: b.y }, n, P0, P1, kk: 0 };
    }
    const c = pp(k.c), r = curveR(k), fwdCCW = k.type === 'circle' ? true : e.fwd;
    const r2 = fwdCCW ? r - d : r + d;
    return { k, e, line: false, c, r, r2, kk: (fwdCCW ? -1 : 1) * sign(d), geo: { t: 'C', cx: c.x, cy: c.y, r: r2 }, fwdCCW,
      P0: pp(e.fwd ? k.s : k.e), P1: pp(e.fwd ? k.e : k.s) };
  });
  for (const ed of edges) if (!ed.line && !(ed.r2 > 1e-6)) return null;
  const est = (ed, P) => {
    if (ed.line) return { x: P.x + ed.n.x * d, y: P.y + ed.n.y * d };
    const dx = P.x - ed.c.x, dy = P.y - ed.c.y, L = Math.hypot(dx, dy) || 1e-9;
    return { x: ed.c.x + dx / L * ed.r2, y: ed.c.y + dy / L * ed.r2 };
  };
  if (edges.length === 1 && edges[0].k.type === 'circle') return { edges, pts: [], circle: true };
  const m = edges.length, pts = [];
  for (let i = 0; i <= m; i++) {
    if (i === 0 || i === m) {
      if (ch.closed && i === m) { pts.push(pts[0]); continue; }
      if (!ch.closed) { const ed = i === 0 ? edges[0] : edges[m - 1]; pts.push(est(ed, i === 0 ? ed.P0 : ed.P1)); continue; }
    }
    const A = edges[(i - 1 + m) % m], B = edges[i % m], J = A.P1, e0 = est(A, J);
    let best = null, bd = 1e18;
    for (const p of rawInter(A.geo, B.geo)) { const dd = dist2(p, e0); if (dd < bd) { bd = dd; best = p; } }
    pts.push(best || e0);
  }
  if (ch.closed) pts[0] = pts[0] || pts[m];
  if (ch.closed && m > 1) { // 閉じる場所は最後と最初の交点
    const A = edges[m - 1], B = edges[0], e0 = est(A, A.P1); let best = null, bd = 1e18;
    for (const p of rawInter(A.geo, B.geo)) { const dd = dist2(p, e0); if (dd < bd) { bd = dd; best = p; } }
    pts[0] = best || e0; pts[m] = pts[0];
  }
  // 反転(つぶれ)チェック
  for (let i = 0; i < m; i++) {
    const ed = edges[i];
    if (ed.line) {
      const a = pts[i], b = pts[i + 1], ux = ed.P1.x - ed.P0.x, uy = ed.P1.y - ed.P0.y;
      if ((b.x - a.x) * ux + (b.y - a.y) * uy <= 1e-9) return null;
    }
  }
  return { edges, pts };
}
function offsetSignedD(ch, refIdx, w) {
  const e = ch.path[refIdx], k = doc.cu[e.id];
  if (k.type === 'line') {
    const P0 = pp(e.fwd ? k.a : k.b), P1 = pp(e.fwd ? k.b : k.a), L = dist2(P0, P1) || 1e-9;
    return ((P1.x - P0.x) * (w.y - P0.y) - (P1.y - P0.y) * (w.x - P0.x)) / L;
  }
  const c = pp(k.c), r = curveR(k), dd = Math.hypot(w.x - c.x, w.y - c.y);
  return (k.type === 'circle' || e.fwd) ? r - dd : dd - r;
}
function offsetCommit(ch, d) {
  const plan = offsetPlan(ch, d);
  if (!plan) { toast('この距離ではオフセットできません (形状がつぶれます)'); return false; }
  const ad = Math.abs(d);
  return act(() => {
    const ids = plan.circle ? [] : plan.pts.map((p, i) => (ch.closed && i === plan.pts.length - 1) ? null : addPt(p.x, p.y));
    if (ch.closed && !plan.circle) ids[ids.length - 1] = ids[0];
    const newOf = [];
    let driver = plan.edges.findIndex(e => e.line); if (driver < 0) driver = 0;
    let rd = 0, kd = 1;
    const master = 'd' + (++doc.dn);
    plan.edges.forEach((ed, i) => {
      const k = ed.k; let nid;
      if (plan.circle) { nid = addCu({ type: 'circle', c: k.c, r: ed.r2, con: false }); }
      else if (ed.line) {
        nid = addCu({ type: 'line', a: ids[i], b: ids[i + 1], con: false });
        addCons({ type: 'parallel', cus: [k.id, nid] });
      } else {
        nid = ed.e.fwd || k.type === 'circle' ? newArc(k.c, ids[i], ids[i + 1], false) : newArc(k.c, ids[i + 1], ids[i], false);
      }
      newOf.push(nid);
      let text, dim;
      if (ed.line) {
        const sg = sign(leftDist(pp(ids[i]), k));
        dim = { dt: 'distPL', pts: [ids[i]], cus: [k.id], sg };
        text = i === driver ? fmtNum(ad, 4) : master;
      } else {
        dim = { dt: 'rad', cus: [nid], dia: false };
        if (i === driver) text = fmtNum(ed.r2, 4);
        else if (plan.edges[driver].line) text = `${fmtNum(ed.r, 6)}${ed.kk > 0 ? '+' : '-'}${master}`;
        else text = `${fmtNum(ed.r, 6)}+${ed.kk * kd}*(${master}-${fmtNum(rd, 6)})`;
      }
      if (i === driver) {
        if (!ed.line) { rd = ed.r; kd = ed.kk; }
        dim.name = master;
        const o = ed.line ? { x: ed.n.x * d * 0.5, y: ed.n.y * d * 0.5 } : { x: ed.r2 * 0.7, y: ed.r2 * 0.7 };
        addTypedDim(dim, text, o);
      } else { const id = addTypedDim(dim, text, { x: 0, y: 0 }); doc.cons[id].q = 1; doc.cons[id].name = 'o' + doc.cons[id].name.slice(1); }
    });
    // 元の曲線間の正接をコピー
    for (const c of Object.values(doc.cons)) {
      if (c.type !== 'tangent') continue;
      const i1 = ch.path.findIndex(e => e.id === c.cus[0]), i2 = ch.path.findIndex(e => e.id === c.cus[1]);
      if (i1 >= 0 && i2 >= 0 && !plan.circle) { try { addCons(makeTangent(newOf[i1], newOf[i2])); } catch (e) { /* ignore */ } }
    }
  });
}
TOOLS.offset = () => {
  let ch = null, refIdx = 0, d = 0, hoverCh = null;
  const isOk = k => (k.type === 'line' || k.type === 'arc' || k.type === 'circle') && !k.axis && !k.con;
  const setSel = c => { S.sel.clear(); if (c) c.path.forEach(e => S.sel.add('C' + e.id)); };
  const reset = () => { ch = null; d = 0; S.sel.clear(); };
  return {
    hint: () => ch ? 'オフセットする側へマウスを動かしてクリック (距離は数値で指定可)' : 'オフセットする線・円・円弧をクリック (つながった図形をまとめて選択)',
    move(sx, sy) {
      if (!ch) { const h = pick(sx, sy, { noK: true, noP: true, filter: isOk }); S.hover = h; }
      else { d = offsetSignedD(ch, refIdx, s2w(sx, sy)); }
      requestDraw();
    },
    down(sx, sy) {
      if (!ch) {
        const h = pick(sx, sy, { noK: true, noP: true, filter: isOk });
        if (!h) return;
        const c = chainOf(h.id); if (!c) return;
        ch = c; refIdx = c.path.findIndex(e => e.id === h.id); if (refIdx < 0) refIdx = 0;
        d = offsetSignedD(ch, refIdx, s2w(sx, sy)); setSel(ch); return;
      }
      if (Math.abs(d) < 1e-6) return;
      const sgn = sign(d), c0 = ch;
      askValue(sx + 10, sy + 10, fmtNum(Math.abs(d), 3), 'オフセット', txt => {
        const v = evalExpr(txt, dimScope());
        if (!isFinite(v) || v <= 0) { toast('距離が正しくありません'); return; }
        offsetCommit(c0, sgn * v); reset(); requestDraw();
      }, () => {});
    },
    escape() { if (ch) { reset(); return true; } return false; },
    cancel: reset,
    draw() {
      if (!ch || Math.abs(d) < 1e-6) return;
      const plan = offsetPlan(ch, d);
      g.strokeStyle = plan ? '#e8590c' : '#c92a2a'; g.lineWidth = 1.8; g.setLineDash([6, 4]);
      if (plan) {
        g.beginPath();
        if (plan.circle) { const [cx, cy] = w2s(plan.edges[0].c.x, plan.edges[0].c.y); g.arc(cx, cy, plan.edges[0].r2 * view.s, 0, TAU); }
        else plan.edges.forEach((ed, i) => {
          const a = plan.pts[i], b = plan.pts[i + 1];
          if (ed.line) { const A = w2s(a.x, a.y), B = w2s(b.x, b.y); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); }
          else {
            const s0 = ed.e.fwd ? a : b, e0 = ed.e.fwd ? b : a;
            const as = Math.atan2(s0.y - ed.c.y, s0.x - ed.c.x), ae = Math.atan2(e0.y - ed.c.y, e0.x - ed.c.x);
            const [cx, cy] = w2s(ed.c.x, ed.c.y), S0 = w2s(s0.x, s0.y);
            g.moveTo(S0[0], S0[1]); g.arc(cx, cy, ed.r2 * view.s, -as, -ae, true);
          }
        });
        g.stroke();
      }
      g.setLineDash([]);
      drawTag((plan ? '' : '× ') + fmtNum(Math.abs(d), 2) + ' mm', lastMouse.sx, lastMouse.sy);
    },
  };
};

/* --- パターン --- */
function cloneCurves(ids, T, opt) {
  opt = opt || {};
  const pm = {}, cm = {};
  const mp = id => { if (pm[id] == null) { const p = T(pp(id)); pm[id] = addPt(p.x, p.y); } return pm[id]; };
  for (const id of ids) {
    const k = doc.cu[id]; if (!k || k.axis) continue;
    if (k.type === 'line') cm[id] = addCu({ type: 'line', a: mp(k.a), b: mp(k.b), con: k.con });
    else if (k.type === 'circle') cm[id] = addCu({ type: 'circle', c: mp(k.c), r: k.r, con: k.con });
    else if (k.type === 'arc') cm[id] = newArc(mp(k.c), mp(k.s), mp(k.e), k.con);
    else if (k.type === 'point') cm[id] = addCu({ type: 'point', p: mp(k.p), con: false });
    else if (k.type === 'ellipse') cm[id] = addCu({ type: 'ellipse', c: mp(k.c), a: mp(k.a), r: k.r, con: k.con });
    else if (k.type === 'spline' || k.type === 'cspline') cm[id] = addCu({ type: k.type, pts: k.pts.map(mp), closed: k.closed, con: k.con });
    // 形状をソースに固定する (複製が勝手に変形しないように)
    if (cm[id] && k.type !== 'point' && opt.link !== false && (k.type === 'line' || k.type === 'circle' || k.type === 'arc')) {
      addCons({ type: 'equal', cus: [id, cm[id]] });
      if (k.type === 'line') addCons({ type: 'parallel', cus: [id, cm[id]] });
    }
  }
  for (const c of Object.values(doc.cons)) {
    if (c.hid || c.type === 'fix') continue;
    const pts = c.pts || [], cus = c.cus || [];
    if (!pts.length && !cus.length) continue;
    if (!pts.every(p => pm[p] != null) || !cus.every(i => cm[i] != null)) continue;
    if (c.type === 'dim' && c.driven) continue;
    const n = JSON.parse(JSON.stringify(c)); delete n.id;
    n.pts = pts.map(p => pm[p]); n.cus = cus.map(i => cm[i]);
    if (c.type === 'dim') {
      if (opt.link === false) { n.name = 'd' + (++doc.dn); n.expr = fmtNum(dimDisp(c), 6); }
      else { n.q = 1; n.expr = c.name; n.name = 'o' + (++doc.dn); }
    }
    addCons(n);
  }
  return { pm, cm };
}
function patternRect(ids, nx, dx, ny, dy) {
  const ptsOf = [...new Set(ids.flatMap(i => cuPts(doc.cu[i])))];
  const ref = ptsOf[0], s = 20 / view.s;
  return act(() => {
    let mx = null, my = null;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!i && !j) continue;
      const m = cloneCurves(ids, p => ({ x: p.x + i * dx, y: p.y + j * dy }));
      const rp = m.pm[ref];
      const mk = (mode, k, d, master, setMaster) => {
        const dim = { dt: 'dist', pts: [ref, rp], mode, sg: sign(d) };
        if (master == null) { const id = addTypedDim(dim, fmtNum(Math.abs(d), 4), mode === 'h' ? { x: 0, y: -s } : { x: -s, y: 0 }); setMaster(doc.cons[id].name); }
        else { const id = addTypedDim(dim, `${k}*${master}`, { x: 0, y: 0 }); doc.cons[id].q = 1; doc.cons[id].name = 'o' + doc.cons[id].name.slice(1); }
      };
      if (i) mk('h', i, i * dx, mx, n => { mx = n; }); else addCons({ type: 'vertical', pts: [ref, rp] });
      if (j) mk('v', j, j * dy, my, n => { my = n; }); else addCons({ type: 'horizontal', pts: [ref, rp] });
      if (i && j) { /* 水平・垂直の両方を既に付与済み */ }
    }
  });
}
function patternCirc(ids, center, n, totalDeg) {
  const ptsOf = [...new Set(ids.flatMap(i => cuPts(doc.cu[i])))].filter(p => p !== center && dist2(pp(p), pp(center)) > 1e-6);
  if (!ptsOf.length) { toast('回転の基準になる点がありません'); return false; }
  const ref = ptsOf[0], full = Math.abs(totalDeg - 360) < 1e-9;
  const step = full ? TAU / n : totalDeg * Math.PI / 180 / (n - 1), C = pp(center);
  return act(() => {
    const L0 = addCu({ type: 'line', a: center, b: ref, con: true });
    let prev = L0, master = null;
    for (let k = 1; k < n; k++) {
      const a = step * k, cs = Math.cos(a), sn = Math.sin(a);
      const m = cloneCurves(ids, p => ({ x: C.x + (p.x - C.x) * cs - (p.y - C.y) * sn, y: C.y + (p.x - C.x) * sn + (p.y - C.y) * cs }));
      const Lk = addCu({ type: 'line', a: center, b: m.pm[ref], con: true });
      addCons({ type: 'equal', cus: [L0, Lk] });
      const dim = { dt: 'ang', cus: [prev, Lk], s1: 1, s2: 1 };
      if (master == null) { const id = addTypedDim(dim, fmtNum(step * 180 / Math.PI, 4), { x: dist2(pp(ref), C) * 0.5, y: 0 }); master = doc.cons[id].name; }
      else { const id = addTypedDim(dim, master, { x: 0, y: 0 }); doc.cons[id].q = 1; doc.cons[id].name = 'o' + doc.cons[id].name.slice(1); }
      prev = Lk;
    }
  });
}
TOOLS.pattern = v => {
  const circ = v === 'circ';
  let items = [], phase = 0;
  const sel = () => [...S.sel].filter(k => k[0] === 'C' && !doc.cu[k.slice(1)].axis).map(k => +k.slice(1));
  if (sel().length) { items = sel(); phase = 1; }
  const askRect = () => openEntry([
    { label: '数量 X', val: '3' }, { label: '間隔 X', val: '20', unit: 'mm' }, { label: '数量 Y', val: '1' }, { label: '間隔 Y', val: '20', unit: 'mm' }],
    () => {}, vv => {
      const nx = Math.round(vv[0].v), ny = Math.round(vv[2].v);
      if (nx < 1 || ny < 1 || nx * ny < 2 || nx * ny > 400) { toast('数量が正しくありません'); return; }
      patternRect(items, nx, vv[1].v, ny, vv[3].v); S.sel.clear(); setTool('select');
    });
  const askCirc = ctr => openEntry([{ label: '数量', val: '6' }, { label: '全体の角度', val: '360', unit: '°' }], () => {}, vv => {
    const n = Math.round(vv[0].v);
    if (n < 2 || n > 200 || vv[1].v <= 0) { toast('数量・角度が正しくありません'); return; }
    patternCirc(items, ctr, n, vv[1].v); S.sel.clear(); setTool('select');
  });
  let askedRect = false;
  return {
    hint: () => phase === 0 ? 'パターンにする図形を選択し、Enter で確定' : (circ ? '回転の中心になる点をクリック' : 'Tab / Enter で数量と間隔を入力'),
    move(sx, sy) { S.hover = pick(sx, sy, { noK: true, only: phase === 0 ? 'C' : 'P' }); requestDraw(); },
    down(sx, sy) {
      if (phase === 0) { const h = pick(sx, sy, { noK: true, only: 'C' }); if (h) { const key = 'C' + h.id; S.sel.has(key) ? S.sel.delete(key) : S.sel.add(key); } return; }
      if (circ) { const h = pick(sx, sy, { noK: true, only: 'P' }); if (h) askCirc(h.id); }
    },
    tab() { if (phase === 1 && !circ) askRect(); },
    key(e) {
      if (e.key === 'Enter') {
        if (phase === 0) { items = sel(); if (!items.length) { toast('先に図形を選択してください'); return true; } phase = 1; if (!circ) askRect(); return true; }
        if (!circ) { askRect(); return true; }
      }
      return false;
    },
    cancel() {},
  };
};

/* ---------- ツール切り替え ---------- */
function setTool(name, variant, preset) {
  if (S.T && S.T.cancel) S.T.cancel();
  S.box = null; S.hover = null;
  S.tool = name;
  if (variant !== undefined) S.variant[name] = variant;
  const v = S.variant[name];
  if (name === 'cons') S.T = TOOLS.cons(v);
  else S.T = TOOLS[name](v);
  cv.style.cursor = name === 'select' ? 'default' : 'crosshair';
  updateToolbar(); refreshHint(); requestDraw();
}
function refreshHint() { document.getElementById('hint').textContent = S.T && S.T.hint ? S.T.hint() : ''; }
function activateConstraint(type) {
  const picks = [...S.sel].filter(k => k[0] === 'P' || k[0] === 'C').map(k => ({ k: k[0], id: +k.slice(1) }));
  if (picks.length) {
    const r = consTry(type, picks);
    if (r === 'done') { S.sel.clear(); updateAll(); return; }
    if (r === 'bad') toast('選択中の図形には適用できません');
  }
  S.sel.clear();
  setTool('cons', type);
}
function escapeKey() {
  if (S.T && S.T.escape && S.T.escape()) { refreshHint(); requestDraw(); return; }
  const base = S.tab === 'memo' ? 'nselect' : 'select';
  if (S.tool !== base) { setTool(base); return; }
  S.sel.clear(); S.nsel.clear(); updateAll();
}

/* ---------- 入力イベント ---------- */
const evPos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
// --- タッチ: 2本指でピンチ(拡大縮小)+移動、ダブルタップ ---
const touches = new Map();
let gesture = null, gestureLock = false, lastTap = null, pendingDown = null;
// 1本目の指の押下は少し待つ (すぐ2本目が来たらピンチ操作なので、図形の操作を始めない)
function flushDown() {
  if (!pendingDown) return;
  clearTimeout(pendingDown.t); const p = pendingDown; pendingDown = null;
  if (S.T.down) S.T.down(p.sx, p.sy, p.e);
  updateAll(true);
}
function gestureStart() {
  const [a, b] = [...touches.values()];
  gesture = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, s0: view.s, ox0: view.ox, oy0: view.oy };
}
function gestureMove() {
  const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const ns = Math.max(0.05, Math.min(3000, gesture.s0 * d / gesture.d0));
  const wx = (gesture.mid0.x - gesture.ox0) / gesture.s0, wy = (gesture.oy0 - gesture.mid0.y) / gesture.s0;
  view.s = ns; view.ox = mid.x - wx * ns; view.oy = mid.y + wy * ns; requestDraw();
}
cv.addEventListener('pointerdown', e => {
  S.ptype = e.pointerType;
  const [sx, sy] = evPos(e);
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, { x: sx, y: sy });
    if (touches.size >= 2) {
      if (pendingDown) { clearTimeout(pendingDown.t); pendingDown = null; }
      if (!gesture) { if (S.T && S.T.cancel) S.T.cancel(); S.box = null; gestureLock = true; gestureStart(); requestDraw(); }
      return;
    }
    if (gestureLock) return;
  }
  try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 合成イベントなど */ }
  if (S.readonly) {   // 閲覧モード: ドラッグで移動するだけ
    if (e.button === 0 || e.button === 1) { panning = { sx, sy, ox: view.ox, oy: view.oy }; cv.style.cursor = 'grabbing'; e.preventDefault(); }
    return;
  }
  if (S.entryClose) S.entryClose();
  else if (S.asking) { document.getElementById('valbox').querySelector('input').blur(); }
  if (e.button === 1 || (e.button === 0 && spaceDown)) { panning = { sx, sy, ox: view.ox, oy: view.oy }; cv.style.cursor = 'grabbing'; e.preventDefault(); return; }
  if (e.button !== 0) return;
  if (e.pointerType === 'touch') { pendingDown = { sx, sy, e, t: setTimeout(flushDown, 70) }; return; }
  if (S.T.down) S.T.down(sx, sy, e);
  updateAll(true);
});
cv.addEventListener('pointermove', e => {
  const [sx, sy] = evPos(e);
  if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
    touches.set(e.pointerId, { x: sx, y: sy });
    if (touches.size >= 2 && gesture) { gestureMove(); return; }
    if (gestureLock) return;
  }
  if (e.pointerType === 'touch') flushDown();
  lastMouse = { sx, sy };
  const w = s2w(sx, sy);
  document.getElementById('coord').textContent = `X ${w.x.toFixed(2)}   Y ${w.y.toFixed(2)}  mm   グリッド ${gridSteps().minor} mm`;
  if (panning) { view.ox = panning.ox + sx - panning.sx; view.oy = panning.oy + sy - panning.sy; requestDraw(); return; }
  if (!S.readonly && S.T.move) S.T.move(sx, sy, e);
});
function pointerEnd(e, cancelled) {
  const [sx, sy] = evPos(e);
  let wasLocked = false;
  if (e.pointerType === 'touch') {
    wasLocked = gestureLock; touches.delete(e.pointerId);
    if (touches.size < 2) gesture = null;
    if (touches.size === 0) gestureLock = false;
  }
  if (panning) { panning = null; cv.style.cursor = S.readonly ? 'grab' : (spaceDown ? 'grab' : (S.tool === 'select' ? 'default' : 'crosshair')); return; }
  if (wasLocked || cancelled || S.readonly || e.button !== 0) { if (pendingDown) { clearTimeout(pendingDown.t); pendingDown = null; } return; }
  flushDown();
  if (S.T.up) S.T.up(sx, sy, e);
  if (e.pointerType === 'touch') {   // ダブルタップ = ダブルクリック
    const now = Date.now();
    if (lastTap && now - lastTap.t < 350 && Math.hypot(sx - lastTap.x, sy - lastTap.y) < 26) { if (S.T.dbl) S.T.dbl(sx, sy, e); lastTap = null; }
    else lastTap = { t: now, x: sx, y: sy };
  }
  updateAll(true);
}
cv.addEventListener('pointerup', e => pointerEnd(e, false));
cv.addEventListener('pointercancel', e => pointerEnd(e, true));
cv.addEventListener('dblclick', e => { if (S.ptype === 'touch' || S.readonly) return; const [sx, sy] = evPos(e); if (S.T.dbl) S.T.dbl(sx, sy, e); updateAll(true); });
cv.addEventListener('contextmenu', e => { e.preventDefault(); if (S.ptype === 'touch' || S.readonly) return; escapeKey(); });
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const [sx, sy] = evPos(e);
  if (e.shiftKey) { view.ox -= (e.deltaX || e.deltaY); view.oy -= e.deltaX ? e.deltaY : 0; requestDraw(); return; }   // Shift+スクロール: パン
  const mouseWheel = e.deltaMode === 1 || (Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50 && e.deltaX === 0);
  const k = e.ctrlKey ? 0.01 : mouseWheel ? 0.0015 : 0.004;     // ピンチ / マウスホイール / トラックパッドのスクロール
  zoomAt(sx, sy, Math.exp(Math.max(-60, Math.min(60, -e.deltaY)) * k));
}, { passive: false });

window.addEventListener('keydown', e => { if (e.key === 'Escape') e.preventDefault(); }, true);   // Esc でフルスクリーンが解除されないように

const SHORTCUT = { e: ['ellipse'], g: ['polygon'], o: ['offset'], l: ['line'], r: ['rect'], c: ['circle'], a: ['arc'], p: ['point'], d: ['dim'], t: ['trim'], f: ['fillet'], m: ['mirror'] };
window.addEventListener('keydown', e => {
  if (S.asking || S.readonly || document.body.classList.contains('on-home')) return;
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  const k = e.key, mod = e.metaKey || e.ctrlKey;
  if (k === 'Tab') { e.preventDefault(); if (S.T && S.T.tab) S.T.tab(); return; }
  if (k === ' ') { spaceDown = true; cv.style.cursor = 'grab'; e.preventDefault(); return; }
  if (mod) {
    const lk = k.toLowerCase();
    if (lk === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (lk === 'y') { e.preventDefault(); redo(); }
    else if (lk === 's') { e.preventDefault(); saveWithToast(); }
    else if (lk === 'a') { e.preventDefault(); selectAllAction(); }
    return;
  }
  if (memoKey(e)) { e.preventDefault(); return; }
  if (S.T && S.T.key && S.T.key(e)) { e.preventDefault(); refreshHint(); requestDraw(); return; }
  if (k === 'Escape') { escapeKey(); return; }
  if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); if (S.tab === 'memo') deleteNotesSel(); else deleteSelection(); return; }
  if (k === 'Home') { fitView(); return; }
  if (k === '?') { showHelp(); return; }
  if (k === '+' || k === '=') { zoomAt(CW / 2, CH / 2, 1.25); return; }
  if (k === '-') { zoomAt(CW / 2, CH / 2, 0.8); return; }
  const lk = k.toLowerCase();
  if (lk === 'x') { toggleConstruction(); return; }
  if (SHORTCUT[lk]) { setTool(SHORTCUT[lk][0]); return; }
  if (lk === 'h') { activateConstraint('hv'); }
});
window.addEventListener('keyup', e => { if (e.key === ' ') { spaceDown = false; cv.style.cursor = S.tool === 'select' ? 'default' : 'crosshair'; } });

function selectAllAction() {
  S.sel.clear();
  if (S.tab === 'memo') { notesOf().forEach(i => S.nsel.add(i.id)); updateAll(true); return; }
  for (const id in doc.cu) if (!doc.cu[id].axis) S.sel.add('C' + id);
  updateAll(true);
}
function toggleConstruction() {
  const cs = [...S.sel].filter(k => k[0] === 'C' && !doc.cu[k.slice(1)].axis).map(k => +k.slice(1));
  if (cs.length) { act(() => { const to = !doc.cu[cs[0]].con; cs.forEach(i => doc.cu[i].con = to); }); }
  else { S.constr = !S.constr; toast(S.constr ? '構築線モード: オン (新しい線は補助線になります)' : '構築線モード: オフ'); }
  updateAll();
}
