'use strict';
/* ===== メモ・手描き・付箋・画像 (頭の中を整理するためのノート機能) =====
 * doc.notes.items: stroke(手描き) / note(付箋) / text(文字) / img(画像) / link(つなぐ線)
 * 座標はスケッチと同じ model 座標 (mm, Y 上向き)。画像の実データは IMG に持ち、ファイルに同梱する。
 */
const IMG = {}, IMGEL = {};
S.tab = 'sketch'; S.nsel = new Set();
S.ink = { color: '#1b1b1b', w: 3, fs: 20, note: '#ffe066' };
const INK_COLORS = ['#1b1b1b', '#e03131', '#f08c00', '#2f9e44', '#1971c2', '#7048e8', '#868e96', '#e64980'];
const NOTE_COLORS = ['#ffe066', '#ffa8a8', '#a5d8ff', '#b2f2bb', '#ffd8a8', '#d0bfff'];
const NOTE_FONT = px => `${px}px -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Segoe UI", sans-serif`;
const MC = document.createElement('canvas').getContext('2d');
const $ = id => document.getElementById(id);

function ensureNotes(d) { if (!d.notes || !Array.isArray(d.notes.items)) d.notes = { items: [] }; return d; }
const notesOf = () => (doc.notes || ensureNotes(doc)).items;
const itemById = id => notesOf().find(i => i.id === id);
const nid = () => doc.nid++;
const isBox = it => it.t === 'note' || it.t === 'text' || it.t === 'img';
function imgEl(ref) {
  if (!IMGEL[ref]) { const im = new Image(); im.onload = () => requestDraw(); im.src = IMG[ref] || ''; IMGEL[ref] = im; }
  return IMGEL[ref];
}

/* ---------- 文字の測定・折り返し ---------- */
const cwCache = {};
function charW(ch) { if (cwCache[ch] == null) { MC.font = NOTE_FONT(100); cwCache[ch] = MC.measureText(ch).width / 100; } return cwCache[ch]; }
function strW(s, size) { let w = 0; for (const ch of s) w += charW(ch); return w * size; }
function textMetrics(it) {
  const lines = String(it.text || '').split('\n');
  let w = 0; for (const l of lines) w = Math.max(w, strW(l || ' ', it.size));
  return { w, h: lines.length * it.size * 1.35, lines };
}
const layoutCache = new Map();
function noteLayout(it) {
  const key = it.text + '|' + it.w + '|' + it.fs;
  const c = layoutCache.get(it.id);
  if (c && c.key === key) return c;
  const pad = it.fs * 0.7, maxW = Math.max(it.fs, it.w - 2 * pad), lines = [];
  for (const para of String(it.text || '').split('\n')) {
    let cur = '', cw = 0;
    for (const ch of para) {
      const w = charW(ch) * it.fs;
      if (cw + w > maxW && cur) { lines.push(cur); cur = ''; cw = 0; }
      cur += ch; cw += w;
    }
    lines.push(cur);
  }
  const lh = it.fs * 1.4, h = Math.max(it.fs * 2.6, lines.length * lh + 2 * pad);
  const r = { key, lines, pad, lh, h };
  layoutCache.set(it.id, r); return r;
}

