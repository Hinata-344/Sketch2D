/* Sketch2D for Obsidian
 * .sketch2d ファイルを Obsidian 内で開き、閲覧/編集を切り替えられるようにするプラグイン。
 * main.js は scripts/build-obsidian.cjs が生成します (このファイルがテンプレートです)。
 */
'use strict';
const { Plugin, TextFileView, PluginSettingTab, Setting, Notice, TFolder, TFile, setIcon } = require('obsidian');

const VIEW_TYPE = 'sketch2d-view';
const TAU = Math.PI * 2;
const APP_HTML = /*__APP_HTML__*/ '';
/*__THUMB__*/
/*__NEWDOC__*/

function newSketchText() { return JSON.stringify({ app: 'sketch2d', v: 1, doc: newDoc() }); }

class SketchView extends TextFileView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.mode = plugin.settings.mode === 'edit' ? 'edit' : 'view';
    this.ready = false;
    this.loadedOnce = false;
    this.lastFromFrame = null;
    this.data = '';
  }
  getViewType() { return VIEW_TYPE; }
  getDisplayText() { return this.file ? this.file.basename : 'Sketch2D'; }
  getIcon() { return 'pencil-ruler'; }

  async onOpen() {
    this.contentEl.addClass('sketch2d-host');
    this.frame = this.contentEl.createEl('iframe', { cls: 'sketch2d-frame' });
    this.frame.setAttribute('allow', 'clipboard-read; clipboard-write');
    this.frame.srcdoc = APP_HTML;
    this.onMessage = ev => {
      if (!this.frame || ev.source !== this.frame.contentWindow) return;
      const m = ev.data;
      if (!m || m.sketch2d !== true) return;
      if (m.type === 'ready') { this.ready = true; this.sendLoad(false); }
      else if (m.type === 'change') {
        this.lastFromFrame = m.text; this.data = m.text;
        if (this.mode === 'edit') this.requestSave();
      }
    };
    window.addEventListener('message', this.onMessage);
    this.modeAction = this.addAction(this.mode === 'view' ? 'pencil' : 'eye', this.mode === 'view' ? '編集モードにする' : '閲覧モードにする', () => this.toggleMode());
    this.updateModeUi();
  }
  async onClose() {
    window.removeEventListener('message', this.onMessage);
    this.frame = null;
  }
  updateModeUi() {
    if (!this.modeAction) return;
    setIcon(this.modeAction, this.mode === 'view' ? 'pencil' : 'eye');
    this.modeAction.setAttribute('aria-label', this.mode === 'view' ? '編集モードにする' : '閲覧モードにする');
    this.contentEl.toggleClass('sketch2d-editing', this.mode === 'edit');
  }
  toggleMode() { this.setMode(this.mode === 'view' ? 'edit' : 'view'); }
  setMode(m) {
    this.mode = m;
    this.plugin.settings.mode = m; this.plugin.saveSettings();
    this.updateModeUi();
    this.post({ type: 'mode', mode: m });
    new Notice(m === 'edit' ? '編集モード: 変更は自動で保存されます' : '閲覧モード', 1800);
  }
  post(msg) {
    if (this.frame && this.frame.contentWindow) this.frame.contentWindow.postMessage(Object.assign({ sketch2d: true }, msg), '*');
  }
  sendLoad(keep) {
    if (!this.ready) return;
    this.post({ type: 'load', text: this.data || '', mode: this.mode, keep: !!keep });
    this.loadedOnce = true;
  }
  // --- TextFileView ---
  getViewData() { return this.data; }
  setViewData(data, clear) {
    this.data = data;
    if (data === this.lastFromFrame) return;     // 自分が保存した内容の再読込は無視
    this.lastFromFrame = null;
    this.sendLoad(this.loadedOnce);
  }
  clear() { this.data = ''; this.lastFromFrame = null; }
}

class Sketch2DSettingTab extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new Setting(containerEl).setName('開いたときのモード')
      .setDesc('.sketch2d を開いたときの初期モード。表示右上のボタンでいつでも切り替えられます。')
      .addDropdown(d => d.addOption('view', '閲覧').addOption('edit', '編集').setValue(this.plugin.settings.mode)
        .onChange(async v => { this.plugin.settings.mode = v; await this.plugin.saveSettings(); }));
  }
}

module.exports = class Sketch2DPlugin extends Plugin {
  async onload() {
    this.settings = Object.assign({ mode: 'view' }, await this.loadData());
    this.registerView(VIEW_TYPE, leaf => new SketchView(leaf, this));
    this.registerExtensions(['sketch2d'], VIEW_TYPE);
    this.addSettingTab(new Sketch2DSettingTab(this.app, this));

    this.addRibbonIcon('pencil-ruler', '新規 Sketch2D スケッチ', () => this.createSketch());
    this.addCommand({ id: 'new-sketch', name: '新規スケッチを作成', callback: () => this.createSketch() });
    this.addCommand({
      id: 'toggle-mode', name: '閲覧 / 編集モードを切り替え',
      checkCallback: checking => {
        const v = this.app.workspace.getActiveViewOfType(SketchView);
        if (!v) return false;
        if (!checking) v.toggleMode();
        return true;
      },
    });
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
      if (file instanceof TFolder) menu.addItem(i => i.setTitle('新規 Sketch2D スケッチ').setIcon('pencil-ruler').onClick(() => this.createSketch(file)));
    }));
    // ノート内の ![[xxx.sketch2d]] を図として表示 (クリックで開く)
    this.registerMarkdownPostProcessor((el, ctx) => {
      el.querySelectorAll('.internal-embed, .file-embed').forEach(async node => {
        const src = node.getAttribute('src') || '';
        const link = src.split('#')[0];
        if (!link.toLowerCase().endsWith('.sketch2d')) return;
        const file = this.app.metadataCache.getFirstLinkpathDest(link, ctx.sourcePath);
        if (!(file instanceof TFile)) return;
        try {
          const o = JSON.parse(await this.app.vault.cachedRead(file));
          const svg = thumbSVG(o.doc || o);
          node.empty(); node.classList.add('sketch2d-embed');
          node.innerHTML = svg || '<div class="sketch2d-embed-empty">空のスケッチ</div>';
          node.createDiv({ cls: 'sketch2d-embed-title', text: file.basename });
          node.onclick = () => this.app.workspace.getLeaf(false).openFile(file);
        } catch (e) { /* 読めないときは通常表示のまま */ }
      });
    });
  }
  async saveSettings() { await this.saveData(this.settings); }

  async createSketch(folder) {
    const active = this.app.workspace.getActiveFile();
    const parent = folder || this.app.fileManager.getNewFileParent(active ? active.path : '');
    const dir = parent && parent.path && parent.path !== '/' ? parent.path + '/' : '';
    let n = 1, path = `${dir}無題のスケッチ.sketch2d`;
    while (this.app.vault.getAbstractFileByPath(path)) path = `${dir}無題のスケッチ ${++n}.sketch2d`;
    const file = await this.app.vault.create(path, newSketchText());
    await this.app.workspace.getLeaf(true).openFile(file);
    new Notice('スケッチを作成しました: ' + file.name);
  }
};
