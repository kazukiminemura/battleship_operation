# 着水時の水柱

本作向けのオリジナル素材。外部のモデル、画像、映像、テクスチャは使用していない。追加の帰属表示は不要。[プレイ動画の観察記録](../../../docs/gameplay-video-reference.md) の着弾後も残る水柱を参考にした。

Blender 5.3.1 の Cycles で、19方向に噴き上がる水塊と飛沫を立体メッシュとして描画する。各粒子に固定シードで初速と飛び出す時刻を与え、上昇と落下、横方向の減速を計算する。1コマは160×192ピクセル、水面は下から22ピクセルの位置。左上から横8列、4段で32コマを収録した。

戦場と一覧では砲撃は高く、魚雷・爆雷・ミサイル・航空爆弾は扇状に、対空砲は細い飛沫として表示する。水柱の後に残る泡や波紋はゲーム側で描画する。

リポジトリのルートから次のコマンドで、編集用の `assets/blender/water.blend` と表示用の `src/assets/water/water.png` を再生成できる。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b -t 3 --factory-startup --python-exit-code 1 -P scripts/blender/build_water.py
```

## 後方追跡カメラ用の水柱

後方から着水を見るときは、専用の透過画像 `chase-water.png` を使用する。1コマは240×288ピクセルで、水面は下から33ピクセルの位置にある。俯瞰用と同じく横8列、4段の32コマを収録している。

低い視点に合わせて奥行き方向の水面の傾きを抑えた。21本のひだ状の水塊が持ち上がって崩れるメッシュに、19方向の飛沫と表面の細かい凹凸を重ねている。ゲーム側で着水地点の遠近に合わせて波紋を描き、近くでは水煙と弧を描いて落ちる水滴を重ねる。素材の出典・利用条件は俯瞰用と同じ。

次のコマンドで後方用の `assets/blender/chase-water.blend` と `src/assets/water/chase-water.png` だけを再生成できる。Blender 5.3.1、Cycles の CPU 描画で確認した。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b -t 3 --factory-startup --python-exit-code 1 -P scripts/blender/build_water.py -- --chase
```

## 後方追跡カメラ用の魚雷の航跡

`chase-wake.png` は Blender 5.3.1 の Cycles で本作向けに生成した透過素材。外部のモデルや画像は使っていない。左からスクリューの気泡2種類、左右に広がる白波、発射時の飛沫を192×128ピクセルずつ収録した。気泡と白波は魚雷が通過した位置に置き、海面の角度と距離に合わせて投影する。

次のコマンドで編集用の `assets/blender/chase-wake.blend` と表示用の `src/assets/water/chase-wake.png` を再生成できる。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b -t 3 --factory-startup --python-exit-code 1 -P scripts/blender/build_chase_wake.py
```