/* ---------- 範囲・当たり判定 ---------- */
function noteBounds(it) {
  if (it.t === 'stroke') {
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    for (const p of it.pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const pd = it.w / 2; return { x0: x0 - pd, y0: y0 - pd, x1: x1 + pd, y1: y1 + pd };
  }
  if (it.t === 'text') { const m = textMetrics(it); return { x0: it.x, x1: it.x + m.w, y1: it.y, y0: it.y - m.h }; }
  if (it.t === 'note') { const l = noteLayout(it); return { x0: it.x, x1: it.x + it.w, y1: it.y, y0: it.y - l.h }; }
  if (it.t === 'img') return { x0: it.x, x1: it.x + it.w, y1: it.y, y0: it.y - it.h };
  return null;
}
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}
function strokeDist(it, sx, sy) {   // 画面 px での距離
  let best = 1e18, prev = null;
  for (const p of it.pts) {
    const [x, y] = w2s(p[0], p[1]);
    best = Math.min(best, prev ? segDist(sx, sy, prev[0], prev[1], x, y) : Math.hypot(sx - x, sy - y));
    prev = [x, y];
  }
  return best - it.w * view.s / 2;
}
function rectEdge(b, to) {   // 範囲 b の中心から点 to へ向かう線が b の外周と交わる点
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, dx = to.x - cx, dy = to.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const tx = dx ? ((dx > 0 ? b.x1 : b.x0) - cx) / dx : 1e18, ty = dy ? ((dy > 0 ? b.y1 : b.y0) - cy) / dy : 1e18;
  const t = Math.min(tx, ty); return { x: cx + dx * t, y: cy + dy * t };
}
function linkEnds(it) {
  const A = itemById(it.a), B = itemById(it.b);
  if (!A || !B) return null;
  const ba = noteBounds(A), bb = noteBounds(B);
  if (!ba || !bb) return null;
  const ca = { x: (ba.x0 + ba.x1) / 2, y: (ba.y0 + ba.y1) / 2 }, cb = { x: (bb.x0 + bb.x1) / 2, y: (bb.y0 + bb.y1) / 2 };
  return { a: rectEdge(ba, cb), b: rectEdge(bb, ca) };
}
function pickNote(sx, sy, rad) {
  rad = rad || 6;
  const items = notesOf();
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (!isBox(it)) continue;
    const b = noteBounds(it), [x0, y0] = w2s(b.x0, b.y1), [x1, y1] = w2s(b.x1, b.y0);
    if (sx >= x0 - 3 && sx <= x1 + 3 && sy >= y0 - 3 && sy <= y1 + 3) return it;
  }
  let best = null, bd = rad + 2;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    let d = 1e18;
    if (it.t === 'stroke') d = strokeDist(it, sx, sy);
    else if (it.t === 'link') { const e = linkEnds(it); if (e) { const a = w2s(e.a.x, e.a.y), b = w2s(e.b.x, e.b.y); d = segDist(sx, sy, a[0], a[1], b[0], b[1]); } }
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}

/* ---------- 描画 ---------- */
function drawNoteImages() {
  for (const it of notesOf()) {
    if (it.t !== 'img') continue;
    const im = imgEl(it.ref); if (!im.complete || !im.naturalWidth) continue;
    const [x, y] = w2s(it.x, it.y);
    g.drawImage(im, x, y, it.w * view.s, it.h * view.s);
  }
}
function strokePath(it) {
  const p = it.pts.map(q => w2s(q[0], q[1]));
  g.beginPath();
  if (p.length === 1) { g.arc(p[0][0], p[0][1], Math.max(0.5, it.w * view.s / 2), 0, TAU); return 'fill'; }
  g.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
  g.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
  return 'stroke';
}
function drawArrowHead(x, y, dx, dy, col, size) {
  const L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  g.fillStyle = col; g.beginPath(); g.moveTo(x, y);
  g.lineTo(x - ux * size + uy * size * 0.45, y - uy * size - ux * size * 0.45);
  g.lineTo(x - ux * size - uy * size * 0.45, y - uy * size + ux * size * 0.45); g.closePath(); g.fill();
}
const inkCol = c => (isDark() && c === '#1b1b1b') ? '#e8eaed' : c;
function drawNotes() {
  const items = notesOf(), s = view.s;
  const sel = S.tab === 'memo' ? S.nsel : new Set();
  g.lineCap = 'round'; g.lineJoin = 'round';
  // つなぐ線
  for (const it of items) {
    if (it.t !== 'link') continue;
    const e = linkEnds(it); if (!e) continue;
    const a = w2s(e.a.x, e.a.y), b = w2s(e.b.x, e.b.y), on = sel.has(it.id);
    const col = on ? COL.sel : (it.color || (isDark() ? '#aab1bc' : '#5c6370'));
    g.strokeStyle = col; g.lineWidth = on ? 3 : 2; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    drawArrowHead(b[0], b[1], b[0] - a[0], b[1] - a[1], col, 11);
  }
  for (const it of items) {
    if (it.t === 'stroke') {
      g.save();
      if (it.hl) { g.globalAlpha = 0.38; g.globalCompositeOperation = 'multiply'; }
      const mode = strokePath(it);
      g.strokeStyle = g.fillStyle = inkCol(it.color); g.lineWidth = Math.max(0.6, it.w * s);
      if (mode === 'fill') g.fill(); else g.stroke();
      g.restore();
    } else if (it.t === 'text') {
      const m = textMetrics(it), [x, y] = w2s(it.x, it.y), px = it.size * s;
      g.font = NOTE_FONT(px); g.fillStyle = inkCol(it.color); g.textAlign = 'left'; g.textBaseline = 'top';
      m.lines.forEach((l, i) => g.fillText(l, x, y + i * px * 1.35 + px * 0.1));
    } else if (it.t === 'note') {
      if (S.editing === it) continue;
      const l = noteLayout(it), [x, y] = w2s(it.x, it.y), w = it.w * s, h = l.h * s, r = Math.min(10, it.fs * s * 0.5);
      g.save(); g.shadowColor = 'rgba(0,0,0,.22)'; g.shadowBlur = 10; g.shadowOffsetY = 3;
      g.fillStyle = it.color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.restore();
      g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 1; g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke();
      const px = it.fs * s; g.font = NOTE_FONT(px); g.fillStyle = '#2b2b2b'; g.textAlign = 'left'; g.textBaseline = 'top';
      l.lines.forEach((ln, i) => g.fillText(ln, x + l.pad * s, y + l.pad * s + i * l.lh * s + (l.lh - it.fs) * s / 2));
    }
  }
  // 選択表示
  if (S.tab === 'memo') {
    const ids = [...S.nsel].filter(id => itemById(id));
    for (const id of ids) {
      const it = itemById(id); if (it.t === 'link') continue;
      const b = noteBounds(it), [x0, y0] = w2s(b.x0, b.y1), [x1, y1] = w2s(b.x1, b.y0);
      g.strokeStyle = COL.sel; g.lineWidth = 1.4; g.setLineDash([5, 3]); g.strokeRect(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8); g.setLineDash([]);
      if (ids.length === 1 && isBox(it)) { g.fillStyle = '#fff'; g.strokeStyle = COL.sel; g.lineWidth = 1.6; g.beginPath(); g.rect(x1 + 4 - 5, y1 + 4 - 5, 10, 10); g.fill(); g.stroke(); }
    }
  }
}

