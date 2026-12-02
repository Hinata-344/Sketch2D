'use strict';
/* ===== Fusion 風 2D スケッチの追加ツール =====
 * 作成: 3点長方形 / 円(2点・3点・2接線・3接線) / 接線円弧 / ポリゴン / 楕円 / 長穴 / スプライン(通過点・制御点)
 * 修正: 面取り / 延長 / 分割 / 尺度 / 移動・コピー
 * 挿入: DXF  検査: 計測
 */
S.polyN = 6;
const isLineK = k => k.type === 'line';
const pickLineAt = (sx, sy) => pick(sx, sy, { noK: true, noP: true, filter: isLineK });
const dirOf = k => { const a = pp(k.a), b = pp(k.b), L = Math.hypot(b.x - a.x, b.y - a.y) || 1e-9; return { x: (b.x - a.x) / L, y: (b.y - a.y) / L }; };
function stroke2(col, dashed) { g.strokeStyle = col || COL.under; g.lineWidth = 1.7; g.setLineDash(dashed ? [7, 4] : []); }
function polyPath(P) { g.beginPath(); P.forEach((p, i) => { const [x, y] = w2s(p.x, p.y); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); }
function softSolve(tg, W) {
  const ctx = Solver.buildCtx(doc), eqs = Solver.buildEqs(ctx), soft = [];
  for (const t of tg) { const i = ctx.pi[t.pt]; soft.push(Solver.softEq(ctx, i, t.x, W || 0.5), Solver.softEq(ctx, i + 1, t.y, W || 0.5)); }
  Solver.solve(ctx, eqs.concat(soft), { maxIt: 40 });
  const r = Solver.solve(ctx, eqs, { maxIt: 80 });
  if (r.ok) Solver.writeBack(ctx);
  return r.ok;
}

/* ================= 長方形: 3点 ================= */
function rect3Tool() {
  let p = [], cur = null;
  const geom = (a, b, w) => {
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1e-9, nx = -dy / L, ny = dx / L, d = (w.x - a.x) * nx + (w.y - a.y) * ny;
    return { P: [a, b, { x: b.x + nx * d, y: b.y + ny * d }, { x: a.x + nx * d, y: a.y + ny * d }], d };
  };
  return {
    hint: () => ['1つ目の角をクリック', '同じ辺の隣の角をクリック', '幅をクリックで確定'][p.length],
    move(sx, sy) { cur = snapAt(sx, sy, { noCu: p.length === 2 }); requestDraw(); },
    down(sx, sy) {
      const s = snapAt(sx, sy, { noCu: p.length === 2 });
      if (p.length < 2) { p.push(s); return; }
      const gm = geom(p[0], p[1], s);
      if (Math.abs(gm.d) < 1e-6) return;
      const ok = act(() => {
        const ids = [ptFromSnap(p[0]), ptFromSnap(p[1]), addPt(gm.P[2].x, gm.P[2].y), addPt(gm.P[3].x, gm.P[3].y)];
        const ls = [0, 1, 2, 3].map(i => addCu({ type: 'line', a: ids[i], b: ids[(i + 1) % 4], con: S.constr }));
        for (let i = 0; i < 3; i++) addCons({ type: 'perpendicular', cus: [ls[i], ls[i + 1]] });
      });
      if (ok) p = [];
    },
    escape() { if (p.length) { p = []; return true; } return false; },
    cancel() { p = []; },
    draw() {
      if (cur) {
        stroke2();
        if (p.length === 1) { polyPath([p[0], cur]); g.stroke(); }
        else if (p.length === 2) { const gm = geom(p[0], p[1], cur); polyPath([...gm.P, gm.P[0]]); g.stroke(); drawTag(fmtNum(dist2(p[0], p[1]), 2) + ' × ' + fmtNum(Math.abs(gm.d), 2) + ' mm', ...w2s(cur.x, cur.y)); }
      }
      g.setLineDash([]); drawSnapMarker(cur);
    },
  };
}

/* ================= 円: 2点 / 3点 / 2接線 / 3接線 ================= */
function bisectorData(k1, k2, w) {   // 2直線と、カーソルがいる側の二等分線
  const V = rawInter(geoOf(k1), geoOf(k2))[0];
  if (!V) return null;
  const d1 = dirOf(k1), d2 = dirOf(k2), u = { x: w.x - V.x, y: w.y - V.y }, ul = Math.hypot(u.x, u.y) || 1;
  let best = null, bs = -2;
  for (const s1 of [1, -1]) for (const s2 of [1, -1]) {
    const B = { x: s1 * d1.x + s2 * d2.x, y: s1 * d1.y + s2 * d2.y }, bl = Math.hypot(B.x, B.y);
    if (bl < 1e-6) continue;
    const sc = (u.x * B.x + u.y * B.y) / (ul * bl);
    if (sc > bs) { bs = sc; best = { Bn: { x: B.x / bl, y: B.y / bl }, cosH: bl / 2 }; }   // |B|/2 = cos(半角)
  }
  if (!best) return null;
  best.V = V; best.sinH = Math.sqrt(Math.max(1e-9, 1 - best.cosH * best.cosH));
  return best;
}
function circleFromBis(bd, t) { return { x: bd.V.x + bd.Bn.x * t, y: bd.V.y + bd.Bn.y * t, r: Math.abs(t) * bd.sinH }; }
function incenterOf(l1, l2, l3) {
  const ks = [l1, l2, l3].map(i => doc.cu[i]);
  const V = [rawInter(geoOf(ks[1]), geoOf(ks[2]))[0], rawInter(geoOf(ks[0]), geoOf(ks[2]))[0], rawInter(geoOf(ks[0]), geoOf(ks[1]))[0]];
  if (V.some(v => !v)) return null;
  const a = dist2(V[1], V[2]), b = dist2(V[0], V[2]), c = dist2(V[0], V[1]), s = a + b + c;
  if (s < 1e-9) return null;
  const x = (a * V[0].x + b * V[1].x + c * V[2].x) / s, y = (a * V[0].y + b * V[1].y + c * V[2].y) / s;
  const area = Math.abs((V[1].x - V[0].x) * (V[2].y - V[0].y) - (V[2].x - V[0].x) * (V[1].y - V[0].y)) / 2;
  return { x, y, r: area / (s / 2) };
}
function circleVariant(v) {
  let p = [], cur = null, lines = [], ent = null;
  if (v === '2pt' || v === '3pt') {
    const need = v === '2pt' ? 2 : 3;
    const geo = (pts, c) => {
      if (v === '2pt') { const a = pts[0], b = c; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: dist2(a, b) / 2 }; }
      return pts.length === 2 ? circum(pts[0], pts[1], c) : null;
    };
    return {
      hint: () => v === '2pt' ? ['直径の端点をクリック', '反対側の端点をクリック'][p.length] : ['円周上の1点目', '円周上の2点目', '円周上の3点目'][p.length],
      move(sx, sy) { cur = snapAt(sx, sy); requestDraw(); },
      down(sx, sy) {
        const s = snapAt(sx, sy);
        if (p.length < need - 1) { p.push(s); return; }
        const c = geo(p, s);
        if (!c || !(c.r > 1e-6)) { toast('円を作れません (3点が一直線上です)'); return; }
        const all = [...p, s];
        const ok = act(() => {
          const cid = addCu({ type: 'circle', c: addPt(c.x, c.y), r: c.r, con: S.constr });
          for (const q of all) if (q.pt) addCons({ type: 'pointOn', pts: [q.pt], cus: [cid] });
        });
        if (ok) p = [];
      },
      escape() { if (p.length) { p = []; return true; } return false; },
      cancel() { p = []; },
      draw() {
        if (cur) {
          const c = p.length === need - 1 ? geo(p, cur) : null;
          if (c && c.r > 1e-6) { stroke2(); const [cx, cy] = w2s(c.x, c.y); g.beginPath(); g.arc(cx, cy, c.r * view.s, 0, TAU); g.stroke(); drawTag('⌀ ' + fmtNum(c.r * 2, 2) + ' mm', ...w2s(cur.x, cur.y)); }
          else if (p.length) { stroke2('#888', true); polyPath([p[p.length - 1], cur]); g.stroke(); }
        }
        g.setLineDash([]); drawSnapMarker(cur);
      },
    };
  }
  // 接線円
  const n = v === '2tan' ? 2 : 3;
  const preview = w => {
    if (n === 3 && lines.length === 3) return incenterOf(lines[0], lines[1], lines[2]);
    if (n === 2 && lines.length === 2) {
      const bd = bisectorData(doc.cu[lines[0]], doc.cu[lines[1]], w); if (!bd) return null;
      if (ent && isFinite(ent.r) && ent.r > 0) return circleFromBis(bd, ent.r / bd.sinH);
      return circleFromBis(bd, (w.x - bd.V.x) * bd.Bn.x + (w.y - bd.V.y) * bd.Bn.y);
    }
    return null;
  };
  const create = (c, rtext) => {
    if (!c || !(c.r > 1e-6)) { toast('接する円を作れません'); return false; }
    return act(() => {
      const cid = addCu({ type: 'circle', c: addPt(c.x, c.y), r: c.r, con: S.constr });
      for (const li of lines) addCons(makeTangent(li, cid));
      if (rtext) addTypedDim({ dt: 'rad', cus: [cid], dia: false }, rtext, { x: c.r * 0.7, y: c.r * 0.7 });
    });
  };
  return {
    hint: () => lines.length < n ? `接する線を選択 (${lines.length + 1}/${n})` : (n === 2 ? 'カーソルを動かして円の大きさ・位置を決めてクリック / Tab: 半径を入力' : ''),
    move(sx, sy) { cur = s2w(sx, sy); S.hover = lines.length < n ? pickLineAt(sx, sy) : null; requestDraw(); },
    down(sx, sy) {
      if (lines.length < n) {
        const h = pickLineAt(sx, sy); if (!h || lines.includes(h.id)) return;
        lines.push(h.id); S.sel.add('C' + h.id);
        if (n === 3 && lines.length === 3) { if (create(preview(cur), null)) { lines = []; S.sel.clear(); } else { lines = []; S.sel.clear(); } }
        return;
      }
      if (n === 2 && create(preview(s2w(sx, sy)), null)) { lines = []; S.sel.clear(); }
    },
    tab() {
      if (n !== 2 || lines.length < 2 || !cur) return;
      const c0 = preview(cur); if (!c0) return;
      openEntry([{ label: '半径', val: fmtNum(c0.r, 2), unit: 'mm' }], vv => { ent = vv ? { r: vv[0].v } : null; },
        vv => { const c = preview(cur); ent = null; if (create(c, vv[0].touched ? vv[0].text : null)) { lines = []; S.sel.clear(); } });
    },
    escape() { if (lines.length) { lines = []; S.sel.clear(); ent = null; return true; } return false; },
    cancel() { lines = []; S.sel.clear(); ent = null; },
    draw() {
      if (lines.length === n && cur) { const c = preview(cur); if (c) { stroke2('#e8590c', true); const [cx, cy] = w2s(c.x, c.y); g.beginPath(); g.arc(cx, cy, c.r * view.s, 0, TAU); g.stroke(); g.setLineDash([]); drawTag('R ' + fmtNum(c.r, 2), ...w2s(cur.x, cur.y)); } }
    },
  };
}

