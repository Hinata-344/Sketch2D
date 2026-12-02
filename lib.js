'use strict';
/* ===== ライブラリ(スケッチの保存先) =====
 * アプリ版: Finder で見える実ファイル/実フォルダ (既定: 書類/Sketch2D)
 * ブラウザ版: localStorage 上の仮想ファイルシステム (開発・試用向け)
 * path はライブラリ直下からの相対パス ('/' 区切り)
 */
const Lib = (() => {
  const TA = () => (window.__TAURI__ && window.__TAURI__.core) ? window.__TAURI__.core : null;
  const LS = 'sketch2d-fs';
  let root = '';
  const load = () => { try { const o = JSON.parse(localStorage.getItem(LS)); if (o && o.files) return o; } catch (e) { /* ignore */ } return { folders: [], files: {} }; };
  const save = o => localStorage.setItem(LS, JSON.stringify(o));
  const ancestors = p => { const out = [], parts = p.split('/'); for (let i = 1; i <= parts.length; i++) out.push(parts.slice(0, i).join('/')); return out; };
  const inv = (cmd, args) => TA().invoke(cmd, Object.assign({ root }, args));
  const fail = m => { throw new Error(m); };

  return {
    native: () => !!TA(),
    async init() { if (TA()) root = localStorage.getItem('sketch2d-root') || await TA().invoke('lib_default_root'); },
    rootPath: () => TA() ? root : 'ブラウザ内の保存領域',
    async pickRoot() { return TA() ? await TA().invoke('pick_folder') : null; },
    setRoot(p) { root = p; localStorage.setItem('sketch2d-root', p); },

    async scan() {
      if (TA()) return await inv('lib_scan', {});
      const o = load();
      return { folders: o.folders.slice(), files: Object.keys(o.files).map(p => ({ path: p, modified: o.files[p].modified, created: o.files[p].created, text: o.files[p].text })) };
    },
    async read(path) {
      if (TA()) return await inv('lib_read', { rel: path });
      const f = load().files[path]; if (!f) fail('ファイルが見つかりません'); return f.text;
    },
    async write(path, text) {
      if (TA()) return await inv('lib_write', { rel: path, content: text });
      const o = load(), now = Date.now(), prev = o.files[path];
      o.files[path] = { text, modified: now, created: prev ? prev.created : now };
      if (path.includes('/')) for (const a of ancestors(path.slice(0, path.lastIndexOf('/')))) if (!o.folders.includes(a)) o.folders.push(a);
      save(o);
    },
    async mkdir(path) {
      if (TA()) return await inv('lib_mkdir', { rel: path });
      const o = load(); for (const a of ancestors(path)) if (!o.folders.includes(a)) o.folders.push(a); save(o);
    },
    async rename(from, to) {
      if (TA()) return await inv('lib_rename', { from, to });
      const o = load();
      if (o.files[to] || o.folders.includes(to)) fail('同じ名前のものが既にあります');
      if (o.files[from]) { o.files[to] = o.files[from]; delete o.files[from]; }
      else {
        const pre = from + '/';
        for (const p of Object.keys(o.files)) if (p.startsWith(pre)) { o.files[to + '/' + p.slice(pre.length)] = o.files[p]; delete o.files[p]; }
        o.folders = o.folders.map(f => f === from ? to : f.startsWith(pre) ? to + '/' + f.slice(pre.length) : f);
      }
      if (to.includes('/')) for (const a of ancestors(to.slice(0, to.lastIndexOf('/')))) if (!o.folders.includes(a)) o.folders.push(a);
      save(o);
    },
    async copy(from, to) {
      if (TA()) return await inv('lib_copy', { from, to });
      const o = load(); if (o.files[to]) fail('同じ名前のものが既にあります');
      o.files[to] = { text: o.files[from].text, modified: Date.now(), created: Date.now() }; save(o);
    },
    async trash(path) {
      if (TA()) return await inv('lib_trash', { rel: path });
      const o = load(), pre = path + '/';
      delete o.files[path];
      for (const p of Object.keys(o.files)) if (p.startsWith(pre)) delete o.files[p];
      o.folders = o.folders.filter(f => f !== path && !f.startsWith(pre)); save(o);
    },
    async reveal(path) { if (TA()) return await inv('lib_reveal', { rel: path || '' }); },
  };
})();
