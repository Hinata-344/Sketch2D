#!/usr/bin/env node
'use strict';
/* Sketch2D の MCP サーバー (標準入出力 / 依存パッケージなし)。
 * Claude などの AI から、拘束・寸法つきの 2D スケッチを作る・直す・確認する・書き出すためのツールを提供する。
 * 登録例 (Claude Code):  claude mcp add sketch2d -- node /path/to/Sketch2D/ai/mcp.js
 * 保存先: 環境変数 SKETCH2D_LIB (既定: ~/Documents/Sketch2D = アプリの保存場所) */
const fs = require('fs'), path = require('path');
const { Sketch, libRoot, resolveFile, uniquePath, ROOT } = require('./engine');

const OPS_SCHEMA = { type: 'array', description: '操作(op)の配列。spec ツールで詳細を確認できます。例: [{"op":"rect","id":"base","p1":[0,0],"p2":[60,40]},{"op":"circle","id":"hole","center":[30,20],"dia":10}]', items: { type: 'object', properties: { op: { type: 'string' } }, required: ['op'], additionalProperties: true } };
const TOOLS = [
  { name: 'sketch2d_spec', description: 'Sketch2D の操作言語(ops)の仕様書を返します。最初に一度読んでください。', inputSchema: { type: 'object', properties: {} } },
  { name: 'sketch2d_build', description: '新しい .sketch2d スケッチを作ります(既存ファイルは上書きしません)。ops を順に適用し、拘束の状態(自由度 dof)と報告を返します。', inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'ファイル名(拡張子なし)。省略時は「AIスケッチ」' }, ops: OPS_SCHEMA }, required: ['ops'] } },
  { name: 'sketch2d_apply', description: '既存のスケッチに ops を追加します。エラーがあれば、その op で止まり、ファイルは変更されません。', inputSchema: { type: 'object', properties: { file: { type: 'string', description: 'ファイル名または絶対パス' }, ops: OPS_SCHEMA }, required: ['file', 'ops'] } },
  { name: 'sketch2d_report', description: 'スケッチの状態(図形・寸法・拘束・自由度・拘束されていない図形)と、名前つきの確認用 SVG を返します。', inputSchema: { type: 'object', properties: { file: { type: 'string' }, svg: { type: 'boolean', description: 'SVG も返す(既定 true)' } }, required: ['file'] } },
  { name: 'sketch2d_set_dimension', description: '寸法の値(数値または式)を変えます。形全体が拘束に従って更新されます。矛盾する場合は変更されません。', inputSchema: { type: 'object', properties: { file: { type: 'string' }, name: { type: 'string', description: '寸法の名前 (例: W)' }, value: { type: ['number', 'string'] } }, required: ['file', 'name', 'value'] } },
  { name: 'sketch2d_export', description: 'DXF または SVG ファイルに書き出します。', inputSchema: { type: 'object', properties: { file: { type: 'string' }, format: { type: 'string', enum: ['dxf', 'svg'] }, out: { type: 'string', description: '出力先パス(省略時は元のファイルの隣)' } }, required: ['file', 'format'] } },
  { name: 'sketch2d_list', description: '保存場所にあるスケッチの一覧を返します。', inputSchema: { type: 'object', properties: {} } },
];
const text = t => ({ content: [{ type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t, null, 2) }] });
const err = m => ({ isError: true, content: [{ type: 'text', text: String(m) }] });
const summary = (s, res, file) => { const r = s.report(); return { ok: !res || res.errors.length === 0, file, applied: res && res.applied, errors: res && res.errors, warnings: res && res.warnings, status: r.status, dof: r.dof, unconstrained_entities: r.unconstrained_entities, bbox: r.bbox, dimensions: r.dimensions }; };

function call(name, a) {
  a = a || {};
  switch (name) {
    case 'sketch2d_spec': return text(fs.readFileSync(path.join(ROOT, 'docs', 'AI.md'), 'utf8'));
    case 'sketch2d_build': {
      const s = new Sketch(), res = s.apply(a.ops);
      if (res.errors.length) return Object.assign(text({ ...summary(s, res, null), note: 'エラーがあるため保存していません。errors を直して、もう一度 build してください' }), { isError: true });
      const f = uniquePath(resolveFile(a.name || 'AIスケッチ')); s.save(f);
      return text({ ...summary(s, res, f), svg_hint: 'sketch2d_report で確認用 SVG を取得できます' });
    }
    case 'sketch2d_apply': {
      const f = resolveFile(a.file, { mustExist: true }), s = Sketch.fromFile(f), res = s.apply(a.ops);
      if (res.errors.length) return Object.assign(text({ ...summary(s, res, f), note: 'エラーがあるためファイルは変更していません' }), { isError: true });
      s.save(f); return text(summary(s, res, f));
    }
    case 'sketch2d_report': {
      const f = resolveFile(a.file, { mustExist: true }), s = Sketch.fromFile(f), rep = s.report();
      const c = [{ type: 'text', text: JSON.stringify(rep, null, 2) }];
      if (a.svg !== false) c.push({ type: 'text', text: s.svg({ labels: true }) });
      return { content: c };
    }
    case 'sketch2d_set_dimension': {
      const f = resolveFile(a.file, { mustExist: true }), s = Sketch.fromFile(f), r = s.setDim(a.name, a.value);
      if (!r.ok) return err(r.message);
      s.save(f); return text(summary(s, null, f));
    }
    case 'sketch2d_export': {
      const f = resolveFile(a.file, { mustExist: true }), s = Sketch.fromFile(f);
      const o = a.out ? path.resolve(a.out) : f.replace(/\.sketch2d$/, '.' + a.format);
      fs.writeFileSync(o, a.format === 'dxf' ? s.dxf() : s.svg({ labels: false })); return text({ ok: true, out: o });
    }
    case 'sketch2d_list': {
      const root = libRoot(), list = [];
      const walk = (d, rel) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.')) continue; if (e.isDirectory()) walk(path.join(d, e.name), rel + e.name + '/'); else if (e.name.endsWith('.sketch2d')) list.push(rel + e.name); } };
      walk(root, ''); return text({ library: root, files: list });
    }
  }
  return err('不明なツール: ' + name);
}

let buf = '';
const send = o => process.stdout.write(JSON.stringify(o) + '\n');
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buf += chunk; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let m; try { m = JSON.parse(line); } catch (e) { continue; }
    if (m.id === undefined) continue;   // 通知には返答しない
    try {
      if (m.method === 'initialize') send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: (m.params && m.params.protocolVersion) || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'sketch2d', version: '1.0.0' } } });
      else if (m.method === 'tools/list') send({ jsonrpc: '2.0', id: m.id, result: { tools: TOOLS } });
      else if (m.method === 'tools/call') { let r; try { r = call(m.params.name, m.params.arguments); } catch (e) { r = err(e.message || e); } send({ jsonrpc: '2.0', id: m.id, result: r }); }
      else if (m.method === 'ping') send({ jsonrpc: '2.0', id: m.id, result: {} });
      else send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found: ' + m.method } });
    } catch (e) { send({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: String(e.message || e) } }); }
  }
});
