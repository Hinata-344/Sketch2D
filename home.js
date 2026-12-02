'use strict';
/* ===== ホーム画面・プロジェクト管理 (実ファイル版) ===== */
const EXT = '.sketch2d';
const H = { lib: { folders: [], files: [] }, cache: new Map() };
S.pid = null; S.cwd = ''; S.sortKey = 'updated'; S.loading = false; S.lastSaved = null; S.saveT = null;

const baseName = p => p.slice(p.lastIndexOf('/') + 1);
const dirName = p => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
const projName = p => baseName(p).replace(/\.sketch2d$/, '');
const joinP = (d, n) => d ? d + '/' + n : n;
const sanitize = n => (String(n).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().replace(/^\.+/, '').slice(0, 100)) || '無題';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = t => t ? new Date(t).toLocaleString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const errMsg = e => (e && e.message) ? e.message : String(e);
const countCurves = d => Object.values(d.cu).filter(k => !k.axis).length;
const serializeDoc = d => {
  const imgs = {};
  for (const it of ((d.notes && d.notes.items) || [])) if (it.t === 'img' && IMG[it.ref]) imgs[it.ref] = IMG[it.ref];
  const o = { app: 'sketch2d', v: 1, doc: d };
  if (Object.keys(imgs).length) o.images = imgs;
  return JSON.stringify(o);
};
const serialize = () => serializeDoc(doc);
const onHome = () => document.body.classList.contains('on-home');

/* ---------- サムネイル ---------- */
function thumbSVG(d) {
  const P = id => d.pts[id], parts = [];
  let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
  const ext = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  const r = v => +v.toFixed(3);
  for (const k of Object.values(d.cu)) {
    if (k.axis || k.con || k.type === 'point') continue;
    if (k.type === 'line') {
      const a = P(k.a), b = P(k.b); ext(a.x, a.y); ext(b.x, b.y);
      parts.push(`<line x1="${r(a.x)}" y1="${r(-a.y)}" x2="${r(b.x)}" y2="${r(-b.y)}"/>`);
    } else if (k.type === 'circle') {
      const c = P(k.c); ext(c.x - k.r, c.y - k.r); ext(c.x + k.r, c.y + k.r);
      parts.push(`<circle cx="${r(c.x)}" cy="${r(-c.y)}" r="${r(k.r)}"/>`);
    } else if (k.type === 'arc') {
      const c = P(k.c), s = P(k.s), e = P(k.e), rad = Math.hypot(s.x - c.x, s.y - c.y);
      let sw = (Math.atan2(e.y - c.y, e.x - c.x) - Math.atan2(s.y - c.y, s.x - c.x)) % TAU; if (sw < 0) sw += TAU; if (sw < 1e-9) sw = TAU;
      ext(c.x - rad, c.y - rad); ext(c.x + rad, c.y + rad);
      parts.push(`<path d="M ${r(s.x)} ${r(-s.y)} A ${r(rad)} ${r(rad)} 0 ${sw > Math.PI ? 1 : 0} 0 ${r(e.x)} ${r(-e.y)}"/>`);
    }
  }
  for (const it of ((d.notes && d.notes.items) || [])) {
    if (it.t === 'stroke' && !it.hl && it.pts.length > 1) {
      const step = Math.max(1, Math.floor(it.pts.length / 60));
      const pts = it.pts.filter((_, i) => i % step === 0 || i === it.pts.length - 1);
      pts.forEach(p => ext(p[0], p[1]));
      parts.push(`<path d="M ${pts.map(p => r(p[0]) + ' ' + r(-p[1])).join(' L ')}" stroke="${it.color}" stroke-width="${r(it.w)}" fill="none"/>`);
    } else if (it.t === 'note') {
      const wN = it.w, hN = it.fs * 3.2; ext(it.x, it.y); ext(it.x + wN, it.y - hN);
      parts.push(`<rect x="${r(it.x)}" y="${r(-it.y)}" width="${r(wN)}" height="${r(hN)}" rx="${r(it.fs * 0.4)}" fill="${it.color}" stroke="none"/>`);
    }
  }
  if (!parts.length) return '';
  const w = Math.max(x1 - x0, 1e-3), h = Math.max(y1 - y0, 1e-3), m = Math.max(w, h) * 0.08 + 1e-3, sw = Math.max(w, h) / 70;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(x0 - m)} ${r(-y1 - m)} ${r(w + 2 * m)} ${r(h + 2 * m)}" preserveAspectRatio="xMidYMid meet"><g fill="none" stroke="#1766d6" stroke-width="${r(sw)}" stroke-linecap="round">${parts.join('')}</g></svg>`;
}
function countAll(d) { return countCurves(d) + (((d.notes && d.notes.items) || []).filter(i => i.t !== 'link').length); }
function info(f) {
  const k = f.modified + '|' + f.text.length;
  let c = H.cache.get(f.path);
  if (c && c.k === k) return c;
  let thumb = '', n = 0, ok = true;
  try { const o = JSON.parse(f.text), d = o.doc || o; thumb = thumbSVG(d); n = countAll(d); } catch (e) { ok = false; }
  c = { k, thumb, n, ok }; H.cache.set(f.path, c); return c;
}

