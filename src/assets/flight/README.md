# 飛翔体

本プロジェクト用に Blender 5.3.1 で新規制作。形状・材質・照明はすべて生成スクリプトで作成し、第三者のモデル、画像、ゲーム素材は使用していません。外部ライセンスや帰属表示の追加要件はありません。

[鋼鉄の咆哮の観察記録](../../../docs/gameplay-video-reference.md)を参考に、弾が密集しても種類と進行方向を追えるよう、砲弾の帯や翼、魚雷の弾頭色を強調しています。

## 再生成

リポジトリ直下から実行します。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' --background --factory-startup -t 4 --python-exit-code 1 --python scripts/blender/build_flight.py
```

編集用の `assets/blender/flight.blend` と、Cycles の正投影で描画した透過 PNG `src/assets/flight/flight.png` を出力します。1 枠 384 × 192 px の 2 列 6 行で、左上から横順に AP、HE、SAP、巡航ミサイル、噴進弾、艦対空ミサイル、魚雷、航空爆弾、爆雷、機雷、矢、風船です。

実戦と一覧で同じ画像を使用し、Canvas で弾道に合わせて向きと大きさを調整します。曳光、噴射炎、煙、航跡、気泡、光線などは描画時に重ねます。弾道計算・当たり判定には使用しません。

## 後方追跡の主砲・副砲

後方追跡では本作用に Blender 5.3.1 の Cycles で生成した `chase-shells.png` を使用します。既存の砲弾モデルに弾底の曳光部と金属の縁を加え、上から AP、HE、SAP の順に並べています。各行は弾底から弾頭まで15度刻みの13方向で、1枠128×64ピクセルです。カメラから砲弾への視線と飛翔方向の角度で表示する枠を選びます。外部素材は使用していません。

次のコマンドで `assets/blender/chase-shells.blend` と `src/assets/flight/chase-shells.png` を再生成できます。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b -t 4 --factory-startup --python-exit-code 1 -P scripts/blender/build_flight.py -- --chase
```

## 後方追跡のミサイル・魚雷・航空爆弾

本作用に Blender 5.3.1 の Cycles で生成した透過画像 `chase-ordnance.png` は、上から巡航ミサイル、ロケット、艦対空ミサイル、魚雷、航空爆弾の5行です。発光する噴射口、翼、魚雷の5枚羽根のスクリュー、航空爆弾の環状の尾翼を立体形状で作成しました。外部素材は使用していません。

1枠128×64ピクセルで、後方から正面まで15度刻みの13方向を並べています。真横のコマでは全長112ピクセルで、尾部の中心は枠の中心から左に56ピクセルです。噴射や航跡の位置を求めるときは、表示方向に応じてこの距離を短くします。

次のコマンドで `assets/blender/chase-ordnance.blend` と `src/assets/flight/chase-ordnance.png` を再生成できます。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b -t 3 --factory-startup --python-exit-code 1 -P scripts/blender/build_flight.py -- --ordnance
```
