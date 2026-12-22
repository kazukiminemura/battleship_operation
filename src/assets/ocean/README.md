# 戦闘海面

Blender 4.5 の Ocean モディファイアで生成した独自素材。外部モデル・画像は使用せず、追加の帰属表示は不要です。

`blender --background --factory-startup --python scripts/blender/build_battle_ocean.py` をリポジトリのルートで実行すると、編集用の `assets/blender/battle-ocean.blend` と `wind-sea.png` を再生成します。既存の生成物は上書きされます。

赤・緑チャンネルに海面の法線の水平成分、青に波頭の圧縮を格納します。色変換せず、戦場の座標から異なる縮尺と速度で重ねます。通常は3層、デバッグマップは2層です。
