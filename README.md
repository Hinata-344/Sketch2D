# Sketch2D

スケッチ・拘束・寸法に特化した、2D 専用のパラメトリック作図アプリです。Fusion 360 のスケッチ操作を参考にしています。
手描きメモ・付箋・画像も同じファイルに書けます。macOS アプリ(Tauri)として動くほか、ブラウザや Obsidian でも使えます。

> **注意**: Autodesk および Fusion 360 とは無関係の個人プロジェクトです。名称やロゴを借りたものではありません。

## 特徴

- **スケッチ**: 線分 / 長方形(2点・3点・中心) / 円(中心・2点・3点・2接線・3接線) / 円弧(3点・中心点・接線) / ポリゴン / 楕円 / 長穴 / スプライン(通過点・制御点) / 点
- **修正**: フィレット / 面取り / トリム / 延長 / 分割 / オフセット / 移動・コピー / 尺度 / ミラー / 矩形・円形パターン
- **拘束・寸法**: 一致 / 同一線上 / 同心 / 中点 / 固定 / 平行 / 垂直 / 水平・垂直 / 正接 / 等しい / 対称。距離・角度・半径・直径の寸法は式(`d1*2` など)で連動
- **スナップ**: 端点・中心・交点・中点・四半円点・垂線・曲線上・整列ガイド・角度、グリッド(オブジェクトのみ、グリッドのみの切り替えも可)
- **Tab 入力**: 描画中に Tab で長さ・角度・幅・高さ・直径などを数値入力
- **塗りつぶし**: 交点で分割して、囲まれた領域をすべて塗ります(Fusion と同様の考え方)
- **メモ**: 手描き(ペン・マーカー)、付箋(Tab で子の付箋を作ってつなぐマインドマップ風)、文字、画像
- **ファイル**: Finder で見える実ファイル(`.sketch2d`)で保存。フォルダ管理つきのホーム画面。DXF / SVG の書き出し、DXF の取り込み
- **外観**: ライト / ダーク、PC / タッチ(ピンチ、ダブルタップ)に対応

## 使い方

ホーム画面で「新規スケッチ」を作り、`L` 線分 / `R` 長方形 / `C` 円 / `A` 円弧 / `D` 寸法 / `T` トリム / `F` フィレット / `O` オフセット / `M` ミラー など。
`?` キー、またはツールバーの「使い方」に一覧があります。

## AI から設計する (Claude などのエージェント向け)

JSON の操作リスト(ops)を書くだけで、拘束・寸法つきのスケッチを作れます。GUI は不要です。結果は完全拘束かどうか(自由度)や、拘束が足りない図形の名前などの構造化データで返るので、AI が確認しながら直せます。作ったファイルは、アプリや Obsidian でそのまま開けます。

```sh
node ai/cli.js build ai/examples/bracket.json -o bracket.sketch2d --svg bracket.svg --labels
node ai/cli.js set bracket.sketch2d W=100 T=25     # 寸法を変えると形が連動
claude mcp add sketch2d -- node ai/mcp.js          # MCP サーバーとして登録 (Claude Code の例)
```

仕様は [docs/AI.md](docs/AI.md)、エージェント向けの案内は [AGENTS.md](AGENTS.md) にあります。テストは `npm run ai:test`。

## ビルド(macOS)

必要なもの: Node.js、Rust(1.92 以上)、Xcode Command Line Tools

```sh
npm install
npm run build          # src-tauri/target/release/bundle/macos/Sketch2D.app ができます
```

ブラウザだけで試す場合は、このフォルダで `python3 -m http.server` を実行し、`index.html` を開きます(この場合の保存先はブラウザ内の仮想領域です)。

## Obsidian プラグイン

`.sketch2d` ファイルを Obsidian で開き、閲覧 / 編集を切り替えられます(PC・スマホ)。

```sh
node scripts/build-obsidian.cjs     # obsidian-plugin/sketch2d-viewer/ を生成
```

生成された `sketch2d-viewer` フォルダ(`main.js` `manifest.json` `styles.css`)を、Vault の `.obsidian/plugins/` にコピーして、コミュニティプラグインで有効にします。詳細は [obsidian-plugin/README.md](obsidian-plugin/README.md)。

## 構成

| ファイル | 内容 |
|---|---|
| `solver.js` | 拘束ソルバー(Levenberg–Marquardt) |
| `core.js` | データ・幾何・Undo・書き出し・領域(プロファイル)の抽出 |
| `render.js` | 描画 |
| `tools.js` / `create2.js` / `notes.js` | 作図・修正ツール / 追加ツール / メモ機能 |
| `lib.js` / `home.js` | 保存(ファイル / ブラウザ)・ホーム画面 |
| `embed.js` | Obsidian などへの埋め込み表示 |
| `src-tauri/` | macOS アプリ(Tauri v2) |
| `obsidian-plugin/` | Obsidian プラグイン |

## 既知の制限

- 楕円・スプラインは、トリム・フィレット・オフセットの対象外です。
- スケッチ上の文字(輪郭化)、3D との連携はありません。
- メモ(手描き・付箋・画像)は、DXF / SVG の書き出しに含まれません。
- Obsidian 本体・スマホでの実機確認は十分ではありません。

## ライセンス

[MIT](LICENSE)
