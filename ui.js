'use strict';
/* ===== ツールバー・ブラウザ・パレット・ステータス・起動 ===== */
const IC = {
  line: '<path d="M5 23 23 5"/><circle cx="5" cy="23" r="2" class="f"/><circle cx="23" cy="5" r="2" class="f"/>',
  rect: '<rect x="5" y="8" width="18" height="12"/><circle cx="5" cy="8" r="1.8" class="f"/><circle cx="23" cy="20" r="1.8" class="f"/>',
  rectc: '<rect x="5" y="8" width="18" height="12"/><path d="M5 8 23 20M23 8 5 20" stroke-dasharray="2 2"/><circle cx="14" cy="14" r="1.8" class="f"/>',
  circle: '<circle cx="14" cy="14" r="9"/><circle cx="14" cy="14" r="1.8" class="f"/>',
  arc: '<path d="M5 21A11 11 0 0 1 23 21"/><circle cx="5" cy="21" r="1.8" class="f"/><circle cx="23" cy="21" r="1.8" class="f"/>',
  arcc: '<path d="M6 20A10 10 0 0 1 20 6"/><path d="M6 20 14 20 20 6" stroke-dasharray="2 2"/><circle cx="14" cy="20" r="1.8" class="f"/>',
  point: '<path d="M14 7v14M7 14h14"/>',
  fillet: '<path d="M6 5v11a7 7 0 0 0 7 7h10"/>',
  trim: '<path d="M4 12h20"/><path d="M14 4v8"/><path d="M14 16v8" stroke-dasharray="2 2"/><path d="M10 20l8 6" stroke="#e03131"/>',
  offset: '<path d="M5 21V9a4 4 0 0 1 4-4h12"/><path d="M10 21V13a3 3 0 0 1 3-3h8" stroke-dasharray="2 2"/>',
  pat: '<rect x="4" y="4" width="7" height="7"/><rect x="17" y="4" width="7" height="7"/><rect x="4" y="17" width="7" height="7"/><rect x="17" y="17" width="7" height="7"/>',
  patc: '<circle cx="14" cy="14" r="9" stroke-dasharray="2 2"/><circle cx="14" cy="5" r="2.4"/><circle cx="22" cy="18" r="2.4"/><circle cx="6" cy="18" r="2.4"/>',
  mirror: '<path d="M14 3v22" stroke-dasharray="3 2"/><path d="M11 8 5 20h6zM17 8l6 12h-6z"/>',
  dim: '<path d="M5 7v14M23 7v14M5 14h18"/><path d="M5 14l4-2.5v5zM23 14l-4-2.5v5z" class="f"/>',
  coincident: '<circle cx="14" cy="14" r="6"/><circle cx="14" cy="14" r="2" class="f"/>',
  collinear: '<path d="M4 18h8M16 10h8"/><path d="M4 22 24 6" stroke-dasharray="2 2"/>',
  concentric: '<circle cx="14" cy="14" r="9"/><circle cx="14" cy="14" r="4"/>',
  midpoint: '<path d="M5 22h18L14 6z"/><circle cx="14" cy="22" r="2" class="f"/>',
  fix: '<rect x="8" y="13" width="12" height="9" rx="1.5"/><path d="M10.5 13V10a3.5 3.5 0 0 1 7 0v3"/>',
  parallel: '<path d="M8 23 14 5M15 23 21 5"/>',
  perpendicular: '<path d="M5 23h18M14 23V5"/><path d="M14 18h5v5"/>',
  hv: '<path d="M4 8h14M22 12v13"/>',
  tangent: '<circle cx="14" cy="17" r="7"/><path d="M3 10h22"/>',
  equal: '<path d="M6 10h16M6 18h16"/>',
  symmetric: '<path d="M14 3v22" stroke-dasharray="3 2"/><path d="M11 9 5 14l6 5zM17 9l6 5-6 5z"/>',
  help: '<circle cx="14" cy="14" r="10"/><path d="M11 11.5a3 3 0 1 1 4.2 2.7c-.9.5-1.2 1.2-1.2 2.3"/><circle cx="14" cy="20.6" r="0.9" class="f"/>',
  nsel: '<path d="M7 4v17l4.5-4 3 6 3-1.4-3-5.8H20z"/>',
  arrange: '<rect x="4" y="4" width="8" height="8" rx="1.5"/><rect x="16" y="4" width="8" height="8" rx="1.5"/><rect x="4" y="16" width="8" height="8" rx="1.5"/><rect x="16" y="16" width="8" height="8" rx="1.5"/>',
  pen: '<path d="M5 23l1.4-5L18 6.5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L10 21.6z"/><path d="M16 8.5l3.5 3.5"/>',
  marker: '<path d="M6 21l3-1 10-10-3-3L6 17z"/><path d="M14 9l3 3"/><path d="M4 24h20" stroke="#f9d71c" stroke-width="3"/>',
  eraser: '<path d="M9 22h12M5.5 16.5l8-8a2 2 0 0 1 2.8 0l4 4a2 2 0 0 1 0 2.8L14.5 22H9.5l-4-4a2 2 0 0 1 0-1.5z"/><path d="M10 12l6 6"/>',
  sticky: '<path d="M5 5h18v12l-6 6H5z"/><path d="M17 23v-6h6"/><path d="M9 10h10M9 14h6"/>',
  textT: '<path d="M7 7V5h14v2M14 5v18M11 23h6"/>',
  linker: '<rect x="3" y="4" width="9" height="7" rx="1.5"/><rect x="16" y="17" width="9" height="7" rx="1.5"/><path d="M12 8h4a3 3 0 0 1 3 3v6"/><path d="M16.5 14.5L19 17.5l2.5-3" class="f2"/>',
  image: '<rect x="4" y="5" width="20" height="18" rx="2"/><circle cx="10" cy="11" r="2.2"/><path d="M4 20l6-5 4 3.5 4-4L24 20"/>',
  rect3: '<path d="M5 20 15 5l8 5.5L13 25.5z"/><circle cx="5" cy="20" r="1.8" class="f"/><circle cx="15" cy="5" r="1.8" class="f"/>',
  circ2: '<circle cx="14" cy="14" r="9"/><circle cx="5" cy="14" r="1.8" class="f"/><circle cx="23" cy="14" r="1.8" class="f"/>',
  circ3: '<circle cx="14" cy="14" r="9"/><circle cx="14" cy="5" r="1.8" class="f"/><circle cx="6.2" cy="18.5" r="1.8" class="f"/><circle cx="21.8" cy="18.5" r="1.8" class="f"/>',
  circ2t: '<circle cx="14" cy="14" r="6"/><path d="M3 5l22 7M3 24l22-7" />',
  circ3t: '<circle cx="14" cy="15" r="6"/><path d="M3 24l11-20 11 20z" stroke-dasharray="2 2"/>',
  arct: '<path d="M4 22h8"/><path d="M12 22a9 9 0 0 0 9-9"/><circle cx="12" cy="22" r="1.8" class="f"/>',
  poly: '<path d="M14 4l9 6.5-3.5 10.5h-11L5 10.5z"/>',
  ellipse: '<ellipse cx="14" cy="14" rx="11" ry="7"/><circle cx="14" cy="14" r="1.8" class="f"/>',
  slot: '<rect x="3" y="8" width="22" height="12" rx="6"/><circle cx="9" cy="14" r="1.6" class="f"/><circle cx="19" cy="14" r="1.6" class="f"/>',
  spline: '<path d="M4 20C8 6 12 6 14 14s7 8 10-6"/><circle cx="4" cy="20" r="1.8" class="f"/><circle cx="14" cy="14" r="1.8" class="f"/><circle cx="24" cy="8" r="1.8" class="f"/>',
  cspline: '<path d="M4 20C8 6 14 6 24 8" /><path d="M4 22 9 6l8 2 7 14" stroke-dasharray="2 2"/>',
  chamfer: '<path d="M6 5v8l8 8h9"/>',
  extend: '<path d="M4 20h13"/><path d="M17 20h4" stroke-dasharray="2 2"/><path d="M23 6v18"/>',
  breakc: '<path d="M4 14h7M17 14h7"/><path d="M14 6v16" stroke-dasharray="2 2"/>',
  move: '<path d="M14 4v20M4 14h20"/><path d="M14 4l-3 3M14 4l3 3M14 24l-3-3M14 24l3-3M4 14l3-3M4 14l3 3M24 14l-3-3M24 14l-3 3"/>',
  copy: '<rect x="4" y="4" width="14" height="14" rx="2"/><rect x="10" y="10" width="14" height="14" rx="2"/>',
  scale: '<rect x="4" y="12" width="12" height="12"/><path d="M12 16 24 4M17 4h7v7"/>',
  measure: '<path d="M3 20 20 3l5 5L8 25z"/><path d="M8 15l3 3M12 11l2 2M16 7l3 3"/>',
  dxf: '<path d="M7 4h9l5 5v15H7z"/><path d="M16 4v5h5"/><path d="M10 17h8M10 20h6"/>',
  snap: '<path d="M7 4v10a7 7 0 0 0 14 0V4h-4v10a3 3 0 0 1-6 0V4z"/><path d="M7 8h4M17 8h4"/>',
  fit: '<path d="M5 10V5h5M18 5h5v5M23 18v5h-5M10 23H5v-5"/><rect x="10" y="10" width="8" height="8"/>',
  grid: '<path d="M5 5h18v18H5zM5 14h18M14 5v18"/>',
  new: '<path d="M7 4h9l5 5v15H7z"/><path d="M16 4v5h5"/>',
  open: '<path d="M4 9h7l2 3h11v11H4z"/>',
  save: '<path d="M6 5h13l3 3v15H6z"/><path d="M9 5v6h9V5M9 23v-7h10v7"/>',
  exp: '<path d="M14 4v14M8 12l6 6 6-6M5 22h18"/>',
  undo: '<path d="M8 12h10a5 5 0 0 1 0 10h-6"/><path d="M12 7 7 12l5 5"/>',
  redo: '<path d="M20 12H10a5 5 0 0 0 0 10h6"/><path d="M16 7l5 5-5 5"/>',
};
const svgIcon = n => `<svg viewBox="0 0 28 28" width="28" height="28" class="ico">${IC[n] || ''}</svg>`;

