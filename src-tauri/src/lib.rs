use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::UNIX_EPOCH,
};
use tauri::menu::{MenuBuilder, MenuItem, PredefinedMenuItem, SubmenuBuilder};
use tauri::{Emitter, Manager};
use tauri_plugin_dialog::DialogExt;

/// Finder から開かれたファイル (起動直後にまだ画面が準備できていない場合のため保持)
struct Pending(Mutex<Option<String>>);

fn safe_join(root: &str, rel: &str) -> Result<PathBuf, String> {
    let mut p = PathBuf::from(root);
    if rel.is_empty() {
        return Ok(p);
    }
    for c in rel.split('/') {
        if c.is_empty() || c == "." || c == ".." || c.contains('\\') || c.contains('\0') {
            return Err(format!("不正なパスです: {rel}"));
        }
        p.push(c);
    }
    Ok(p)
}

fn ms(t: std::io::Result<std::time::SystemTime>) -> u64 {
    t.ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Serialize)]
struct FileInfo {
    path: String,
    modified: u64,
    created: u64,
    text: String,
}
#[derive(Serialize)]
struct Scan {
    folders: Vec<String>,
    files: Vec<FileInfo>,
}

fn walk(dir: &Path, rel: &str, out: &mut Scan) {
    let Ok(rd) = fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let r = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
        let Ok(md) = e.metadata() else { continue };
        if md.is_dir() {
            out.folders.push(r.clone());
            walk(&e.path(), &r, out);
        } else if md.is_file() && name.ends_with(".sketch2d") && md.len() < 20_000_000 {
            if let Ok(text) = fs::read_to_string(e.path()) {
                out.files.push(FileInfo { path: r, modified: ms(md.modified()), created: ms(md.created()), text });
            }
        }
    }
}

#[tauri::command]
async fn lib_default_root(app: tauri::AppHandle) -> Result<String, String> {
    let d = app.path().document_dir().map_err(|e| e.to_string())?.join("Sketch2D");
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d.to_string_lossy().to_string())
}

#[tauri::command]
async fn lib_scan(root: String) -> Result<Scan, String> {
    let base = PathBuf::from(&root);
    if !base.is_dir() {
        fs::create_dir_all(&base).map_err(|_| "保存場所が見つかりません".to_string())?;
    }
    let mut s = Scan { folders: vec![], files: vec![] };
    walk(&base, "", &mut s);
    Ok(s)
}

#[tauri::command]
async fn lib_read(root: String, rel: String) -> Result<String, String> {
    fs::read_to_string(safe_join(&root, &rel)?).map_err(|e| e.to_string())
}

