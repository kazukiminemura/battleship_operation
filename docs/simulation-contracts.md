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

## 海域の報酬と成長

[全30海域](campaign.md)を10海域ずつに区切る。各作戦の最終戦では旗艦を含む敵艦全滅が必要。第4・8・11〜19海域は施設破壊率、第21〜29海域は旗艦撃沈でも勝利できる。同じ tick に自艦も沈めば敗北する。

旧版で第10海域まで解禁済み、かつ周回数が1以上または core 所有なら、選択中の海域を保ったまま第11海域を解禁する。以後は第30海域の勝利で周回を進める。

通常戦の終了が確定したtickで1回だけ精算する。追加任務はシミュレーションの tick で進行し、期限の tick まで達成可能。主作戦の勝敗は追加任務と独立して判定する。勝利時は[追加任務](campaign.md)の達成報酬を一度だけ加算する。

艦隊編成は既存セーブの escorts 配列に護衛 guard、防空 aa、雷撃 torpedo と、開発済みの従属艦 escort-1〜5 を編成順に保存する。不明な値や未開発の従属艦を除いた先頭3隻を使い、未設定なら単艦で開始する。研究とレア装備は自艦にのみ適用する。

艦隊研究の開発済み項目は equipment に保存し、前提を満たさない項目を読み込み時に除く。搭載中の refits は船体・前艦橋・後艦橋・補助兵装から開発済みのものを各1つまで保存する。旧セーブでは未搭載とする。出撃時に基礎研究・専門技術・レア装備を適用した後で搭載効果を計算する。

戦果分は撃沈数×100、最大連続撃破数（上限10）×50、スコアの100分の1（切り捨て）の合計。勝利時は400＋海域番号×100＋クリア済み周回数×250を加え、敗北時は戦果分の半分を切り捨てて得る。演習、途中離脱、結果の再描画では加算しない。

艦種開発は駆逐艦から開始し、巡洋艦（資金1,000）→戦艦（資金3,000）の順に1度ずつ開発する。shipClass は開発済みの最上位艦種を保存する。未設定・不正値は destroyer とし、旧セーブの他の進行を維持する。通常出撃の船体は開発済み艦種の使用可能な型に限る。未開発艦の保存枠は手動保存・自動保存の両方から保護する。

船体開発の hullLevels は艦種ごとに I型（1）からIII型（3）までを保存する。各艦種の解禁後、II型とIII型を順に開発する。開発費は駆逐艦600・1,200、巡洋艦1,200・2,400、戦艦2,000・4,000。重量上限はI型比でII型+10%、III型+25%。海域での自動解禁は特別戦艦「雪村」（第2海域）のみ。hullLevels がない旧データに限り、開発済み艦種の従来の到達海域に応じて復元する。設計グリッドの座標は従来のまま、全長と全幅はI型の基準寸法にグリッド寸法の比率を掛けて設計図・3Dモデル・接触判定・発射座標で共有する。

装備開発は6系統で各5項目。各系統の1から2・3、2から4、3から5を解禁し、段階別の費用は500、900、1,500。保存項目 equipment は開発済みIDの配列で、未設定は空、重複・未知・前提を欠いた項目は読み飛ばす。開発は全艦種で共有し、標準兵装は該当艦種で初期から使用可能。未開発品を含む旧設計では出撃できず、その保存枠は出撃時の自動上書きから保護する。

基礎研究費は500＋現在レベル×400。各系統のLv.2から、左右の専門技術を各1,300で1回ずつ任意に開発できる。砲撃は主砲・副砲の威力各+15%、船体は最大耐久・対空兵装威力各+15%、装填は魚雷・ミサイル系の装填速度各+20%。専門技術は基礎レベルを変えず、対応する補正に加算する。保存項目 specialties がない場合は未取得とし、重複・未知のID・前提未達の項目は読み飛ばす。研究・装備の効果は通常出撃の初期状態に反映し、基礎データと保存設計図は変えない。計算は装備と研究の加算後、一斉射撃の装填倍率を乗算する。進行は localStorage の battleship-campaign-v1 に保存する。不正な値は範囲を制限し、解析できない場合は初期状態に戻す。書き込みに失敗した場合はセッション中の進行を保ち、画面に警告する。
