# Sketch2D 操作言語 (AI 向け仕様)

AI やスクリプトが、**JSON を書くだけで** 拘束・寸法つきの 2D スケッチ(`.sketch2d`)を設計するための仕様です。
GUI と同じソルバーが動くので、作った図面はそのまま Sketch2D アプリ / Obsidian で開いて編集できます。

## 基本の流れ

1. `ops`(操作のリスト)を書く
2. `build`(新規)または `apply`(追加)で適用する
3. **返ってきた報告を読んで直す**: `status`(`fully_constrained` が目標)、`dof`(残りの自由度)、`unconstrained_entities`(拘束が足りない図形)、`errors`
4. 寸法だけ変えたいときは `set`(`sketch2d_set_dimension`)。形が拘束に従って更新される

道具は3つ(中身は同じ):

| 方法 | 使い方 |
|---|---|
| CLI | `node ai/cli.js build spec.json -o part.sketch2d --svg part.svg --labels` |
| MCP | `claude mcp add sketch2d -- node /path/to/Sketch2D/ai/mcp.js` (ツール: `sketch2d_spec` `build` `apply` `report` `set_dimension` `export` `list`) |
| Node | `const {Sketch}=require('./ai/engine'); const s=new Sketch(); s.apply(ops); s.report()` |

## 座標・単位・名前

- 単位は mm、角度は度(°)。**Y は上向き**。原点 `[0,0]` は固定されています。
- **点の指定**: `[x, y]`(同じ座標に既存の点があれば共有されて、つながります) / 点の名前 / `"origin"`
- **図形の名前**: op に `id` を付けると、図形と部品に名前が付きます。

| op | 付く名前 |
|---|---|
| `line` | `id`(線)、`id.start` `id.end`(点) |
| `polyline` | `id.0` `id.1` …(線)、`id.start0` …(点) |
| `rect` | `id.l0`〜`id.l3`、`id.bottom` `id.top` `id.left` `id.right`(線)、`id.p0`〜`id.p3`(角の点。`p0`=p1 の角、`p2`=p2 の角)、中心指定なら `id.center` |
| `circle` | `id`、`id.center` |
| `arc` | `id`、`id.center` `id.start` `id.end` |
| `polygon` | `id`(1辺目)、`id.circle`、`id.e0`… `id.v0`…、`id.center` |
| `slot` | `id.top` `id.bottom` `id.arc1` `id.arc2` `id.axis`、`id.c1` `id.c2` |
| `ellipse` | `id`、`id.center` `id.major` |
| `spline` | `id`、`id.p0`… |

特別な名前: `origin`(原点)、`x_axis`、`y_axis`。

- **寸法の名前**: `dim` の `name`、または各 op の `*_name`。式の中で使えます(例: `"value": "W/2"`)。名前は英数字と `_` のみ。

## 寸法と式

`value` は **数値、または寸法名を使った式**(`"W/2"`, `"D1+2"`, `"2*T"`, `sin` `sqrt` `pi` も可)。
式を使うと、元の寸法を変えたとき(`set`)に連動して更新されます(パラメトリック)。

## op 一覧

### 作図

```json
{ "op": "point",    "id": "p", "at": [10, 10] }
{ "op": "line",     "id": "l1", "from": [0,0], "to": [50,0], "length": 50, "auto": true }
{ "op": "polyline", "id": "pl", "points": [[0,0],[50,0],[50,30]], "closed": true }
{ "op": "rect",     "id": "base", "p1": [0,0], "p2": [60,40] }
{ "op": "rect",     "id": "plate", "center": [30,20], "size": [60,40] }
{ "op": "circle",   "id": "hole", "center": [30,20], "dia": 10 }
{ "op": "arc",      "id": "a1", "mode": "3pt", "start": [0,0], "end": [20,0], "through": [10,8] }
{ "op": "arc",      "id": "a2", "mode": "center", "center": [0,0], "start": [10,0], "sweep": 90 }
{ "op": "polygon",  "id": "hex", "n": 6, "center": [0,0], "radius": 10, "mode": "inscribed" }
{ "op": "slot",     "id": "s", "c1": [0,0], "c2": [30,0], "width": 8 }
{ "op": "ellipse",  "id": "e", "center": [0,0], "major_end": [20,0], "minor": 8 }
{ "op": "spline",   "id": "sp", "points": [[0,0],[10,8],[20,0]], "type": "fit", "closed": false }
```

- **`auto`**(`line` / `polyline`、既定 true): 水平・垂直な線に、水平・垂直の拘束を自動で付けます。
- **サイズの寸法(既定で自動)**: `rect`(幅・高さ)、`circle`(直径/半径)、`polygon`(半径)、`slot`(幅)は、**既定で寸法が付きます**。付けたくなければ `"dimension": false`。寸法の名前は `width_name` `height_name` `dim_name`(省略時は `<id>_w` `<id>_h` `<id>_dia` など)。
- `line` は `"length": 50` で長さの寸法(名前は `length_name`)。
- `rect` の `width` / `height` に数値・式を渡すと、その値の寸法になります(座標と食い違うときは寸法が優先され、図形が動きます)。
- `circle` の `dia` / `r` に式(例 `"D1"`)を渡すと、別の寸法に連動します。
- すべての作図 op に `"construction": true`(補助線)を付けられます。