/* ---------- 編集の共通処理 ---------- */
function liveSel() { return [...S.nsel].map(itemById).filter(Boolean); }
function commitNotes(snap0) {
  doc.notes.items = doc.notes.items.filter(i => i.t !== 'link' || (itemById(i.a) && itemById(i.b)));
  pushUndo(snap0); afterChange();
}
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const rec = (a, b) => {
    let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { const d = segDist(pts[i][0], pts[i][1], pts[a][0], pts[a][1], pts[b][0], pts[b][1]); if (d > md) { md = d; mi = i; } }
    if (md > eps && mi > 0) { keep[mi] = 1; rec(a, mi); rec(mi, b); }
  };
  rec(0, pts.length - 1);
  return pts.filter((_, i) => keep[i]).map(p => [+p[0].toFixed(3), +p[1].toFixed(3)]);
}
function deleteNotes(ids) {
  const set = new Set(ids);
  doc.notes.items = doc.notes.items.filter(it => !set.has(it.id) && !(it.t === 'link' && (set.has(it.a) || set.has(it.b))));
}
function deleteNotesSel() {
  const ids = liveSel().map(i => i.id); if (!ids.length) return;
  const snap0 = snapshot(); deleteNotes(ids); S.nsel.clear(); commitNotes(snap0); updateAll();
}

