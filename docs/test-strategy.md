# Test Strategy

## テスト階層

### Unit

対象:

- damage calculation
- armor penetration
- weapon cooldown
- movement integration
- AI decision
- mission objective evaluation
- data schema parser

期待:

- 高速
- seed 固定
- DOM なし
- 失敗時に入力と期待値が明確

### Integration

対象:

- ship design から combat entity 生成まで
- mission data から spawn まで
- weapon fire から projectile hit まで
- repair dock の entering、stopping、complete まで
- save load と migration

### Simulation Golden Replay

代表 fixture を固定し、event log digest を golden と比較する。

例:

- `mvp-gunnery-basic`
- `mvp-torpedo-approach`
- `mvp-aa-defense`
- `boss-phase-01`
- `repair-dock-basic`

golden 差分が出たら、意図した gameplay change か regression かをレビューする。

### Browser E2E

`npm run test:e2e` は専用の Vite サーバー（127.0.0.1 のポート 4194）を起動する。開発用の 5173 とはキャッシュを分け、操作中にタイトルへ戻るのを防ぐためファイル監視と自動更新を無効にしている。ソースを変更したらテストを起動し直して確認する。

Chromium での同時描画負荷を抑えるため、標準は3並列。実行時間を比較する際は同じ端末・並列数・タイムアウトで再試行を無効にし、全件の成否と所要時間を記録する。

設計や研究の操作を検証するファイルでは `test.use({ contextOptions: { reducedMotion: 'reduce' } })` で扉の演出待ちを省く。演出自体は [title-film.spec.ts](../tests/e2e/title-film.spec.ts) で通常表示も検証する。初期セーブが必要な場合は最初の遷移前に `seedCampaign` を呼ぶ。再読み込み時にゲームが更新したセーブを上書きしない。

設計画面の起動・船体選択・部品追加には [designer-helpers.ts](../tests/e2e/designer-helpers.ts) を使う。長距離航行が必要なテストでは [battle-clock.ts](../tests/e2e/battle-clock.ts) の `accelerateBattle` でテスト中のフレームごとの経過秒数を指定する。シミュレーションの固定刻みは維持する。

- app が起動する
- 設計画面で部品を配置できる
- 出撃できる
- 戦闘画面で移動、照準、射撃できる
- 結果画面へ遷移する
- screenshot に canvas が描画されている
- desktop と mobile で主要 UI が重ならない

### Visual Smoke

最初は pixel-perfect snapshot ではなく、重要領域の非空白検証から始める。

- canvas の有効ピクセル率
- HUD 領域の存在
- modal の表示・非表示
- 主要ボタンの hit target

## CI ゲート

Pull request では以下を必須にする。

1. format
2. lint
3. typecheck
4. unit tests
5. integration tests
6. data validation
7. selected golden replay
8. Playwright smoke

main branch では追加で以下を実行する。

- full golden replay
- balance smoke
- save migration matrix
- browser matrix

## 失敗時の成果物

テスト失敗時は以下を artifact として残す。

- seed
- fixture ID
- input log
- event log
- metrics JSON
- final state summary
- screenshot
- Playwright trace
- browser console log

## バランス変更のレビュー

兵装や敵 AI の値を変更した場合、テストが通るだけでは不十分。balance report で以下を見る。

- 代表ミッションの平均クリア時間
- プレイヤー被ダメージ
- 弾薬消費
- 武器別ダメージ比率
- ボスフェーズ滞在時間
- AI 艦の生存時間

## 手動 QA の扱い

手動 QA は「楽しいか」「読めるか」「違和感がないか」を見るために使う。再現性が必要なバグは、最終的に fixture、seed、input log、または E2E に落とす。


## 通常海域の初期配置

- 作戦図の三角形の先端が出撃時の艦首方向を示す。第3海域は北から南、第4海域は東から西に進入する。第5海域では東西に敵が展開し、第7海域では中央の外洋で旋回できる。
- `npm test -- tests/unit/masterdata.test.ts` で全海域の戦艦の初期針路を前方1000単位まで100単位ごとに確認する。軍港の桟橋への進入は出撃時の方位にかかわらず北向きで確認する。

## デバッグ艦隊の負荷確認

