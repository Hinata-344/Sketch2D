// Obsidian プラグインを生成する: 本体アプリ(HTML/JS/CSS)を 1 つの文字列に埋め込む
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const rd = f => fs.readFileSync(path.join(root, f), 'utf8');
let html = rd('index.html');
html = html.replace(/<link rel="stylesheet" href="style.css">/, () => '<style>' + rd('style.css') + '</style>');
html = html.replace('<head>', '<head>\n<script>window.SKETCH_EMBED = true;</script>');
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => '<script>\n' + rd(src).replace(/<\/script/gi, '<\\/script') + '\n</script>');
// Content-Security などに影響しないよう、外部参照が残っていないか確認
if (/<script src=|<link /.test(html)) throw new Error('外部参照が残っています');
const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029);
const lit = JSON.stringify(html).split(LS).join('\\u2028').split(PS).join('\\u2029');

const home = rd('home.js'), core = rd('core.js');
const pick = (src, name) => { const m = src.match(new RegExp('function ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}\\n')); if (!m) throw new Error(name + ' が見つかりません'); return m[0]; };
let tpl = rd('obsidian-plugin/src/main.template.js');
tpl = tpl.replace("/*__APP_HTML__*/ ''", () => lit).replace('/*__THUMB__*/', () => pick(home, 'thumbSVG')).replace('/*__NEWDOC__*/', () => pick(core, 'newDoc'));

const out = path.join(root, 'obsidian-plugin', 'sketch2d-viewer');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'main.js'), tpl);
fs.copyFileSync(path.join(root, 'obsidian-plugin/src/manifest.json'), path.join(out, 'manifest.json'));
fs.copyFileSync(path.join(root, 'obsidian-plugin/src/styles.css'), path.join(out, 'styles.css'));
// 動作確認用 (ブラウザで開いて親ウィンドウ役のテストに使う)
fs.mkdirSync(path.join(root, 'obsidian-plugin', 'test'), { recursive: true });
fs.writeFileSync(path.join(root, 'obsidian-plugin', 'test', 'embed.html'), html);
console.log('built', out, (tpl.length / 1024).toFixed(0) + 'KB');