/* ---------- テキスト・付箋の編集 (画面上の入力欄) ---------- */
function editItem(it, isNew, snap0, afterTab) {
  const ta = $('noteEdit');
  const old = it.text;
  S.editing = it; S.asking = true;
  const place = () => {
    const [x, y] = w2s(it.x, it.y), s = view.s;
    ta.className = it.t === 'note' ? 'is-note' : 'is-text';
    ta.style.left = x + 'px'; ta.style.top = y + 'px';
    if (it.t === 'note') {
      const pad = it.fs * 0.7 * s;
      ta.style.width = it.w * s + 'px'; ta.style.padding = pad + 'px';
      ta.style.fontSize = it.fs * s + 'px'; ta.style.lineHeight = '1.4'; ta.style.background = it.color; ta.style.color = '#2b2b2b';
      ta.style.borderRadius = Math.min(10, it.fs * s * 0.5) + 'px';
    } else {
      ta.style.width = '240px'; ta.style.padding = '0'; ta.style.fontSize = it.size * s + 'px'; ta.style.lineHeight = '1.35';
      ta.style.background = 'rgba(255,255,255,.7)'; ta.style.color = it.color; ta.style.borderRadius = '0';
    }
    ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px';
  };
  ta.value = it.text || '';
  place(); ta.classList.add('show'); requestDraw();
  setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 10);
  let done = false;
  const finish = (tab) => {
    if (done) return; done = true;
    const text = ta.value.replace(/\s+$/, '');
    ta.classList.remove('show'); ta.onkeydown = ta.oninput = ta.onblur = null;
    S.editing = null; S.asking = false;
    if (!text.trim()) { if (!isNew) { deleteNotes([it.id]); commitNotes(snap0); } requestDraw(); return; }
    it.text = text;
    if (isNew) notesOf().push(it);
    if (isNew || text !== old) commitNotes(snap0);
    S.nsel.clear(); S.nsel.add(it.id); updateAll();
    if (tab && it.t === 'note') afterTab && afterTab(it);
  };
  ta.oninput = () => { it.text = ta.value; layoutCache.delete(it.id); place(); };
  ta.onblur = () => finish(false);
  ta.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); finish(false); }
    else if (e.key === 'Tab' && it.t === 'note') { e.preventDefault(); finish(true); }
  };
}
function newNoteAt(w, snap0) {
  const fs = S.ink.fs / view.s * 0.8;
  return { id: nid(), t: 'note', x: w.x, y: w.y, w: 170 / view.s * 1.0, text: '', color: S.ink.note, fs };
}
// Tab: 子の付箋を右に作って線でつなぎ、続けて書く (マインドマップ風)
function childNote(parent) {
  const snap0 = snapshot();
  const b = noteBounds(parent), gap = parent.fs * 2.2;
  const child = { id: nid(), t: 'note', x: b.x1 + gap, y: parent.y, w: parent.w, text: '', color: parent.color, fs: parent.fs };
  const lk = { id: nid(), t: 'link', a: parent.id, b: child.id };
  // 兄弟が既にあれば、その下に並べる
  const sibs = notesOf().filter(i => i.t === 'link' && i.a === parent.id).map(i => itemById(i.b)).filter(Boolean);
  if (sibs.length) { const lowest = sibs.reduce((m, i) => noteBounds(i).y0 < noteBounds(m).y0 ? i : m); child.y = noteBounds(lowest).y0 - parent.fs * 0.8; child.x = lowest.x; }
  notesOf().push(lk);
  editItem(child, true, snap0, childNote);
  // 空のまま確定された場合に備え、リンクは確定時に整理
  const ta = $('noteEdit'); const prevBlur = ta.onblur;
  ta.onblur = () => { prevBlur(); if (!child.text || !itemById(child.id)) { doc.notes.items = doc.notes.items.filter(i => i.id !== lk.id); requestDraw(); } };
  const prevKey = ta.onkeydown;
  ta.onkeydown = e => { prevKey(e); if ((e.key === 'Escape') && !ta.value.trim()) doc.notes.items = doc.notes.items.filter(i => i.id !== lk.id); };
}