/* ---------- ライブラリの読み込み ---------- */
async function reload() {
  try { H.lib = await Lib.scan(); }
  catch (e) { toast('保存場所を読み込めませんでした: ' + errMsg(e)); }
  if (S.cwd && !H.lib.folders.includes(S.cwd)) S.cwd = '';
  if (onHome()) renderHome();
}
const hasFile = p => H.lib.files.some(f => f.path === p);
const hasFolder = p => H.lib.folders.includes(p);
function uniqueFileIn(dir, base) {
  const taken = new Set(H.lib.files.map(f => f.path.toLowerCase()));
  let n = sanitize(base), i = 1, cand = n;
  while (taken.has(joinP(dir, cand + EXT).toLowerCase())) cand = `${n} ${++i}`;
  return joinP(dir, cand + EXT);
}
function uniqueFolderIn(dir, base) {
  const taken = new Set(H.lib.folders.map(f => f.toLowerCase()));
  let n = sanitize(base), i = 1, cand = n;
  while (taken.has(joinP(dir, cand).toLowerCase())) cand = `${n} ${++i}`;
  return joinP(dir, cand);
}

/* ---------- 保存状態 ---------- */
function setSaveStat(st) {
  const el = document.getElementById('savestat'); if (!el) return;
  el.className = st;
  el.textContent = { saved: '保存済み', saving: '保存中…', dirty: '編集中…', error: '保存エラー' }[st] || '';
}
function autosave() {
  if (S.loading || !S.pid) return;
  setSaveStat('dirty');
  clearTimeout(S.saveT); S.saveT = setTimeout(saveNow, 700);
}
async function saveNow() {
  clearTimeout(S.saveT);
  if (window.SKETCH_EMBED) {   // Obsidian などの埋め込み表示: 親ウィンドウへ内容を渡す
    const t = serialize();
    if (t !== S.lastSaved) { S.lastSaved = t; parent.postMessage({ sketch2d: true, type: 'change', text: t }, '*'); }
    return;
  }
  if (!S.pid) return;
  const text = serialize();
  if (text === S.lastSaved) return;
  setSaveStat('saving');
  try { await Lib.write(S.pid, text); S.lastSaved = text; setSaveStat('saved'); }
  catch (e) { setSaveStat('error'); toast('保存に失敗しました: ' + errMsg(e)); }
}
async function saveWithToast() { await saveNow(); if (window.SKETCH_EMBED) toast('保存しました'); else if (S.pid) toast('保存しました: ' + projName(S.pid)); }
window.addEventListener('beforeunload', () => { saveNow(); });

