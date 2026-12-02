'use strict';
/* ===== 埋め込み表示 (Obsidian プラグインなどの iframe 内) =====
 * 親ウィンドウとは postMessage でやり取りする。
 *   親 -> 本体: { sketch2d:true, type:'load', text, mode:'view'|'edit', keep }  / { type:'mode', mode }
 *   本体 -> 親: { sketch2d:true, type:'ready' } / { type:'change', text }
 */
S.readonly = false;
function setReadonly(on) {
  S.readonly = !!on;
  document.body.classList.toggle('readonly', S.readonly);
  if (S.readonly) { if (S.T && S.T.cancel) S.T.cancel(); S.sel.clear(); S.nsel.clear(); setTool('select'); }
  cv.style.cursor = S.readonly ? 'grab' : 'default';
  setTimeout(resizeCanvas, 0); requestDraw(); updateAll();
}
function embedLoad(msg) {
  let d;
  if (!msg.text || !msg.text.trim()) d = newDoc();
  else {
    let o; try { o = JSON.parse(msg.text); } catch (e) { toast('ファイルを読み込めませんでした'); return; }
    d = o.doc || o;
    if (!d.pts || !d.cu || !d.cons) { toast('スケッチの形式が正しくありません'); return; }
    if (o.images) Object.assign(IMG, o.images);
  }
  const keep = msg.keep ? { s: view.s, ox: view.ox, oy: view.oy } : null;
  S.pid = 'embed'; S.fname = 'embed';
  S.loading = true; loadDoc(d); S.loading = false;
  S.lastSaved = serialize();
  if (keep) { view.s = keep.s; view.ox = keep.ox; view.oy = keep.oy; }
  setTab('sketch'); setTool('select'); setReadonly(msg.mode === 'view');
  if (!keep) setTimeout(fitView, 30);
}
function embedInit() {
  document.body.classList.add('embed');
  window.addEventListener('message', ev => {
    const m = ev.data;
    if (!m || m.sketch2d !== true) return;
    if (m.type === 'load') embedLoad(m);
    else if (m.type === 'mode') setReadonly(m.mode === 'view');
    else if (m.type === 'fit') fitView();
  });
  parent.postMessage({ sketch2d: true, type: 'ready' }, '*');
}