- タイトルの「艦隊演習」で合計2〜300隻を設定する。最大規模は `/?debug=map&units=300` でも開始できる。自艦1隻、敵旗艦1隻、特化艦を含む敵艦298隻で構成する。施設、航空機、砲弾は艦数に含めない。初期座礁と船体の重なりを `tests/unit/fleet-exercise.test.ts` で検証する。
- 艦隊演習で「試験艦の1番主砲を波動砲にする」を選び、演習開始後に `1` を押して目標を1回クリックする。`/?debug=map&weapon=wave&units=2` でも試射できる。1.2秒の停止・充填、照射開始時の弾薬消費、航行再開、貫通と1.2秒の継続ダメージを確認する。俯瞰と後方追跡の両方で砲口と照射方向、島の手前・島上・対岸への連続命中を確認する。自動検証は `tests/unit/wave-stop.test.ts`、`tests/unit/wave-cannon.test.ts`、`tests/e2e/fleet-exercise.spec.ts` を使う。
- `tests/e2e/chase-weather.spec.ts` で雨天の視点切り替え、夜戦の探照灯の動き、俯瞰と後方追跡の海面の明るさを検証する。
- `/?debug=map` は敵128隻と自艦1隻で開始する。撃沈により隻数が変わるため、生存艦数と描画艦数を分けて記録する。画面外の艦は戦場の描画対象だけから外し、索敵・ミニマップ・戦闘処理からは除外しない。
- 艦首の泡と航跡は共通のテクスチャを使い、Three.js のインスタンス描画でまとめて描く。旋回中の航跡が水面に残り、船体や島に泡が重ならないことを比較画像で確認する。
- 128隻を同時描画する負荷試験では計測時だけカメラを (8000, 8000)、倍率を 0.0525（旧0.21相当）に設定し、FixedTicker の onTick(60) 実行後に戦闘更新を止める。1280×720 で6.5秒間測り、通常操作の倍率での戦闘進行中の結果とは区別する。
- 広域表示の戦闘試験では同じカメラで onTick(60) から戦闘を止めずに30秒間測る。平均 FPS、1秒ごとの最小描画数、フレーム間隔の95パーセンタイルと最大値、開始時と終了時の描画艦数を記録する。
- 初期倍率での引っかかりは onTick(90) から15秒間、入力なしで確認する。島の詳細画像は Web Worker で生成する。生成待ちや失敗時も衝突範囲を示す海岸線と陸地を描く。生成前後の表示とカメラ移動は `tests/e2e/terrain.spec.ts` で確認する。
- デバッグマップと第40〜60海域の俯瞰、および全海域の後方追跡では、一部の標準艦を画面上の全長に応じて簡略化する。後方追跡の自艦とカスタム設計は詳細モデルを保つ。判定やミニマップに使う艦数は減らさない。
- 描画比較は Chromium 1280×720・初期倍率・入力なしで90 tickの状態を固定し、6.5秒間の描画回数を測る。進行中の計測は別に行う。
- 1920×1080で倍率1.35→1.5→2→1.35に切り替え、戦艦の32基の対空砲座、主砲の向き、航跡の位置を確認する。描画の自動検証は [距離別のモデル](../tests/unit/fleet-rendering.test.ts)、[砲座・航跡の一括描画](../tests/unit/fleet-batches.test.ts)、[艦首と航跡](../tests/unit/ship-heading-projection.test.ts) を参照。

### 300隻の計測手順

[計測スクリプト](../scripts/benchmark-fleet.mjs)が専用の Vite と Chromium を起動し、実際の演習画面で戦闘更新と HUD を含めて測る。記録先は `.vite/fleet-bench/<試行名>/`。各視点の JSON に GPU、ブラウザ、解像度、速度、tick、フレーム間隔、生存艦数、描画対象数、飛翔体数、描画命令数を保存する。テストは他の高負荷処理を止め、同じ機器・設定・演習条件で行う。

```powershell
# 300隻、戦闘速度2倍、1280×720、90 tick以降に各30秒。後方、俯瞰、広域を個別に起動する。
node scripts/benchmark-fleet.mjs live
# 描画だけを切り分ける。指定した状態で1秒待ってから各6.5秒。
$env:FREEZE_TICK = '90'
$env:SECONDS_TO_MEASURE = '6.5'
try { node scripts/benchmark-fleet.mjs fixed } finally {
  Remove-Item Env:FREEZE_TICK, Env:SECONDS_TO_MEASURE
}
```

第2引数以降に `chase`、`chart`、`wide` を並べると対象を限定できる。広域撮影では中心 (10000, 10000)、倍率 0.3 に固定する。解像度は `WIDTH` と `HEIGHT`、速度は `BATTLE_SPEED`（1、2、4）で指定する。戦闘中は撃沈や着弾で負荷が変わるため、固定時の FPS とは分け、生存数と飛翔体数の範囲を併記する。

300隻すべての同時描画は、通常の索敵を使う `wide` と分けて計測する。`all` は画面に渡す状態のコピーに全艦の ID を追加し、中心 (10900, 10000)、倍率 0.2 で全体を収める。戦闘側の索敵や攻撃対象は変えない。画面から生存艦が外れるとテストを失敗させる。

```powershell
$env:FREEZE_TICK = '10'
$env:SECONDS_TO_MEASURE = '6.5'
try { node scripts/benchmark-fleet.mjs every-ship all } finally {
  Remove-Item Env:FREEZE_TICK, Env:SECONDS_TO_MEASURE
}
```