/* ---------- ツール ---------- */
function inkWidthModel(hl) { return (hl ? S.ink.w * 4 : S.ink.w) / view.s; }
function makeInk(hl) {
  let cur = null, snap0 = null;
  return {
    hint: () => hl ? 'ドラッグでマーカー (蛍光ペン)' : 'ドラッグで手描き',
    down(sx, sy) {
      snap0 = snapshot(); const w = s2w(sx, sy);
      cur = { id: nid(), t: 'stroke', pts: [[w.x, w.y]], color: S.ink.color, w: inkWidthModel(hl), hl };
      notesOf().push(cur);
    },
    move(sx, sy) {
      if (!cur) return;
      const w = s2w(sx, sy), l = cur.pts[cur.pts.length - 1];
      if (Math.hypot(w.x - l[0], w.y - l[1]) * view.s < 1.6) return;
      cur.pts.push([w.x, w.y]); requestDraw();
    },
    up() {
      if (!cur) return;
      cur.pts = simplify(cur.pts, 0.5 / view.s); cur = null; commitNotes(snap0);
    },
    cancel() { if (cur) { doc.notes.items = doc.notes.items.filter(i => i !== cur); cur = null; requestDraw(); } },
  };
}
TOOLS.pen = () => makeInk(false);
TOOLS.marker = () => makeInk(true);
TOOLS.eraser = () => {
  let on = false, snap0 = null, hit = false, mouse = null;
  const erase = (sx, sy) => {
    const ids = notesOf().filter(it => it.t === 'stroke' && strokeDist(it, sx, sy) < 8).map(it => it.id);
    if (ids.length) { if (!hit) snap0 = snap0 || snapshot(); deleteNotes(ids); hit = true; }
  };
  return {
    hint: () => 'なぞった手描きの線を消します',
    down(sx, sy) { on = true; hit = false; snap0 = snapshot(); erase(sx, sy); requestDraw(); },
    move(sx, sy) { mouse = [sx, sy]; if (on) erase(sx, sy); requestDraw(); },
    up() { if (on && hit) commitNotes(snap0); on = false; hit = false; },
    cancel() { on = false; },
    draw() { if (mouse) { g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1.2; g.beginPath(); g.arc(mouse[0], mouse[1], 8, 0, TAU); g.stroke(); } },
  };
};
TOOLS.text = () => ({
  hint: () => 'クリックした位置に文字を書きます。Cmd+Enter または Esc で確定',
  down(sx, sy) {
    const snap0 = snapshot(), h = pickNote(sx, sy);
    if (h && h.t === 'text') { editItem(h, false, snap0); return; }
    const w = s2w(sx, sy);
    editItem({ id: nid(), t: 'text', x: w.x, y: w.y, text: '', size: S.ink.fs / view.s, color: S.ink.color }, true, snap0);
  },
});
TOOLS.sticky = () => ({
  hint: () => 'クリックで付箋を置いて書き込みます。Tab で右に子の付箋を作ってつなぎます (マインドマップ風)',
  down(sx, sy) {
    const snap0 = snapshot(), h = pickNote(sx, sy);
    if (h && h.t === 'note') { editItem(h, false, snap0, childNote); return; }
    const w = s2w(sx, sy);
    editItem(newNoteAt(w), true, snap0, childNote);
  },
});
TOOLS.linker = () => {
  let first = null, cur = null;
  return {
    hint: () => first ? 'つなぐ先をクリック' : 'つなぐ元の付箋・文字・画像をクリック',
    move(sx, sy) { cur = [sx, sy]; requestDraw(); },
    down(sx, sy) {
      const h = pickNote(sx, sy);
      if (!h || !isBox(h)) { first = null; S.nsel.clear(); requestDraw(); return; }
      if (!first) { first = h; S.nsel.clear(); S.nsel.add(h.id); return; }
      if (h.id === first.id) return;
      if (!notesOf().some(i => i.t === 'link' && ((i.a === first.id && i.b === h.id) || (i.a === h.id && i.b === first.id)))) {
        const snap0 = snapshot(); notesOf().push({ id: nid(), t: 'link', a: first.id, b: h.id }); commitNotes(snap0);
      }
      first = h; S.nsel.clear(); S.nsel.add(h.id);   // 続けてつなげる
    },
    escape() { if (first) { first = null; S.nsel.clear(); return true; } return false; },
    cancel() { first = null; S.nsel.clear(); },
    draw() {
      if (first && cur) {
        const b = noteBounds(first), c = s2w(cur[0], cur[1]), e = rectEdge(b, c), a = w2s(e.x, e.y);
        g.strokeStyle = COL.sel; g.lineWidth = 2; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(cur[0], cur[1]); g.stroke(); g.setLineDash([]);
      }
    },
  };
};
TOOLS.nselect = () => {
  let drag = null;
  const handleHit = (sx, sy) => {
    const ids = liveSel(); if (ids.length !== 1 || !isBox(ids[0])) return null;
    const b = noteBounds(ids[0]), [x1, y1] = w2s(b.x1, b.y0);
    return Math.hypot(sx - (x1 + 4), sy - (y1 + 4)) < 9 ? ids[0] : null;
  };
  const origOf = it => it.t === 'stroke' ? { pts: it.pts.map(p => p.slice()) } : { x: it.x, y: it.y, w: it.w, h: it.h, size: it.size, fs: it.fs };
  return {
    hint: () => 'クリックで選択 / ドラッグで移動 / 右下の角で大きさ変更 / 何もない所をダブルクリックで付箋 / Delete で削除',
    move(sx, sy) {
      if (!drag) return;
      const w = s2w(sx, sy);
      if (drag.type === 'box') { S.box.x1 = sx; S.box.y1 = sy; requestDraw(); return; }
      if (!drag.moved && Math.hypot(sx - drag.sx0, sy - drag.sy0) < 3) return;
      drag.moved = true;
      if (drag.type === 'move') {
        const dx = w.x - drag.w0.x, dy = w.y - drag.w0.y;
        drag.items.forEach(({ it, o }) => {
          if (it.t === 'stroke') it.pts = o.pts.map(p => [p[0] + dx, p[1] + dy]);
          else { it.x = o.x + dx; it.y = o.y + dy; }
        });
      } else if (drag.type === 'resize') {
        const it = drag.it, o = drag.o, nw = Math.max(1e-6, w.x - o.x);
        if (it.t === 'note') it.w = Math.max(o.fs * 4, nw);
        else { const k = Math.max(0.1, nw / (it.t === 'text' ? textMetricsAt(o, it) : o.w)); if (it.t === 'img') { it.w = o.w * k; it.h = o.h * k; } else it.size = o.size * k; }
      }
      requestDraw();
    },
    down(sx, sy, e) {
      const hh = handleHit(sx, sy);
      if (hh) { drag = { type: 'resize', it: hh, o: origOf(hh), snap0: snapshot(), moved: false, sx0: sx, sy0: sy }; return; }
      const h = pickNote(sx, sy);
      if (h) {
        if (e.shiftKey) { S.nsel.has(h.id) ? S.nsel.delete(h.id) : S.nsel.add(h.id); return; }
        if (!S.nsel.has(h.id)) { S.nsel.clear(); S.nsel.add(h.id); }
        const items = liveSel().filter(i => i.t !== 'link').map(it => ({ it, o: origOf(it) }));
        drag = { type: 'move', items, w0: s2w(sx, sy), snap0: snapshot(), moved: false, sx0: sx, sy0: sy };
        if (!items.length) drag = null;
      } else {
        if (!e.shiftKey) S.nsel.clear();
        drag = { type: 'box' }; S.box = { x0: sx, y0: sy, x1: sx, y1: sy };
      }
    },
    up(sx, sy, e) {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.type === 'box') {
        const b = S.box; S.box = null;
        if (Math.hypot(b.x1 - b.x0, b.y1 - b.y0) > 3) {
          const rx0 = Math.min(b.x0, b.x1), rx1 = Math.max(b.x0, b.x1), ry0 = Math.min(b.y0, b.y1), ry1 = Math.max(b.y0, b.y1);
          for (const it of notesOf()) {
            if (it.t === 'link') continue;
            const bb = noteBounds(it), [ax, ay] = w2s(bb.x0, bb.y1), [bx, by] = w2s(bb.x1, bb.y0);
            if (ax <= rx1 && bx >= rx0 && ay <= ry1 && by >= ry0) S.nsel.add(it.id);
          }
        }
        updateAll(true); return;
      }
      if (d.moved) commitNotes(d.snap0);
    },
    dbl(sx, sy) {
      const h = pickNote(sx, sy);
      if (h && (h.t === 'note' || h.t === 'text')) { editItem(h, false, snapshot(), childNote); return; }
      if (!h) { const w = s2w(sx, sy); editItem(newNoteAt(w), true, snapshot(), childNote); }
    },
    cancel() {
      if (drag && drag.moved && drag.snap0 && drag.type !== 'box') { doc = JSON.parse(drag.snap0); afterChange(); }
      drag = null; S.box = null;
    },
  };
};
function textMetricsAt(o, it) { return textMetrics({ text: it.text, size: o.size }).w; }