/* ---------- 開く / 新規 / 取り込み ---------- */
async function openProject(path) {
  await saveNow();
  let text, o;
  try { text = await Lib.read(path); } catch (e) { toast('開けませんでした: ' + errMsg(e)); return; }
  try { o = JSON.parse(text); } catch (e) { toast('ファイルが壊れていて開けません'); return; }
  const d = o.doc || o;
  if (!d.pts || !d.cu || !d.cons) { toast('スケッチの形式が正しくありません'); return; }
  if (o.images) Object.assign(IMG, o.images);
  S.pid = path; S.fname = projName(path); document.getElementById('fname').value = S.fname;
  hideHome();
  S.loading = true; loadDoc(d); S.loading = false;
  S.lastSaved = serialize(); setSaveStat('saved');
  setTab('sketch'); setTool('select');
}
async function newProject() {
  await saveNow();
  await reload();
  const path = uniqueFileIn(S.cwd, '無題のスケッチ');
  try { await Lib.write(path, serializeDoc(newDoc())); } catch (e) { toast('作成できませんでした: ' + errMsg(e)); return; }
  await reload();
  openProject(path);
}
async function importProject(fileName, text) {
  try {
    const o = JSON.parse(text), d = o.doc || o;
    if (!d.pts || !d.cu || !d.cons) throw new Error('形式が違います');
    if (o.images) Object.assign(IMG, o.images);
    await reload();
    const path = uniqueFileIn(S.cwd, fileName.replace(/\.sketch2d\.json$|\.sketch2d$|\.json$/i, '') || '読み込み');
    await Lib.write(path, serializeDoc(d)); await reload();
    openProject(path);
  } catch (err) { toast('読み込みに失敗しました: ' + errMsg(err)); }
}
// Finder でダブルクリックされたファイル
async function handleExternalOpen(abs) {
  const T = TAURI(); if (!T || !abs) return;
  try {
    const rootP = Lib.rootPath().replace(/\/+$/, '') + '/';
    if (abs.startsWith(rootP) && abs.endsWith(EXT)) { await reload(); openProject(abs.slice(rootP.length)); return; }
    const r = await T.invoke('read_abs', { path: abs });
    S.cwd = ''; await importProject(r[0], r[1]); toast('ライブラリに取り込みました');
  } catch (e) { toast('開けませんでした: ' + errMsg(e)); }
}

/* ---------- 名前変更・移動・複製・削除 ---------- */
function remapOpenPaths(from, to) {
  if (S.pid === from) S.pid = to; else if (S.pid && S.pid.startsWith(from + '/')) S.pid = to + S.pid.slice(from.length);
  if (S.cwd === from) S.cwd = to; else if (S.cwd.startsWith(from + '/')) S.cwd = to + S.cwd.slice(from.length);
}
async function renameProjectTo(path, newName) {
  newName = sanitize(newName);
  const np = joinP(dirName(path), newName + EXT);
  if (np === path) return path;
  await reload();
  if (hasFile(np)) { toast('同じ名前のスケッチが既にあります'); return null; }
  try { if (S.pid === path) await saveNow(); await Lib.rename(path, np); } catch (e) { toast('名前を変更できませんでした: ' + errMsg(e)); return null; }
  remapOpenPaths(path, np); H.cache.delete(path);
  return np;
}
async function renameFolderTo(path, newName) {
  const np = joinP(dirName(path), sanitize(newName));
  if (np === path) return path;
  await reload();
  if (hasFolder(np)) { toast('同じ名前のフォルダが既にあります'); return null; }
  try { await saveNow(); await Lib.rename(path, np); } catch (e) { toast('名前を変更できませんでした: ' + errMsg(e)); return null; }
  remapOpenPaths(path, np);
  return np;
}
async function moveItem(data, destDir) {
  destDir = destDir || '';
  const kind = data.slice(0, 1), path = data.slice(2);
  if (!path || dirName(path) === destDir) return;
  const isFile = kind === 'p';
  if (!isFile && (destDir === path || destDir.startsWith(path + '/'))) { toast('フォルダを自分の中には移動できません'); return; }
  await reload();
  let target = joinP(destDir, baseName(path));
  if (isFile ? hasFile(target) : hasFolder(target)) { toast('移動先に同じ名前のものがあります'); return; }
  try { await saveNow(); await Lib.rename(path, target); } catch (e) { toast('移動できませんでした: ' + errMsg(e)); return; }
  remapOpenPaths(path, target); toast('移動しました'); await reload();
}
async function trashItem(path, label) {
  const msg = Lib.native() ? `${label}をゴミ箱に移動します。<br>Finder の「ゴミ箱」から元に戻せます。` : `${label}を削除します。<br>この操作は元に戻せません。`;
  const ok = await modal({ title: 'ゴミ箱に移動', message: msg, ok: Lib.native() ? 'ゴミ箱に移動' : '削除', danger: true });
  if (!ok) return;
  if (S.pid && (S.pid === path || S.pid.startsWith(path + '/'))) { clearTimeout(S.saveT); S.pid = null; S.lastSaved = null; }
  try { await Lib.trash(path); } catch (e) { toast('削除できませんでした: ' + errMsg(e)); }
  await reload();
}
function folderChoices(excl) {
  const out = [{ value: '__root', label: 'ホーム (ライブラリ直下)', depth: 0 }];
  [...H.lib.folders].sort((a, b) => a.localeCompare(b, 'ja')).forEach(f => {
    out.push({ value: f, label: baseName(f), depth: f.split('/').length, disabled: !!excl && (f === excl || f.startsWith(excl + '/')) });
  });
  return out;
}