const GROUPS = [
  { name: '作成', items: [
    { id: 'line', label: '線分', icon: 'line', key: 'L' },
    { id: 'rect', label: '長方形', icon: 'rect', key: 'R', variants: [{ v: '2pt', label: '2点指定の長方形', icon: 'rect' }, { v: '3pt', label: '3点指定の長方形', icon: 'rect3' }, { v: 'center', label: '中心指定の長方形', icon: 'rectc' }] },
    { id: 'circle', label: '円', icon: 'circle', key: 'C', variants: [{ v: 'center', label: '中心と直径で指定', icon: 'circle' }, { v: '2pt', label: '2点指定の円', icon: 'circ2' }, { v: '3pt', label: '3点指定の円', icon: 'circ3' }, { v: '2tan', label: '2接線円', icon: 'circ2t' }, { v: '3tan', label: '3接線円', icon: 'circ3t' }] },
    { id: 'arc', label: '円弧', icon: 'arc', key: 'A', variants: [{ v: '3pt', label: '3点円弧', icon: 'arc' }, { v: 'center', label: '中心点円弧', icon: 'arcc' }, { v: 'tan', label: '接線円弧', icon: 'arct' }] },
    { id: 'polygon', label: 'ポリゴン', icon: 'poly', key: 'G', variants: [{ v: 'circ', label: '外接ポリゴン', icon: 'poly' }, { v: 'insc', label: '内接ポリゴン', icon: 'poly' }, { v: 'edge', label: '辺ポリゴン', icon: 'poly' }] },
    { id: 'ellipse', label: '楕円', icon: 'ellipse', key: 'E' },
    { id: 'slot', label: '長穴', icon: 'slot', variants: [{ v: 'c2c', label: '中心間の長穴', icon: 'slot' }, { v: 'overall', label: '全長指定の長穴', icon: 'slot' }, { v: 'cp', label: '中心点の長穴', icon: 'slot' }] },
    { id: 'spline', label: 'スプライン', icon: 'spline', variants: [{ v: 'spline', label: '通過点スプライン', icon: 'spline' }, { v: 'cspline', label: '制御点スプライン', icon: 'cspline' }] },
    { id: 'point', label: '点', icon: 'point', key: 'P' },
  ] },
  { name: '修正', items: [
    { id: 'fillet', label: 'フィレット', icon: 'fillet', key: 'F' },
    { id: 'chamfer', label: '面取り', icon: 'chamfer' },
    { id: 'trim', label: 'トリム', icon: 'trim', key: 'T' },
    { id: 'extend', label: '延長', icon: 'extend' },
    { id: 'breakc', label: '分割', icon: 'breakc' },
    { id: 'offset', label: 'オフセット', icon: 'offset', key: 'O' },
    { id: 'movecopy', label: '移動/コピー', icon: 'move', variants: [{ v: 'move', label: '移動', icon: 'move' }, { v: 'copy', label: 'コピー', icon: 'copy' }] },
    { id: 'scale', label: '尺度', icon: 'scale' },
    { id: 'mirror', label: 'ミラー', icon: 'mirror', key: 'M' },
    { id: 'pattern', label: 'パターン', icon: 'pat', variants: [{ v: 'rect', label: '矩形状パターン', icon: 'pat' }, { v: 'circ', label: '円形状パターン', icon: 'patc' }] },
  ] },
  { name: '拘束', items: [
    { cons: 'coincident', label: '一致', icon: 'coincident' },
    { cons: 'collinear', label: '同一線上', icon: 'collinear' },
    { cons: 'concentric', label: '同心円', icon: 'concentric' },
    { cons: 'midpoint', label: '中点', icon: 'midpoint' },
    { cons: 'fix', label: '固定', icon: 'fix' },
    { cons: 'parallel', label: '平行', icon: 'parallel' },
    { cons: 'perpendicular', label: '垂直', icon: 'perpendicular' },
    { cons: 'hv', label: '水平/垂直', icon: 'hv', key: 'H' },
    { cons: 'tangent', label: '正接', icon: 'tangent' },
    { cons: 'equal', label: '等しい', icon: 'equal' },
    { cons: 'symmetric', label: '対称', icon: 'symmetric' },
  ] },
  { name: '寸法', items: [{ id: 'dim', label: 'スケッチ寸法', icon: 'dim', key: 'D', big: true }] },
  { name: '挿入・検査', items: [
    { id: null, act: 'dxf', label: 'DXFを挿入', icon: 'dxf' },
    { id: 'measure', label: '計測', icon: 'measure' },
  ] },
];
const CONS_NAME = {
  coincident: '一致', pointOn: '点を曲線上に', concentric: '同心', midpoint: '中点', fix: '固定', horizontal: '水平', vertical: '垂直',
  parallel: '平行', perpendicular: '垂直', collinear: '同一線上', tangent: '正接', tangentAt: '正接', equal: '等しい', symmetric: '対称',
};

