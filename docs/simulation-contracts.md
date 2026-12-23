# Simulation Contracts

## 決定性

戦闘ロジックは deterministic であることを基本契約にする。同じ build、同じ data version、同じ seed、同じ input log なら、同じ result digest を返す。

```text
resultDigest = hash(
  gameVersion,
  dataVersion,
  seed,
  inputLog,
  finalStateSummary,
  importantEventLog
)
```

## Tick

- simulation は fixed tick で進行する
- 初期値は 30 ticks/sec
- rendering は interpolation してよい
- gameplay state は `requestAnimationFrame` の実時間差で直接更新しない
- pause、slow motion、fast forward は tick runner の責務にする

## Random

乱数は global `Math.random()` を使わない。必ず seedable random を dependency injection する。

用途ごとに stream を分ける。

- `combat`: 命中、散布界、クリティカル
- `ai`: AI の選択ゆらぎ
- `loot`: 報酬
- `scenario`: ミッション内イベント

これにより、報酬テーブル変更が戦闘命中結果へ波及する事故を避ける。

## Coordinate

戦闘シミュレーションでは水平面を `x, y`、高さを `z` として扱う。艦の位置は水線の中心を表す。

```ts
type Vec3 = {
  x: number;
  y: number;
  z: number;
};
```

## 海岸との接触

- 艦の全長・全幅と向きから船体の矩形を求め、各辺にワールド座標で3単位の余裕を設ける。海岸の形状は描画と同じ多角形を使い、頂点のない島は楕円として判定する。
- 船首・船尾・舷側が陸地に入る移動は取り消し、速力をゼロにする。速力指令は維持する。初期配置や旋回で既に重なる場合は、船体が収まる水域へ補正する。他艦との衝突による押し出しにも同じ海岸判定を適用する。
- 砲弾の着水や航空機の墜落には従来の点判定を使う。ズームや地形画像の生成状況は判定に影響しない。

## Entity

主要 entity:

- `ship`
- `submarine`
- `aircraft`
- `projectile`
- `torpedo`
- `missile`
- `mine`
- `dock`
- `objective`
- `boss`

Entity は stable ID を持つ。描画 ID と simulation ID を混同しない。

## Command

プレイヤー入力と AI 指令は command として記録する。

```json
{
  "tick": 120,
  "actorId": "ship.player",
  "type": "fire.primary",
  "target": { "x": 820, "y": 0, "z": -210 }
}
```

command は replay、network、AI test の共通入力になる。

## Event

event は「起きた事実」を表す。command と event を分ける。

例:

- `weapon.fired`
- `weapon.hit`
- `weapon.missed`
- `entity.spawned`
- `entity.destroyed`
- `damage.flooding.started`
- `damage.fire.started`
- `repair.started`
- `repair.completed`
- `objective.completed`
- `mission.completed`
- `mission.failed`

## Metrics

戦闘ごとに最低限以下を集計する。

- result
- durationTicks
- playerDamageTaken
- playerAmmoSpent
- hitRateByWeapon
- damageByWeapon
- enemiesDestroyed
- repairCount
- bossPhaseDurations
- objectiveCompletionTicks

## Invariants

常に守る条件:

- HP は `0 <= hp <= maxHp`
- ammo は負にならない
- fuel は負にならない
- destroyed entity は攻撃しない
- projectile は lifetime 終了後に残らない
- 魚雷は毎 tick の移動区間と海岸線・桟橋の最初の交点で消滅し、水際に着水イベントを出す。砲弾とミサイルの水平位置は実際の飛翔体座標を使い、放物線や巡航高度は描画で表現する。
- mission result は completed と failed を同時に持たない。自艦撃沈を優先し、敵艦全滅または設定された施設破壊率の達成で勝利する。破壊率は破壊済みの敵施設数を敵施設総数で割り、小数点以下を切り捨てる。出撃と終戦の演出中はシミュレーションを進めない。
- replay 再生中に外部時刻へ依存しない

## 一斉射撃と戦果

出撃ごとにゲージ100で開始する。自艦の rush コマンドは予約を切り替え、索敵後に対空専用以外の兵装が自動射撃目標を取得した tick で発動する。通常の砲塔旋回、干渉判定と弾薬制限を適用する。効果は150 tick、撃破ごとに30 tick加算し最長240 tick。効果外の自艦直撃でゲージを10、撃破ならさらに20回復する。

同一 tick の同一対象について、誘爆を含む実際の敵HP減少を切り上げて1回加点する。撃破点は艦1000、航空機250、施設150に連続撃破数を掛ける。倍率上限は10。最後の加点から180 tickで連続撃破数をリセットする。兵装別戦果は自軍の発射と命中を同じ兵装IDで集計し、装甲軽減後の実ダメージ順に上位5件を表示する。