/* ================= 円弧: 接線円弧 ================= */
function tanEndInfo(pid) {   // 点 pid が端点になっている線/円弧と、そこから外へ向かう接線方向
  for (const id in doc.cu) {
    const k = doc.cu[id];
    if (k.axis) continue;
    if (k.type === 'line' && (k.a === pid || k.b === pid)) {
      const d = dirOf(k); return { id: +id, k, t: k.b === pid ? d : { x: -d.x, y: -d.y } };
    }
    if (k.type === 'arc' && (k.s === pid || k.e === pid)) {
      const c = pp(k.c), p = pp(pid), r = Math.hypot(p.x - c.x, p.y - c.y) || 1e-9, ccw = { x: -(p.y - c.y) / r, y: (p.x - c.x) / r };
      return { id: +id, k, t: k.e === pid ? ccw : { x: -ccw.x, y: -ccw.y } };
    }
  }
  return null;
}
function tanArcGeom(P, t, Q) {
  const n = { x: -t.y, y: t.x }, dx = Q.x - P.x, dy = Q.y - P.y, den = 2 * (n.x * dx + n.y * dy);
  if (Math.abs(den) < 1e-9) return null;
  const lam = (dx * dx + dy * dy) / den, C = { x: P.x + n.x * lam, y: P.y + n.y * lam }, r = Math.abs(lam);
  const ccwT = (P.x - C.x) * t.y - (P.y - C.y) * t.x > 0;   // t が反時計回りの接線か
  return { C, r, ccw: ccwT };
}
function tanArcTool() {
  let start = null, info = null, cur = null;
  return {
    hint: () => start ? '円弧の終点をクリック' : '円弧をつなげる線・円弧の端点をクリック',
    move(sx, sy) { cur = start ? snapAt(sx, sy, { noCu: true, excl: [start] }) : null; if (!start) S.hover = pick(sx, sy, { noK: true, only: 'P' }); requestDraw(); },
    down(sx, sy) {
      if (!start) {
        const h = pick(sx, sy, { noK: true, only: 'P' }); if (!h) return;
        const inf = tanEndInfo(h.id); if (!inf) { toast('線や円弧の端点を選んでください'); return; }
        start = h.id; info = inf; S.sel.clear(); S.sel.add('P' + h.id); return;
      }
      const s = snapAt(sx, sy, { noCu: true, excl: [start] }), P = pp(start), gm = tanArcGeom(P, info.t, s);
      if (!gm || gm.r > 1e6) { toast('この点には接線円弧を作れません'); return; }
      const ok = act(() => {
        const q = ptFromSnap(s), cp = addPt(gm.C.x, gm.C.y);
        const id = gm.ccw ? newArc(cp, start, q, S.constr) : newArc(cp, q, start, S.constr);
        addCons(makeTangent(info.id, id));
      });
      if (ok) { start = null; info = null; S.sel.clear(); }
    },
    escape() { if (start) { start = null; info = null; S.sel.clear(); return true; } return false; },
    cancel() { start = null; info = null; S.sel.clear(); },
    draw() {
      if (start && cur) {
        const gm = tanArcGeom(pp(start), info.t, cur);
        if (gm && gm.r < 1e6) {
          const a0 = Math.atan2(pp(start).y - gm.C.y, pp(start).x - gm.C.x), a1 = Math.atan2(cur.y - gm.C.y, cur.x - gm.C.x), [cx, cy] = w2s(gm.C.x, gm.C.y);
          stroke2(); g.beginPath(); g.arc(cx, cy, gm.r * view.s, -a0, -a1, gm.ccw); g.stroke();
          drawTag('R ' + fmtNum(gm.r, 2), ...w2s(cur.x, cur.y));
        }
      }
      g.setLineDash([]); drawSnapMarker(cur);
    },
  };
}