function buildToolbar() {
  const bar = document.getElementById('tools');
  bar.innerHTML = '';
  for (const grp of GROUPS) {
    const gEl = document.createElement('div'); gEl.className = 'grp';
    const row = document.createElement('div'); row.className = 'row';
    for (const it of grp.items) {
      const b = document.createElement('button');
      b.className = 'tb' + (it.big ? ' big' : '');
      b.dataset.tool = it.id || (it.cons ? 'cons:' + it.cons : 'act:' + it.act);
      b.title = it.label + (it.key ? ` (${it.key})` : '');
      b.innerHTML = `<span class="ic">${svgIcon(it.icon)}</span><span class="lb">${it.label}</span>` + (it.variants ? '<span class="caret">▾</span>' : '');
      b.onclick = e => {
        if (e.target.classList.contains('caret')) { showVariants(b, it); return; }
        if (it.act === 'dxf') pickDXF(); else if (it.cons) activateConstraint(it.cons); else setTool(it.id);
      };
      if (it.variants) b.oncontextmenu = e => { e.preventDefault(); showVariants(b, it); };
      row.appendChild(b);
    }
    gEl.appendChild(row);
    const nm = document.createElement('div'); nm.className = 'gname'; nm.textContent = grp.name; gEl.appendChild(nm);
    bar.appendChild(gEl);
  }
  // 右側: 表示 / ファイル
  const right = document.createElement('div'); right.className = 'grp right';
  const row = document.createElement('div'); row.className = 'row';
  const acts = [
    ['undo', '元に戻す', () => undo(), 'Ctrl+Z'], ['redo', 'やり直し', () => redo(), 'Ctrl+Shift+Z'],
    ['snap', 'スナップ', () => showSnapSheet(), 'スナップの設定'],
    ['fit', '全体表示', () => fitView(), 'Home'],
    ['new', '新規', newProject, 'Ctrl+N'], ['save', '保存', saveWithToast, 'Ctrl+S'], ['help', '使い方', showHelp, '?'],
  ];
  for (const [ic, lb, fn, key] of acts) {
    const b = document.createElement('button'); b.className = 'tb'; b.title = lb + (key ? ` (${key})` : '');
    b.innerHTML = `<span class="ic">${svgIcon(ic)}</span><span class="lb">${lb}</span>`; b.onclick = fn; row.appendChild(b);
  }
  const ex = document.createElement('button'); ex.className = 'tb exp'; ex.title = 'DXF / SVG に書き出し';
  ex.innerHTML = `<span class="ic">${svgIcon('exp')}</span><span class="lb">書き出し ▾</span>`;
  ex.onclick = () => showMenu(ex, [['DXF (.dxf)', exportDXF], ['SVG (.svg)', exportSVG], ...(Lib.native() && S.pid ? [['Finder でこのファイルを表示', () => Lib.reveal(S.pid)]] : [])]);
  row.appendChild(ex);
  right.appendChild(row);
  const nm = document.createElement('div'); nm.className = 'gname'; nm.textContent = 'ファイル'; right.appendChild(nm);
  bar.appendChild(right);
}
function showMenu(anchor, entries) {
  const m = document.getElementById('menu');
  m.innerHTML = '';
  for (const [label, fn, icon] of entries) {
    const d = document.createElement('div'); d.className = 'mi';
    d.innerHTML = (icon ? svgIcon(icon) : '') + `<span>${label}</span>`;
    d.onclick = () => { m.classList.remove('show'); fn(); };
    m.appendChild(d);
  }
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.min(r.left, window.innerWidth - 200) + 'px'; m.style.top = r.bottom + 2 + 'px';
  m.classList.add('show');
}
function showVariants(btn, it) {
  showMenu(btn, it.variants.map(v => [v.label, () => setTool(it.id, v.v), v.icon]));
}
window.addEventListener('pointerdown', e => {
  const m = document.getElementById('menu');
  if (m.classList.contains('show') && !m.contains(e.target) && !e.target.classList.contains('caret') && !e.target.closest('.exp')) m.classList.remove('show');
}, true);

