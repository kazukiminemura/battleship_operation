# タイトルの海戦映像

「broadside.webm」は本プロジェクト用に制作した無音のオリジナル映像です。既存の[Blender製戦艦](../../../docs/blender-battleship.md)と標準設計を使用。外部映像・音源・追加の帰属表示はありません。利用条件はプロジェクト本体に準じます。

Three.js の buildShip で戦艦 I型を組み立て、海面の法線、夕空、カメラの周回、艦の揺れを描画しました。砲身の先端を画面に投影し、Canvas で発射炎・煙・飛沫を重ねた演出用映像です。戦闘中の発射間隔や視点とは異なります。

1280×640、24 fps で8秒分の192フレームを書き出し、FFmpeg の libvpx-vp9（CRF 35、yuv420p）で圧縮しました。「broadside.webp」はフレーム44を WebP 品質88で保存した代替画像です。音楽は既存のタイトルBGMが担当します。

一部の端末で VP9 のデコードが途中で失敗するため、動画エラー時のみ同じ映像の H.264 版 `broadside.mp4` に切り替えます。出典と利用条件は元映像と同じです。両形式とも再生できない場合は静止画を表示します。

```sh
ffmpeg -i broadside.webm -an -c:v libx264 -crf 21 -preset medium -pix_fmt yuv420p -movflags +faststart broadside.mp4
```

## 母港の背景

`harbor.webp` は本作用に OpenAI ImageGen で生成した軍港イラストの原画（home-port.webp）から、同ツールで固定の戦艦とその反射を除去し、FFmpeg で WebP 品質90に変換した背景です。外部素材の引用なし。利用条件は OpenAI の出力に関する利用規約に従います。旗艦と水面の反射はゲーム内の設計データから Three.js で描画します。船首と船尾で波の位相をずらして船体を揺らし、海面には既存の seaNormals によるさざ波と光の反射を合成します。端末の「動きを減らす」が有効な場合は静止します。