/* ================= ポリゴン (外接 / 内接 / 辺) ================= */
function polygonVerts(mode, n, C, ref, edge) {
  // 戻り値: { center, R(頂点までの半径), rc(円の半径), verts }
  if (mode === 'edge') {
    const p0 = edge[0], p1 = edge[1], L = dist2(p0, p1), mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
    const nx = -(p1.y - p0.y) / L, ny = (p1.x - p0.x) / L, side = ((ref.x - mid.x) * nx + (ref.y - mid.y) * ny) >= 0 ? 1 : -1;
    const ap = L / (2 * Math.tan(Math.PI / n)), R = L / (2 * Math.sin(Math.PI / n));
    const center = { x: mid.x + nx * side * ap, y: mid.y + ny * side * ap };
    const a0 = Math.atan2(p0.y - center.y, p0.x - center.x), dir = side > 0 ? -1 : 1;
    const verts = []; for (let i = 0; i < n; i++) { const a = a0 + dir * 2 * Math.PI * i / n; verts.push({ x: center.x + R * Math.cos(a), y: center.y + R * Math.sin(a) }); }
    return { center, R, rc: R, verts };
  }
  const rr = dist2(C, ref), a0 = Math.atan2(ref.y - C.y, ref.x - C.x);
  if (mode === 'insc') {
    const verts = []; for (let i = 0; i < n; i++) { const a = a0 + 2 * Math.PI * i / n; verts.push({ x: C.x + rr * Math.cos(a), y: C.y + rr * Math.sin(a) }); }
    return { center: C, R: rr, rc: rr, verts };
  }
  const R = rr / Math.cos(Math.PI / n), verts = [];
  for (let i = 0; i < n; i++) { const a = a0 + Math.PI / n + 2 * Math.PI * i / n; verts.push({ x: C.x + R * Math.cos(a), y: C.y + R * Math.sin(a) }); }
  return { center: C, R, rc: rr, verts };
}
function makePolygon(mode, n, geo, centerSnap, rtext) {
  return act(() => {
    const cp = centerSnap && centerSnap.pt ? centerSnap.pt : addPt(geo.center.x, geo.center.y);
    const cid = addCu({ type: 'circle', c: cp, r: geo.rc, con: true });
    const ids = geo.verts.map(v => addPt(v.x, v.y));
    const ls = ids.map((id, i) => addCu({ type: 'line', a: id, b: ids[(i + 1) % n], con: S.constr }));
    for (let i = 1; i < n; i++) addCons({ type: 'equal', cus: [ls[0], ls[i]] });
    if (mode === 'circ') ls.forEach(li => addCons(makeTangent(li, cid)));
    else ids.forEach(id => addCons({ type: 'pointOn', pts: [id], cus: [cid] }));
    if (rtext) addTypedDim({ dt: 'rad', cus: [cid], dia: false }, rtext, { x: geo.rc * 0.5, y: geo.rc * 0.5 });
  });
}
TOOLS.polygon = mode => {
  mode = mode || 'circ';
  let p = [], cur = null, ent = null;
  const n = () => Math.max(3, Math.min(64, S.polyN | 0));
  setTimeout(() => askValue(Math.max(10, CW / 2 - 90), 70, String(S.polyN), '辺の数', t => { const v = Math.round(evalExpr(t, dimScope())); if (v >= 3 && v <= 64) { S.polyN = v; refreshHint(); } else toast('辺の数は 3〜64 です'); }, () => {}), 30);
  const geoNow = c => mode === 'edge' ? (p.length === 2 ? polygonVerts('edge', n(), null, c, [p[0], p[1]]) : null) : (p.length === 1 ? polygonVerts(mode, n(), p[0], ent && isFinite(ent.r) ? { x: p[0].x + ent.r, y: p[0].y } : c) : null);
  return {
    hint: () => `${n()} 角形 / ` + (mode === 'edge' ? ['辺の1点目をクリック', '辺の2点目をクリック', '図形を作る側をクリック'][p.length] : (p.length ? (mode === 'circ' ? '円の半径(辺までの距離)をクリック' : '円の半径(頂点までの距離)をクリック') + ' / Tab: 半径を入力' : '中心をクリック')),
    move(sx, sy) { cur = snapAt(sx, sy, { noCu: p.length > 0 && mode !== 'edge' }); requestDraw(); },
    down(sx, sy) {
      const s = snapAt(sx, sy, { noCu: p.length > 0 && mode !== 'edge' });
      const need = mode === 'edge' ? 2 : 1;
      if (p.length < need) { p.push(s); return; }
      const geo = geoNow(s); if (!geo || !(geo.rc > 1e-6)) return;
      if (makePolygon(mode, n(), geo, mode === 'edge' ? null : p[0], null)) p = [];
    },
    tab() {
      if (mode === 'edge' || p.length !== 1 || !cur) return;
      openEntry([{ label: '半径', val: fmtNum(dist2(p[0], cur), 2), unit: 'mm' }, { label: '辺の数', val: String(n()) }],
        vv => { ent = vv ? { r: vv[0].v } : null; },
        vv => {
          const r = vv[0].v, nn = Math.round(vv[1].v); ent = null;
          if (!(r > 0) || nn < 3 || nn > 64) { toast('半径・辺の数が正しくありません'); return; }
          S.polyN = nn;
          const ang = Math.atan2(cur.y - p[0].y, cur.x - p[0].x), ref = { x: p[0].x + r * Math.cos(ang), y: p[0].y + r * Math.sin(ang) };
          if (makePolygon(mode, nn, polygonVerts(mode, nn, p[0], ref, null), p[0], vv[0].touched ? vv[0].text : null)) p = [];
        });
    },
    escape() { if (p.length) { p = []; ent = null; return true; } return false; },
    cancel() { p = []; ent = null; },
    draw() {
      if (cur) {
        const geo = geoNow(cur);
        if (geo) {
          stroke2(); polyPath([...geo.verts, geo.verts[0]]); g.stroke();
          stroke2('#888', true); const [cx, cy] = w2s(geo.center.x, geo.center.y); g.beginPath(); g.arc(cx, cy, geo.rc * view.s, 0, TAU); g.stroke();
        } else if (p.length) { stroke2('#888', true); polyPath([p[p.length - 1], cur]); g.stroke(); }
      }
      g.setLineDash([]); drawSnapMarker(ent ? null : cur);
    },
  };
};