function updateToolbar() {
  document.querySelectorAll('#ribbon .tb[data-tool]').forEach(b => {
    const t = b.dataset.tool;
    const on = t.startsWith('cons:') ? (S.tool === 'cons' && S.variant.cons === t.slice(5)) : (S.tool === t);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const c = document.getElementById('optConstr'); if (c) c.checked = S.constr;
  if (typeof updateMemoBar === 'function') updateMemoBar();
}

/* ---------- ブラウザ (左) ---------- */
function updateBrowser() {
  const el = document.getElementById('tree');
  if (!el) return;
  const dims = dimsList().filter(d => !d.q), cons = Object.values(doc.cons).filter(c => !c.hid && c.type !== 'dim');
  const row = (key, text, cls) => `<div class="tr ${cls || ''} ${S.sel.has(key) ? 'sel' : ''}" data-key="${key}">${text}</div>`;
  let h = '';
  h += '<div class="node">▾ ドキュメントの設定<div class="sub"><div class="tr dim0">単位: mm</div></div></div>';
  h += '<div class="node">▾ 原点<div class="sub"><div class="tr dim0">原点</div><div class="tr dim0">X軸</div><div class="tr dim0">Y軸</div></div></div>';
  h += `<div class="node">▾ スケッチ1<div class="sub">`;
  h += `<div class="node">▾ 寸法 (${dims.length})<div class="sub">` + (dims.map(d => row('K' + d.id, `<b>${d.name}</b> = ${dimText(d)}${isAng(d) || d.driven ? '' : ' mm'}`, d.driven ? 'drv' : '')).join('') || '<div class="tr dim0">なし</div>') + '</div></div>';
  h += `<div class="node">▾ 拘束 (${cons.length})<div class="sub">` + (cons.map(c => row('K' + c.id, CONS_NAME[c.type] || c.type)).join('') || '<div class="tr dim0">なし</div>') + '</div></div>';
  h += '</div></div>';
  el.innerHTML = h;
  el.querySelectorAll('.tr[data-key]').forEach(t => {
    t.onclick = e => { if (!e.shiftKey) S.sel.clear(); S.sel.add(t.dataset.key); updateAll(); };
    t.ondblclick = () => { const c = doc.cons[+t.dataset.key.slice(1)]; if (c && c.type === 'dim') editDim(c); };
  });
}

function updateStatus() {
  const st = document.getElementById('dofs');
  const user = Object.values(doc.cu).filter(k => !k.axis).length;
  if (!user) { st.textContent = 'スケッチを描いてください'; st.className = ''; return; }
  if (S.status.dof === 0) { st.textContent = '● 完全拘束'; st.className = 'ok'; }
  else { st.textContent = `● 未拘束 (自由度 ${S.status.dof})`; st.className = 'warn'; }
}
function updateAll(light) {
  refreshHint(); updateStatus(); updateToolbar();
  if (!light) updateBrowser(); else document.querySelectorAll('#tree .tr[data-key]').forEach(t => t.classList.toggle('sel', S.sel.has(t.dataset.key)));
  requestDraw();
}

/* ---------- パレット ---------- */
function buildPalette() {
  const opts = [
    ['optConstr', '構築線', 'constr'], ['optGrid', 'スケッチ グリッド', 'grid'], ['optSnap', 'グリッドにスナップ', 'snap'],
    ['optPts', '点を表示', 'pts'], ['optProf', 'プロファイルを表示', 'prof'], ['optCons', '拘束を表示', 'cons'], ['optDims', '寸法を表示', 'dims'],
  ];
  const body = document.getElementById('palBody');
  body.innerHTML = '';
  for (const [id, label, key] of opts) {
    const l = document.createElement('label'); l.className = 'opt';
    l.innerHTML = `<input type="checkbox" id="${id}"><span>${label}</span>`;
    const inp = l.querySelector('input');
    inp.checked = key === 'constr' ? S.constr : S.show[key];
    inp.onchange = () => { if (key === 'constr') S.constr = inp.checked; else S.show[key] = inp.checked; if (key === 'snap') saveSnapPrefs(); requestDraw(); };
    body.appendChild(l);
  }
  // スナップの種類
  const h = document.createElement('div'); h.className = 'palsub'; h.textContent = 'オブジェクトスナップ'; body.appendChild(h);
  { const l = document.createElement('label'); l.className = 'opt'; l.innerHTML = '<input type="checkbox"><span>オブジェクトスナップ</span>';
    const inp = l.querySelector('input'); inp.checked = S.snap.obj !== false; inp.onchange = () => { S.snap.obj = inp.checked; saveSnapPrefs(); };
    body.appendChild(l); }
  const kinds = [['pt', '端点・中心'], ['mid', '中点'], ['int', '交点'], ['quad', '四半円点'], ['cu', '曲線上'], ['perp', '垂線'], ['guide', '整列ガイド'], ['ang', '角度 (15°ごと)']];
  for (const [k, label] of kinds) {
    const l = document.createElement('label'); l.className = 'opt';
    l.innerHTML = `<input type="checkbox"><span>${label}</span>`;
    const inp = l.querySelector('input'); inp.checked = !!S.snap[k];
    inp.onchange = () => { S.snap[k] = inp.checked; saveSnapPrefs(); };
    body.appendChild(l);
  }
  document.getElementById('palHead').onclick = () => document.getElementById('pal').classList.toggle('closed');
}

function openFile() {
  const T = TAURI();
  if (T) { T.invoke('open_text').then(r => { if (r) importProject(r[0], r[1]); }).catch(e => toast('読み込みに失敗しました: ' + e)); return; }
  document.getElementById('fileIn').click();
}
document.getElementById('fileIn').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => importProject(f.name, rd.result);
  rd.readAsText(f); e.target.value = '';
});

