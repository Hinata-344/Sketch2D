'use strict';
/* Node 側のエンジン: 本体と同じ solver.js / core.js を vm の中で動かし、
 * ai/dsl.js の操作言語を載せる。ブラウザや macOS アプリは不要。 */
const vm = require('vm'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');

function createWorld() {
  const logs = [];
  const el = () => new Proxy(function () {}, { get: (t, k) => (k === 'style' || k === 'classList' ? new Proxy({}, { get: () => () => {} }) : () => el()), apply: () => el() });
  const ctx = {
    console, Math, JSON, Date, Map, Set, Float64Array, Uint8Array, Int32Array, Object, Array, String, Number, Error, RegExp, Function, Promise, isFinite, parseInt, parseFloat,
    setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: { getElementById: () => el(), createElement: () => el(), body: el() },
    requestAnimationFrame: () => 0, URL: {}, Blob: function () {},
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.toast = m => logs.push(String(m)); ctx.updateAll = () => {}; ctx.autosave = () => {};
  vm.createContext(ctx);
  for (const f of ['solver.js', 'core.js', 'ai/dsl.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return { ctx, logs };
}

class Sketch {
  constructor(text) {
    this.w = createWorld(); this.AI = this.w.ctx.SketchAI;
    this.AI.load(text || '');
  }
  apply(ops, opt) { return this.AI.applyOps(ops, opt); }
  setDim(name, value) { return this.AI.setDim(name, value); }
  report() { return this.AI.report(); }
  svg(opt) { return this.AI.svg(opt); }
  dxf() { return this.AI.dxf(); }
  serialize() { return this.AI.serialize(); }
  static fromFile(file) { return new Sketch(fs.readFileSync(file, 'utf8')); }
  save(file) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, this.serialize()); return file; }
}

const libRoot = () => process.env.SKETCH2D_LIB || path.join(os.homedir(), 'Documents', 'Sketch2D');
function resolveFile(p, { mustExist } = {}) {
  let f = p;
  if (!path.isAbsolute(f)) f = path.join(libRoot(), f);
  if (!f.endsWith('.sketch2d')) f += '.sketch2d';
  if (mustExist && !fs.existsSync(f)) throw new Error(`ファイルが見つかりません: ${f}`);
  return f;
}
function uniquePath(f) {
  if (!fs.existsSync(f)) return f;
  const base = f.replace(/\.sketch2d$/, '');
  for (let i = 2; ; i++) if (!fs.existsSync(`${base} ${i}.sketch2d`)) return `${base} ${i}.sketch2d`;
}
module.exports = { Sketch, libRoot, resolveFile, uniquePath, ROOT };
