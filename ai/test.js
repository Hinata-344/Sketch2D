'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const { Sketch } = require('./engine');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

for (const f of fs.readdirSync(path.join(__dirname, 'examples')).filter(x => x.endsWith('.json'))) {
  ok(`example ${f} は完全拘束になる`, () => {
    const s = new Sketch(), spec = JSON.parse(fs.readFileSync(path.join(__dirname, 'examples', f), 'utf8')), r = s.apply(spec.ops);
    assert.strictEqual(r.errors.length, 0, JSON.stringify(r.errors));
    const rep = s.report(); assert.strictEqual(rep.status, 'fully_constrained', `${f}: dof=${rep.dof} free=${rep.unconstrained_entities}`);
  });
}
ok('寸法を変えると形が連動する (パラメトリック)', () => {
  const s = new Sketch(); s.apply(JSON.parse(fs.readFileSync(path.join(__dirname, 'examples', 'bracket.json'), 'utf8')).ops);
  assert.ok(s.setDim('W', 120).ok); assert.strictEqual(s.report().bbox.size[0], 120);
  assert.ok(s.setDim('T', 30).ok); const d = Object.fromEntries(s.report().dimensions.map(x => [x.name, x.value])); assert.strictEqual(d.T2, 30);
});
ok('矛盾する寸法は取り消される', () => {
  const s = new Sketch(); s.apply([{ op: 'rect', id: 'r', p1: [0, 0], p2: [10, 10] }]);
  const before = s.serialize(); const r = s.apply([{ op: 'dim', type: 'length', ref: 'r.bottom', value: 99, name: 'X' }]);
  assert.strictEqual(r.errors.length, 0); assert.ok(s.report().warnings === undefined);
  assert.ok(r.warnings.length > 0, '参照寸法の警告が出る'); assert.strictEqual(s.serialize() !== before, true);
});
ok('存在しない名前は分かりやすいエラーになる', () => {
  const s = new Sketch(); const r = s.apply([{ op: 'dim', type: 'length', ref: 'nope', value: 5 }]);
  assert.strictEqual(r.errors.length, 1); assert.ok(/見つかりません/.test(r.errors[0].message));
});
ok('保存したファイルを読み直せる', () => {
  const s = new Sketch(); s.apply([{ op: 'circle', id: 'c', center: [5, 5], r: 3 }]);
  const s2 = new Sketch(s.serialize()); assert.strictEqual(s2.report().entities[0].name, 'c');
});
ok('DXF / SVG を書き出せる', () => {
  const s = new Sketch(); s.apply([{ op: 'circle', id: 'c', center: [0, 0], r: 3 }]);
  assert.ok(s.dxf().includes('CIRCLE')); assert.ok(s.svg({ labels: true }).includes('<circle'));
});
ok('全 op が最低限動く', () => {
  const s = new Sketch();
  const r = s.apply([
    { op: 'line', id: 'l', from: [0, 0], to: [20, 0] }, { op: 'point', id: 'pt', at: [5, 5] },
    { op: 'polygon', id: 'hex', n: 6, center: [40, 10], radius: 8 }, { op: 'polygon', id: 'pg', n: 5, center: [70, 10], radius: 8, mode: 'circumscribed' },
    { op: 'ellipse', id: 'e', center: [100, 10], major_end: [112, 10], minor: 5 }, { op: 'spline', id: 'sp', points: [[0, 30], [10, 38], [20, 30]] },
    { op: 'arc', id: 'a', mode: '3pt', start: [0, 50], end: [20, 50], through: [10, 58] }, { op: 'arc', id: 'a2', mode: 'center', center: [40, 50], start: [50, 50], sweep: 90 },
    { op: 'slot', id: 's', c1: [0, 70], c2: [30, 70], width: 8, mode: 'center_to_center' }, { op: 'note', text: 'x', at: [0, 90] },
  ]);
  assert.strictEqual(r.errors.length, 0, JSON.stringify(r.errors));
});
console.log(`\n${n} tests passed`);