/* ================= 楕円 ================= */
TOOLS.ellipse = () => {
  let p = [], cur = null;
  const geo = (c, a, w) => {
    const ux = a.x - c.x, uy = a.y - c.y, A = Math.hypot(ux, uy) || 1e-9;
    return { A, B: Math.abs((-(w.x - c.x) * uy + (w.y - c.y) * ux) / A) };
  };
  return {
    hint: () => ['中心をクリック', '長軸の端点をクリック', '短軸の端点をクリックで確定'][p.length],
    move(sx, sy) { cur = snapAt(sx, sy, { noCu: p.length > 0 }); requestDraw(); },
    down(sx, sy) {
      const s = snapAt(sx, sy, { noCu: p.length > 0 });
      if (p.length < 2) { if (p.length === 1 && dist2(p[0], s) < 1e-6) return; p.push(s); return; }
      const gm = geo(p[0], p[1], s); if (gm.B < 1e-6) return;
      const ok = act(() => { addCu({ type: 'ellipse', c: ptFromSnap(p[0]), a: ptFromSnap(p[1]), r: gm.B, con: S.constr }); });
      if (ok) p = [];
    },
    tab() {
      if (p.length !== 2 || !cur) return;
      const gm = geo(p[0], p[1], cur);
      openEntry([{ label: '短軸の半径', val: fmtNum(gm.B, 2), unit: 'mm' }], () => {}, vv => {
        const B = vv[0].v; if (!(B > 0)) { toast('短軸は正の値にしてください'); return; }
        const ok = act(() => {
          const id = addCu({ type: 'ellipse', c: ptFromSnap(p[0]), a: ptFromSnap(p[1]), r: B, con: S.constr });
          if (vv[0].touched) addTypedDim({ dt: 'rad', cus: [id], dia: true, axis: 'b' }, `2*(${vv[0].text})`, { x: 0, y: B * 1.4 });
        });
        if (ok) p = [];
      });
    },
    escape() { if (p.length) { p = []; return true; } return false; },
    cancel() { p = []; },
    draw() {
      if (cur) {
        stroke2();
        if (p.length === 1) { stroke2('#888', true); polyPath([p[0], cur]); g.stroke(); }
        else if (p.length === 2) {
          const c = p[0], a = p[1], gm = geo(c, a, cur), rot = -Math.atan2(a.y - c.y, a.x - c.x), [cx, cy] = w2s(c.x, c.y);
          g.beginPath(); g.ellipse(cx, cy, gm.A * view.s, Math.max(0.5, gm.B * view.s), rot, 0, TAU); g.stroke();
          drawTag(fmtNum(gm.A * 2, 2) + ' × ' + fmtNum(gm.B * 2, 2) + ' mm', ...w2s(cur.x, cur.y));
        }
      }
      g.setLineDash([]); drawSnapMarker(cur);
    },
  };
};

/* ================= 長穴 (スロット) ================= */
function slotGeom(mode, a, b, w) {
  // mode: c2c(中心間) / overall(全長) / cp(中心点)。w は幅を決める点
  let e1 = a, e2 = b;
  if (mode === 'cp') e1 = { x: 2 * a.x - b.x, y: 2 * a.y - b.y };
  const dx = e2.x - e1.x, dy = e2.y - e1.y, L = Math.hypot(dx, dy) || 1e-9, u = { x: dx / L, y: dy / L };
  const r = Math.abs((w.x - e1.x) * -u.y + (w.y - e1.y) * u.x);
  let c1 = e1, c2 = e2;
  if (mode !== 'c2c') { c1 = { x: e1.x + u.x * r, y: e1.y + u.y * r }; c2 = { x: e2.x - u.x * r, y: e2.y - u.y * r }; }
  return { c1, c2, r, u, ok: r > 1e-6 && dist2(c1, c2) > 1e-6 && (mode === 'c2c' || L > 2 * r + 1e-6) };
}
function slotOutline(gm) {   // プレビュー用の外形 (折れ線)
  const { c1, c2, r, u } = gm, n = { x: -u.y, y: u.x }, P = [];
  const base = Math.atan2(n.y, n.x);
  for (let i = 0; i <= 24; i++) { const a = base + Math.PI * i / 24; P.push({ x: c1.x + r * Math.cos(a), y: c1.y + r * Math.sin(a) }); }
  for (let i = 0; i <= 24; i++) { const a = base + Math.PI + Math.PI * i / 24; P.push({ x: c2.x + r * Math.cos(a), y: c2.y + r * Math.sin(a) }); }
  P.push(P[0]); return P;
}
function makeSlot(mode, gm, snaps, wtext) {
  const { c1, c2, r, u } = gm, n = { x: -u.y, y: u.x };
  return act(() => {
    const p1 = mode === 'c2c' && snaps[0].pt ? snaps[0].pt : addPt(c1.x, c1.y);
    const p2 = mode === 'c2c' && snaps[1].pt ? snaps[1].pt : addPt(c2.x, c2.y);
    const A1 = addPt(c1.x + n.x * r, c1.y + n.y * r), B1 = addPt(c1.x - n.x * r, c1.y - n.y * r);
    const A2 = addPt(c2.x + n.x * r, c2.y + n.y * r), B2 = addPt(c2.x - n.x * r, c2.y - n.y * r);
    const top = addCu({ type: 'line', a: A1, b: A2, con: S.constr }), bot = addCu({ type: 'line', a: B1, b: B2, con: S.constr });
    const arc1 = newArc(p1, A1, B1, S.constr), arc2 = newArc(p2, B2, A2, S.constr);
    const axis = addCu({ type: 'line', a: p1, b: p2, con: true });
    for (const [l, ar] of [[top, arc1], [top, arc2], [bot, arc1], [bot, arc2]]) addCons(makeTangent(l, ar));
    addCons({ type: 'equal', cus: [arc1, arc2] });
    if (mode === 'cp') { const m = ptFromSnap(snaps[0]); addCons({ type: 'midpoint', pts: [m], cus: [axis] }); }
    if (wtext) addTypedDim({ dt: 'rad', cus: [arc1], dia: true }, wtext, { x: -n.x * r * 2.2, y: -n.y * r * 2.2 });
  });
}
TOOLS.slot = mode => {
  mode = mode || 'c2c';
  let p = [], cur = null, ent = null;
  const gmNow = w => {
    const g0 = slotGeom(mode, p[0], p[1], w);
    if (ent && isFinite(ent.w) && ent.w > 0) {
      const r = ent.w / 2, e1 = mode === 'cp' ? { x: 2 * p[0].x - p[1].x, y: 2 * p[0].y - p[1].y } : p[0];
      return slotGeom(mode, p[0], p[1], { x: e1.x - g0.u.y * r * ent.dir, y: e1.y + g0.u.x * r * ent.dir });
    }
    return g0;
  };
  return {
    hint: () => ({ c2c: ['1つ目の中心をクリック', '2つ目の中心をクリック', '幅をクリックで確定'], overall: ['一端をクリック', 'もう一端をクリック', '幅をクリックで確定'], cp: ['スロットの中心をクリック', '一端の中心側(円弧の中心)をクリック', '幅をクリックで確定'] }[mode])[p.length] + (p.length === 2 ? ' / Tab: 幅を入力' : ''),
    move(sx, sy) { cur = snapAt(sx, sy, { noCu: p.length > 0 }); requestDraw(); },
    down(sx, sy) {
      const s = snapAt(sx, sy, { noCu: p.length > 0 });
      if (p.length < 2) { if (p.length === 1 && dist2(p[0], s) < 1e-6) return; p.push(s); return; }
      const gm = gmNow(s);
      if (!gm.ok) { toast('幅が大きすぎるか、小さすぎます'); return; }
      if (makeSlot(mode, gm, p, null)) p = [];
    },
    tab() {
      if (p.length !== 2 || !cur) return;
      const g0 = slotGeom(mode, p[0], p[1], cur), e1 = mode === 'cp' ? { x: 2 * p[0].x - p[1].x, y: 2 * p[0].y - p[1].y } : p[0];
      const dir = ((cur.x - e1.x) * -g0.u.y + (cur.y - e1.y) * g0.u.x) >= 0 ? 1 : -1;
      openEntry([{ label: '幅', val: fmtNum(g0.r * 2, 2), unit: 'mm' }], vv => { ent = vv ? { w: vv[0].v, dir } : null; },
        vv => {
          const w = vv[0].v; ent = { w, dir }; const gm = gmNow(cur); ent = null;
          if (!gm.ok) { toast('幅が大きすぎるか、小さすぎます'); return; }
          if (makeSlot(mode, gm, p, vv[0].touched ? vv[0].text : null)) p = [];
        });
    },
    escape() { if (p.length) { p = []; ent = null; return true; } return false; },
    cancel() { p = []; ent = null; },
    draw() {
      if (cur) {
        if (p.length === 2) { const gm = gmNow(cur); if (gm.r > 1e-6 && gm.ok) { stroke2(); polyPath(slotOutline(gm)); g.stroke(); drawTag('幅 ' + fmtNum(gm.r * 2, 2) + ' mm', ...w2s(cur.x, cur.y)); } }
        else if (p.length === 1) { stroke2('#888', true); polyPath([p[0], cur]); g.stroke(); }
      }
      g.setLineDash([]); drawSnapMarker(ent ? null : cur);
    },
  };
};

