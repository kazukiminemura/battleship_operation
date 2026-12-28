# 発射炎と噴出する蒸気

本作用に Blender 5.3.1 の Cycles で制作したオリジナルのボリューム素材。外部のモデル、画像、テクスチャは使用していない。追加の帰属表示は不要。

リポジトリのルートで次のコマンドを実行すると、編集用の `assets/blender/muzzle.blend` と表示用の `src/assets/muzzle/muzzle.png` を再生成できる。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b -t 5 --factory-startup --python-exit-code 1 -P scripts/blender/build_muzzle.py
```

1コマは224×128ピクセル。左上から横4列で、先頭12コマは発射炎と残煙、続く12コマは蒸気。砲口は各コマの左から25%、上から50%の位置にある。ゲーム側で発射方向に合わせて回転し、噴進弾の排気は逆向きに描く。

## 後方追跡の砲煙

`chase-smoke.png` は本作用に Blender 5.3.1 の Cycles で制作した透過素材。外部素材は使用していない。三つの密度分布に3次元ノイズを加え、斜め上から光を当てて煙の内部の影を描画した。1枚192×192ピクセルの異なる煙を横に4枚収録している。ゲーム側では発砲位置と砲身の向きから煙の位置を求め、砲口から噴き出した煙が広がりながら上昇する様子を表現する。

次のコマンドで編集用の `assets/blender/chase-smoke.blend` と表示用の `src/assets/muzzle/chase-smoke.png` を再生成できる。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b -t 3 --factory-startup --python-exit-code 1 -P scripts/blender/build_chase_smoke.py
```