/* ---------- ダイアログ ---------- */
function modal(o) {
  return new Promise(res => {
    const el = document.getElementById('modal');
    el.innerHTML = `<div class="box ${o.wide ? 'wide' : ''}"><div class="mt">${o.title}</div>${o.message ? `<div class="mm">${o.message}</div>` : ''}${o.input != null ? '<input type="text" spellcheck="false">' : ''}${o.choices ? '<div class="chs">' + o.choices.map(c => `<div class="ch ${c.value === o.value ? 'on' : ''} ${c.disabled ? 'dis' : ''}" data-v="${esc(c.value)}" style="padding-left:${10 + c.depth * 18}px">${esc(c.label)}</div>`).join('') + '</div>' : ''}<div class="mb">${o.hideCancel ? '' : '<button class="b0">キャンセル</button>'}<button class="b1 ${o.danger ? 'danger' : ''}">${o.ok || 'OK'}</button></div></div>`;
    el.classList.add('show'); S.asking = true;
    const inp = el.querySelector('input');
    let chosen = o.value;
    el.querySelectorAll('.ch').forEach(c => { c.onclick = () => { if (c.classList.contains('dis')) return; el.querySelectorAll('.ch').forEach(x => x.classList.remove('on')); c.classList.add('on'); chosen = c.dataset.v; }; });
    const val = () => inp ? inp.value : (o.choices ? chosen : true);
    const done = v => { el.classList.remove('show'); S.asking = false; res(v); };
    const b0 = el.querySelector('.b0'); if (b0) b0.onclick = () => done(null);
    el.querySelector('.b1').onclick = () => done(val());
    el.onclick = e => { if (e.target === el) done(null); };
    if (inp) { inp.value = o.input; setTimeout(() => { inp.focus(); inp.select(); }, 20); }
    (inp || el).onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') done(val()); else if (e.key === 'Escape') done(null); };
    if (!inp) { el.tabIndex = -1; el.focus(); }
  });
}
function showHelp() {
  const rows = [
    ['描く', 'L 線分 / R 長方形 / C 円 / A 円弧 / G ポリゴン / E 楕円 / P 点 / X 構築線(補助線)の切り替え。長方形・円・円弧・ポリゴン・長穴・スプラインは、ボタン右の ▾ か右クリックで種類(3点・接線・内接など)を選べます'],
    ['数値で描く', '2点目を決める前に Tab: 長さ・角度・幅・高さ・直径・半径を入力。Tab で次の欄、Enter で確定'],
    ['寸法', 'D を押して線や円をクリックし、位置を決めて値を入力。式も使えます (例 d1*2)。寸法はダブルクリックで編集'],
    ['拘束', 'ツールバーの拘束ボタン。図形を先に選んでからボタンを押しても適用できます。H で水平/垂直'],
    ['修正', 'T トリム / F フィレット / O オフセット / M ミラー。面取り・延長・分割・移動/コピー・尺度・パターンはツールバーから。移動/コピー/尺度は、先に図形を選んでから使うか、ツール内で図形を選んで Enter'],
    ['挿入・検査', 'DXF を挿入: 線・円・円弧・ポリライン・楕円・スプラインを読み込みます。計測: 点・線・円をクリックして、距離・角度・面積などを表示'],
    ['選択', 'クリック / 枠選択 (左から右: 内側のみ、右から左: 触れたもの) / Shift で追加 / Ctrl+A で全選択 / Delete で削除'],
    ['移動', '図形や点をドラッグ。拘束は保たれます。点を別の点や線にドラッグすると結合します'],
    ['画面操作', 'スクロール/ピンチでズーム / Space+ドラッグ・マウス中ボタン・Shift+スクロールでパン / + と - でズーム / Home で全体表示'],
    ['ファイル', 'Cmd+Z 元に戻す / Cmd+Shift+Z やり直し / Cmd+S 保存 / Cmd+N 新規スケッチ。編集内容は自動保存されます'],
  ];
  return modal({ title: '使い方', wide: true, hideCancel: true, ok: '閉じる',
    message: '<table class="help">' + rows.map(r => `<tr><th>${r[0]}</th><td>${esc(r[1])}</td></tr>`).join('') + '</table>' });
}