/* ================= スプライン (通過点 / 制御点) ================= */
function splineTool(type) {
  let snaps = [], cur = null;
  const finish = closed => {
    if (snaps.length < 2) { toast('点を2つ以上指定してください'); return false; }
    const list = snaps.slice();
    const ok = act(() => { const ids = list.map(s => ptFromSnap(s)); addCu({ type, pts: ids, closed: !!closed && ids.length > 2, con: S.constr }); });
    if (ok) snaps = [];
    return ok;
  };
  const sampleNow = () => {
    const arr = snaps.map(s => ({ x: s.x, y: s.y })); if (cur) arr.push({ x: cur.x, y: cur.y });
    if (arr.length < 2) return arr;
    return curveSamples({ type, pts: arr.map((_, i) => i) }, i => arr[i]);
  };
  return {
    hint: () => snaps.length ? 'クリックで点を追加 / ダブルクリックか Enter で完了 / 始点をクリックで閉じる / Esc で取消' : (type === 'spline' ? '通過点を順にクリック' : '制御点を順にクリック'),
    move(sx, sy) { cur = snapAt(sx, sy, { noCu: true }); requestDraw(); },
    down(sx, sy) {
      const s = snapAt(sx, sy, { noCu: true });
      if (snaps.length >= 2) { const f = w2s(snaps[0].x, snaps[0].y); if (Math.hypot(f[0] - sx, f[1] - sy) < 10) { finish(true); return; } }
      if (snaps.length && dist2(snaps[snaps.length - 1], s) < 1e-6) return;
      snaps.push(s); requestDraw();
    },
    dbl() { if (snaps.length > 2) snaps.pop(); finish(false); },
    key(e) { if (e.key === 'Enter' && snaps.length >= 2) { finish(false); return true; } return false; },
    escape() { if (snaps.length) { snaps = []; return true; } return false; },
    cancel() { snaps = []; },
    draw() {
      if (snaps.length) {
        stroke2(); polyPath(sampleNow()); g.stroke();
        g.fillStyle = COL.under; for (const s of snaps) { const [x, y] = w2s(s.x, s.y); g.fillRect(x - 3, y - 3, 6, 6); }
        if (type === 'cspline') { stroke2('#888', true); polyPath([...snaps, ...(cur ? [cur] : [])]); g.stroke(); }
      }
      g.setLineDash([]); drawSnapMarker(cur);
    },
  };
}
TOOLS.spline = v => splineTool(v === 'cspline' ? 'cspline' : 'spline');
TOOLS.cspline = () => splineTool('cspline');

/* ================= 面取り ================= */
function chamferLines(i1, i2, d) {
  const k1 = doc.cu[i1], k2 = doc.cu[i2];
  const same = (p, q) => p === q || dist2(pp(p), pp(q)) < 1e-6;
  let P1 = null, P2 = null, f1, f2;
  for (const a of ['a', 'b']) for (const b of ['a', 'b']) if (same(k1[a], k2[b])) { P1 = k1[a]; P2 = k2[b]; f1 = a; f2 = b; }
  if (P1 == null) { toast('2本の線分が端点で接していません'); return false; }
  const O1 = k1[f1 === 'a' ? 'b' : 'a'], O2 = k2[f2 === 'a' ? 'b' : 'a'];
  const p = pp(P1), o1 = pp(O1), o2 = pp(O2), L1 = dist2(p, o1), L2 = dist2(p, o2);
  if (d >= L1 - 1e-6 || d >= L2 - 1e-6) { toast('面取りの距離が大きすぎます'); return false; }
  const ta = { x: p.x + (o1.x - p.x) / L1 * d, y: p.y + (o1.y - p.y) / L1 * d }, tb = { x: p.x + (o2.x - p.x) / L2 * d, y: p.y + (o2.y - p.y) / L2 * d };
  return act(() => {
    const A = addPt(ta.x, ta.y), B = addPt(tb.x, tb.y);
    k1[f1] = A; k2[f2] = B;
    for (const c of Object.values(doc.cons)) {
      if (c.type !== 'horizontal' && c.type !== 'vertical') continue;
      if (c.pts.includes(P1) && c.pts.includes(O1)) c.pts = c.pts.map(x => x === P1 ? A : x);
      else if (c.pts.includes(P2) && c.pts.includes(O2)) c.pts = c.pts.map(x => x === P2 ? B : x);
    }
    addCu({ type: 'line', a: A, b: B, con: false });
  });
}
TOOLS.chamfer = () => {
  let first = null;
  const go = (i1, i2, sx, sy) => askValue(sx, sy, S.chamferD || '5', '面取りの距離', txt => {
    const d = evalExpr(txt, dimScope());
    if (!isFinite(d) || d <= 0) { toast('距離が正しくありません'); return; }
    S.chamferD = txt; chamferLines(i1, i2, d); first = null;
  }, () => { first = null; });
  return {
    hint: () => first ? '2本目の線分を選択' : '面取りする2本の線分、または角の点を選択',
    move(sx, sy) { S.hover = pick(sx, sy, { noK: true, filter: k => k.type === 'line' && !k.axis }); requestDraw(); },
    down(sx, sy) {
      const h = pick(sx, sy, { noK: true, filter: k => k.type === 'line' && !k.axis });
      if (!h) return;
      if (h.k === 'P') { const ls = Object.values(doc.cu).filter(k => k.type === 'line' && !k.axis && (k.a === h.id || k.b === h.id)); if (ls.length === 2) go(ls[0].id, ls[1].id, sx, sy); return; }
      if (first == null) { first = h.id; S.sel.clear(); S.sel.add('C' + h.id); }
      else if (h.id !== first) { S.sel.clear(); go(first, h.id, sx, sy); }
    },
    escape() { if (first != null) { first = null; S.sel.clear(); return true; } return false; },
    cancel() { first = null; S.sel.clear(); },
  };
};

