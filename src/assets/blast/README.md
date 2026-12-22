# 爆発素材

このゲームのために作成したオリジナルのボリューム素材。外部の画像・モデル・テクスチャは使用していません。追加の帰属表示は不要です。

Blender 4.5.3 の Cycles で、立体的な密度場と4次元ノイズにより火球の膨張、燃焼、冷却を表現します。物理シミュレーションを使わず、発光量と吸収を時間に応じて変化させます。ゲームでは透過 PNG の24コマ（6列×4行、各144px四方）を参照します。

リポジトリのルートから再生成します。

```powershell
uv run --python 3.11 --with bpy==4.5.3 --with "numpy<2" python scripts/blender/build_blast.py
```

生成先は `assets/blender/blast.blend` と `src/assets/blast/blast.png` です。再生成すると両ファイルとも上書きされます。