/* ---------- 画像 ---------- */
function addImageBlob(blob) {
  const rd = new FileReader();
  rd.onload = () => {
    const im = new Image();
    im.onload = () => {
      const max = 1400, k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      const png = blob.type === 'image/png' && c.width * c.height < 600 * 600;
      const src = png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.82);
      const ref = 'i' + nid();
      IMG[ref] = src;
      const w = Math.min(CW * 0.4, 520) / view.s, h = w * c.height / c.width, ctr = s2w(CW / 2, CH / 2);
      const snap0 = snapshot();
      const it = { id: nid(), t: 'img', ref, x: ctr.x - w / 2, y: ctr.y + h / 2, w, h };
      notesOf().push(it); commitNotes(snap0);
      setTab('memo'); S.nsel.clear(); S.nsel.add(it.id); updateAll(); toast('画像を貼り付けました');
    };
    im.onerror = () => toast('画像を読み込めませんでした');
    im.src = rd.result;
  };
  rd.readAsDataURL(blob);
}
window.addEventListener('paste', e => {
  if (S.asking || onHome()) return;
  const items = [...(e.clipboardData ? e.clipboardData.items : [])];
  const img = items.find(i => i.type.startsWith('image/'));
  if (img) { e.preventDefault(); addImageBlob(img.getAsFile()); return; }
  const txt = e.clipboardData && e.clipboardData.getData('text/plain');
  if (txt && S.tab === 'memo') {
    e.preventDefault();
    const c = s2w(CW / 2, CH / 2), snap0 = snapshot();
    const it = { id: nid(), t: 'note', x: c.x - 85 / view.s, y: c.y, w: 170 / view.s, text: txt.slice(0, 2000), color: S.ink.note, fs: S.ink.fs / view.s * 0.8 };
    notesOf().push(it); commitNotes(snap0); S.nsel.clear(); S.nsel.add(it.id); updateAll();
  }
});