/* ================= 延長 ================= */
function extendPlan(k, w) {
  const others = Object.values(doc.cu).filter(o => o.id !== k.id && !o.axis && (o.type === 'line' || o.type === 'circle' || o.type === 'arc'));
  if (k.type === 'line') {
    const a = pp(k.a), b = pp(k.b), L = dist2(a, b) || 1e-9, d = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    const tq = ((w.x - a.x) * d.x + (w.y - a.y) * d.y) / L, atB = tq > 0.5, from = atB ? b : a, dir = atB ? d : { x: -d.x, y: -d.y };
    const far = { x: from.x + dir.x * 1e6, y: from.y + dir.y * 1e6 };
    let best = null, bd = 1e18;
    for (const o of others) {
      for (const p of rawInter({ t: 'L', ax: from.x, ay: from.y, bx: far.x, by: far.y }, geoOf(o))) {
        if (!onSeg(o, p.x, p.y)) continue;
        const t = (p.x - from.x) * dir.x + (p.y - from.y) * dir.y;
        if (t > 1e-6 && t < bd) { bd = t; best = { x: p.x, y: p.y, w: o.id }; }
      }
    }
    return best ? { kind: 'line', k, atB, hit: best, from } : null;
  }
  if (k.type === 'arc') {
    const ai = arcInfo(k), ang = Math.atan2(w.y - ai.cy, w.x - ai.cx), uq = wrap2(ang - ai.a0), atE = uq > ai.sw / 2;
    let best = null, bd = 1e18;
    for (const o of others) {
      for (const p of rawInter({ t: 'C', cx: ai.cx, cy: ai.cy, r: ai.r }, geoOf(o))) {
        if (!onSeg(o, p.x, p.y)) continue;
        const u = wrap2(Math.atan2(p.y - ai.cy, p.x - ai.cx) - ai.a0);
        if (u < ai.sw - 1e-6 && u > 1e-6) continue;          // 既に円弧上
        const dd = atE ? wrap2(u - ai.sw) : wrap2(-u);       // 端からの角度距離
        if (dd > 1e-6 && dd < bd) { bd = dd; best = { x: p.x, y: p.y, w: o.id }; }
      }
    }
    return best ? { kind: 'arc', k, atE, hit: best } : null;
  }
  return null;
}
TOOLS.extend = () => {
  let pl = null;
  const flt = k => !k.axis && (k.type === 'line' || k.type === 'arc');
  return {
    hint: () => '延ばしたい側の端に近い位置で線分・円弧をクリック (次の交点まで延長します)',
    move(sx, sy) { const h = pick(sx, sy, { noK: true, noP: true, filter: flt }); S.hover = null; pl = h ? extendPlan(doc.cu[h.id], s2w(sx, sy)) : null; requestDraw(); },
    down(sx, sy) {
      const h = pick(sx, sy, { noK: true, noP: true, filter: flt }); if (!h) return;
      const p = extendPlan(doc.cu[h.id], s2w(sx, sy));
      if (!p) { toast('延長先の交点が見つかりません'); return; }
      act(() => {
        const X = addPt(p.hit.x, p.hit.y);
        addCons({ type: 'pointOn', pts: [X], cus: [p.hit.w] });
        if (p.kind === 'line') { if (p.atB) p.k.b = X; else p.k.a = X; } else { if (p.atE) p.k.e = X; else p.k.s = X; }
      });
      pl = null;
    },
    cancel() { pl = null; },
    draw() {
      if (!pl) return;
      stroke2('#e8590c', true); g.lineWidth = 2.4;
      if (pl.kind === 'line') polyPath([pl.from, pl.hit]); else { const ai = arcInfo(pl.k), [cx, cy] = w2s(ai.cx, ai.cy), a1 = Math.atan2(pl.hit.y - ai.cy, pl.hit.x - ai.cx), a0 = pl.atE ? ai.a0 + ai.sw : ai.a0; g.beginPath(); g.arc(cx, cy, ai.r * view.s, -a0, -a1, !pl.atE); }
      g.stroke(); g.setLineDash([]);
    },
  };
};

/* ================= 分割 ================= */
function breakCurve(k) {
  const cuts = [];
  for (const o of Object.values(doc.cu)) { if (o.id === k.id || o.axis || o.type === 'point') continue; for (const p of curveIntersections(k, o)) cuts.push({ x: p.x, y: p.y, w: o.id }); }
  if (k.type === 'line') {
    const a = pp(k.a), b = pp(k.b), dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-12;
    cuts.forEach(c => c.u = ((c.x - a.x) * dx + (c.y - a.y) * dy) / L2);
    const ts = cuts.filter(c => c.u > 1e-6 && c.u < 1 - 1e-6).sort((p, q) => p.u - q.u).filter((c, i, arr) => !i || c.u - arr[i - 1].u > 1e-7);
    if (!ts.length) return false;
    act(() => {
      const oldB = k.b, xs = ts.map(cutPoint);
      const hv = Object.values(doc.cons).filter(c => (c.type === 'horizontal' || c.type === 'vertical') && c.pts.includes(k.a) && c.pts.includes(oldB));
      k.b = xs[0];
      const chain = [...xs, oldB];
      for (let i = 0; i < chain.length - 1; i++) addCu({ type: 'line', a: chain[i], b: chain[i + 1], con: k.con });
      for (const c of hv) { c.pts = [k.a, xs[0]]; for (let i = 0; i < chain.length - 1; i++) addCons({ type: c.type, pts: [chain[i], chain[i + 1]] }); }
    });
    return true;
  }
  const c0 = pp(k.c), ai = k.type === 'arc' ? arcInfo(k) : { cx: c0.x, cy: c0.y, r: k.r, a0: 0, sw: TAU };
  cuts.forEach(c => c.u = wrap2(Math.atan2(c.y - ai.cy, c.x - ai.cx) - ai.a0));
  let ts = cuts.sort((p, q) => p.u - q.u).filter((c, i, arr) => !i || c.u - arr[i - 1].u > 1e-7);
  if (k.type === 'arc') ts = ts.filter(c => c.u > 1e-6 && c.u < ai.sw - 1e-6);
  if (k.type === 'circle' ? ts.length < 2 : !ts.length) return false;
  act(() => {
    const xs = ts.map(cutPoint);
    if (k.type === 'circle') {
      const aid0 = [];
      for (let i = 0; i < xs.length; i++) aid0.push(newArc(k.c, xs[i], xs[(i + 1) % xs.length], k.con));
      delete doc.cu[k.id];
      for (const c of Object.values(doc.cons)) if (c.cus) c.cus = c.cus.map(i => i === k.id ? aid0[0] : i);
    } else {
      const oldE = k.e; k.e = xs[0]; const chain = [...xs, oldE];
      for (let i = 0; i < chain.length - 1; i++) newArc(k.c, chain[i], chain[i + 1], k.con);
    }
  });
  return true;
}
TOOLS.breakc = () => {
  const flt = k => !k.axis && (k.type === 'line' || k.type === 'arc' || k.type === 'circle');
  return {
    hint: () => '他の曲線との交点で分割する線・円弧・円をクリック',
    move(sx, sy) { S.hover = pick(sx, sy, { noK: true, noP: true, filter: flt }); requestDraw(); },
    down(sx, sy) {
      const h = pick(sx, sy, { noK: true, noP: true, filter: flt }); if (!h) return;
      if (!breakCurve(doc.cu[h.id])) toast('分割できる交点がありません');
    },
  };
};

