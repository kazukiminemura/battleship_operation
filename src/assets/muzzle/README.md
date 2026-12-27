# 発射炎と噴出する蒸気

本作用に Blender 5.3.1 の Cycles で制作したオリジナルのボリューム素材。外部のモデル、画像、テクスチャは使用していない。追加の帰属表示は不要。

リポジトリのルートで次のコマンドを実行すると、編集用の `assets/blender/muzzle.blend` と表示用の `src/assets/muzzle/muzzle.png` を再生成できる。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b -t 5 --factory-startup --python-exit-code 1 -P scripts/blender/build_muzzle.py
```

1コマは224×128ピクセル。左上から横4列で、先頭12コマは発射炎と残煙、続く12コマは蒸気。砲口は各コマの左から25%、上から50%の位置にある。ゲーム側で発射方向に合わせて回転し、噴進弾の排気は逆向きに描く。
