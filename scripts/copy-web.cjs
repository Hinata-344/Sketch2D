// Web 資産だけを www/ にコピーする (Tauri が同梱するフォルダ)
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'www');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'style.css', 'solver.js', 'core.js', 'render.js', 'tools.js', 'notes.js', 'create2.js', 'embed.js', 'lib.js', 'home.js', 'ui.js']) {
  fs.copyFileSync(path.join(root, f), path.join(out, f));
}
console.log('copied web assets ->', out);