/* ================= 選択 → 基準点 を使うツール (移動 / コピー / 尺度) ================= */
function selIds() { return [...S.sel].filter(k => k[0] === 'C').map(k => +k.slice(1)).filter(i => doc.cu[i] && !doc.cu[i].axis); }
function selPts() { return pointsOfSel().filter(p => !HIDDEN_PTS.has(p) && p !== 1); }
function drawGhost(dx, dy) {
  const ox = view.ox, oy = view.oy;
  view.ox += dx * view.s; view.oy -= dy * view.s;
  stroke2('#e8590c', true);
  for (const id of selIds()) { g.beginPath(); pathCurve(doc.cu[id]); g.stroke(); }
  view.ox = ox; view.oy = oy; g.setLineDash([]);
}
function moveCopyTool(copy) {
  let phase = 0, base = null, cur = null, ent = null;
  const pre = () => selIds().length || selPts().length;
  if (pre()) phase = 1;
  const delta = () => ent && isFinite(ent.dx) && isFinite(ent.dy) ? { x: ent.dx, y: ent.dy } : (cur && base ? { x: cur.x - base.x, y: cur.y - base.y } : { x: 0, y: 0 });
  const apply = d => {
    if (Math.abs(d.x) < 1e-9 && Math.abs(d.y) < 1e-9) return false;
    if (copy) { const ids = selIds(); if (!ids.length) { toast('コピーする図形(線・円など)を選択してください'); return false; } return act(() => { cloneCurves(ids, p => ({ x: p.x + d.x, y: p.y + d.y }), { link: false }); }); }
    const movers = selPts(), snap0 = snapshot();
    const ok = softSolve(movers.map(p => ({ pt: p, x: pp(p).x + d.x, y: pp(p).y + d.y })), 1);
    if (!ok) { doc = JSON.parse(snap0); afterChange(); toast('拘束のため移動できませんでした'); return false; }
    pushUndo(snap0); afterChange(); return true;
  };
  return {
    hint: () => phase === 0 ? `${copy ? 'コピー' : '移動'}する図形を選択し、Enter で確定` : phase === 1 ? '基準点をクリック' : '移動先をクリック / Tab: 移動量を入力',
    move(sx, sy) { if (phase === 2) cur = snapAt(sx, sy, { noCu: true }); else if (phase === 0) S.hover = pick(sx, sy, { noK: true }); requestDraw(); },
    down(sx, sy) {
      if (phase === 0) { const h = pick(sx, sy, { noK: true }); if (h) { const key = h.k + h.id; S.sel.has(key) ? S.sel.delete(key) : S.sel.add(key); } return; }
      const s = snapAt(sx, sy, { noCu: true });
      if (phase === 1) { base = s; cur = s; phase = 2; return; }
      if (apply({ x: s.x - base.x, y: s.y - base.y })) { S.sel.clear(); setTool('select'); }
    },
    tab() {
      if (phase !== 2) return;
      const d0 = delta();
      openEntry([{ label: 'X 方向', val: fmtNum(d0.x, 2), unit: 'mm' }, { label: 'Y 方向', val: fmtNum(d0.y, 2), unit: 'mm' }], vv => { ent = vv ? { dx: vv[0].v, dy: vv[1].v } : null; },
        vv => { const d = { x: vv[0].v, y: vv[1].v }; ent = null; if (apply(d)) { S.sel.clear(); setTool('select'); } });
    },
    key(e) {
      if (e.key === 'Enter' && phase === 0) { if (!pre()) { toast('先に図形を選択してください'); return true; } phase = 1; return true; }
      return false;
    },
    escape() { if (phase > 0) { phase = pre() ? 1 : 0; base = null; ent = null; return true; } return false; },
    cancel() { ent = null; },
    draw() { if (phase === 2) { const d = delta(); drawGhost(d.x, d.y); if (base) drawSnapMarker(base); drawSnapMarker(ent ? null : cur); if (cur) drawTag(`ΔX ${fmtNum(d.x, 2)}  ΔY ${fmtNum(d.y, 2)} mm`, ...w2s(cur.x, cur.y)); } },
  };
}
TOOLS.movecopy = v => moveCopyTool(v === 'copy');

function scaleSel(base, f) {
  const ids = selIds(), pts = new Set(selPts());
  if (!(f > 0)) { toast('倍率は正の値にしてください'); return false; }
  const idsSet = new Set(ids);
  return act(() => {
    for (const p of pts) { const q = pp(p); q.x = base.x + (q.x - base.x) * f; q.y = base.y + (q.y - base.y) * f; }
    for (const id of ids) { const k = doc.cu[id]; if (k.type === 'circle' || k.type === 'ellipse') k.r *= f; }
    for (const c of Object.values(doc.cons)) {
      if (c.type === 'fix' && pts.has(c.pts[0])) { c.x = pp(c.pts[0]).x; c.y = pp(c.pts[0]).y; }
      if (c.type !== 'dim' || c.driven || c.dt === 'ang' || c.dt === 'angH') continue;
      const inside = (c.pts || []).every(p => pts.has(p)) && (c.cus || []).every(i => idsSet.has(i));
      if (inside && ((c.pts || []).length || (c.cus || []).length)) { c.value *= f; c.expr = fmtNum(dimDisp(c), 6); }
    }
  });
}
TOOLS.scale = () => {
  let phase = 0, base = null, cur = null;
  if (selIds().length || selPts().length) phase = 1;
  const pre = () => selIds().length || selPts().length;
  return {
    hint: () => phase === 0 ? '尺度を変える図形を選択し、Enter で確定' : phase === 1 ? '基準点をクリック' : '倍率を入力',
    move(sx, sy) { if (phase === 1) cur = snapAt(sx, sy, { noCu: true }); else if (phase === 0) S.hover = pick(sx, sy, { noK: true }); requestDraw(); },
    down(sx, sy, e) {
      if (phase === 0) { const h = pick(sx, sy, { noK: true }); if (h) { const key = h.k + h.id; S.sel.has(key) ? S.sel.delete(key) : S.sel.add(key); } return; }
      if (phase !== 1) return;
      base = snapAt(sx, sy, { noCu: true }); phase = 2;
      askValue(sx + 10, sy + 10, '2', '倍率', txt => {
        const f = evalExpr(txt, dimScope());
        if (scaleSel(base, f)) { S.sel.clear(); setTool('select'); } else phase = 1;
      }, () => { phase = 1; });
    },
    key(e) { if (e.key === 'Enter' && phase === 0) { if (!pre()) { toast('先に図形を選択してください'); return true; } phase = 1; return true; } return false; },
    escape() { if (phase > 0) { phase = pre() ? 1 : 0; return true; } return false; },
    cancel() {},
    draw() { if (phase === 1) drawSnapMarker(cur); else if (phase === 2 && base) drawSnapMarker(base); },
  };
};