/* ---------- ホーム画面 ---------- */
async function showHome() {
  if (S.T && S.T.cancel) S.T.cancel();
  if (S.entryClose) S.entryClose();
  S.sel.clear();
  await saveNow();
  document.body.classList.add('on-home');
  await reload();
}
function hideHome() { document.body.classList.remove('on-home'); setTimeout(resizeCanvas, 0); }
const FOLDER_SVG = '<svg viewBox="0 0 120 90" class="fsvg"><path d="M8 20a6 6 0 0 1 6-6h28l10 10h54a6 6 0 0 1 6 6v48a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6z" fill="#f3c969" stroke="#d9a53b" stroke-width="3" stroke-linejoin="round"/><path d="M8 34h104" stroke="#d9a53b" stroke-width="3"/></svg>';
const ek = p => encodeURIComponent(p), dk = p => decodeURIComponent(p);

function renderHome() {
  const { folders, files } = H.lib;
  const q = (document.getElementById('hsearch').value || '').trim().toLowerCase();
  const searching = !!q, key = S.sortKey;
  let projects = searching ? files.filter(f => projName(f.path).toLowerCase().includes(q)) : files.filter(f => dirName(f.path) === S.cwd);
  projects = projects.slice().sort((a, b) => key === 'name' ? projName(a.path).localeCompare(projName(b.path), 'ja') : (b[key] || 0) - (a[key] || 0));
  const subs = searching ? [] : folders.filter(f => dirName(f) === S.cwd).sort((a, b) => baseName(a).localeCompare(baseName(b), 'ja'));

  // パンくず
  const parts = S.cwd ? S.cwd.split('/') : [];
  const crumbs = [{ path: '', name: 'ホーム' }];
  parts.forEach((p, i) => crumbs.push({ path: parts.slice(0, i + 1).join('/'), name: p }));
  const cr = document.getElementById('hcrumb');
  cr.innerHTML = crumbs.map((c, i) => `<span class="crumb ${i === crumbs.length - 1 && !searching ? 'cur' : ''}" data-p="${ek(c.path)}">${esc(c.name)}</span>`).join('<span class="sep">/</span>')
    + (searching ? '<span class="sep">/</span><span class="crumb cur">検索結果</span>' : '');
  cr.querySelectorAll('.crumb').forEach(c => {
    c.onclick = () => { document.getElementById('hsearch').value = ''; S.cwd = dk(c.dataset.p); renderHome(); };
    c.ondragover = e => { e.preventDefault(); c.classList.add('drop'); };
    c.ondragleave = () => c.classList.remove('drop');
    c.ondrop = e => { e.preventDefault(); c.classList.remove('drop'); moveItem(e.dataTransfer.getData('text/plain'), dk(c.dataset.p)); };
  });

  const countIn = d => files.filter(f => dirName(f.path) === d).length + folders.filter(f => dirName(f) === d).length;
  const finderBtn = Lib.native() ? '<button data-a="reveal" title="Finder で表示">Finder</button>' : '';
  let h = `<div class="card new" id="cardNew"><div class="plus">+</div><div class="nm">新規スケッチ</div></div>`;
  for (const f of subs) {
    h += `<div class="card folder" draggable="true" data-fp="${ek(f)}">
      <div class="th fth">${FOLDER_SVG}</div>
      <div class="nm" title="${esc(baseName(f))}">${esc(baseName(f))}</div>
      <div class="meta">${countIn(f)} 項目</div>
      <div class="acts"><button data-a="frename" title="名前を変更">名前</button><button data-a="fmove" title="別のフォルダへ移動">移動</button>${finderBtn}<button data-a="fdel" class="danger" title="ゴミ箱へ移動">削除</button></div></div>`;
  }
  for (const f of projects) {
    const inf = info(f);
    const where = searching && dirName(f.path) ? ' · ' + esc(dirName(f.path)) : '';
    h += `<div class="card" draggable="true" data-pp="${ek(f.path)}">
      <div class="th">${inf.thumb || `<div class="empty">${inf.ok ? '空のスケッチ' : '読み込めません'}</div>`}</div>
      <div class="nm" title="${esc(projName(f.path))}">${esc(projName(f.path))}</div>
      <div class="meta">${fmtDate(f.modified)} · ${inf.n} 要素${where}</div>
      <div class="acts"><button data-a="rename" title="名前を変更">名前</button><button data-a="dup" title="複製">複製</button><button data-a="move" title="フォルダへ移動">移動</button>${finderBtn}<button data-a="del" class="danger" title="ゴミ箱へ移動">削除</button></div></div>`;
  }
  const grid = document.getElementById('hgrid');
  grid.innerHTML = h;
  document.getElementById('hcount').textContent = searching ? `検索結果 ${projects.length} 件` : `${subs.length ? subs.length + ' フォルダ / ' : ''}${projects.length} スケッチ`;
  document.getElementById('hempty').style.display = (files.length || folders.length) ? 'none' : 'block';
  document.getElementById('cardNew').onclick = newProject;
  document.getElementById('hloc').firstElementChild.textContent = Lib.rootPath();
  document.getElementById('hlocopen').style.display = Lib.native() ? '' : 'none';
  document.getElementById('hlocchg').style.display = Lib.native() ? '' : 'none';

  const entries = (kind, path) => kind === 'p' ? [
    ['開く', () => openProject(path)], ['名前を変更', () => projectAction('rename', path)], ['複製', () => projectAction('dup', path)],
    ['フォルダへ移動', () => projectAction('move', path)], ...(Lib.native() ? [['Finder で表示', () => Lib.reveal(path)]] : []), ['ゴミ箱に移動', () => projectAction('del', path)],
  ] : [
    ['開く', () => { S.cwd = path; renderHome(); }], ['名前を変更', () => folderAction('frename', path)], ['別のフォルダへ移動', () => folderAction('fmove', path)],
    ...(Lib.native() ? [['Finder で表示', () => Lib.reveal(path)]] : []), ['ゴミ箱に移動', () => folderAction('fdel', path)],
  ];
  const ctxMenu = (e, kind, path) => { e.preventDefault(); showMenu({ getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY }) }, entries(kind, path)); };

  grid.querySelectorAll('.card[data-pp]').forEach(c => {
    const path = dk(c.dataset.pp);
    c.onclick = e => { const a = e.target.closest('button[data-a]'); if (!a) { openProject(path); return; } e.stopPropagation(); projectAction(a.dataset.a, path); };
    c.oncontextmenu = e => ctxMenu(e, 'p', path);
  });
  grid.querySelectorAll('.card.folder').forEach(c => {
    const path = dk(c.dataset.fp);
    c.onclick = e => { const a = e.target.closest('button[data-a]'); if (!a) { S.cwd = path; renderHome(); return; } e.stopPropagation(); folderAction(a.dataset.a, path); };
    c.oncontextmenu = e => ctxMenu(e, 'f', path);
    c.ondragover = e => { e.preventDefault(); c.classList.add('drop'); };
    c.ondragleave = () => c.classList.remove('drop');
    c.ondrop = e => { e.preventDefault(); e.stopPropagation(); c.classList.remove('drop'); moveItem(e.dataTransfer.getData('text/plain'), path); };
  });
  grid.querySelectorAll('.card[draggable]').forEach(c => {
    c.ondragstart = e => { e.dataTransfer.setData('text/plain', c.dataset.pp ? 'p:' + dk(c.dataset.pp) : 'f:' + dk(c.dataset.fp)); e.dataTransfer.effectAllowed = 'move'; };
  });
}