/* ---------- 色・太さ・整列 ---------- */
function applyInk(kind, val) {
  if (kind === 'color') S.ink.color = val; else if (kind === 'w') S.ink.w = val; else if (kind === 'fs') S.ink.fs = val; else if (kind === 'note') S.ink.note = val;
  const sel = liveSel();
  if (sel.length) {
    const snap0 = snapshot(); let n = 0;
    for (const it of sel) {
      if (kind === 'color' && (it.t === 'stroke' || it.t === 'text' || it.t === 'link')) { it.color = val; n++; }
      else if (kind === 'w' && it.t === 'stroke') { it.w = (it.hl ? val * 4 : val) / view.s; n++; }
      else if (kind === 'fs' && it.t === 'text') { it.size = val / view.s; n++; }
      else if (kind === 'fs' && it.t === 'note') { it.fs = val / view.s * 0.8; n++; }
      else if (kind === 'note' && it.t === 'note') { it.color = val; n++; }
    }
    if (n) commitNotes(snap0);
  }
  updateMemoBar(); requestDraw();
}
function arrangeSel() {
  const sel = liveSel().filter(isBox);
  if (sel.length < 2) { toast('整列するには、2つ以上の付箋・文字・画像を選択してください'); return; }
  const snap0 = snapshot(), bs = sel.map(noteBounds);
  const minX = Math.min(...bs.map(b => b.x0)), topY = Math.max(...bs.map(b => b.y1));
  const cols = Math.ceil(Math.sqrt(sel.length)), gap = 12 / view.s;
  const cw = Math.max(...bs.map(b => b.x1 - b.x0)) + gap, ch = Math.max(...bs.map(b => b.y1 - b.y0)) + gap;
  const order = sel.map((it, i) => ({ it, b: bs[i] })).sort((p, q) => (Math.abs(q.b.y1 - p.b.y1) > ch / 2 ? q.b.y1 - p.b.y1 : p.b.x0 - q.b.x0));
  order.forEach(({ it }, i) => { it.x = minX + (i % cols) * cw; it.y = topY - Math.floor(i / cols) * ch; });
  commitNotes(snap0); toast('整列しました');
}

