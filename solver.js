/* 2D幾何拘束ソルバー (Levenberg–Marquardt + 数値ヤコビアン)
 *
 * doc = { pts:{id:{x,y}}, cu:{id:{type:'line'|'circle'|'arc'|'point', a,b | c,r | c,s,e | p}}, cons:{id:{...}} }
 * 変数ベクトル X = [各点の x,y ..., 各円の r ...]
 */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2, H = 1e-6;
  const wrapPi = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

  function buildCtx(doc) {
    const pi = {}, ri = {};
    let n = 0;
    for (const id in doc.pts) { pi[id] = n; n += 2; }
    for (const id in doc.cu) if (doc.cu[id].type === 'circle' || doc.cu[id].type === 'ellipse') ri[id] = n++;
    const X = new Float64Array(n);
    for (const id in pi) { X[pi[id]] = doc.pts[id].x; X[pi[id] + 1] = doc.pts[id].y; }
    for (const id in ri) X[ri[id]] = doc.cu[id].r;
    return { doc, pi, ri, X, n };
  }
  function writeBack(ctx) {
    const { doc, pi, ri, X } = ctx;
    for (const id in pi) { doc.pts[id].x = X[pi[id]]; doc.pts[id].y = X[pi[id] + 1]; }
    for (const id in ri) doc.cu[id].r = X[ri[id]];
  }

  function access(ctx) {
    const { X, pi, ri, doc } = ctx, cu = doc.cu;
    const x = id => X[pi[id]], y = id => X[pi[id] + 1];
    const rad = id => {
      const k = cu[id];
      if (k.type === 'circle' || k.type === 'ellipse') return X[ri[id]];
      return Math.hypot(x(k.c) - x(k.s), y(k.c) - y(k.s));
    };
    const dir = id => { const k = cu[id]; return [x(k.b) - x(k.a), y(k.b) - y(k.a)]; };
    const len = id => Math.hypot.apply(null, dir(id)) || 1e-9;
    const meas = id => cu[id].type === 'line' ? len(id) : rad(id);
    // 点 p の直線 id (無限直線) までの符号付き距離
    const sdist = (p, id) => {
      const k = cu[id], ax = x(k.a), ay = y(k.a);
      const dx = x(k.b) - ax, dy = y(k.b) - ay, L = Math.hypot(dx, dy) || 1e-9;
      return ((x(p) - ax) * dy - (y(p) - ay) * dx) / L;
    };
    return { x, y, rad, dir, len, meas, sdist, cu };
  }

  // 寸法の現在値 (符号・向き込み)
  function measureDim(c, A) {
    switch (c.dt) {
      case 'dist': {
        const p = c.pts[0], q = c.pts[1];
        if (c.mode === 'h') return (A.x(q) - A.x(p)) * c.sg;
        if (c.mode === 'v') return (A.y(q) - A.y(p)) * c.sg;
        return Math.hypot(A.x(q) - A.x(p), A.y(q) - A.y(p));
      }
      case 'distPL': return -A.sdist(c.pts[0], c.cus[0]) * c.sg;
      case 'rad': {
        const k = A.cu[c.cus[0]];
        if (k.type === 'ellipse' && c.axis === 'a') return Math.hypot(A.x(k.a) - A.x(k.c), A.y(k.a) - A.y(k.c));
        return A.rad(c.cus[0]);
      }
      case 'angH': { const d = A.dir(c.cus[0]); return Math.atan2(d[1], d[0]); }
      case 'ang': {
        const d1 = A.dir(c.cus[0]), d2 = A.dir(c.cus[1]);
        const ax = d1[0] * c.s1, ay = d1[1] * c.s1, bx = d2[0] * c.s2, by = d2[1] * c.s2;
        return Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
      }
    }
    return 0;
  }

  function res(c, A) {
    const cu = A.cu;
    switch (c.type) {
      case 'coincident': case 'concentric':
        return [A.x(c.pts[0]) - A.x(c.pts[1]), A.y(c.pts[0]) - A.y(c.pts[1])];
      case 'pointOn': {
        const k = cu[c.cus[0]];
        if (k.type === 'line') return [A.sdist(c.pts[0], c.cus[0])];
        if (k.type === 'ellipse') {
          const p = c.pts[0], ux = A.x(k.a) - A.x(k.c), uy = A.y(k.a) - A.y(k.c), a = Math.hypot(ux, uy) || 1e-9, b = A.rad(c.cus[0]) || 1e-9;
          const px = A.x(p) - A.x(k.c), py = A.y(p) - A.y(k.c);
          const s1 = (px * ux + py * uy) / a / a, s2 = (-px * uy + py * ux) / a / b;
          return [(Math.hypot(s1, s2) - 1) * Math.min(a, b)];
        }
        return [Math.hypot(A.x(c.pts[0]) - A.x(k.c), A.y(c.pts[0]) - A.y(k.c)) - A.rad(c.cus[0])];
      }
      case 'horizontal': return [A.y(c.pts[0]) - A.y(c.pts[1])];
      case 'vertical': return [A.x(c.pts[0]) - A.x(c.pts[1])];
      case 'parallel': case 'perpendicular': {
        const d1 = A.dir(c.cus[0]), d2 = A.dir(c.cus[1]);
        const l = (Math.hypot(d1[0], d1[1]) || 1e-9) * (Math.hypot(d2[0], d2[1]) || 1e-9);
        return [c.type === 'parallel' ? (d1[0] * d2[1] - d1[1] * d2[0]) / l : (d1[0] * d2[0] + d1[1] * d2[1]) / l];
      }
      case 'collinear': {
        const k2 = cu[c.cus[1]];
        return [A.sdist(k2.a, c.cus[0]), A.sdist(k2.b, c.cus[0])];
      }
      case 'equal': return [A.meas(c.cus[0]) - A.meas(c.cus[1])];
      case 'tangent': {
        const k1 = cu[c.cus[0]], k2 = cu[c.cus[1]];
        if (k1.type === 'line') return [-A.sdist(k2.c, c.cus[0]) - c.sg * A.rad(c.cus[1])];
        const d = Math.hypot(A.x(k1.c) - A.x(k2.c), A.y(k1.c) - A.y(k2.c));
        return [d - (c.k1 * A.rad(c.cus[0]) + c.k2 * A.rad(c.cus[1]))];
      }
      case 'tangentAt': {   // 端点を共有する 線×円弧 / 円弧×円弧 の正接 (端点で接線が一致)
        const k1 = cu[c.cus[0]], k2 = cu[c.cus[1]], P = c.pts[0];
        const v2x = A.x(k2.c) - A.x(P), v2y = A.y(k2.c) - A.y(P), l2 = Math.hypot(v2x, v2y) || 1e-9;
        if (k1.type === 'line') {
          const d = A.dir(c.cus[0]), ld = Math.hypot(d[0], d[1]) || 1e-9;
          return [(d[0] * v2x + d[1] * v2y) / (ld * l2)];
        }
        const v1x = A.x(k1.c) - A.x(P), v1y = A.y(k1.c) - A.y(P), l1 = Math.hypot(v1x, v1y) || 1e-9;
        return [(v1x * v2y - v1y * v2x) / (l1 * l2)];
      }
      case 'midpoint': {
        const k = cu[c.cus[0]], p = c.pts[0];
        return [A.x(p) - (A.x(k.a) + A.x(k.b)) / 2, A.y(p) - (A.y(k.a) + A.y(k.b)) / 2];
      }
      case 'arcR': { // 円弧の終点は始点と同じ半径上にある
        const k = cu[c.cus[0]];
        return [Math.hypot(A.x(k.e) - A.x(k.c), A.y(k.e) - A.y(k.c)) - Math.hypot(A.x(k.s) - A.x(k.c), A.y(k.s) - A.y(k.c))];
      }
      case 'fix': return [A.x(c.pts[0]) - c.x, A.y(c.pts[0]) - c.y];
      case 'symmetric': {
        const k = cu[c.cus[0]], p = c.pts[0], q = c.pts[1];
        const mx = (A.x(p) + A.x(q)) / 2, my = (A.y(p) + A.y(q)) / 2;
        const dx = A.x(k.b) - A.x(k.a), dy = A.y(k.b) - A.y(k.a), L = Math.hypot(dx, dy) || 1e-9;
        return [((mx - A.x(k.a)) * dy - (my - A.y(k.a)) * dx) / L,
                ((A.x(q) - A.x(p)) * dx + (A.y(q) - A.y(p)) * dy) / L];
      }
      case 'dim': {
        const m = measureDim(c, A);
        return [(c.dt === 'ang' || c.dt === 'angH') ? wrapPi(m - c.value) : m - c.value];
      }
    }
    return [];
  }

  function varsOf(c, ctx) {
    const s = new Set(), { pi, ri, doc } = ctx;
    const addP = p => { s.add(pi[p]); s.add(pi[p] + 1); };
    for (const p of c.pts || []) addP(p);
    for (const id of c.cus || []) {
      const k = doc.cu[id];
      if (k.type === 'line') { addP(k.a); addP(k.b); }
      else if (k.type === 'circle') { addP(k.c); s.add(ri[id]); }
      else if (k.type === 'arc') { addP(k.c); addP(k.s); addP(k.e); }
      else if (k.type === 'ellipse') { addP(k.c); addP(k.a); s.add(ri[id]); }
      else if (k.pts) k.pts.forEach(addP);
    }
    return [...s];
  }

  function buildEqs(ctx) {
    const A = access(ctx), eqs = [];
    for (const id in ctx.doc.cons) {
      const c = ctx.doc.cons[id];
      if (c.driven) continue;
      const vars = varsOf(c, ctx);
      if (!vars.length) continue;
      eqs.push({ c, vars, f: () => res(c, A) });
    }
    return eqs;
  }
  // ソフト目標 (ドラッグ用): X[idx] を t に引き寄せる
  function softEq(ctx, idx, t, w) { return { soft: true, vars: [idx], f: () => [w * (ctx.X[idx] - t)] }; }

  function jacBlock(X, e, m) {
    const k = e.vars.length, J = new Float64Array(m * k);
    for (let j = 0; j < k; j++) {
      const v = e.vars[j], x0 = X[v];
      X[v] = x0 + H; const rp = e.f();
      X[v] = x0 - H; const rm = e.f();
      X[v] = x0;
      for (let i = 0; i < m; i++) J[i * k + j] = (rp[i] - rm[i]) / (2 * H);
    }
    return J;
  }

  function groupEqs(ctx, eqs) {
    const par = new Int32Array(ctx.n);
    for (let i = 0; i < ctx.n; i++) par[i] = i;
    const find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    for (const e of eqs) for (let j = 1; j < e.vars.length; j++) {
      const a = find(e.vars[0]), b = find(e.vars[j]);
      if (a !== b) par[a] = b;
    }
    const m = new Map();
    for (const e of eqs) {
      const r = find(e.vars[0]);
      if (!m.has(r)) m.set(r, []);
      m.get(r).push(e);
    }
    return [...m.values()];
  }

  function chol(B, n) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let s = B[i * n + j];
        for (let k = 0; k < j; k++) s -= B[i * n + k] * B[j * n + k];
        if (i === j) { if (!(s > 1e-300)) return false; B[i * n + i] = Math.sqrt(s); }
        else B[i * n + j] = s / B[j * n + j];
      }
    }
    return true;
  }

  function lm(X, eqs, tol, maxIt) {
    const g2l = new Map(), vs = [];
    for (const e of eqs) for (const v of e.vars) if (!g2l.has(v)) { g2l.set(v, vs.length); vs.push(v); }
    for (const e of eqs) e.lv = e.vars.map(v => g2l.get(v));
    const n = vs.length;
    const evalAll = () => {
      let c = 0, mx = 0;
      for (const e of eqs) {
        const r = e.f(); e.r = r;
        for (let i = 0; i < r.length; i++) { c += r[i] * r[i]; const a = Math.abs(r[i]); if (a > mx) mx = a; }
      }
      return [c, mx];
    };
    const evalCost = () => {
      let c = 0;
      for (const e of eqs) { const r = e.f(); for (let i = 0; i < r.length; i++) c += r[i] * r[i]; }
      return c;
    };
    let [cost, mx] = evalAll();
    if (mx < tol) return { res: mx };
    const A = new Float64Array(n * n), B = new Float64Array(n * n);
    const gv = new Float64Array(n), dx = new Float64Array(n), y = new Float64Array(n);
    let lam = 1e-3;
    for (let it = 0; it < maxIt; it++) {
      A.fill(0); gv.fill(0);
      for (const e of eqs) {
        const m = e.r.length, k = e.vars.length, lv = e.lv;
        const J = jacBlock(X, e, m);
        for (let i = 0; i < m; i++) {
          const ri = e.r[i];
          for (let a = 0; a < k; a++) {
            const ja = J[i * k + a]; if (ja === 0) continue;
            gv[lv[a]] += ja * ri;
            const row = lv[a] * n;
            for (let b = 0; b < k; b++) A[row + lv[b]] += ja * J[i * k + b];
          }
        }
      }
      let acc = false;
      for (let tr = 0; tr < 25; tr++) {
        B.set(A);
        for (let i = 0; i < n; i++) B[i * n + i] += lam * (A[i * n + i] + 1e-6);
        if (!chol(B, n)) { lam *= 8; continue; }
        for (let i = 0; i < n; i++) { let s = -gv[i]; for (let k = 0; k < i; k++) s -= B[i * n + k] * y[k]; y[i] = s / B[i * n + i]; }
        for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= B[k * n + i] * dx[k]; dx[i] = s / B[i * n + i]; }
        for (let i = 0; i < n; i++) X[vs[i]] += dx[i];
        const nc = evalCost();
        if (nc < cost) { acc = true; lam = Math.max(lam / 5, 1e-12); break; }
        for (let i = 0; i < n; i++) X[vs[i]] -= dx[i];
        lam *= 8;
      }
      if (!acc) break;
      [cost, mx] = evalAll();
      if (mx < tol) break;
    }
    [cost, mx] = evalAll();
    return { res: mx };
  }

  function solve(ctx, eqs, opt) {
    opt = opt || {};
    const tol = opt.tol || 1e-9;
    let ok = true, worst = 0;
    for (const g of groupEqs(ctx, eqs)) {
      const r = lm(ctx.X, g, tol, opt.maxIt || 100);
      if (r.res > worst) worst = r.res;
      if (!(r.res < 1e-6)) ok = false;
    }
    return { ok, res: worst };
  }

  // 自由度解析: 各変数が「まだ動かせるか」を返す
  function analyze(ctx, eqs) {
    const n = ctx.n, free = new Uint8Array(n).fill(1), inEq = new Uint8Array(n);
    let dof = 0;
    for (const e of eqs) for (const v of e.vars) inEq[v] = 1;
    for (let i = 0; i < n; i++) if (!inEq[i]) dof++;
    for (const g of groupEqs(ctx, eqs)) {
      const g2l = new Map(), vs = [];
      for (const e of g) for (const v of e.vars) if (!g2l.has(v)) { g2l.set(v, vs.length); vs.push(v); }
      const nl = vs.length, basis = [];
      for (const e of g) {
        const m = e.f().length, k = e.vars.length, J = jacBlock(ctx.X, e, m);
        for (let i = 0; i < m; i++) {
          const row = new Float64Array(nl);
          let mx = 0;
          for (let a = 0; a < k; a++) { row[g2l.get(e.vars[a])] += J[i * k + a]; }
          for (let j = 0; j < nl; j++) mx = Math.max(mx, Math.abs(row[j]));
          if (mx < 1e-9) continue;
          for (let j = 0; j < nl; j++) row[j] /= mx;
          for (const b of basis) {
            const f = row[b.piv];
            if (Math.abs(f) > 1e-12) for (let j = 0; j < nl; j++) row[j] -= f * b.row[j];
          }
          let pj = -1, pm = 0;
          for (let j = 0; j < nl; j++) { const a = Math.abs(row[j]); if (a > pm) { pm = a; pj = j; } }
          if (pm < 1e-5) continue;
          const d = row[pj];
          for (let j = 0; j < nl; j++) row[j] /= d;
          for (const b of basis) {
            const f = b.row[pj];
            if (Math.abs(f) > 1e-12) for (let j = 0; j < nl; j++) b.row[j] -= f * row[j];
          }
          basis.push({ piv: pj, row });
        }
      }
      const isPiv = new Uint8Array(nl);
      for (const b of basis) isPiv[b.piv] = 1;
      const freeCols = [];
      for (let j = 0; j < nl; j++) if (!isPiv[j]) freeCols.push(j);
      dof += freeCols.length;
      for (const j of freeCols) free[vs[j]] = 1;
      for (const b of basis) {
        let f = 0;
        for (const j of freeCols) if (Math.abs(b.row[j]) > 1e-6) { f = 1; break; }
        free[vs[b.piv]] = f;
      }
    }
    return { dof, free };
  }

  root.Solver = { buildCtx, writeBack, access, buildEqs, softEq, solve, analyze, measureDim, wrapPi, TAU };
})(typeof window !== 'undefined' ? window : globalThis);
