# 地上爆発の土煙と飛散物

本作向けに Blender 5.3.1 の Cycles で制作したオリジナル素材。外部の画像やモデルを使用しておらず、追加の帰属表示は不要。

固定シードで配置した土煙の塊を地表に沿って放射状に広げ、19方向の土砂と岩片には水平抵抗と重力を適用した。火球と発光はゲーム側で重ねる。透過PNGは左上から横4列、縦6段の計24コマ。1コマは256×160ピクセルで、着弾点は左から128、上から110ピクセル。終盤は描画時に徐々に透明にする。

リポジトリのルートで次のコマンドを実行すると、編集用の `assets/blender/ground.blend` と描画用の `src/assets/ground/ground.png` が更新される。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup -t 5 --python-exit-code 1 -P scripts/blender/build_ground.py
```