/* ---------- タブとツールバー ---------- */
function setTab(t) {
  if (S.tab === t) return;
  S.tab = t; document.body.classList.toggle('tab-memo', t === 'memo');
  document.querySelectorAll('#ribbon .tab').forEach(x => x.classList.toggle('on', x.dataset.tab === t));
  S.sel.clear(); S.nsel.clear();
  setTool(t === 'memo' ? 'nselect' : 'select');
  fitIfNeeded(); updateAll();
}
function fitIfNeeded() { setTimeout(resizeCanvas, 0); }
const MEMO_KEYS = { p: 'pen', m: 'marker', e: 'eraser', t: 'text', n: 'sticky', l: 'linker', v: 'nselect' };
function memoKey(e) {
  if (S.tab !== 'memo' || e.metaKey || e.ctrlKey || e.altKey) return false;
  const k = e.key.toLowerCase();
  if (MEMO_KEYS[k]) { setTool(MEMO_KEYS[k]); return true; }
  if (k === 'i') { $('imgIn').click(); return true; }
  return false;
}
function buildMemoBar() {
  document.querySelectorAll('#ribbon .tab').forEach(t => { t.onclick = () => setTab(t.dataset.tab); });
  const bar = $('memotools'); bar.innerHTML = '';
  const mkGroup = (name, nodes) => {
    const gEl = document.createElement('div'); gEl.className = 'grp';
    const row = document.createElement('div'); row.className = 'row'; nodes.forEach(n => row.appendChild(n)); gEl.appendChild(row);
    const nm = document.createElement('div'); nm.className = 'gname'; nm.textContent = name; gEl.appendChild(nm); bar.appendChild(gEl);
  };
  const tb = (id, label, icon, key, fn) => {
    const b = document.createElement('button'); b.className = 'tb'; if (id) b.dataset.tool = id;
    b.title = label + (key ? ` (${key})` : '');
    b.innerHTML = `<span class="ic">${svgIcon(icon)}</span><span class="lb">${label}</span>`;
    b.onclick = fn || (() => setTool(id)); return b;
  };
  mkGroup('選択', [tb('nselect', '選択', 'nsel', 'V'), tb(null, '整列', 'arrange', null, arrangeSel)]);
  mkGroup('描く', [tb('pen', 'ペン', 'pen', 'P'), tb('marker', 'マーカー', 'marker', 'M'), tb('eraser', '消しゴム', 'eraser', 'E')]);
  mkGroup('書く', [tb('sticky', '付箋', 'sticky', 'N'), tb('text', '文字', 'textT', 'T'), tb('linker', 'つなぐ', 'linker', 'L'), tb(null, '画像', 'image', 'I', () => $('imgIn').click())]);
  const sw = (cls, val, kind, title) => { const b = document.createElement('button'); b.className = 'sw ' + cls; b.style.background = val; b.dataset.k = kind; b.dataset.v = val; b.title = title; b.onclick = () => applyInk(kind, val); return b; };
  mkGroup('色', INK_COLORS.map(c => sw('ink', c, 'color', '線・文字の色')));
  const wb = (n, label, kind, val, icon) => { const b = document.createElement('button'); b.className = 'wb'; b.dataset.k = kind; b.dataset.v = val; b.title = label; b.innerHTML = icon; b.onclick = () => applyInk(kind, val); return b; };
  mkGroup('太さ', [2, 4, 8].map(w => wb(0, `太さ ${w}`, 'w', w, `<i style="height:${w}px"></i>`)));
  mkGroup('付箋の色', NOTE_COLORS.map(c => sw('nt', c, 'note', '付箋の色')));
  mkGroup('文字', [[14, '小'], [20, '中'], [32, '大']].map(([v, l]) => wb(0, `文字サイズ ${l}`, 'fs', v, `<b>${l}</b>`)));
  updateMemoBar();
}
function updateMemoBar() {
  document.querySelectorAll('#memotools .sw, #memotools .wb').forEach(b => {
    const k = b.dataset.k, v = b.dataset.v;
    const cur = k === 'color' ? S.ink.color : k === 'note' ? S.ink.note : k === 'w' ? String(S.ink.w) : String(S.ink.fs);
    b.classList.toggle('on', cur === v);
  });
}
$('imgIn').addEventListener('change', e => { const f = e.target.files[0]; if (f) addImageBlob(f); e.target.value = ''; });
