#!/usr/bin/env node
'use strict';
/* Sketch2D コマンドライン: AI やスクリプトから、図面を作る・直す・確認する・書き出す。
 *   node ai/cli.js build spec.json -o part.sketch2d [--svg part.svg] [--dxf part.dxf] [--labels]
 *   node ai/cli.js apply part.sketch2d ops.json
 *   node ai/cli.js report part.sketch2d
 *   node ai/cli.js set part.sketch2d W=90 H=50
 *   node ai/cli.js svg part.sketch2d [-o out.svg] [--labels]
 *   node ai/cli.js dxf part.sketch2d [-o out.dxf]
 *   node ai/cli.js ops            # 使える op の一覧
 * 出力はすべて JSON (エラーも JSON)。終了コード 0=成功 / 1=失敗。 */
const fs = require('fs'), path = require('path');
const { Sketch, resolveFile, uniquePath, ROOT } = require('./engine');

const argv = process.argv.slice(2), cmd = argv[0];
const flag = n => argv.includes(n), val = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const positional = argv.slice(1).filter((a, i, arr) => !a.startsWith('-') && !(i > 0 && ['-o', '--svg', '--dxf'].includes(arr[i - 1])));
const out = o => { console.log(JSON.stringify(o, null, 2)); };
const fail = (m, extra) => { out(Object.assign({ ok: false, error: m }, extra)); process.exit(1); };
const readOps = f => { const j = JSON.parse(fs.readFileSync(f, 'utf8')); return Array.isArray(j) ? j : j.ops; };

try {
  if (!cmd || cmd === 'help' || cmd === '-h') {
    console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(2, 12).join('\n').replace(/^ \* ?/gm, '')); process.exit(0);
  }
  if (cmd === 'ops') { out(new Sketch().AI.opNames()); process.exit(0); }
  if (cmd === 'build') {
    const specFile = positional[0]; if (!specFile) fail('spec.json を指定してください');
    const spec = JSON.parse(fs.readFileSync(specFile, 'utf8')), ops = Array.isArray(spec) ? spec : spec.ops;
    const s = new Sketch(), res = s.apply(ops);
    const o = val('-o'); let saved = null;
    if (o) { saved = path.resolve(o.endsWith('.sketch2d') ? o : o + '.sketch2d'); s.save(saved); }
    if (val('--svg')) fs.writeFileSync(val('--svg'), s.svg({ labels: flag('--labels') }));
    if (val('--dxf')) fs.writeFileSync(val('--dxf'), s.dxf());
    const rep = s.report();
    out({ ok: res.errors.length === 0, saved, applied: res.applied, errors: res.errors, warnings: res.warnings, status: rep.status, dof: rep.dof, unconstrained_entities: rep.unconstrained_entities, report: flag('--report') ? rep : undefined });
    process.exit(res.errors.length ? 1 : 0);
  }
  const file = positional[0];
  if (!file) fail('ファイルを指定してください');
  const f = path.isAbsolute(file) || fs.existsSync(file) ? path.resolve(file) : resolveFile(file, { mustExist: true });
  const s = Sketch.fromFile(f);
  if (cmd === 'report') out(s.report());
  else if (cmd === 'apply') {
    const res = s.apply(readOps(positional[1]));
    if (!res.errors.length) s.save(f);
    const rep = s.report();
    out({ ok: !res.errors.length, saved: res.errors.length ? null : f, applied: res.applied, errors: res.errors, warnings: res.warnings, status: rep.status, dof: rep.dof, unconstrained_entities: rep.unconstrained_entities });
    process.exit(res.errors.length ? 1 : 0);
  } else if (cmd === 'set') {
    const pairs = positional.slice(1).map(x => x.split('=')); if (!pairs.length) fail('NAME=VALUE を指定してください');
    for (const [k, v] of pairs) { const r = s.setDim(k, v); if (!r.ok) fail(r.message); }
    s.save(f); const rep = s.report(); out({ ok: true, saved: f, status: rep.status, dof: rep.dof, dimensions: rep.dimensions, bbox: rep.bbox });
  } else if (cmd === 'svg') {
    const t = s.svg({ labels: flag('--labels') }); if (val('-o')) { fs.writeFileSync(val('-o'), t); out({ ok: true, out: val('-o') }); } else console.log(t);
  } else if (cmd === 'dxf') {
    const t = s.dxf(); if (val('-o')) { fs.writeFileSync(val('-o'), t); out({ ok: true, out: val('-o') }); } else console.log(t);
  } else fail('不明なコマンドです: ' + cmd);
} catch (e) { fail(e.message || String(e)); }