/* ================= 計測 ================= */
function measureLines(picks) {
  const L = [], ent = picks.map(h => h.k === 'P' ? { p: pp(h.id), id: h.id } : { k: doc.cu[h.id], id: h.id });
  const f = v => fmtNum(v, 4);
  const one = e => {
    if (e.p) { L.push(`点 (${f(e.p.x)}, ${f(e.p.y)})`); return; }
    const k = e.k;
    if (k.type === 'line') { const a = pp(k.a), b = pp(k.b); L.push(`長さ ${f(dist2(a, b))} mm`, `角度 ${f(wrap2(Math.atan2(b.y - a.y, b.x - a.x)) * 180 / Math.PI)}°`, `ΔX ${f(b.x - a.x)}  ΔY ${f(b.y - a.y)}`); }
    else if (k.type === 'circle') L.push(`直径 ${f(k.r * 2)} mm`, `半径 ${f(k.r)} mm`, `円周 ${f(TAU * k.r)} mm`, `面積 ${f(Math.PI * k.r * k.r)} mm²`);
    else if (k.type === 'arc') { const ai = arcInfo(k); L.push(`半径 ${f(ai.r)} mm`, `中心角 ${f(ai.sw * 180 / Math.PI)}°`, `弧長 ${f(ai.r * ai.sw)} mm`); }
    else if (k.type === 'ellipse') { const c = pp(k.c), a = pp(k.a), A = dist2(c, a); L.push(`長軸 ${f(A * 2)} mm`, `短軸 ${f(k.r * 2)} mm`, `面積 ${f(Math.PI * A * k.r)} mm²`); }
    else { const sm = curveSamples(k, pp); let len = 0; for (let i = 1; i < sm.length; i++) len += dist2(sm[i - 1], sm[i]); L.push(`長さ(概算) ${f(len)} mm`); }
  };
  if (ent.length === 1) one(ent[0]);
  else if (ent.length === 2) {
    const [a, b] = ent;
    if (a.p && b.p) L.push(`距離 ${f(dist2(a.p, b.p))} mm`, `ΔX ${f(b.p.x - a.p.x)}  ΔY ${f(b.p.y - a.p.y)}`, `角度 ${f(wrap2(Math.atan2(b.p.y - a.p.y, b.p.x - a.p.x)) * 180 / Math.PI)}°`);
    else if ((a.p && b.k && b.k.type === 'line') || (b.p && a.k && a.k.type === 'line')) { const p = a.p || b.p, k = (a.k || b.k); L.push(`点と線の距離 ${f(Math.abs(leftDist(p, k)))} mm`); }
    else if (a.k && b.k && a.k.type === 'line' && b.k.type === 'line') {
      const d1 = dirOf(a.k), d2 = dirOf(b.k), ang = Math.acos(Math.max(-1, Math.min(1, Math.abs(d1.x * d2.x + d1.y * d2.y)))) * 180 / Math.PI;
      L.push(`角度 ${f(ang)}° (補角 ${f(180 - ang)}°)`);
      if (ang < 1e-6) L.push(`平行線の距離 ${f(Math.abs(leftDist(pp(b.k.a), a.k)))} mm`);
    } else if (a.k && b.k && (a.k.type === 'circle' || a.k.type === 'arc') && (b.k.type === 'circle' || b.k.type === 'arc')) L.push(`中心間の距離 ${f(dist2(pp(a.k.c), pp(b.k.c)))} mm`);
    else { one(a); one(b); }
  }
  return L;
}
TOOLS.measure = () => {
  let picks = [], lines = [], cur = null;
  return {
    hint: () => '計測する点・線・円をクリック (2つ選ぶと距離や角度を表示します)',
    move(sx, sy) { cur = [sx, sy]; S.hover = pick(sx, sy, { noK: true }); requestDraw(); },
    down(sx, sy) {
      const h = pick(sx, sy, { noK: true });
      if (!h) { picks = []; lines = []; S.sel.clear(); requestDraw(); return; }
      if (picks.length >= 2) { picks = []; S.sel.clear(); }
      picks.push(h); S.sel.add(h.k + h.id); lines = measureLines(picks); requestDraw();
    },
    escape() { if (picks.length) { picks = []; lines = []; S.sel.clear(); return true; } return false; },
    cancel() { picks = []; lines = []; S.sel.clear(); },
    draw() {
      if (!lines.length) return;
      g.font = '13px -apple-system, "Hiragino Sans", sans-serif';
      const w = Math.max(...lines.map(l => g.measureText(l).width)) + 20, h = lines.length * 20 + 14, x = 16, y = 16;
      g.fillStyle = 'rgba(30,34,40,.92)'; g.beginPath(); g.roundRect(x, y, w, h, 8); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
      lines.forEach((l, i) => g.fillText(l, x + 10, y + 17 + i * 20));
    },
  };
};

/* ================= DXF を挿入 ================= */
function parseDXF(text) {
  const rows = text.split(/\r?\n/), pairs = [];
  for (let i = 0; i + 1 < rows.length; i += 2) pairs.push([parseInt(rows[i].trim(), 10), rows[i + 1].trim()]);
  const ents = []; let inEnt = false, cur = null;
  for (let i = 0; i < pairs.length; i++) {
    const [c, v] = pairs[i];
    if (c === 2 && pairs[i - 1] && pairs[i - 1][0] === 0 && pairs[i - 1][1] === 'SECTION') { inEnt = v === 'ENTITIES'; continue; }
    if (c === 0 && v === 'ENDSEC') { if (cur) ents.push(cur); cur = null; inEnt = false; continue; }
    if (!inEnt) continue;
    if (c === 0) { if (cur) ents.push(cur); cur = { type: v, g: [] }; } else if (cur) cur.g.push([c, parseFloat(v)]);
  }
  if (cur) ents.push(cur);
  return ents;
}
function importDXFText(text) {
  const ents = parseDXF(text);
  if (!ents.length) { toast('DXF に読み込める図形がありません'); return false; }
  const map = new Map(), key = (x, y) => Math.round(x * 1e5) + ',' + Math.round(y * 1e5);
  let n = 0;
  const ok = act(() => {
    const P = (x, y) => { const k = key(x, y); if (!map.has(k)) map.set(k, addPt(x, y)); return map.get(k); };
    const val = (e, c, i) => { const a = e.g.filter(p => p[0] === c); return a[i || 0] ? a[i || 0][1] : 0; };
    for (const e of ents) {
      if (e.type === 'LINE') { const a = P(val(e, 10), val(e, 20)), b = P(val(e, 11), val(e, 21)); if (a !== b) { addCu({ type: 'line', a, b, con: false }); n++; } }
      else if (e.type === 'CIRCLE') { addCu({ type: 'circle', c: P(val(e, 10), val(e, 20)), r: val(e, 40), con: false }); n++; }
      else if (e.type === 'ARC') {
        const cx = val(e, 10), cy = val(e, 20), r = val(e, 40), a0 = val(e, 50) * Math.PI / 180, a1 = val(e, 51) * Math.PI / 180;
        newArc(addPt(cx, cy), P(cx + r * Math.cos(a0), cy + r * Math.sin(a0)), P(cx + r * Math.cos(a1), cy + r * Math.sin(a1)), false); n++;
      } else if (e.type === 'LWPOLYLINE') {
        const xs = e.g.filter(p => p[0] === 10).map(p => p[1]), ys = e.g.filter(p => p[0] === 20).map(p => p[1]), closed = (val(e, 70) & 1) === 1;
        for (let i = 0; i + 1 < xs.length; i++) { const a = P(xs[i], ys[i]), b = P(xs[i + 1], ys[i + 1]); if (a !== b) { addCu({ type: 'line', a, b, con: false }); n++; } }
        if (closed && xs.length > 2) { const a = P(xs[xs.length - 1], ys[xs.length - 1]), b = P(xs[0], ys[0]); if (a !== b) { addCu({ type: 'line', a, b, con: false }); n++; } }
      } else if (e.type === 'ELLIPSE') {
        const cx = val(e, 10), cy = val(e, 20), ux = val(e, 11), uy = val(e, 21), ratio = val(e, 40) || 1;
        if (Math.abs(val(e, 42) - val(e, 41) - TAU) < 1e-3 || (val(e, 42) === 0 && val(e, 41) === 0)) { addCu({ type: 'ellipse', c: addPt(cx, cy), a: addPt(cx + ux, cy + uy), r: Math.hypot(ux, uy) * ratio, con: false }); n++; }
      } else if (e.type === 'SPLINE') {
        const fx = e.g.filter(p => p[0] === 11).map(p => p[1]), fy = e.g.filter(p => p[0] === 21).map(p => p[1]);
        const xs = fx.length ? fx : e.g.filter(p => p[0] === 10).map(p => p[1]), ys = fx.length ? fy : e.g.filter(p => p[0] === 20).map(p => p[1]);
        if (xs.length >= 2) { addCu({ type: fx.length ? 'spline' : 'cspline', pts: xs.map((x, i) => addPt(x, ys[i])), closed: false, con: false }); n++; }
      }
    }
  });
  if (ok) { toast(`DXF から ${n} 個の図形を挿入しました`); fitView(); }
  return ok;
}
function pickDXF() { document.getElementById('dxfIn').click(); }
document.getElementById('dxfIn').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  const rd = new FileReader(); rd.onload = () => importDXFText(String(rd.result)); rd.readAsText(f); e.target.value = '';
});
