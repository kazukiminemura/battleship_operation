# 爆発素材

本作用に制作したオリジナル素材です。外部の画像・モデル・テクスチャは使っておらず、追加の帰属表示は不要です。

Blender 5.3.1 の Mantaflow で凹凸のある発生源を4フレーム膨張させ、5フレーム目で火炎と煙の供給を止めます。ガス領域の解像度は80です。火炎の濃さに応じて発光色を変え、Cycles と AgX で透過画像に焼き込みます。

ゲームは従来と同じ6列×4行の透過 PNG（各144px四方）から1コマずつ描画します。火花、破片、水面反射は状況に応じてゲーム側で重ねます。港の継続火災も序盤から中盤のコマを使うため、発光の時間を変える場合は港でも確認してください。

## 再生成

リポジトリのルートで次を実行します。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b -t 8 --factory-startup --python-exit-code 1 -P scripts/blender/build_blast.py
```

生成先は `assets/blender/blast.blend` と `src/assets/blast/blast.png` です。どちらも上書きします。流体キャッシュは `.vite/blast-cache`、各フレームは `.vite/realism` に生成します。キャッシュは配布に不要です。