/* ---------- 起動 ---------- */
function menuAction(id) {
  const ae = document.activeElement, typing = ae && ['INPUT', 'TEXTAREA'].includes(ae.tagName);
  if (id === 'undo' || id === 'redo') { if (typing) { document.execCommand(id); return; } if (onHome()) return; id === 'undo' ? undo() : redo(); }
  else if (id === 'selectall') { if (typing) { ae.select(); return; } if (!onHome()) selectAllAction(); }
  else if (id === 'save') { if (!onHome()) saveWithToast(); }
  else if (id === 'new') newProject();
  else if (id === 'home') { if (!onHome()) showHome(); }
  else if (onHome()) return;
  else if (id.startsWith('tool:')) { const [, name, v] = id.split(':'); setTab(['pen', 'marker', 'eraser', 'text', 'sticky', 'linker', 'nselect'].includes(name) ? 'memo' : 'sketch'); setTool(name, v); }
  else if (id.startsWith('cons:')) { setTab('sketch'); activateConstraint(id.slice(5)); }
  else if (id === 'act:dxf') pickDXF();
  else if (id === 'toggle:construction') toggleConstruction();
  else if (id === 'view:fit') fitView();
  else if (id === 'view:zoomin') zoomAt(CW / 2, CH / 2, 1.25);
  else if (id === 'view:zoomout') zoomAt(CW / 2, CH / 2, 0.8);
  else if (id === 'view:ribbon') toggleRibbonMode();
  else if (id === 'tab:sketch') setTab('sketch');
  else if (id === 'tab:memo') setTab('memo');
}
function toggleRibbonMode() {
  const on = !document.body.classList.contains('ribbon-compact');
  document.body.classList.toggle('ribbon-compact', on);
  try { localStorage.setItem('sketch2d-ribbon', on ? 'compact' : 'full'); } catch (e) { /* ignore */ }
  const b = document.getElementById('ribbonMode'); if (b) { b.textContent = on ? 'ラベルを表示' : 'アイコンのみ'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  setTimeout(resizeCanvas, 0);
}
function initA11y() {
  let compact = false;   // 既定はアイコン+文字。「アイコンのみ」は切り替えで選べる
  try { const v = localStorage.getItem('sketch2d-ribbon'); if (v) compact = v === 'compact'; } catch (e) { /* ignore */ }
  if (compact) { document.body.classList.add('ribbon-compact'); }
  const rb = document.getElementById('ribbonMode');
  if (rb) { rb.textContent = compact ? 'ラベルを表示' : 'アイコンのみ'; rb.setAttribute('aria-pressed', compact ? 'true' : 'false'); rb.onclick = toggleRibbonMode; }
  document.querySelectorAll('#ribbon .tb, #ribbon .sw, #ribbon .wb').forEach(b => { if (!b.getAttribute('aria-label') && b.title) b.setAttribute('aria-label', b.title); });
  document.querySelectorAll('#ribbon .tab').forEach(t => {
    t.setAttribute('role', 'tab'); t.tabIndex = 0;
    t.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.click(); } };
  });
}
const SNAP_KINDS = [['pt', '端点・中心'], ['mid', '中点'], ['int', '交点'], ['quad', '四半円点'], ['cu', '曲線上'], ['perp', '垂線'], ['guide', '整列ガイド'], ['ang', '角度 (15°ごと)']];
function showSnapSheet() {
  let el = document.getElementById('snapsheet');
  if (!el) { el = document.createElement('div'); el.id = 'snapsheet'; document.body.appendChild(el); }
  const close = () => { el.classList.remove('show'); S.asking = false; };
  S.asking = true;
  const draw = () => {
    const sw = (key, label, on, note) => `<label class="srow"><span class="st">${label}${note ? `<small>${note}</small>` : ''}</span><input type="checkbox" role="switch" data-k="${key}" ${on ? 'checked' : ''}></label>`;
    el.innerHTML = `<div class="sbox" role="dialog" aria-label="スナップの設定">
      <div class="shead"><b>スナップ</b><button class="sclose" aria-label="閉じる">完了</button></div>
      <div class="spresets" role="group" aria-label="プリセット">
        <button data-p="all">すべて</button><button data-p="obj">オブジェクトのみ</button><button data-p="grid">グリッドのみ</button><button data-p="off">オフ</button>
      </div>
      ${sw('grid', 'グリッドにスナップ', S.show.snap, '一定の間隔の位置に吸い付く')}
      ${sw('obj', 'オブジェクトスナップ', S.snap.obj !== false, '図形の端点・交点などに吸い付く(グリッドとは別)')}
      <div class="ssub">オブジェクトスナップの種類</div>
      ${SNAP_KINDS.map(([k, l]) => sw(k, l, !!S.snap[k])).join('')}
    </div>`;
    el.querySelectorAll('input[data-k]').forEach(i => {
      i.onchange = () => { const k = i.dataset.k; if (k === 'grid') S.show.snap = i.checked; else S.snap[k] = i.checked; saveSnapPrefs(); buildPalette(); updatePresetMark(); };
    });
    el.querySelectorAll('button[data-p]').forEach(b => {
      b.onclick = () => {
        const p = b.dataset.p;
        if (p === 'all') { S.show.snap = true; S.snap.obj = true; }
        else if (p === 'obj') { S.show.snap = false; S.snap.obj = true; }
        else if (p === 'grid') { S.show.snap = true; S.snap.obj = false; }
        else { S.show.snap = false; S.snap.obj = false; }
        if (p !== 'off' && p !== 'grid') for (const [k] of SNAP_KINDS) if (k !== 'ang') S.snap[k] = true;
        saveSnapPrefs(); buildPalette(); draw();
      };
    });
    el.querySelector('.sclose').onclick = close;
    updatePresetMark();
  };
  const updatePresetMark = () => {
    const g0 = S.show.snap, o0 = S.snap.obj !== false;
    const cur = g0 && o0 ? 'all' : !g0 && o0 ? 'obj' : g0 && !o0 ? 'grid' : 'off';
    el.querySelectorAll('button[data-p]').forEach(b => b.classList.toggle('on', b.dataset.p === cur));
  };
  el.onclick = e => { if (e.target === el) close(); };
  el.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  draw(); el.classList.add('show');
  const f = el.querySelector('.sclose'); if (f) f.focus();
}
function initTouchBar() {
  const map = { tbUndo: () => undo(), tbRedo: () => redo(), tbNum: () => { if (S.T && S.T.tab) S.T.tab(); else toast('数値入力は、線・長方形・円・円弧の2点目を決める前に使えます'); }, tbEsc: () => escapeKey(), tbSnap: () => showSnapSheet(), tbFit: () => fitView() };
  for (const id in map) { const b = document.getElementById(id); if (b) b.onclick = e => { e.preventDefault(); map[id](); }; }
}
async function init() {
  buildToolbar(); buildMemoBar(); buildPalette(); initTouchBar(); initA11y();
  window.addEventListener('resize', resizeCanvas);
  if (window.ResizeObserver) new ResizeObserver(() => resizeCanvas()).observe(cv.parentElement);
  resizeCanvas();
  view.ox = CW / 2 - 100; view.oy = CH / 2 + 60; view.s = 5;
  setSaveStat('saved');
  if (window.SKETCH_EMBED) { embedInit(); setTool('select'); updateAll(); return; }
  try { await Lib.init(); } catch (e) { toast('保存場所を準備できませんでした: ' + errMsg(e)); }
  initHome();
  const T = window.__TAURI__;
  if (T && T.event) T.event.listen('menu-action', ev => menuAction(ev.payload));
  setTool('select'); updateAll();
  await migrateLegacy();
  showHome();
}
window.addEventListener('load', init);
