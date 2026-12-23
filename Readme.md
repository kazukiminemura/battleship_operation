
# Battleship Operation

Battleship Operation は、艦船設計・艦隊戦・リアルタイム海戦を Web ゲームとして実装していくプロトタイプです。

現在は Vite + TypeScript + Canvas で、決定論的な戦闘シミュレーション、プレイヤー艦の移動、複数兵装、敵艦 AI、HUD、WebAudio による戦闘音、ユニットテスト用の simulation harness を備えています。

## 一斉射撃と連続撃破

1. 戦闘中に **F** または画面左上の **一斉射撃** を押します。射程・射角内に目標がなければ予約し、もう一度押すと取り消せます。
2. 発動すると対空専用兵装を除く兵装が即時装填され、5秒間、装填速度が3倍になります。手動設定の兵装もこの間は自動で攻撃し、通常通り弾薬を消費します。撃破ごとに1秒延長し、最長8秒です。
3. 6秒以内に次の敵へダメージを与えると連続撃破を維持できます。撃破点は最大10倍です。効果終了後は命中と撃破でゲージがたまり、100%で再発動できます。

初期艦と設計艦の搭載弾数は各兵装の基準値の3倍です。

**デバッグ海域（Dキー）** では自艦の主砲・副砲は4倍速、魚雷・ミサイルは12倍速、対空兵装スロットは2倍速で装填します。搭載弾数も同倍率です。Fキーの一斉射撃を重ねると対空専用以外はさらに3倍速になります。

デバッグ戦艦は **1キーで電磁レールガン**（青い光跡、射程4400）、**2キーでパルスレーザー**（赤い光線、射程3400）を選択できます。初期設定は自動射撃です。手動では照準を合わせ、クリックまたは長押しで発射します。3番砲塔には46cm砲を残しています。

## 兵装の検索と搭載

設計画面の「部品を探す」に分類名や口径を入力します。「光学兵装」「特殊兵装」「酸素魚雷」「４６ｃｍ ６５口径」などで絞り込めます。艦種によって搭載できる兵装は異なります。初期戦艦の8枠が埋まっているときは、交換する枠の旧兵装をすべて外してから新しい部品を配置してください。

