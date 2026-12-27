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
