# 一覧の撃沈プレビュー

本作の[戦艦モデル](../../../assets/blender/battleship-kit.blend)の組み立て例を使用したオリジナル素材。外部の素材は使用しておらず、追加の帰属表示は不要。原型と主要寸法は[船体の制作記録](../../../docs/blender-battleship.md)を参照。

Blender 5.3.1 の Cycles で[標的艦](../impact/README.md)と同じ方位・俯角から正投影する。船体の傾斜、艦尾の下がり、沈下量を別々に動かし、固定した海面より下の部分はホールドアウトで隠す。元のモデルは変更しない。

リポジトリのルートで次を実行すると、表示用の `src/assets/sinking/sinking.png` が更新される。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup -t 3 --python-exit-code 1 -P scripts/blender/build_sinking.py
```

左上から横4列、縦8段に32コマを収録。1コマは320×160ピクセル。海面上の基準点は (160, 96)、沈下前の投影全長は約288ピクセル。完全に沈んだ後は描画しない。