#[tauri::command]
async fn lib_write(root: String, rel: String, content: String) -> Result<(), String> {
    let p = safe_join(&root, &rel)?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    // 書き込み途中で壊れないよう、一時ファイル経由で置き換える
    let tmp = p.with_extension("sketch2d.tmp");
    fs::write(&tmp, content).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

#[tauri::command]
async fn lib_mkdir(root: String, rel: String) -> Result<(), String> {
    fs::create_dir_all(safe_join(&root, &rel)?).map_err(|e| e.to_string())
}

#[tauri::command]
async fn lib_rename(root: String, from: String, to: String) -> Result<(), String> {
    let (a, b) = (safe_join(&root, &from)?, safe_join(&root, &to)?);
    if b.exists() {
        return Err("同じ名前のものが既にあります".into());
    }
    if let Some(parent) = b.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::rename(a, b).map_err(|e| e.to_string())
}

#[tauri::command]
async fn lib_copy(root: String, from: String, to: String) -> Result<(), String> {
    let (a, b) = (safe_join(&root, &from)?, safe_join(&root, &to)?);
    if b.exists() {
        return Err("同じ名前のものが既にあります".into());
    }
    fs::copy(a, b).map(|_| ()).map_err(|e| e.to_string())
}

/// 完全削除ではなくゴミ箱へ移動する (Finder から元に戻せる)
#[tauri::command]
async fn lib_trash(root: String, rel: String) -> Result<(), String> {
    if rel.is_empty() {
        return Err("保存場所そのものは削除できません".into());
    }
    trash::delete(safe_join(&root, &rel)?).map_err(|e| e.to_string())
}

#[tauri::command]
async fn lib_reveal(root: String, rel: String) -> Result<(), String> {
    let p = safe_join(&root, &rel)?;
    let mut cmd = std::process::Command::new("open");
    if p.is_file() {
        cmd.arg("-R");
    }
    cmd.arg(p).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
async fn pick_folder(app: tauri::AppHandle) -> Result<Option<String>, String> {
    app.dialog()
        .file()
        .blocking_pick_folder()
        .map(|p| p.into_path().map(|x| x.to_string_lossy().to_string()).map_err(|e| e.to_string()))
        .transpose()
}

/// 保存ダイアログを開いてテキストを書き込む (DXF / SVG の書き出し用)。キャンセルなら false。
#[tauri::command]
async fn save_text(app: tauri::AppHandle, name: String, content: String) -> Result<bool, String> {
    let ext = Path::new(&name).extension().and_then(|e| e.to_str()).unwrap_or("txt").to_string();
    let picked = app
        .dialog()
        .file()
        .set_file_name(&name)
        .add_filter(ext.clone(), &[ext.as_str()])
        .blocking_save_file();
    match picked {
        Some(p) => {
            let path = p.into_path().map_err(|e| e.to_string())?;
            fs::write(path, content).map_err(|e| e.to_string())?;
            Ok(true)
        }
        None => Ok(false),
    }
}

/// 開くダイアログでファイルを選び、(ファイル名, 中身) を返す。
#[tauri::command]
async fn open_text(app: tauri::AppHandle) -> Result<Option<(String, String)>, String> {
    let picked = app
        .dialog()
        .file()
        .add_filter("Sketch2D", &["sketch2d", "json"])
        .blocking_pick_file();
    match picked {
        Some(p) => {
            let path = p.into_path().map_err(|e| e.to_string())?;
            let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
            let text = fs::read_to_string(&path).map_err(|e| e.to_string())?;
            Ok(Some((name, text)))
        }
        None => Ok(None),
    }
}

/// 絶対パスのファイルを読む (Finder からのダブルクリックで開かれたとき用)
#[tauri::command]
async fn read_abs(path: String) -> Result<(String, String), String> {
    let p = PathBuf::from(&path);
    let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
    let text = fs::read_to_string(&p).map_err(|e| e.to_string())?;
    Ok((name, text))
}

#[tauri::command]
async fn take_pending_open(state: tauri::State<'_, Pending>) -> Result<Option<String>, String> {
    Ok(state.0.lock().map_err(|e| e.to_string())?.take())
}

const CREATE_ITEMS: &[(&str, &str)] = &[
    ("tool:line", "線分    L"), ("tool:rect:2pt", "長方形 (2点指定)    R"), ("tool:rect:3pt", "長方形 (3点指定)"), ("tool:rect:center", "長方形 (中心指定)"),
    ("tool:circle:center", "円 (中心と直径)    C"), ("tool:circle:2pt", "円 (2点指定)"), ("tool:circle:3pt", "円 (3点指定)"), ("tool:circle:2tan", "円 (2接線)"), ("tool:circle:3tan", "円 (3接線)"),
    ("tool:arc:3pt", "円弧 (3点)    A"), ("tool:arc:center", "円弧 (中心点)"), ("tool:arc:tan", "円弧 (接線)"),
    ("tool:polygon:circ", "ポリゴン (外接)    G"), ("tool:polygon:insc", "ポリゴン (内接)"), ("tool:polygon:edge", "ポリゴン (辺)"),
    ("tool:ellipse", "楕円    E"), ("tool:slot:c2c", "長穴 (中心間)"), ("tool:slot:overall", "長穴 (全長)"), ("tool:slot:cp", "長穴 (中心点)"),
    ("tool:spline:spline", "スプライン (通過点)"), ("tool:spline:cspline", "スプライン (制御点)"), ("tool:point", "点    P"),
];
const MODIFY_ITEMS: &[(&str, &str)] = &[
    ("tool:fillet", "フィレット    F"), ("tool:chamfer", "面取り"), ("tool:trim", "トリム    T"), ("tool:extend", "延長"), ("tool:breakc", "分割"),
    ("tool:offset", "オフセット    O"), ("tool:movecopy:move", "移動"), ("tool:movecopy:copy", "コピー"), ("tool:scale", "尺度"), ("tool:mirror", "ミラー    M"),
    ("tool:pattern:rect", "矩形状パターン"), ("tool:pattern:circ", "円形状パターン"),
];
const CONS_ITEMS: &[(&str, &str)] = &[
    ("cons:coincident", "一致"), ("cons:collinear", "同一線上"), ("cons:concentric", "同心円"), ("cons:midpoint", "中点"), ("cons:fix", "固定 / 固定解除"),
    ("cons:parallel", "平行"), ("cons:perpendicular", "垂直"), ("cons:hv", "水平 / 垂直    H"), ("cons:tangent", "正接"), ("cons:equal", "等しい"), ("cons:symmetric", "対称"),
];
const INSPECT_ITEMS: &[(&str, &str)] = &[
    ("tool:dim", "スケッチ寸法    D"), ("tool:measure", "計測"), ("act:dxf", "DXF を挿入…"), ("toggle:construction", "構築線の切り替え    X"),
];
const VIEW_ITEMS: &[(&str, &str)] = &[
    ("view:fit", "全体表示    Home"), ("view:zoomin", "拡大    +"), ("view:zoomout", "縮小    -"), ("view:ribbon", "ツールバーの表示 (アイコンのみ / ラベル付き)"),
    ("tab:sketch", "スケッチタブ"), ("tab:memo", "メモタブ"),
];

fn list_menu<R: tauri::Runtime>(h: &tauri::AppHandle<R>, title: &str, items: &[(&str, &str)], extra: Option<&PredefinedMenuItem<R>>) -> tauri::Result<tauri::menu::Submenu<R>> {
    let built: Vec<MenuItem<R>> = items
        .iter()
        .map(|(id, label)| MenuItem::with_id(h, *id, *label, true, None::<&str>))
        .collect::<Result<_, _>>()?;
    let mut b = SubmenuBuilder::new(h, title);
    for it in &built {
        b = b.item(it);
    }
    if let Some(e) = extra {
        b = b.separator().item(e);
    }
    b.build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Pending(Mutex::new(None)))
        .setup(|app| {
            // macOS 標準の「編集」メニューは Cmd+Z / Cmd+A などをアプリが受け取れなくするため、
            // 自前のメニューに置き換え、選ばれた項目をフロントエンドへ通知する。
            let h = app.handle();
            let app_menu = SubmenuBuilder::new(h, "Sketch2D")
                .item(&PredefinedMenuItem::about(h, Some("Sketch2D について"), None)?)
                .separator()
                .item(&PredefinedMenuItem::hide(h, Some("Sketch2D を隠す"))?)
                .item(&PredefinedMenuItem::hide_others(h, Some("ほかを隠す"))?)
                .item(&PredefinedMenuItem::show_all(h, Some("すべてを表示"))?)
                .separator()
                .item(&PredefinedMenuItem::quit(h, Some("Sketch2D を終了"))?)
                .build()?;
            let file_menu = SubmenuBuilder::new(h, "ファイル")
                .item(&MenuItem::with_id(h, "new", "新規スケッチ", true, Some("CmdOrCtrl+N"))?)
                .item(&MenuItem::with_id(h, "save", "保存", true, Some("CmdOrCtrl+S"))?)
                .item(&MenuItem::with_id(h, "home", "ホームに戻る", true, Some("CmdOrCtrl+Shift+H"))?)
                .separator()
                .item(&PredefinedMenuItem::close_window(h, Some("ウインドウを閉じる"))?)
                .build()?;
            let edit_menu = SubmenuBuilder::new(h, "編集")
                .item(&MenuItem::with_id(h, "undo", "元に戻す", true, Some("CmdOrCtrl+Z"))?)
                .item(&MenuItem::with_id(h, "redo", "やり直し", true, Some("CmdOrCtrl+Shift+Z"))?)
                .separator()
                .item(&PredefinedMenuItem::cut(h, Some("切り取り"))?)
                .item(&PredefinedMenuItem::copy(h, Some("コピー"))?)
                .item(&PredefinedMenuItem::paste(h, Some("ペースト"))?)
                .item(&MenuItem::with_id(h, "selectall", "すべてを選択", true, Some("CmdOrCtrl+A"))?)
                .build()?;
            let fs = PredefinedMenuItem::fullscreen(h, Some("フルスクリーン"))?;
            let view_menu = list_menu(h, "表示", VIEW_ITEMS, Some(&fs))?;
            let create_menu = list_menu(h, "作成", CREATE_ITEMS, None)?;
            let modify_menu = list_menu(h, "修正", MODIFY_ITEMS, None)?;
            let cons_menu = list_menu(h, "拘束", CONS_ITEMS, None)?;
            let inspect_menu = list_menu(h, "寸法・検査", INSPECT_ITEMS, None)?;
            let window_menu = SubmenuBuilder::new(h, "ウインドウ")
                .item(&PredefinedMenuItem::minimize(h, Some("しまう"))?)
                .item(&PredefinedMenuItem::maximize(h, Some("拡大/縮小"))?)
                .build()?;
            let menu = MenuBuilder::new(h)
                .items(&[&app_menu, &file_menu, &edit_menu, &view_menu, &create_menu, &modify_menu, &cons_menu, &inspect_menu, &window_menu])
                .build()?;
            app.set_menu(menu)?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            let _ = app.emit("menu-action", event.id().as_ref());
        })
        .invoke_handler(tauri::generate_handler![
            lib_default_root, lib_scan, lib_read, lib_write, lib_mkdir, lib_rename, lib_copy, lib_trash, lib_reveal,
            pick_folder, save_text, open_text, read_abs, take_pending_open
        ])
        .build(tauri::generate_context!())
        .expect("error while building Sketch2D")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                for u in urls {
                    if let Ok(p) = u.to_file_path() {
                        let s = p.to_string_lossy().to_string();
                        if let Ok(mut g) = _app.state::<Pending>().0.lock() {
                            *g = Some(s.clone());
                        }
                        let _ = _app.emit("open-file", s);
                    }
                }
            }
        });
}
