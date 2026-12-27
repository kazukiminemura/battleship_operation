# 着水時の水柱

本作向けのオリジナル素材。外部のモデル、画像、映像、テクスチャは使用していない。追加の帰属表示は不要。[プレイ動画の観察記録](../../../docs/gameplay-video-reference.md) の着弾後も残る水柱を参考にした。

Blender 5.3.1 の Cycles で、19方向に噴き上がる水塊と飛沫を立体メッシュとして描画する。各粒子に固定シードで初速と飛び出す時刻を与え、上昇と落下、横方向の減速を計算する。1コマは160×192ピクセル、水面は下から22ピクセルの位置。左上から横8列、4段で32コマを収録した。

戦場と一覧では砲撃は高く、魚雷・爆雷・ミサイル・航空爆弾は扇状に、対空砲は細い飛沫として表示する。水柱の後に残る泡や波紋はゲーム側で描画する。

リポジトリのルートから次のコマンドで、編集用の `assets/blender/water.blend` と表示用の `src/assets/water/water.png` を再生成できる。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b -t 3 --factory-startup --python-exit-code 1 -P scripts/blender/build_water.py
```
