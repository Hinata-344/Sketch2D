# AI エージェント向けガイド (Sketch2D)

Sketch2D は、拘束・寸法つきの 2D スケッチを作るアプリです。**AI は JSON の操作リスト(ops)を書いて、図面を設計できます。**
GUI を操作する必要はありません。作ったファイル(`.sketch2d`)は、アプリや Obsidian でそのまま開けます。

## まずやること

1. 仕様を読む: [docs/AI.md](docs/AI.md)(MCP なら `sketch2d_spec` ツール)
2. 例を見る: [ai/examples/bracket.json](ai/examples/bracket.json)
3. 作る → **報告を読む → 直す** を繰り返す(目標は `status: fully_constrained`、`dof: 0`)

## 道具

```sh
node ai/cli.js build spec.json -o part.sketch2d --svg part.svg --labels   # 新規作成 (+確認用の名前つき SVG)
node ai/cli.js apply part.sketch2d more-ops.json                           # 追加
node ai/cli.js report part.sketch2d                                        # 状態 (自由度・未拘束の図形・寸法)
node ai/cli.js set part.sketch2d W=90                                      # 寸法を変える (形が連動)
node ai/cli.js svg part.sketch2d --labels -o part.svg                      # 名前つき SVG
node ai/cli.js dxf part.sketch2d -o part.dxf                               # DXF 書き出し
```

MCP サーバー: `claude mcp add sketch2d -- node /path/to/Sketch2D/ai/mcp.js`
(ツール: `sketch2d_spec` / `sketch2d_build` / `sketch2d_apply` / `sketch2d_report` / `sketch2d_set_dimension` / `sketch2d_export` / `sketch2d_list`)

保存先の既定は `~/Documents/Sketch2D`(アプリの保存場所と同じ)。環境変数 `SKETCH2D_LIB` で変えられます。

## 設計のコツ

- 先に図形(`rect` `circle` `polyline` …)、あとから寸法・拘束。図形には必ず `id` を付ける。
- 寸法に名前を付け(`"name": "W"`)、式で連動させる(`"value": "W/2"`)と、あとから `set` だけで形を変えられる。
- 位置は `origin` からの `horizontal` / `vertical` の寸法で決める。
- 報告の `unconstrained_entities` が空になるまで、寸法・拘束を足す。`warnings`(参照寸法になった)も確認する。

## コードの構成(開発者向け)

| 場所 | 内容 |
|---|---|
| `solver.js` | 拘束ソルバー (Levenberg–Marquardt、数値ヤコビアン) |
| `core.js` | データ・幾何・書き出し・領域の抽出 (ブラウザなしでも動く) |
| `ai/dsl.js` | AI 向けの操作言語 |
| `ai/engine.js` | `solver.js` `core.js` `ai/dsl.js` を Node の `vm` で動かす |
| `ai/cli.js` / `ai/mcp.js` | コマンドライン / MCP サーバー |
| `render.js` `tools.js` `create2.js` `notes.js` `ui.js` `home.js` | GUI (ブラウザ / Tauri / Obsidian) |
| `src-tauri/` / `obsidian-plugin/` | macOS アプリ / Obsidian プラグイン |

テスト: `npm run ai:test`
