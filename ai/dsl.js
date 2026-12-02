'use strict';
/* ===== Sketch2D AI 向けの操作言語 (DSL) =====
 * solver.js / core.js と同じ実行環境 (ai/engine.js が vm で用意) の中で動き、
 * 「操作(op)のリスト」を受け取って図面を作る。AI が JSON を書くだけで、
 * 拘束・寸法つきの 2D スケッチを設計できるようにするためのもの。
 * 名前の仕様: docs/AI.md
 */
(function (root) {
  const TAUV = Math.PI * 2;
  const isNum = v => typeof v === 'number' && isFinite(v);
  const fail = m => { throw new Error(m); };
  const sgn = v => (v >= 0 ? 1 : -1);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const safe = s => String(s).replace(/[^A-Za-z0-9_]/g, '_');

  /* ---------- 名前 ---------- */
  const NAMES = () => { doc.meta = doc.meta || {}; return (doc.meta.names = doc.meta.names || {}); };
  const nameIt = (n, k, id) => { if (n) NAMES()[n] = { k, id }; };
  function nameOf(k, id) { for (const n in NAMES()) { const e = NAMES()[n]; if (e.k === k && e.id === id && !n.includes('.')) return n; } for (const n in NAMES()) { const e = NAMES()[n]; if (e.k === k && e.id === id) return n; } return null; }
  const visPts = () => Object.keys(doc.pts).map(Number).filter(id => !HIDDEN_PTS.has(id));
  function ptAt(x, y) { for (const id of visPts()) if (Math.hypot(pp(id).x - x, pp(id).y - y) < 1e-6) return id; return null; }
  // 点の指定: [x, y] (同じ座標の点があれば共有)、点の名前、"origin"
  function ptRef(r, nm) {
    if (Array.isArray(r)) {
      if (r.length !== 2 || !r.every(isNum)) fail('座標は [x, y] の数値で指定してください');
      const ex = ptAt(r[0], r[1]); if (ex != null) { if (nm && !NAMES()[nm]) nameIt(nm, 'P', ex); return ex; }
      const id = addPt(r[0], r[1]); nameIt(nm, 'P', id); return id;
    }
    if (r === 'origin') return 1;
    if (typeof r === 'string') { const e = NAMES()[r]; if (!e) fail(`名前 "${r}" が見つかりません`); if (e.k !== 'P') fail(`"${r}" は点ではありません (点は name.start / name.center などで指定)`); if (!doc.pts[e.id]) fail(`"${r}" は削除されています`); return e.id; }
    return fail('点の指定が不正です: ' + JSON.stringify(r));
  }
  function cuRef(r) {
    if (r === 'x_axis') return 1; if (r === 'y_axis') return 2;
    const e = typeof r === 'string' ? NAMES()[r] : null;
    if (!e) fail(`名前 "${r}" が見つかりません`);
    if (e.k !== 'C') fail(`"${r}" は線・円などの図形ではありません`);
    if (!doc.cu[e.id]) fail(`"${r}" は削除されています`);
    return e.id;
  }
  const anyRef = r => { const e = typeof r === 'string' ? NAMES()[r] : null; if (r === 'origin') return { k: 'P', id: 1 }; if (r === 'x_axis') return { k: 'C', id: 1 }; if (r === 'y_axis') return { k: 'C', id: 2 }; if (Array.isArray(r)) return { k: 'P', id: ptExisting(r) }; if (!e) fail(`名前 "${r}" が見つかりません`); return e; };
  // 数値、または寸法名を使った式 ("D1", "W/2") を数値にする
  function num(v, what) {
    if (isNum(v)) return v;
    if (typeof v === 'string') { const x = evalExpr(v, dimScope()); if (isFinite(x)) return x; fail(`${what}: 式 "${v}" を計算できません (使える寸法名: ${dimsList().map(d => d.name).join(', ') || 'なし'})`); }
    return fail(`${what}: 数値または式で指定してください`);
  }
  // 既に存在する点だけを指す (寸法・拘束用)。座標指定の場合は、その位置に点があること
  function ptExisting(r) {
    if (Array.isArray(r)) { const id = ptAt(r[0], r[1]); if (id == null) fail(`座標 [${r}] には点がありません。既存の点の名前 (例: "rect1.p0", "hole.center", "origin") を指定してください`); return id; }
    return ptRef(r);
  }
  const lineK = r => { const id = cuRef(r), k = doc.cu[id]; if (k.type !== 'line') fail(`"${r}" は線分ではありません`); return { id, k }; };
  const newArcAI = (c, s, e, con) => { const id = addCu({ type: 'arc', c, s, e, con: !!con }); addCons({ type: 'arcR', cus: [id], hid: 1 }); return id; };
  const leftD = (p, k) => { const a = pp(k.a), b = pp(k.b), dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1e-9; return (dx * (p.y - a.y) - dy * (p.x - a.x)) / L; };
  function sharedEnd(k1, k2) {
    const ends = k => k.type === 'line' ? [k.a, k.b] : k.type === 'arc' ? [k.s, k.e] : [];
    for (const p of ends(k1)) for (const q of ends(k2)) if (p === q || dist(pp(p), pp(q)) < 1e-6) return p;
    return null;
  }
  function tangentCons(i1, i2) {
    let k1 = doc.cu[i1], k2 = doc.cu[i2];
    if (k1.type !== 'line' && k2.type === 'line') { [i1, i2] = [i2, i1]; [k1, k2] = [k2, k1]; }
    if ((k1.type === 'line' || k1.type === 'arc') && k2.type === 'arc') { const sh = sharedEnd(k1, k2); if (sh != null) return { type: 'tangentAt', pts: [sh], cus: [i1, i2] }; }
    if (k1.type === 'line') { if (k2.type !== 'circle' && k2.type !== 'arc') fail('正接は 線×円/円弧、または 円/円弧×円/円弧 の組み合わせです'); return { type: 'tangent', cus: [i1, i2], sg: sgn(leftD(pp(k2.c), k1)) }; }
    if (!['circle', 'arc'].includes(k1.type) || !['circle', 'arc'].includes(k2.type)) fail('正接は 線×円/円弧、または 円/円弧×円/円弧 の組み合わせです');
    const d = dist(pp(k1.c), pp(k2.c)), r1 = curveR(k1), r2 = curveR(k2);
    let a = 1, b = 1;
    if (Math.abs(d - Math.abs(r1 - r2)) < Math.abs(d - (r1 + r2))) { if (r1 >= r2) { a = 1; b = -1; } else { a = -1; b = 1; } }
    return { type: 'tangent', cus: [i1, i2], k1: a, k2: b };
  }

  /* ---------- 寸法 ---------- */
  let bboxCache = null;
  function sizeHint() {
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    for (const id of visPts()) { const p = pp(id); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    for (const k of Object.values(doc.cu)) if (k.type === 'circle') { const c = pp(k.c); x0 = Math.min(x0, c.x - k.r); x1 = Math.max(x1, c.x + k.r); y0 = Math.min(y0, c.y - k.r); y1 = Math.max(y1, c.y + k.r); }
    if (x0 > x1) return { s: 20, cx: 0, cy: 0 };
    return { s: Math.max(x1 - x0, y1 - y0, 10), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  function uniqueDimName(want) {
    const used = new Set(dimsList().map(d => d.name));
    if (want) { if (used.has(want)) fail(`寸法の名前 "${want}" は既に使われています`); if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(want)) fail(`寸法の名前は英数字と _ だけにしてください: "${want}"`); return want; }
    let n = 1; while (used.has('d' + n)) n++; doc.dn = Math.max(doc.dn || 0, n); return 'd' + n;
  }
  // d: 寸法の種類 {dt,pts,cus,...}, value: 数値または式(表示単位)。redundant なら参照寸法になる
  function addDim(d, value, name, off) {
    d.type = 'dim'; d.name = uniqueDimName(name);
    d.value = 1; const m = measureNow(d); d.value = isAng(d) ? wrap2(m) : Math.abs(m);
    d.off = off || { x: 0, y: 0 };
    const before = dofNow(), id = addCons(d);
    if (dofNow() >= before) { d.driven = true; R.warnings.push(`寸法 ${d.name} は既に拘束されているため、参照寸法(値は固定されません)になりました`); }
    else d.expr = String(value);
    return id;
  }
  function dimOff(d) {   // ラベルが重ならないよう、図形の外側へ置く
    const h = sizeHint(), mag = Math.max(4, h.s * 0.08);
    if (d.dt === 'dist' || d.dt === 'distPL') {
      const p = pp(d.pts[0]);
      if (d.dt === 'dist') {
        const q = pp(d.pts[1]), dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1;
        let nx = -dy / L, ny = dx / L; const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
        if (d.mode === 'h') { nx = 0; ny = 1; } else if (d.mode === 'v') { nx = 1; ny = 0; }
        if ((mx - h.cx) * nx + (my - h.cy) * ny < 0) { nx = -nx; ny = -ny; }
        return { x: nx * mag, y: ny * mag };
      }
      return { x: mag, y: 0 };
    }
    if (d.dt === 'rad') { const k = doc.cu[d.cus[0]], r = curveR(k); return { x: r * 1.2, y: r * 1.2 }; }
    return { x: mag * 2, y: 0 };
  }
  function dimVal(op, key, dflt) { const v = op[key]; return v === undefined ? dflt : v; }

  /* ---------- 各 op ---------- */
  const OPS = {};
  const autoHV = (a, b) => {
    const pa = pp(a), pb = pp(b), L = dist(pa, pb) || 1;
    if (Math.abs(pa.y - pb.y) < 1e-9 * Math.max(1, L)) addCons({ type: 'horizontal', pts: [a, b] });
    else if (Math.abs(pa.x - pb.x) < 1e-9 * Math.max(1, L)) addCons({ type: 'vertical', pts: [a, b] });
  };
  function lineDim(op, a, b, nm) {
    if (op.length === undefined && !op.length_name) return;
    const v = op.length === undefined ? fmtNum(dist(pp(a), pp(b)), 6) : op.length;
    addDim({ dt: 'dist', pts: [a, b], mode: 'a', sg: 1 }, v, op.length_name || (nm ? safe(nm) + '_len' : null), null);
  }
  OPS.point = op => { const p = ptRef(op.at, op.id); addCu({ type: 'point', p, con: false }); nameIt(op.id, 'P', p); };
  OPS.line = op => {
    const a = ptRef(op.from, op.id && op.id + '.start'), b = ptRef(op.to, op.id && op.id + '.end');
    if (a === b) fail('線分の始点と終点が同じ位置です');
    const id = addCu({ type: 'line', a, b, con: !!op.construction });
    nameIt(op.id, 'C', id); if (op.id) { nameIt(op.id + '.start', 'P', a); nameIt(op.id + '.end', 'P', b); }
    if (op.auto !== false) autoHV(a, b);
    lineDim(op, a, b, op.id);
  };
  OPS.polyline = op => {
    if (!Array.isArray(op.points) || op.points.length < 2) fail('polyline には points が2点以上必要です');
    const n = op.points.length, ids = op.points.map((p, i) => ptRef(p, op.id && `${op.id}.p${i}`));
    const segs = []; for (let i = 0; i + 1 < n; i++) segs.push([ids[i], ids[i + 1]]);
    if (op.closed) segs.push([ids[n - 1], ids[0]]);
    segs.forEach(([a, b], i) => {
      if (a === b) fail(`polyline の ${i} 番目の線分の長さが 0 です`);
      const id = addCu({ type: 'line', a, b, con: !!op.construction });
      if (op.id) { nameIt(`${op.id}.${i}`, 'C', id); nameIt(`${op.id}.start${i}`, 'P', a); }
      if (op.auto !== false) autoHV(a, b);
    });
  };
  OPS.rect = op => {
    let c1, c2;
    if (op.center) {
      const c = Array.isArray(op.center) ? op.center : [pp(ptRef(op.center)).x, pp(ptRef(op.center)).y];
      if (!Array.isArray(op.size) || op.size.length !== 2) fail('center 指定の rect には size: [幅, 高さ] が必要です');
      c1 = [c[0] - op.size[0] / 2, c[1] - op.size[1] / 2]; c2 = [c[0] + op.size[0] / 2, c[1] + op.size[1] / 2];
    } else {
      const a = Array.isArray(op.p1) ? op.p1 : (op.p1 ? [pp(ptRef(op.p1)).x, pp(ptRef(op.p1)).y] : null), b = Array.isArray(op.p2) ? op.p2 : (op.p2 ? [pp(ptRef(op.p2)).x, pp(ptRef(op.p2)).y] : null);
      if (!a) fail('rect には p1 (角) が必要です');
      if (!b) { if (!Array.isArray(op.size)) fail('rect には p2、または size: [幅, 高さ] が必要です'); c1 = a; c2 = [a[0] + op.size[0], a[1] + op.size[1]]; } else { c1 = a; c2 = b; }
    }
    if (Math.abs(c1[0] - c2[0]) < 1e-9 || Math.abs(c1[1] - c2[1]) < 1e-9) fail('rect の幅または高さが 0 です');
    const id = op.id, p0 = ptRef(c1, id && id + '.p0'), p2 = ptRef(c2, id && id + '.p2');
    const p1 = ptRef([c2[0], c1[1]], id && id + '.p1'), p3 = ptRef([c1[0], c2[1]], id && id + '.p3');
    const ids = [p0, p1, p2, p3], ls = [];
    ids.forEach((p, i) => {
      const q = ids[(i + 1) % 4], l = addCu({ type: 'line', a: p, b: q, con: !!op.construction }); ls.push(l);
      addCons({ type: i % 2 ? 'vertical' : 'horizontal', pts: [p, q] });
      if (id) nameIt(`${id}.l${i}`, 'C', l);
    });
    if (id) {
      const lowY = Math.min(c1[1], c2[1]), lowX = Math.min(c1[0], c2[0]);
      ls.forEach((l, i) => { const k = doc.cu[l], a = pp(k.a), b = pp(k.b); if (i % 2 === 0) nameIt(`${id}.${Math.abs(a.y - lowY) < 1e-9 ? 'bottom' : 'top'}`, 'C', l); else nameIt(`${id}.${Math.abs(a.x - lowX) < 1e-9 ? 'left' : 'right'}`, 'C', l); });
      nameIt(id, 'C', ls[0]);
    }
    if (op.center && id) {   // 対角線と中心点 (GUI の中心指定長方形と同じ)
      const m = ptRef([(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2], id + '.center');
      const d1 = addCu({ type: 'line', a: p0, b: p2, con: true }), d2 = addCu({ type: 'line', a: p1, b: p3, con: true });
      addCons({ type: 'midpoint', pts: [m], cus: [d1] }); addCons({ type: 'midpoint', pts: [m], cus: [d2] });
    }
    if (op.dimension !== false) {
      const w = op.width !== undefined ? op.width : fmtNum(Math.abs(c2[0] - c1[0]), 6), h = op.height !== undefined ? op.height : fmtNum(Math.abs(c2[1] - c1[1]), 6);
      const nm = id ? safe(id) : 'rect';
      addDim({ dt: 'dist', pts: [p0, p1], mode: 'h', sg: sgn(c2[0] - c1[0]) }, w, op.width_name || (id ? nm + '_w' : null), { x: 0, y: (c2[1] > c1[1] ? -1 : 1) * Math.max(4, sizeHint().s * 0.08) });
      addDim({ dt: 'dist', pts: [p1, p2], mode: 'v', sg: sgn(c2[1] - c1[1]) }, h, op.height_name || (id ? nm + '_h' : null), { x: (c2[0] > c1[0] ? 1 : -1) * Math.max(4, sizeHint().s * 0.08), y: 0 });
    }
  };
  OPS.circle = op => {
    const c = ptRef(op.center, op.id && op.id + '.center');
    if (op.r === undefined && op.dia === undefined) fail('circle には r (半径) または dia (直径) が必要です');
    const r = op.r !== undefined ? num(op.r, 'circle.r') : num(op.dia, 'circle.dia') / 2;
    if (!(r > 0)) fail('circle の半径は正の値にしてください');
    const id = addCu({ type: 'circle', c, r, con: !!op.construction }); nameIt(op.id, 'C', id);
    if (op.dimension !== false) addDim({ dt: 'rad', cus: [id], dia: op.r === undefined }, op.r !== undefined ? op.r : op.dia, op.dim_name || (op.id ? safe(op.id) + (op.r === undefined ? '_dia' : '_r') : null), dimOff({ dt: 'rad', cus: [id] }));
  };
  OPS.arc = op => {
    const mode = op.mode || (op.through ? '3pt' : 'center');
    const id = op.id;
    if (mode === '3pt') {
      const s = ptRef(op.start, id && id + '.start'), e = ptRef(op.end, id && id + '.end');
      const S0 = pp(s), E0 = pp(e), M0 = Array.isArray(op.through) ? { x: op.through[0], y: op.through[1] } : pp(ptRef(op.through));
      const d = 2 * (S0.x * (E0.y - M0.y) + E0.x * (M0.y - S0.y) + M0.x * (S0.y - E0.y));
      if (Math.abs(d) < 1e-9) fail('3点が一直線上にあり、円弧を作れません');
      const a2 = S0.x * S0.x + S0.y * S0.y, b2 = E0.x * E0.x + E0.y * E0.y, c2 = M0.x * M0.x + M0.y * M0.y;
      const ux = (a2 * (E0.y - M0.y) + b2 * (M0.y - S0.y) + c2 * (S0.y - E0.y)) / d, uy = (a2 * (M0.x - E0.x) + b2 * (S0.x - M0.x) + c2 * (E0.x - S0.x)) / d;
      const as = Math.atan2(S0.y - uy, S0.x - ux), ae = Math.atan2(E0.y - uy, E0.x - ux), am = Math.atan2(M0.y - uy, M0.x - ux);
      const swapped = wrap2(am - as) > wrap2(ae - as), cp = addPt(ux, uy);
      const aid = swapped ? newArcAI(cp, e, s, op.construction) : newArcAI(cp, s, e, op.construction);
      nameIt(id, 'C', aid); if (id) nameIt(id + '.center', 'P', cp);
      if (op.radius_dim) addDim({ dt: 'rad', cus: [aid], dia: false }, op.radius_dim === true ? fmtNum(Math.hypot(S0.x - ux, S0.y - uy), 6) : op.radius_dim, op.dim_name, dimOff({ dt: 'rad', cus: [aid] }));
    } else {
      const c = ptRef(op.center, id && id + '.center'), C0 = pp(c), s = ptRef(op.start, id && id + '.start'), S0 = pp(s);
      const r = dist(C0, S0); if (!(r > 1e-9)) fail('円弧の始点が中心と同じ位置です');
      let e0;
      if (isNum(op.sweep)) { const a = Math.atan2(S0.y - C0.y, S0.x - C0.x) + op.sweep * Math.PI / 180 * (op.ccw === false ? -1 : 1); e0 = [C0.x + r * Math.cos(a), C0.y + r * Math.sin(a)]; }
      else if (op.end !== undefined) e0 = op.end; else fail('arc には end (終点) または sweep (角度) が必要です');
      const e = ptRef(e0, id && id + '.end'), neg = isNum(op.sweep) && op.sweep < 0 ? true : (op.ccw === false);
      const aid = neg ? newArcAI(c, e, s, op.construction) : newArcAI(c, s, e, op.construction);
      nameIt(id, 'C', aid);
      if (op.radius_dim) addDim({ dt: 'rad', cus: [aid], dia: false }, op.radius_dim === true ? fmtNum(r, 6) : op.radius_dim, op.dim_name, dimOff({ dt: 'rad', cus: [aid] }));
    }
  };
  OPS.ellipse = op => {
    const c = ptRef(op.center, op.id && op.id + '.center'), a = ptRef(op.major_end, op.id && op.id + '.major');
    if (!(op.minor > 0)) fail('ellipse には正の数値の minor (短軸の半径) が必要です');
    const id = addCu({ type: 'ellipse', c, a, r: op.minor, con: !!op.construction }); nameIt(op.id, 'C', id);
  };
  OPS.spline = op => {
    if (!Array.isArray(op.points) || op.points.length < 2) fail('spline には points が2点以上必要です');
    const ids = op.points.map((p, i) => ptRef(p, op.id && `${op.id}.p${i}`));
    const id = addCu({ type: op.type === 'control' ? 'cspline' : 'spline', pts: ids, closed: !!op.closed && ids.length > 2, con: !!op.construction }); nameIt(op.id, 'C', id);
  };
  OPS.polygon = op => {
    const n = Math.round(op.n || op.sides); if (!(n >= 3 && n <= 64)) fail('polygon の n (辺の数) は 3〜64 です');
    const cp = ptRef(op.center, op.id && op.id + '.center'), C0 = pp(cp), R = num(op.radius, 'polygon.radius');
    if (!(R > 0)) fail('polygon の radius は正の値にしてください');
    const circ = op.mode === 'circumscribed' || op.mode === 'circ', rot = (op.rotation || 0) * Math.PI / 180;
    const Rv = circ ? R / Math.cos(Math.PI / n) : R, a0 = circ ? rot + Math.PI / n : rot;
    const cid = addCu({ type: 'circle', c: cp, r: R, con: true });
    const ids = []; for (let i = 0; i < n; i++) { const a = a0 + TAUV * i / n; ids.push(addPt(C0.x + Rv * Math.cos(a), C0.y + Rv * Math.sin(a))); if (op.id) nameIt(`${op.id}.v${i}`, 'P', ids[i]); }
    const ls = ids.map((p, i) => { const l = addCu({ type: 'line', a: p, b: ids[(i + 1) % n], con: !!op.construction }); if (op.id) nameIt(`${op.id}.e${i}`, 'C', l); return l; });
    for (let i = 1; i < n; i++) addCons({ type: 'equal', cus: [ls[0], ls[i]] });
    if (circ) ls.forEach(l => addCons(tangentCons(l, cid))); else ids.forEach(p => addCons({ type: 'pointOn', pts: [p], cus: [cid] }));
    nameIt(op.id && op.id + '.circle', 'C', cid); nameIt(op.id, 'C', ls[0]);
    if (op.dimension !== false) addDim({ dt: 'rad', cus: [cid], dia: false }, R, op.dim_name || (op.id ? safe(op.id) + '_r' : null), dimOff({ dt: 'rad', cus: [cid] }));
  };
  OPS.slot = op => {
    const id = op.id; let c1 = op.c1, c2 = op.c2;
    const P = v => Array.isArray(v) ? { x: v[0], y: v[1] } : pp(ptRef(v));
    let A = P(op.c1 !== undefined ? op.c1 : op.from), B = P(op.c2 !== undefined ? op.c2 : op.to);
    const w = num(op.width, 'slot.width'); if (!(w > 0)) fail('slot の width は正の値にしてください');
    const r = w / 2, L = dist(A, B); if (L < 1e-9) fail('slot の2点が同じ位置です');
    const u = { x: (B.x - A.x) / L, y: (B.y - A.y) / L };
    if (op.mode === 'overall') { A = { x: A.x + u.x * r, y: A.y + u.y * r }; B = { x: B.x - u.x * r, y: B.y - u.y * r }; if (dist(A, B) < 1e-9) fail('slot の全長が幅より短いです'); }
    const n = { x: -u.y, y: u.x };
    const p1 = ptRef([A.x, A.y], id && id + '.c1'), p2 = ptRef([B.x, B.y], id && id + '.c2');
    const A1 = addPt(A.x + n.x * r, A.y + n.y * r), B1 = addPt(A.x - n.x * r, A.y - n.y * r), A2 = addPt(B.x + n.x * r, B.y + n.y * r), B2 = addPt(B.x - n.x * r, B.y - n.y * r);
    const top = addCu({ type: 'line', a: A1, b: A2, con: !!op.construction }), bot = addCu({ type: 'line', a: B1, b: B2, con: !!op.construction });
    const arc1 = newArcAI(p1, A1, B1, op.construction), arc2 = newArcAI(p2, B2, A2, op.construction), axis = addCu({ type: 'line', a: p1, b: p2, con: true });
    for (const [l, a] of [[top, arc1], [top, arc2], [bot, arc1], [bot, arc2]]) addCons(tangentCons(l, a));
    addCons({ type: 'equal', cus: [arc1, arc2] });
    if (id) { nameIt(id, 'C', top); nameIt(id + '.top', 'C', top); nameIt(id + '.bottom', 'C', bot); nameIt(id + '.arc1', 'C', arc1); nameIt(id + '.arc2', 'C', arc2); nameIt(id + '.axis', 'C', axis); }
    if (op.dimension !== false) addDim({ dt: 'rad', cus: [arc1], dia: true }, w, op.dim_name || (id ? safe(id) + '_w' : null), { x: -n.x * r * 2.2, y: -n.y * r * 2.2 });
  };
  OPS.fillet = op => {
    const a = lineK(op.a), b = lineK(op.b), r = num(op.r, 'fillet.r');
    if (!(r > 0)) fail('fillet の r は正の値にしてください');
    const k1 = a.k, k2 = b.k, same = (p, q) => p === q || dist(pp(p), pp(q)) < 1e-6;
    let P1 = null, P2 = null, f1, f2;
    for (const x of ['a', 'b']) for (const y of ['a', 'b']) if (same(k1[x], k2[y])) { P1 = k1[x]; P2 = k2[y]; f1 = x; f2 = y; }
    if (P1 == null) fail('2本の線分が端点で接していません');
    const O1 = k1[f1 === 'a' ? 'b' : 'a'], O2 = k2[f2 === 'a' ? 'b' : 'a'], p = pp(P1), o1 = pp(O1), o2 = pp(O2), L1 = dist(p, o1), L2 = dist(p, o2);
    const u = { x: (o1.x - p.x) / L1, y: (o1.y - p.y) / L1 }, v = { x: (o2.x - p.x) / L2, y: (o2.y - p.y) / L2 };
    const phi = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)));
    if (phi < 1e-3 || phi > Math.PI - 1e-3) fail('2本の線分が平行なためフィレットできません');
    const t = r / Math.tan(phi / 2); if (t >= L1 - 1e-6 || t >= L2 - 1e-6) fail('フィレットの半径が大きすぎます');
    const ta = { x: p.x + u.x * t, y: p.y + u.y * t }, tb = { x: p.x + v.x * t, y: p.y + v.y * t };
    let bx = u.x + v.x, by = u.y + v.y; const bl = Math.hypot(bx, by); bx /= bl; by /= bl;
    const cd = r / Math.sin(phi / 2), ctr = { x: p.x + bx * cd, y: p.y + by * cd };
    const A = addPt(ta.x, ta.y), B = addPt(tb.x, tb.y), Cc = addPt(ctr.x, ctr.y);
    k1[f1] = A; k2[f2] = B;
    for (const c of Object.values(doc.cons)) {
      if (c.type !== 'horizontal' && c.type !== 'vertical') continue;
      if (c.pts.includes(P1) && c.pts.includes(O1)) c.pts = c.pts.map(x => x === P1 ? A : x);
      else if (c.pts.includes(P2) && c.pts.includes(O2)) c.pts = c.pts.map(x => x === P2 ? B : x);
    }
    const crs = (ta.x - ctr.x) * (tb.y - ctr.y) - (ta.y - ctr.y) * (tb.x - ctr.x);
    const aid = newArcAI(Cc, crs > 0 ? A : B, crs > 0 ? B : A, false);
    addCons({ type: 'tangent', cus: [a.id, aid], sg: sgn(leftD(ctr, k1)) }); addCons({ type: 'tangent', cus: [b.id, aid], sg: sgn(leftD(ctr, k2)) });
    nameIt(op.id, 'C', aid); if (op.id) nameIt(op.id + '.center', 'P', Cc);
    if (op.dimension !== false) addDim({ dt: 'rad', cus: [aid], dia: false }, r, op.dim_name || (op.id ? safe(op.id) + '_r' : null), { x: -bx * r * 1.8, y: -by * r * 1.8 });
  };
  OPS.chamfer = op => {
    const a = lineK(op.a), b = lineK(op.b), d = num(op.d, 'chamfer.d');
    if (!(d > 0)) fail('chamfer の d は正の値にしてください');
    const k1 = a.k, k2 = b.k, same = (p, q) => p === q || dist(pp(p), pp(q)) < 1e-6;
    let P1 = null, P2 = null, f1, f2;
    for (const x of ['a', 'b']) for (const y of ['a', 'b']) if (same(k1[x], k2[y])) { P1 = k1[x]; P2 = k2[y]; f1 = x; f2 = y; }
    if (P1 == null) fail('2本の線分が端点で接していません');
    const O1 = k1[f1 === 'a' ? 'b' : 'a'], O2 = k2[f2 === 'a' ? 'b' : 'a'], p = pp(P1), o1 = pp(O1), o2 = pp(O2), L1 = dist(p, o1), L2 = dist(p, o2);
    if (d >= L1 - 1e-6 || d >= L2 - 1e-6) fail('面取りの距離が大きすぎます');
    const A = addPt(p.x + (o1.x - p.x) / L1 * d, p.y + (o1.y - p.y) / L1 * d), B = addPt(p.x + (o2.x - p.x) / L2 * d, p.y + (o2.y - p.y) / L2 * d);
    k1[f1] = A; k2[f2] = B;
    for (const c of Object.values(doc.cons)) {
      if (c.type !== 'horizontal' && c.type !== 'vertical') continue;
      if (c.pts.includes(P1) && c.pts.includes(O1)) c.pts = c.pts.map(x => x === P1 ? A : x);
      else if (c.pts.includes(P2) && c.pts.includes(O2)) c.pts = c.pts.map(x => x === P2 ? B : x);
    }
    const l = addCu({ type: 'line', a: A, b: B, con: false }); nameIt(op.id, 'C', l);
  };
  OPS.mirror = op => {
    const ax = lineK(op.axis), a = pp(ax.k.a), b = pp(ax.k.b), dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
    const refl = p => { const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, fx = a.x + dx * t, fy = a.y + dy * t; return { x: 2 * fx - p.x, y: 2 * fy - p.y, d: Math.hypot(p.x - fx, p.y - fy) }; };
    const map = {}, m = id => {
      if (map[id] != null) return map[id];
      const r = refl(pp(id)); if (r.d < 1e-7) return (map[id] = id);
      const nid = addPt(r.x, r.y); addCons({ type: 'symmetric', pts: [id, nid], cus: [ax.id] }); return (map[id] = nid);
    };
    (op.items || []).forEach((nm, i) => {
      const cid = cuRef(nm), k = doc.cu[cid]; let nid;
      if (k.type === 'line') nid = addCu({ type: 'line', a: m(k.a), b: m(k.b), con: k.con });
      else if (k.type === 'circle') { nid = addCu({ type: 'circle', c: m(k.c), r: k.r, con: k.con }); addCons({ type: 'equal', cus: [cid, nid] }); }
      else if (k.type === 'arc') nid = newArcAI(m(k.c), m(k.e), m(k.s), k.con);
      else if (k.type === 'ellipse') nid = addCu({ type: 'ellipse', c: m(k.c), a: m(k.a), r: k.r, con: k.con });
      else if (k.type === 'spline' || k.type === 'cspline') nid = addCu({ type: k.type, pts: k.pts.map(m), closed: k.closed, con: k.con });
      else fail(`"${nm}" はミラーできない図形です`);
      nameIt(op.suffix ? nm + op.suffix : (op.id ? `${op.id}.${i}` : null), 'C', nid);
    });
  };
  OPS.constrain = op => {
    const T = op.type, refs = (op.refs || []).map(anyRef);
    const P = refs.filter(r => r.k === 'P'), C = refs.filter(r => r.k === 'C'), K = C.map(r => doc.cu[r.id]);
    const isL = k => k && k.type === 'line', isR = k => k && (k.type === 'circle' || k.type === 'arc');
    const need = (cond, msg) => { if (!cond) fail(`${T}: ${msg}`); };
    switch (T) {
      case 'coincident':
        if (P.length === 2) { need(P[0].id !== P[1].id, '同じ点が2回指定されています'); addCons({ type: 'coincident', pts: [P[0].id, P[1].id] }); }
        else { need(P.length === 1 && C.length === 1, 'refs は [点, 点] か [点, 曲線] です'); addCons({ type: 'pointOn', pts: [P[0].id], cus: [C[0].id] }); }
        break;
      case 'horizontal': case 'vertical':
        if (C.length === 1) { need(isL(K[0]), '線分を指定してください'); addCons({ type: T, pts: [K[0].a, K[0].b] }); }
        else { need(P.length === 2, 'refs は [線分] か [点, 点] です'); addCons({ type: T, pts: [P[0].id, P[1].id] }); }
        break;
      case 'parallel': case 'perpendicular': case 'collinear':
        need(C.length === 2 && isL(K[0]) && isL(K[1]), 'refs は [線分, 線分] です'); addCons({ type: T, cus: [C[0].id, C[1].id] }); break;
      case 'equal':
        need(C.length === 2 && ((isL(K[0]) && isL(K[1])) || (isR(K[0]) && isR(K[1]))), 'refs は [線分, 線分] か [円/円弧, 円/円弧] です'); addCons({ type: 'equal', cus: [C[0].id, C[1].id] }); break;
      case 'tangent': need(C.length === 2, 'refs は図形2つです'); addCons(tangentCons(C[0].id, C[1].id)); break;
      case 'concentric': need(C.length === 2 && isR(K[0]) && isR(K[1]), 'refs は [円/円弧, 円/円弧] です'); addCons({ type: 'concentric', pts: [K[0].c, K[1].c] }); break;
      case 'midpoint': need(P.length === 1 && C.length === 1 && isL(K[0]), 'refs は [点, 線分] です'); addCons({ type: 'midpoint', pts: [P[0].id], cus: [C[0].id] }); break;
      case 'symmetric': need(P.length === 2 && C.length === 1 && isL(K[0]), 'refs は [点, 点, 対称軸の線分] です'); addCons({ type: 'symmetric', pts: [P[0].id, P[1].id], cus: [C[0].id] }); break;
      case 'fix': {
        const ids = P.length ? P.map(p => p.id) : [].concat(...K.map(k => cuPts(k)));
        need(ids.length, '点または図形を指定してください');
        for (const id of ids) if (id !== 1) addCons({ type: 'fix', pts: [id], x: pp(id).x, y: pp(id).y });
        break;
      }
      default: fail('constrain の type が不正です: ' + T);
    }
  };
  OPS.fix = op => OPS.constrain({ type: 'fix', refs: op.refs || [op.ref] });
  OPS.dim = op => {
    const T = op.type, val = op.value;
    if (val === undefined) fail('dim には value (数値または式) が必要です');
    const nm = op.name;
    const lineOf = r => lineK(r).k;
    let d;
    switch (T) {
      case 'length': { const k = lineOf(op.ref); d = { dt: 'dist', pts: [k.a, k.b], mode: 'a', sg: 1 }; break; }
      case 'distance': case 'horizontal': case 'vertical': {
        const a = ptExisting(op.a), b = ptExisting(op.b); if (a === b) fail('同じ点の間には寸法を付けられません');
        const mode = T === 'distance' ? (op.direction === 'horizontal' ? 'h' : op.direction === 'vertical' ? 'v' : 'a') : (T === 'horizontal' ? 'h' : 'v');
        const p = pp(a), q = pp(b);
        d = { dt: 'dist', pts: [a, b], mode, sg: mode === 'h' ? sgn(q.x - p.x) : mode === 'v' ? sgn(q.y - p.y) : 1 };
        break;
      }
      case 'diameter': case 'radius': {
        const id = cuRef(op.ref), k = doc.cu[id];
        if (k.type === 'ellipse') { d = { dt: 'rad', cus: [id], dia: true, axis: op.axis === 'major' ? 'a' : 'b' }; break; }
        if (k.type !== 'circle' && k.type !== 'arc') fail('diameter/radius は円・円弧・楕円に付けます');
        d = { dt: 'rad', cus: [id], dia: T === 'diameter' }; break;
      }
      case 'angle': {
        const a = lineK(op.a), b = lineK(op.b);
        const da = (() => { const p = pp(a.k.a), q = pp(a.k.b); return { x: q.x - p.x, y: q.y - p.y }; })(), db = (() => { const p = pp(b.k.a), q = pp(b.k.b); return { x: q.x - p.x, y: q.y - p.y }; })();
        let s1 = 1, s2 = op.supplement ? -1 : 1, ids = [a.id, b.id];
        const th = Math.atan2(s1 * da.x * s2 * db.y - s1 * da.y * s2 * db.x, s1 * s2 * (da.x * db.x + da.y * db.y));
        if (th < 0) { ids = [b.id, a.id]; [s1, s2] = [s2, s1]; }
        d = { dt: 'ang', cus: ids, s1, s2 }; break;
      }
      case 'angle_h': { const a = lineK(op.ref); d = { dt: 'angH', cus: [a.id] }; break; }
      case 'point_line': { const p = ptExisting(op.point), l = lineK(op.line), left = leftD(pp(p), l.k); if (Math.abs(left) < 1e-9) fail('点が線の上にあり、距離の寸法を付けられません'); d = { dt: 'distPL', pts: [p], cus: [l.id], sg: sgn(left) }; break; }
      default: fail('dim の type が不正です: ' + T + ' (length / distance / horizontal / vertical / diameter / radius / angle / angle_h / point_line)');
    }
    addDim(d, val, nm, op.offset ? { x: op.offset[0], y: op.offset[1] } : dimOff(d));
  };
  OPS.construction = op => { for (const r of op.refs || [op.ref]) { const k = doc.cu[cuRef(r)]; k.con = op.value !== false; } };
  OPS.delete = op => {
    for (const r of op.refs || [op.ref]) {
      const e = NAMES()[r]; if (!e) fail(`名前 "${r}" が見つかりません`);
      if (e.k === 'C') delete doc.cu[e.id];
      else if (e.k === 'P') { for (const cid in doc.cu) { const k = doc.cu[cid]; if (!k.axis && cuPts(k).includes(e.id)) delete doc.cu[cid]; } }
      delete NAMES()[r];
    }
  };
  /* メモ (付箋・文字・つなぐ線) */
  const notes = () => { doc.notes = doc.notes || { items: [] }; return doc.notes.items; };
  const nid = () => doc.nid++;
  OPS.note = op => {
    const at = op.at; if (!Array.isArray(at)) fail('note には at: [x, y] が必要です');
    const it = { id: nid(), t: 'note', x: at[0], y: at[1], w: op.width || 40, text: String(op.text || ''), color: op.color || '#ffe066', fs: op.size || 3.5 };
    notes().push(it); nameIt(op.id, 'N', it.id);
  };
  OPS.text = op => {
    const at = op.at; if (!Array.isArray(at)) fail('text には at: [x, y] が必要です');
    const it = { id: nid(), t: 'text', x: at[0], y: at[1], text: String(op.text || ''), size: op.size || 4, color: op.color || '#1b1b1b' };
    notes().push(it); nameIt(op.id, 'N', it.id);
  };
  OPS.link = op => {
    const a = NAMES()[op.a], b = NAMES()[op.b];
    if (!a || a.k !== 'N' || !b || b.k !== 'N') fail('link の a, b は note / text の名前です');
    notes().push({ id: nid(), t: 'link', a: a.id, b: b.id });
  };

  /* ---------- 実行 ---------- */
  const R = { warnings: [], OPS };
  function applyOps(ops, opt) {
    opt = opt || {}; R.warnings = [];
    const res = { applied: 0, errors: [] };
    if (!Array.isArray(ops)) { res.errors.push({ index: -1, message: 'ops は配列で指定してください' }); return res; }
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i], snap = JSON.stringify(doc);
      let err = null;
      try {
        const f = OPS[op && op.op]; if (!f) fail(`未対応の op です: ${op && op.op} (使える op: ${Object.keys(OPS).join(', ')})`);
        f(op); gc();
        const r = solveDoc();
        if (!r.ok) err = '拘束が競合しているため解けません (他の拘束や寸法と矛盾しています)。この操作は取り消されました';
      } catch (e) { err = e.message || String(e); }
      if (err) { doc = JSON.parse(snap); res.errors.push({ index: i, op: op && op.op, id: op && op.id, message: err }); if (opt.stopOnError !== false) break; }
      else res.applied++;
    }
    solveDoc(); analyzeDoc();
    res.warnings = R.warnings.slice();
    return res;
  }
  function setDim(name, value) {
    const d = dimsList().find(x => x.name === name);
    if (!d) return { ok: false, message: `寸法 "${name}" が見つかりません。使える名前: ${dimsList().map(x => x.name).join(', ')}` };
    if (d.driven) return { ok: false, message: `"${name}" は参照寸法なので変更できません` };
    const snap = JSON.stringify(doc); d.expr = String(value);
    const r = solveDoc();
    if (!r.ok) { doc = JSON.parse(snap); solveDoc(); analyzeDoc(); return { ok: false, message: '拘束が競合して解けないため、変更を取り消しました' }; }
    analyzeDoc(); return { ok: true };
  }

  /* ---------- 報告 (AI が読む構造化データ) ---------- */
  const r3 = v => Math.round(v * 1e4) / 1e4;
  const xy = p => [r3(p.x), r3(p.y)];
  function entityName(k) { return nameOf('C', k.id) || ('c' + k.id); }
  function pointName(id) { return id === 1 ? 'origin' : (nameOf('P', id) || ('p' + id)); }
  function describeCurve(k) {
    const o = { name: entityName(k), type: k.type, construction: !!k.con, constrained: !!S.status.cuDef[k.id] };
    if (k.type === 'line') { const a = pp(k.a), b = pp(k.b); Object.assign(o, { from: xy(a), to: xy(b), length: r3(dist(a, b)), angle_deg: r3(wrap2(Math.atan2(b.y - a.y, b.x - a.x)) * 180 / Math.PI) }); }
    else if (k.type === 'circle') Object.assign(o, { center: xy(pp(k.c)), radius: r3(k.r), diameter: r3(k.r * 2) });
    else if (k.type === 'arc') { const ai = arcInfo(k); Object.assign(o, { center: xy(pp(k.c)), radius: r3(ai.r), start: xy(pp(k.s)), end: xy(pp(k.e)), sweep_deg: r3(ai.sw * 180 / Math.PI) }); }
    else if (k.type === 'ellipse') { const c = pp(k.c), a = pp(k.a); Object.assign(o, { center: xy(c), major_radius: r3(dist(c, a)), minor_radius: r3(k.r), major_end: xy(a) }); }
    else if (k.type === 'spline' || k.type === 'cspline') Object.assign(o, { points: k.pts.map(id => xy(pp(id))), closed: !!k.closed, kind: k.type === 'spline' ? 'fit' : 'control' });
    else if (k.type === 'point') o.at = xy(pp(k.p));
    return o;
  }
  function bbox() {
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    const e = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    for (const k of Object.values(doc.cu)) {
      if (k.axis || k.con) continue;
      if (k.type === 'circle') { const c = pp(k.c); e(c.x - k.r, c.y - k.r); e(c.x + k.r, c.y + k.r); }
      else if (k.type === 'arc') { const ai = arcInfo(k); e(ai.cx - ai.r, ai.cy - ai.r); e(ai.cx + ai.r, ai.cy + ai.r); }
      else if (k.type === 'ellipse' || k.type === 'spline' || k.type === 'cspline') curveSamples(k, pp).forEach(p => e(p.x, p.y));
      else cuPts(k).forEach(id => e(pp(id).x, pp(id).y));
    }
    return x0 > x1 ? null : { min: [r3(x0), r3(y0)], max: [r3(x1), r3(y1)], size: [r3(x1 - x0), r3(y1 - y0)] };
  }
  function report() {
    analyzeDoc();
    const curves = Object.values(doc.cu).filter(k => !k.axis);
    const entities = curves.map(describeCurve);
    const dims = dimsList().map(d => ({ name: d.name, kind: d.dt, value: r3(dimDisp(d)), unit: isAng(d) ? 'deg' : 'mm', driven: !!d.driven, expr: d.expr === undefined ? null : d.expr }));
    const cons = Object.values(doc.cons).filter(c => !c.hid && c.type !== 'dim').map(c => ({
      type: c.type, refs: [...(c.pts || []).map(pointName), ...(c.cus || []).map(i => entityName(doc.cu[i] || { id: i }))],
    }));
    const free = entities.filter(e => !e.constrained && !e.construction).map(e => e.name);
    const dof = S.status.dof;
    return {
      status: !curves.length ? 'empty' : dof === 0 ? 'fully_constrained' : 'under_constrained',
      dof, unconstrained_entities: free, bbox: bbox(), entities, dimensions: dims, constraints: cons,
      notes: ((doc.notes && doc.notes.items) || []).filter(i => i.t !== 'link').map(i => ({ type: i.t, text: i.text, at: [r3(i.x), r3(i.y)] })),
    };
  }

  /* ---------- 出力 ---------- */
  function svg(opt) {
    opt = opt || {};
    const bb = bbox(); if (!bb) return '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><text x="4" y="22" font-size="12">empty</text></svg>';
    const pad = Math.max(bb.size[0], bb.size[1]) * 0.12 + 4, W = bb.size[0] + pad * 2, H = bb.size[1] + pad * 2, fs = Math.max(W, H) / 60;
    const X = x => r3(x - bb.min[0] + pad), Y = y => r3(bb.max[1] + pad - y);
    const out = [], sw = fs / 6;
    for (const k of Object.values(doc.cu)) {
      if (k.axis) continue;
      const free = !S.status.cuDef[k.id], col = k.con ? '#b07a1a' : free ? '#1766d6' : '#161616', dash = k.con ? ` stroke-dasharray="${fs / 2} ${fs / 3}"` : '';
      const base = `fill="none" stroke="${col}" stroke-width="${sw}"${dash}`;
      if (k.type === 'line') { const a = pp(k.a), b = pp(k.b); out.push(`<line x1="${X(a.x)}" y1="${Y(a.y)}" x2="${X(b.x)}" y2="${Y(b.y)}" ${base}/>`); }
      else if (k.type === 'circle') { const c = pp(k.c); out.push(`<circle cx="${X(c.x)}" cy="${Y(c.y)}" r="${r3(k.r)}" ${base}/>`); }
      else if (k.type === 'arc') { const ai = arcInfo(k), s = pp(k.s), e = pp(k.e); out.push(`<path d="M ${X(s.x)} ${Y(s.y)} A ${r3(ai.r)} ${r3(ai.r)} 0 ${ai.sw > Math.PI ? 1 : 0} 0 ${X(e.x)} ${Y(e.y)}" ${base}/>`); }
      else if (k.type === 'ellipse') { const c = pp(k.c), a = pp(k.a), A = dist(c, a), deg = Math.atan2(a.y - c.y, a.x - c.x) * 180 / Math.PI; out.push(`<ellipse cx="${X(c.x)}" cy="${Y(c.y)}" rx="${r3(A)}" ry="${r3(k.r)}" transform="rotate(${r3(-deg)} ${X(c.x)} ${Y(c.y)})" ${base}/>`); }
      else if (k.type === 'spline' || k.type === 'cspline') { const sm = curveSamples(k, pp); out.push(`<path d="M ${sm.map(p => X(p.x) + ' ' + Y(p.y)).join(' L ')}${k.closed ? ' Z' : ''}" ${base}/>`); }
      if (opt.labels && !k.con) {
        let m = null;
        if (k.type === 'line') { const a = pp(k.a), b = pp(k.b); m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
        else if (k.type === 'circle' || k.type === 'ellipse') m = pp(k.c);
        else if (k.type === 'arc') { const ai = arcInfo(k), am = ai.a0 + ai.sw / 2; m = { x: ai.cx + ai.r * Math.cos(am), y: ai.cy + ai.r * Math.sin(am) }; }
        if (m) out.push(`<text x="${X(m.x)}" y="${Y(m.y) - fs * 0.4}" font-size="${fs}" fill="#c2255c" text-anchor="middle" font-family="sans-serif">${entityName(k)}</text>`);
      }
    }
    if (opt.labels) {
      for (const id of visPts()) { const p = pp(id); out.push(`<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${fs / 5}" fill="#c2255c"/>`); }
      for (const d of dimsList()) {
        let m = null;
        if (d.dt === 'dist') { const p = pp(d.pts[0]), q = pp(d.pts[1]); m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; }
        else if (d.dt === 'distPL') m = pp(d.pts[0]); else if (d.dt === 'rad') m = pp(doc.cu[d.cus[0]].c);
        else if (d.dt === 'angH') m = pp(doc.cu[d.cus[0]].a);
        else if (d.dt === 'ang') { const k = doc.cu[d.cus[0]]; m = pp(k.a); }
        if (m) out.push(`<text x="${X(m.x)}" y="${Y(m.y) + fs * 1.3}" font-size="${fs * 0.9}" fill="#0b7285" text-anchor="middle" font-family="sans-serif">${d.name}=${fmtNum(dimDisp(d), 3)}${isAng(d) ? '°' : ''}</text>`);
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r3(W)} ${r3(H)}" width="${Math.min(900, Math.round(W * 6))}"><rect width="100%" height="100%" fill="#ffffff"/>${out.join('')}</svg>\n`;
  }
  function dxf() { let t = ''; const keep = root.download; root.download = (n, text) => { t = text; }; try { exportDXF(); } finally { root.download = keep; } return t; }
  function serialize() { return JSON.stringify({ app: 'sketch2d', v: 1, doc }); }
  function load(text) {
    const o = typeof text === 'string' && text.trim() ? JSON.parse(text) : { doc: newDoc() };
    const d = o.doc || o; if (!d.pts || !d.cu || !d.cons) throw new Error('Sketch2D のファイルではありません');
    if (!d.notes) d.notes = { items: [] };
    doc = d; solveDoc(); analyzeDoc();
  }

  root.SketchAI = { applyOps, setDim, report, svg, dxf, serialize, load, opNames: () => Object.keys(OPS) };
})(globalThis);