async function newFolder() {
  const v = await modal({ title: '新規フォルダ', input: '新しいフォルダ', ok: '作成' });
  if (v == null || !v.trim()) return;
  await reload();
  const path = uniqueFolderIn(S.cwd, v.trim());
  try { await Lib.mkdir(path); } catch (e) { toast('作成できませんでした: ' + errMsg(e)); return; }
  await reload();
}
async function projectAction(act, path) {
  const f = H.lib.files.find(x => x.path === path); if (!f && act !== 'reveal') return;
  const name = projName(path);
  if (act === 'rename') {
    const v = await modal({ title: '名前を変更', input: name, ok: '変更' });
    if (v != null && v.trim()) { await renameProjectTo(path, v); await reload(); }
  } else if (act === 'dup') {
    const np = uniqueFileIn(dirName(path), name + ' のコピー');
    try { if (S.pid === path) await saveNow(); await Lib.copy(path, np); toast('複製しました'); } catch (e) { toast('複製できませんでした: ' + errMsg(e)); }
    await reload();
  } else if (act === 'move') {
    const v = await modal({ title: `「${esc(name)}」を移動`, choices: folderChoices(null), value: dirName(path) || '__root', ok: '移動' });
    if (v != null) await moveItem('p:' + path, v === '__root' ? '' : v);
  } else if (act === 'reveal') Lib.reveal(path);
  else if (act === 'del') await trashItem(path, `「${esc(name)}」`);
}
async function folderAction(act, path) {
  const name = baseName(path);
  if (act === 'frename') {
    const v = await modal({ title: 'フォルダ名を変更', input: name, ok: '変更' });
    if (v != null && v.trim()) { await renameFolderTo(path, v); await reload(); }
  } else if (act === 'fmove') {
    const v = await modal({ title: `「${esc(name)}」を移動`, choices: folderChoices(path), value: dirName(path) || '__root', ok: '移動' });
    if (v != null) await moveItem('f:' + path, v === '__root' ? '' : v);
  } else if (act === 'reveal') Lib.reveal(path);
  else if (act === 'fdel') {
    const n = H.lib.files.filter(f => f.path.startsWith(path + '/')).length;
    await trashItem(path, `フォルダ「${esc(name)}」(中のスケッチ ${n} 個を含む)`);
  }
}

