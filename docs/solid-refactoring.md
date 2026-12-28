# SOLID Refactoring Guide

## 変更箇所の早見表

- 変更前に `rg -n '関数名' src tests scripts` で呼び出し元を確認する。検証スクリプトには Vite 経由でモジュールを読み込むものもある。
- 変更後は `npm run typecheck` で未使用のローカル変数と引数も検査する。対象は `src` と `tests` 全体。E2E の `/src/…` は Vite の配信パスに合わせて [tsconfig.json](../tsconfig.json) で解決する。型検査だけではブラウザ操作を確認できない。
- 下表のテストは `npm test -- tests/unit/ファイル名.test.ts` または `npm run test:e2e -- tests/e2e/ファイル名.spec.ts` で絞り込める。
- 削除前は `rg -n '識別子|ファイル名' src tests scripts docs .github` で実行経路も確認する。[海域検証](campaign-balance.md) は Node から [Vite 経由](../scripts/game-modules.mjs) で TS を読み込むため、[package.json](../package.json) の `knip.entry` に直接実行するスクリプトを登録し、`npx knip@6.58.0` で未使用候補を確認する。

艦船設計の型と関数の公開先は [hlg-system.ts](../src/designer/hlg-system.ts) で引ける。

| 変更したいこと | 最初に読む実装 | 関連テスト |
| --- | --- | --- |
| 旗艦の生存判定、戦闘更新 | [types](../src/game/simulation/types.ts) の `activeFlagship`、[combat](../src/game/simulation/combat.ts) | [戦闘](../tests/unit/combat.test.ts)、[命令順](../tests/unit/combat-command-order.test.ts) |
| 海域拡張と陸地の境界 | [campaign-stages](../src/game/data/campaign-stages.ts)、[coastlines](../src/game/data/coastlines.ts) | [海岸線](../tests/unit/coast-bounds.test.ts)、[海図とHUD](../tests/e2e/operation-bounds.spec.ts) |
| 艦首ドリルの寸法・接触・描画 | [bow-drill](../src/game/data/bow-drill.ts)、[drill-contact](../src/game/simulation/drill-contact.ts)、[national-fittings](../src/game/rendering/national-fittings.ts) | [接触](../tests/unit/drill-contact.test.ts)、[形状](../tests/unit/national-fittings.test.ts) |
| 研究画面の船体・装備プレビュー | [NationalResearch](../src/designer/NationalResearch.tsx)、[WeaponPreview](../src/designer/WeaponPreview.tsx)、[weapon-studio](../src/game/rendering/weapon-studio.ts) | [船体](../tests/e2e/designer-hulls.spec.ts)、[装備](../tests/e2e/research-equipment-model.spec.ts) |
| 部品検索、分類 | [part-palette](../src/designer/part-palette.ts) | [兵装検索・開発](../tests/e2e/designer-weapons.spec.ts) |
| 換装、砲身数、搭載一覧 | [WeaponRefit](../src/designer/WeaponRefit.tsx)、[weapon-slots](../src/designer/weapon-slots.ts)、[LoadoutPanel](../src/designer/LoadoutPanel.tsx) | [換装](../tests/e2e/designer-refit.spec.ts) |
| 選択・移動・Ctrlコピー | [ShipDesigner](../src/designer/ShipDesigner.tsx) の `handleMoveComponent`・`startCopy`・`handleCopyComponent`、[上面図](../src/designer/HLGGrid.tsx) の `gridStyle`、[側面図](../src/designer/ShipBlueprint.tsx) | [連続配置とコピー](../tests/e2e/continuous-placement.spec.ts)、[左右対称](../tests/e2e/design-area.spec.ts) |
| 配置操作、射角表示 | [HLGGrid](../src/designer/HLGGrid.tsx)、[FiringArcOverlay](../src/designer/FiringArcOverlay.tsx) | [設計図](../tests/e2e/designer-drawings.spec.ts) |
| 配置可否、初期装備、旧データ移行 | [hlg-placement](../src/designer/hlg-placement.ts)、[hlg-layout](../src/designer/hlg-layout.ts) | [配置](../tests/unit/hlg-system.test.ts)、[簡易設計](../tests/e2e/designer-quick.spec.ts) |
| 性能計算、数値表示、出撃時の変換 | [hlg-stats](../src/designer/hlg-stats.ts)、[ShipStats](../src/designer/ShipStats.tsx)、[hlg-loadout](../src/designer/hlg-loadout.ts) | [設計と戦闘の一致](../tests/unit/design-combat-sync.test.ts) |
| レーダー、全体図、上下パネル | [hud-radar](../src/game/ui/hud-radar.ts)、[hud-chart](../src/game/ui/hud-chart.ts)、[hud-panels](../src/game/ui/hud-panels.ts) | [HUD](../tests/unit/combat-hud-panels.test.ts)、[画面操作](../tests/e2e/smoke.spec.ts) |
| 視界、施設、艦の状態表示 | [visible-scene](../src/game/rendering/visible-scene.ts)、[building-renderer](../src/game/rendering/building-renderer.ts)、[ship-overlays](../src/game/rendering/ship-overlays.ts) | [艦隊の接触](../tests/unit/fleet-contact.test.ts) |
| 兵装の射程・弾道・攻撃対象 | [weapon-range](../src/game/data/weapon-range.ts)、[gun-profiles](../src/game/simulation/gun-profiles.ts)、[weapon-strategies](../src/game/simulation/weapon-strategies.ts) | [兵装別の挙動](../tests/unit/weapon-strategies.test.ts) |
| 超兵器・小型艇の艦形と砲口 | [flagship-kit](../src/game/rendering/flagship-kit.ts)、[coastal-vessels](../src/game/rendering/coastal-vessels.ts)、[turret-geometry](../src/game/rendering/turret-geometry.ts) | [超兵器の射線](../tests/unit/flagship-bore-clearance.test.ts)、[小型艇](../tests/unit/coastal-vessels.test.ts) |
| 海岸と港湾の近景・俯瞰 | [coastal-scenery](../src/game/rendering/coastal-scenery.ts)、[island-terrain](../src/game/rendering/island-terrain.ts)、[facility-layout](../src/game/rendering/facility-layout.ts) | [投影と白波](../tests/e2e/coastal-projection.spec.ts)、[施設の形状](../tests/unit/facility-geometry.test.ts) |
| 特殊兵器39種の外観と演出 | [研究順と色・段階](../src/game/rendering/special-visuals.ts)、[砲塔](../src/game/rendering/energy-mount.ts)、[飛翔](../src/game/rendering/energy-channel.ts) | [表示寸法と射線判定の分離](../tests/unit/energy-mount.test.ts)、[発射・飛翔・命中の比較](../tests/e2e/attack-gallery.spec.ts) |
| 光学兵器・レールガン・波動砲の着弾 | [同時着弾の優先度と寿命](../src/game/rendering/energy-impacts.ts)、[発光・屈折](../src/game/rendering/impact-light.ts)、[GPU粒子](../src/game/rendering/impact-sparks.ts)、[揺れ](../src/game/rendering/impact-shake.ts) | [上限・追従](../tests/unit/energy-impacts.test.ts)、[俯瞰と追尾](../tests/e2e/energy-impacts.spec.ts) |
| 被弾痕、船体破断と立体煙 | [hull-damage](../src/game/rendering/hull-damage.ts)、[ship-breakup](../src/game/rendering/ship-breakup.ts)、[battle-particles](../src/game/rendering/battle-particles.ts) | [被弾から再出撃まで](../tests/e2e/ship-damage.spec.ts)、[煙・海面・航空機](../tests/unit/fleet-effects.test.ts) |
| 300隻の戦闘と描画 | [hull-pairs](../src/game/simulation/hull-pairs.ts)、[distant-fleet](../src/game/rendering/distant-fleet.ts)、[fleet-traces](../src/game/rendering/fleet-traces.ts) | [戦闘更新](../tests/unit/fleet-step.test.ts)、[一括描画](../tests/unit/fleet-batches.test.ts)、[負荷試験](test-strategy.md#デバッグ艦隊の負荷確認) |
| 発射・飛翔・着弾・沈没の描画 | [weapon-effects](../src/game/rendering/weapon-effects.ts)、[canvas-utils](../src/game/rendering/canvas-utils.ts) の `loadSpriteSheet`、[プレビュー](../src/harness/attack-preview.ts) | [戦場エフェクト](../tests/unit/battlefield-effects.test.ts)、[描画一覧](../tests/e2e/attack-gallery.spec.ts) |
| 作戦説明と戦果画面 | [共通のボタン判定](../src/game/ui/mission-screen.ts)、[作戦説明](../src/game/ui/stageintroscreen.ts)、[戦果](../src/game/ui/resultsscreen.ts) | [出撃](../tests/e2e/designer-deploy.spec.ts)、[エンディング](../tests/e2e/ending.spec.ts) |

### 在庫・進行・自動戦闘

| 変更したいこと | 最初に読む実装 | 関連テスト |
| --- | --- | --- |
| 購入・売却・出撃費用 | [装備倉庫](../src/designer/ArmamentStockroom.tsx)、[費用](../src/designer/armament-cost.ts) | [在庫計算](../tests/unit/armament-cost.test.ts)、[売買と再読込](../tests/e2e/armament-cost.spec.ts) |
| 昇進・僚艦の上限 | [階級](../src/game/campaign/rank.ts)、[進行](../src/game/campaign/progress.ts) | [報酬](../tests/unit/campaign.test.ts)、[昇進演出](../tests/e2e/ending.spec.ts) |
| 自動照準と迎撃順 | [射撃候補](../src/game/simulation/player-auto-commands.ts)、[弾処理](../src/game/simulation/projectiles.ts) | [海域別検証](../scripts/campaign-balance.mjs)、[射撃分布](../scripts/gunnery-spread.mjs) |

### 砲塔の旋回と射撃

[combatStep](../src/game/simulation/combat.ts) で手動の照準点を検査し、[trainGuns](../src/game/simulation/turret-traverse.ts) が手動・自動・AI の命令をまとめて各砲塔を 1 tick に 1 回だけ旋回させる。自艦の主砲は旋回完了を待たずに撃てる。砲身が途中で止まる場合と射撃できない場合で調べる箇所が異なる。

| 変更したいこと | 最初に読む実装 | 関連テスト |
| --- | --- | --- |
| 兵装枠の特定、手動命令の優先順位と保持期限 | [turret-orders](../src/game/simulation/turret-orders.ts) | [手動と自動の切り替え](../tests/unit/turret-orders.test.ts) |
| 旋回速度、目標方位、即射条件 | [turret-traverse](../src/game/simulation/turret-traverse.ts)、[firing-arcs](../src/game/simulation/firing-arcs.ts) | [旋回と即射](../tests/unit/turret-traverse.test.ts) |
| 旋回中の構造物・隣の砲塔との干渉 | [turret-geometry](../src/game/rendering/turret-geometry.ts) で形状を計測し、[turret-clearance](../src/game/simulation/turret-clearance.ts) の `safeYaw` で停止角を計算 | [干渉とモデルの向き](../tests/unit/turret-traverse.test.ts) |
| 射線の遮蔽、射角、発射可否 | [gun-line-of-fire](../src/game/simulation/gun-line-of-fire.ts)、[weapons](../src/game/simulation/weapons.ts) | [射線](../tests/unit/gun-line-of-fire.test.ts)、[射角](../tests/unit/firing-arcs.test.ts) |

前方限定の特殊兵器26種は [weapon-branches](../src/game/data/weapon-branches.ts) の `forwardBattery` で識別する。[mountedFiringArc](../src/game/simulation/firing-arcs.ts) は保存済みの射界より艦首左右15°を優先する。設計時の占有マスは [hlg-parts](../src/designer/hlg-parts.ts)、実寸は [energy-mount](../src/game/rendering/energy-mount.ts) で調整する。25種は80cm砲級、波動砲は台座幅34m・全長90m。設計時の[重なり判定](../src/designer/gun-clearance.ts)には大型化したモデルを使い、戦闘時の砲口と干渉判定には従来の形状を使う。

単体テストは `npm test -- turret gun-line-of-fire firing-arcs hayate energy-mount gun-clearance` でまとめて確認する。

### 僚艦と輸送船

[僚艦への命令](./operations.md#僚艦への命令) で操作と隊形を確認する。[escorts.ts](../src/game/simulation/escorts.ts) は既存の呼び出し元向けに公開関数と型をまとめ、戦闘中の操艦・射撃命令を生成する。

| 変更したいこと | 最初に読む実装 | 関連テスト |
| --- | --- | --- |
| 開発項目、保存ID、艦種と兵装 | [escort-projects](../src/game/data/escort-projects.ts)、[storage](../src/game/campaign/storage.ts) | [開発](../tests/unit/fleet-research.test.ts)、[実戦の兵装](../tests/unit/developed-escorts.test.ts) |
| 出撃時の編成、岸や他艦を避ける初期配置、輸送船の耐久 | [progress](../src/game/campaign/progress.ts)、[escort-deployment](../src/game/simulation/escort-deployment.ts) | [全海域の配置](../tests/unit/escorts.test.ts)、[編成と出撃](../tests/e2e/designer-deploy.spec.ts) |
| G・Shift+G の命令順、個艦選択、表示名 | [operations](../src/game/simulation/operations.ts)、[fleet-orders](../src/game/simulation/fleet-orders.ts)、[bridge-controls](../src/game/ui/bridge-controls.ts) | [命令切替](../tests/unit/operations.test.ts)、[艦橋操作](../tests/e2e/bridge.spec.ts) |
| 隊形の間隔、護衛対象、追従速度、集中射撃 | [escort-formation](../src/game/simulation/escort-formation.ts)、[escortCommands](../src/game/simulation/escorts.ts)、[player-auto-commands](../src/game/simulation/player-auto-commands.ts) | [護衛と個別命令](../tests/unit/escort-formation.test.ts)、[艦隊戦術](../tests/unit/fleet-tactics.test.ts) |

`stations` の並びは初期配置・個艦選択・縦陣の順番に共通する。変更時は `npm test -- escort fleet-tactics fleet-research operations` でまとめて確認する。

### 敵航空機

[combatStep](../src/game/simulation/combat.ts) は移動後、索敵前に [stepAircraft](../src/game/simulation/aircraft.ts) を呼ぶ。発艦した機体もその tick から移動する。超兵器の発艦は [superweapon](../src/game/simulation/superweapon.ts) から `launchCarrierWing` を直接呼ぶ。

| 変更したいこと | 最初に読む実装 | 関連テスト |
| --- | --- | --- |
| 空母・飛行場の発進時刻、出撃上限、機種 | [aircraft-launch](../src/game/simulation/aircraft-launch.ts)、艦種別の [enemy-tactics](../src/game/simulation/enemy-tactics.ts) の `wing` | [空母](../tests/unit/enemy-tactics.test.ts)、[飛行場](../tests/unit/airfield-coast.test.ts)、[超兵器](../tests/unit/superweapon.test.ts) |
| 離陸、旋回、投弾・帰還の距離、墜落と消滅 | [aircraft-flight](../src/game/simulation/aircraft-flight.ts) | [距離境界](../tests/unit/aircraft-flight.test.ts)、[墜落](../tests/unit/aircraft-crash.test.ts) |
| 爆弾の照準、威力、発射イベント | [aircraft](../src/game/simulation/aircraft.ts) の `releaseBomb` | [投弾位置と回数](../tests/unit/aircraft-flight.test.ts) |

投弾・帰還は移動前の距離で判定し、攻撃から帰還に切り替わるときだけ移動後の位置から投弾する。単体テストは `npm test -- aircraft airfield-coast enemy-tactics superweapon`、戦場での表示は `npm run test:e2e -- aircraft.spec.ts` で確認する。

### 音声

[SoundSystem](../src/game/audio/sounds.ts) が [main.ts](../src/main.ts) と [画面遷移](../src/game/ui/screen-manager.ts) からの呼び出しを受ける。個別の変更は次の表から調べる。

| 変更したいこと | 最初に読む実装 | 関連テスト |
| --- | --- | --- |
| 戦況による選曲、曲の割り当て | [combat-music](../src/game/audio/combat-music.ts)、[music-tracks](../src/game/audio/music-tracks.ts) | [戦況と選曲](../tests/unit/naval-soundscape.test.ts)、[再生順](../tests/unit/sound-system.test.ts) |
| BGM の切り替え、フェード、一時停止、音声中の減音 | [bgm-player](../src/game/audio/bgm-player.ts) | [再生と停止](../tests/unit/sound-system.test.ts) |
| 発射音・爆発音の読み込みと再生、合成音の波形 | [combat-samples](../src/game/audio/combat-samples.ts)、[sound-synthesis](../src/game/audio/sound-synthesis.ts) | [音源と再生回数](../tests/unit/sound-system.test.ts) |
| 兵装の音の分類、同時発音数、距離と定位 | [weapon-audio](../src/game/audio/weapon-audio.ts)、[sounds](../src/game/audio/sounds.ts) の `processEvents` | [兵装分類](../tests/unit/weapon-audio.test.ts)、[戦闘音](../tests/unit/sound-system.test.ts) |
| ミュート、音量設定、ボタン音 | [audio-settings](../src/game/audio/audio-settings.ts)、[button-feedback](../src/game/audio/button-feedback.ts) | [設定](../tests/unit/audio-settings.test.ts)、[ブラウザ操作](../tests/e2e/audio.spec.ts) |

音声の単体テストは `npm test -- sound-system naval-soundscape weapon-audio audio-settings`、ブラウザ確認は `npm run test:e2e -- audio.spec.ts` で実行する。

### 設計画面の検証

設計画面のブラウザテストは `npm run test:e2e -- designer-refit` のように機能名で選べる。設計関連の分割前と同じ範囲をまとめて確認するときは `npm run test:e2e -- designer-` を使う。

## 目的

この文書は、Battleship Operation を機能追加しながら安全に分割していくための設計ルールを定義する。目標は「大きいファイルを小さくすること」ではなく、変更理由ごとに責務を分け、テストしやすく、差し替えやすく、壊れにくい構造へ寄せること。

特に `src/game/rendering/` は演出が増えるほど肥大化しやすいため、SOLID 原則を使って段階的に分離する。

## 現在の基本方針

- `CanvasRenderer` は描画順序と画面全体の orchestration を担当する。
- 弾、航跡、爆発、HUD、入力、音、simulation はそれぞれ別の変更理由を持つため、同じクラスへ戻さない。
- simulation state は gameplay の事実を表し、rendering module はそれを見た目へ変換する。
- ブラウザ API に依存する処理は rendering/audio/input の shell 側に閉じ込める。
- 新しい演出を追加するときは、まず既存 renderer へ委譲できるか、独立 renderer にすべきかを判断する。

## 艦船描画の責務分担

- `combat-ship-config.ts`: 戦闘中の艦船データを、設計画面と共通の船体生成設定へ変換する。
- [敵艦図鑑](../src/designer/CareerPanel.tsx) は [艦名・保存ID](../src/game/data/enemy-classes.ts) と [プレビュー](../src/game/rendering/enemy-preview.ts) を使う。撃沈済みのカードだけが戦闘と共通の `buildCombatModel` を呼ぶ。[図鑑の操作テスト](../tests/e2e/enemy-codex.spec.ts)。
- [combat-ship-visual.ts](../src/game/rendering/combat-ship-visual.ts) の `shipDetail` は画面上の全長と直前の表示から精細度を決める。[切替境界のテスト](../tests/unit/fleet-rendering.test.ts)。共通モデル、影、砲塔参照を生成する。船首はモデルのローカル +X とする。
- `ship-projection.ts`: 艦の位置と角度を、注入された `w2s` に従って画面へ投影する。Canvas の下向き Y と Three.js の上向き Y の変換をここに集約する。
- `ship-turret-traverse.ts`: 目標選択と砲塔の旋回表示を担当する。
- `ThreeBattlefieldRenderer`: シーンと描画ライフサイクルを管理し、上記の関数へ委譲する。

投影は位置・角度と投影関数だけに依存し、simulation state を変更しない。航跡・煙は実際のモデル行列から取得した取付点を利用する。航跡描画は `ShipWakeRenderer` が担当し、船首の水しぶきは描画しない。継承階層や未使用の汎用 registry は追加しない。

`ship-heading-projection.test.ts` は船首から船尾への軸と前進の投影を16方向で比較する。実際の駆逐艦・巡洋艦・戦艦モデルについても、複数のズームと傾斜で衝突判定の船体寸法との一致を検証する。修正前の上下反転は16方向中14方向で再現し、回帰テストが検出する。

## SOLID の適用ルール

### S: Single Responsibility

1 ファイルまたは 1 クラスが持ってよい変更理由は 1 つにする。

良い例:

- `projectile-renderer.ts`: projectile の軌道と弾種別の描画
- `wake-renderer.ts`: 艦の航跡履歴と航跡描画
- `effects-renderer.ts`: 爆発、着弾、水柱、砂煙などの演出描画
- [ship-dimensions.ts](../src/game/data/ship-dimensions.ts) で描画と戦闘が使う艦寸法と形状分類を定義する。

避ける例:

- `CanvasRenderer` に弾、航跡、爆発、水面、HUD、入力補助の詳細をすべて追加する
- simulation module に canvas の色、線幅、スプライト生成を入れる
- UI module に weapon damage や hit 判定を入れる

判断基準:

- 「この変更は gameplay balance か、見た目か、入力か、音か、データ定義か」を言えるか
- 同じファイルを触る理由が 2 種類以上に増えていないか
- その機能だけを単体で読み、テストし、差し替えられるか

### O: Open/Closed

新しい種類を足すとき、既存の大きな関数を編集し続ける構造を避ける。

推奨:

- 弾種別の描画は strategy table に登録する
- weapon behavior は `WeaponStrategy` のような型で揃える
- effect 種別は小さな render function に分け、必要なら registry 化する
- data-driven にできる数値は static data や profile へ寄せる

例:

```ts
const PROJECTILE_RENDERERS: Record<WeaponType, ProjectileRenderStrategy> = {
  gun: renderGun,
  missile: renderMissile,
  torpedo: renderTorpedo,
  secondary: renderSecondary,
  aa: renderAa,
}
```

新しい weapon type を追加する場合は、型、simulation strategy、render strategy、audio strategy を揃える。`CanvasRenderer` の巨大な `switch` を増やす方向には戻さない。

### L: Liskov Substitution

同じ interface や strategy 型を実装するものは、呼び出し側から同じ契約で扱えるようにする。

ルール:

- renderer strategy は描画だけを行い、simulation state を変更しない
- weapon strategy は同じ入力から同じ形の config と判定結果を返す
- adapter を差し替えても replay や unit test の結果が変わらない

悪い兆候:

- `if (rendererName === 'missile')` のような特別扱いが呼び出し側へ漏れる
- 特定 strategy だけ副作用で state を変更する
- 型は同じなのに、未対応値で silent failure する

### I: Interface Segregation

大きすぎる context object を渡さない。必要な能力だけを渡す。

推奨:

- projection が必要な renderer には `w2s` と `scale` だけを渡す
- event renderer には `events`, `tick`, `entities` だけを渡す
- module が `CanvasRenderer` 全体へ依存する形を避ける

避ける例:

```ts
renderEffect(canvasRenderer, state)
```

推奨例:

```ts
renderShipExplosions(ctx, iso, w2s, events, tick, entities)
```

### D: Dependency Inversion

上位の orchestration は具象実装の内部詳細に依存しない。

ルール:

- `CanvasRenderer` は renderer の public method または pure function だけを呼ぶ
- renderer module は `CanvasRenderer` の private field に触らない
- simulation は rendering/audio/input に依存しない
- 乱数や時刻は直接呼ばず、必要なら注入する

## Rendering 分割ガイド

### CanvasRenderer に残すもの

- canvas lifecycle
- camera と projection
- top-level render order
- high-level layer composition
- selected weapon range や aim pointer のような画面全体の補助

### 専用 renderer へ出すもの

- 弾種ごとの見た目や軌道
- 航跡履歴、泡、船首波、船尾洗流
- 爆発、水柱、砂煙、煙、衝撃波
- 艦描画のサブパーツが増えた場合の hull/deck/superstructure renderer
- UI が複雑化した場合の screen / component renderer

### Shared data へ出すもの

- 艦の描画寸法
- shape class
- 色 profile
- effect duration
- weapon visual profile

shared data は gameplay config と混同しない。見た目だけの数値は rendering 側に置く。damage、range、cooldown など gameplay に影響する値は simulation/data 側に置く。

## リファクタリング手順

1. 変更理由を 1 文で書く。
2. 抜き出す境界を決める。
3. public API を小さくする。
4. 既存の呼び出し順を変えずに委譲へ置き換える。
5. 型チェック、unit test、build、E2E smoke を通す。
6. diff を見て、挙動変更と構造変更が混ざっていないか確認する。

推奨コマンド:

```text
npm run typecheck
npm run test
npm run build
npm run test:e2e
```

## レビュー checklist

- `CanvasRenderer` に新しい巨大メソッドを追加していない
- rendering module が simulation state を mutate していない
- module 間の依存方向が `simulation -> rendering` になっていない
- strategy table や small function で拡張できる
- shared data は gameplay data と visual data に分かれている
- tests または smoke check で起動確認している
- 既存の replay 契約や event log 契約を壊していない

## 今後の候補

- `water-impact-renderer.ts`: 水柱、波紋、泡散乱
- `land-impact-renderer.ts`: 陸上着弾、砂煙、土煙
- `ship-renderer.ts`: 船体、甲板、艦橋、砲塔
- `render-context.ts`: `ctx`, `iso`, `w2s` の最小 context 化
- `effect-registry.ts`: event type と effect renderer の対応表