分類・口径の参考は[鋼鉄の咆哮3 解析/改造wiki の兵装一覧](https://w.atwiki.jp/wsc3kai/pages/15.html)です。既存52種に200種を加えました。名称とバリエーションはゲーム向けに整理し、性能、価格、入手条件は独自設定です。元の入手表や固有の演出は収録していません。派生型には共通の攻撃処理・性能を使うものがあります。現状、対潜・機雷は水上目標への直接攻撃、囮は迎撃、消火剤などの投射器は近接攻撃として扱います。

## Concept

本プロジェクトは、3D 海戦アクションと艦船カスタマイズを中核にしたゲーム体験を、Web ブラウザ上で検証しながら作ることを目的にしています。

開発方針として、描画や入力よりも先に「再現できるゲームロジック」を重視します。同じ seed、同じ入力列、同じデータであれば同じ戦闘結果になるようにし、テスト・リプレイ・バランス調整をしやすい構成を目指します。

## Current Features

- Canvas による海域描画
- プレイヤー艦の移動、旋回、速度変更
- 主砲、魚雷、対空砲、ミサイルの切り替えと射撃
- 敵駆逐艦・巡洋艦の簡易 AI
- 弾道、命中、ダメージ、撃沈判定
- HUD による HP、兵装、弾薬、戦闘状況の表示
- 兵装ごとの自動射撃切り替え
- WebAudio による射撃音・命中音
- seedable random による決定論的な乱数 stream
- Vitest による simulation unit tests
- Playwright による E2E smoke tests

## Screenshots

### Play Screen
通常作戦は全10海域。出撃前の作戦図には、緑の自艦、赤の敵艦、紫の巡洋艦、橙の基地と滑走路が初期位置に表示されます。軍港の桟橋の間は航行できます。倉庫8棟と燃料タンク10基を個別に砲撃できます。燃料タンクを破壊すると、10ティック（等速で約0.33秒）ごとに隣のタンクへ誘爆し、近くの倉庫も損傷します。全海域で敵艦の全滅が勝利条件です。第4面では敵施設の50%以上、第8面の夜戦では75%以上を破壊することでも勝利できます。滑走路を破壊すると敵機の新たな発進が止まります。

魚雷の気泡の航跡は白く、ミサイルは排煙と噴射炎で見分けられます。魚雷は海岸や桟橋で止まるため、島の向こうの目標には砲撃を使います。

出撃と終戦の演出はSpaceでスキップできます。演出時間は作戦時間に含まれません。戦闘曲は面ごとに開始曲が変わり、敵機の攻撃や敵艦との接触で切り替わります。

ゲームのプレイ画面では、海域がCanvasで描かれ、プレイヤー艦（青い船）が中央に表示され、周囲に敵艦（赤い船）がAIで動きます。HUDにはHP、兵装、弾薬の情報が表示され、戦闘状況をリアルタイムで確認できます。

![デバッグ艦隊戦のプレイ画面](docs/screenshots/debug-fleet-combat.png)



- Node.js 18 以上
- npm

## Setup

```bash
npm install
```

## Development

```bash
npm run dev
```

Vite の dev server が起動したら、表示された URL をブラウザで開きます。

## Controls

| Input | Action |
| --- | --- |
| `W` / `ArrowUp` | 速度を上げる |
| `S` / `ArrowDown` | 速度を下げる |
| `A` / `ArrowLeft` | 左旋回 |
| `E` / `ArrowRight` | 右旋回 |
| `D` | 演習（デバッグモード）を開始／終了。演習中は左下に描画 FPS を表示。艦船設計中は無効 |
| 海面でホイール上下 / `+` / `-`（テンキー対応） | HUDの大きさを保って戦場を拡大／縮小（0.5～4倍）。Ctrlは不要。1倍未満では敵艦の表示を▼と耐久バーに簡略化 |
| 戦場の「−」「＋」ボタン | 縮小／拡大。中央の倍率を押すと初期の1倍に戻る |
| 3Dドック | ホイールでズーム、左ドラッグで回転、右ドラッグで視点移動、ダブルクリックで初期視点に戻す |
| `1` | 主砲を選択 |
| `2` | 魚雷を選択 |
| `3` | 対空砲を選択 |
| `4` | ミサイルを選択 |
| Click | 選択中の兵装で指定地点を攻撃 |
| HUD buttons | 兵装ごとの自動射撃を切り替え |
| `R` | 戦闘終了後にリスタート |

## Scripts

```bash
npm run dev        # 開発サーバー
npm run build      # TypeScript check + production build
npm run preview    # production build の preview
npm run typecheck  # TypeScript 型チェック
npm test           # unit tests
npm run test:e2e   # Playwright E2E tests
```

## Project Structure

```text
src/
  game/
    audio/        # WebAudio sound system
    data/         # static data and initial state
    input/        # keyboard / mouse input adapter
    rendering/
      canvas-utils.ts   # shared canvas drawing utilities (roundRect etc.)
      canvas.ts         # main canvas renderer
      ...               # other renderers
    simulation/
      types.ts          # entity types + isShip/isBuilding/... type guards
      player-commands.ts # player state mutations (toggleAutoFire, isBossStage, …)
      ai.ts             # enemy AI with behavior dispatch table
      ...               # combat, movement, weapons, etc.
    ui/
      pause-overlay.ts  # pause screen rendering (extracted from main.ts)
      hud.ts            # in-combat HUD
      ...               # other screens
  harness/
    fixtures/     # simulation fixtures
    simulation/   # headless simulation runner
tests/
  unit/           # Vitest unit tests
  e2e/            # Playwright smoke tests
docs/             # design and harness engineering docs
```

## Documentation

設計方針と検証方針は `docs/` にまとめています。

- [docs/README.md](docs/README.md)
- [docs/product-brief.md](docs/product-brief.md)
- [docs/harness-engineering.md](docs/harness-engineering.md)
- [docs/simulation-contracts.md](docs/simulation-contracts.md)
- [docs/test-strategy.md](docs/test-strategy.md)
- [docs/data-and-fixtures.md](docs/data-and-fixtures.md)
- [docs/roadmap.md](docs/roadmap.md)

## Engineering Principles

- Game logic is separated from rendering.
- Simulation advances with fixed ticks.
- Randomness is injected through seedable streams.
- Important gameplay events are recorded as event logs.
- Browser tests validate that the app can start and render.
- Balance changes should eventually be reviewed through reproducible fixtures.

### SOLID 設計方針

| 原則 | 適用箇所 |
| --- | --- |
| **SRP** — 単一責任 | `pause-overlay.ts` にポーズ UI を集約。`player-commands.ts` にプレイヤー状態操作を集約。`canvas-utils.ts` に描画ユーティリティを集約し、7 ファイルの重複定義を解消。 |
| **OCP** — 開放閉鎖 | `ai.ts` の敵 AI を `AI_BEHAVIORS` ディスパッチテーブルで管理。新しい敵艦クラスは既存コードを変更せずエントリを追加するだけで対応可能。 |
| **LSP** — リスコフ置換 | `WeaponStrategy` の継承階層は `TorpedoWeaponStrategy` が `canTargetBuilding()` を正しくオーバーライドし、契約を守った設計を維持。 |
| **ISP** — インターフェース分離 | `types.ts` に `isShip` / `isBuilding` / `isProjectile` / `isObjective` 型ガードを追加。`as ShipEntity` の unsafe キャストをガード関数で置き換え。 |
| **DIP** — 依存性逆転 | `main.ts` は具体実装を直接 new しているが、状態操作・UI 描画・AI の各責務は独立したモジュールとして分離済み。 |

## Status

This is an early playable prototype. The next major milestones are ship selection, ship design, richer mission objectives, golden replay comparison, and broader browser E2E coverage.

ゲーム開発「プロトタイプ」「アルファ」「ベータ」「マスター」