/* ---------- 旧バージョン(ブラウザ内保存)からの移行 ---------- */
async function migrateLegacy() {
  if (localStorage.getItem('sketch2d-migrated')) return;
  let idx = [];
  try { idx = JSON.parse(localStorage.getItem('sketch2d-index')) || []; } catch (e) { /* ignore */ }
  if (!idx.length) { localStorage.setItem('sketch2d-migrated', '1'); return; }
  let folders = [];
  try { folders = JSON.parse(localStorage.getItem('sketch2d-folders')) || []; } catch (e) { /* ignore */ }
  const fpath = id => { const out = []; for (let g = 0; id && g < 50; g++) { const f = folders.find(x => x.id === id); if (!f) break; out.unshift(sanitize(f.name)); id = f.parent; } return out.join('/'); };
  await reload();
  let n = 0;
  try {
    for (const f of folders) await Lib.mkdir(fpath(f.id));
    await reload();
    for (const m of idx) {
      const t = localStorage.getItem('sketch2d-p-' + m.id); if (!t) continue;
      const d = JSON.parse(t);
      const path = uniqueFileIn(fpath(m.folder), m.name);
      await Lib.write(path, serializeDoc(d)); n++;
      H.lib.files.push({ path, modified: 0, created: 0, text: '' });
    }
    localStorage.setItem('sketch2d-migrated', '1');
    if (n) toast(`以前のスケッチ ${n} 個を保存場所のファイルに移しました`);
  } catch (e) { toast('以前のスケッチの移行に失敗しました: ' + errMsg(e)); }
}

function initHome() {
  document.getElementById('hsearch').oninput = renderHome;
  document.getElementById('hsort').onchange = e => { S.sortKey = e.target.value; renderHome(); };
  document.getElementById('hnew').onclick = newProject;
  document.getElementById('hnewf').onclick = newFolder;
  document.getElementById('hopen').onclick = openFile;
  document.getElementById('hhelp').onclick = showHelp;
  document.getElementById('hlocopen').onclick = () => Lib.reveal('');
  document.getElementById('hlocchg').onclick = async () => {
    const p = await Lib.pickRoot(); if (!p) return;
    Lib.setRoot(p); S.cwd = ''; toast('保存場所を変更しました。以前の場所のファイルは移動されません'); await reload();
  };
  document.getElementById('homeBtn').onclick = showHome;
  document.getElementById('fname').addEventListener('change', async e => {
    const v = e.target.value.trim();
    if (!v || !S.pid) { e.target.value = S.fname; return; }
    const np = await renameProjectTo(S.pid, v);
    if (np) { S.fname = projName(np); e.target.value = S.fname; } else e.target.value = S.fname;
  });
  window.addEventListener('keydown', e => {
    if (S.asking) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); newProject(); }
  });
  window.addEventListener('focus', () => { if (onHome() && !S.asking) reload(); });
  const T = window.__TAURI__;
  if (T && T.event) T.event.listen('open-file', ev => handleExternalOpen(ev.payload));
  if (T && T.core) T.core.invoke('take_pending_open').then(p => { if (p) handleExternalOpen(p); }).catch(() => {});
}