### 修正

```json
{ "op": "fillet",  "a": "outline.0", "b": "outline.1", "r": 5, "id": "f1" }
{ "op": "chamfer", "a": "outline.1", "b": "outline.2", "d": 3 }
{ "op": "mirror",  "items": ["hole1", "outline.0"], "axis": "y_axis", "suffix": "_m" }
{ "op": "delete",  "refs": ["hole1"] }
{ "op": "construction", "refs": ["l1"], "value": true }
```

トリム・延長・オフセット・パターンは GUI のみです(`ai` からは未対応)。

### 拘束

```json
{ "op": "constrain", "type": "horizontal",    "refs": ["l1"] }
{ "op": "constrain", "type": "coincident",    "refs": ["a.end", "b.start"] }
{ "op": "constrain", "type": "tangent",       "refs": ["l1", "c1"] }
{ "op": "fix", "refs": ["rect1.p0"] }
```

`type`: `coincident`([点,点] または [点,曲線]) / `horizontal` `vertical`([線] または [点,点]) / `parallel` `perpendicular` `collinear`([線,線]) / `equal`([線,線] または [円,円]) / `tangent`([線,円/円弧] または [円/円弧,円/円弧]) / `concentric`([円,円]) / `midpoint`([点,線]) / `symmetric`([点,点,対称軸の線]) / `fix`

### 寸法

```json
{ "op": "dim", "type": "length",     "ref": "l1", "value": 50, "name": "L" }
{ "op": "dim", "type": "distance",   "a": "p.a", "b": "p.b", "value": 30, "direction": "horizontal" }
{ "op": "dim", "type": "horizontal", "a": "hole.center", "b": "origin", "value": 20 }
{ "op": "dim", "type": "vertical",   "a": "hole.center", "b": "origin", "value": 15 }
{ "op": "dim", "type": "diameter",   "ref": "hole", "value": 10 }
{ "op": "dim", "type": "radius",     "ref": "arc1", "value": 5 }
{ "op": "dim", "type": "angle",      "a": "l1", "b": "l2", "value": 60 }
{ "op": "dim", "type": "angle_h",    "ref": "l1", "value": 30 }
{ "op": "dim", "type": "point_line", "point": "hole.center", "line": "outline.5", "value": 10 }
```

- 寸法の `a` `b` は**既存の点**を指します(座標なら、その位置に点が必要)。原点からの距離は `"origin"` を使います。
- **既に拘束されている場所に寸法を付けると、参照寸法**(値が固定されない寸法)になり、`warnings` に出ます。

### メモ(図面への書き込み)

```json
{ "op": "note", "id": "n1", "at": [0, 80], "text": "材質: A5052", "width": 40 }
{ "op": "text", "at": [0, 90], "text": "単位 mm" }
{ "op": "link", "a": "n1", "b": "n2" }
```

## 報告の読み方

`report` が返す主な項目:

- `status`: `fully_constrained`(完全拘束) / `under_constrained` / `empty`
- `dof`: 残りの自由度。**0 が目標**です
- `unconstrained_entities`: まだ動かせる図形の名前。ここに寸法・拘束を足します
- `entities`: 図形の座標・長さ・半径など / `dimensions`: 寸法名と値 / `constraints`: 付いている拘束
- `bbox`: 図形全体の範囲

## つまずきやすい点

- **名前が見つからない**: `id` を付け忘れ、または op の順番が逆です。先に図形、あとから寸法・拘束。
- **矛盾(`拘束が競合`)**: 同じものに2つの寸法を付けた、または拘束と食い違う寸法です。その op は取り消されます。直してから再実行してください。
- **自由度が残る**: 位置の寸法が足りません。`origin` からの `horizontal` / `vertical` の寸法、または `fix` で位置を決めます。
- 同じ座標の点は自動で共有されます。**つなげたいなら同じ座標**、離したいなら別の座標にします。
- `build` は失敗するとファイルを作りません。`apply` も、エラーがあれば変更しません。
- Sketch2D アプリで同じファイルを開いている間に `apply` / `set` をすると、アプリの自動保存で上書きされることがあります。いったんアプリでファイルを閉じてから実行してください。

## 例

[ai/examples/bracket.json](../ai/examples/bracket.json): L字ブラケット(穴2つ・完全拘束)。

```sh
node ai/cli.js build ai/examples/bracket.json -o bracket.sketch2d --svg bracket.svg --labels
node ai/cli.js set bracket.sketch2d W=100 T=25     # 幅と板厚を変える (穴の位置などが連動)
```
