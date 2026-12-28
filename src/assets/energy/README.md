# 後方追跡のレーザーと電磁砲

`chase-energy.png` は本作用に Blender 5.3.1 の Cycles で制作した透過素材。外部素材は使用していない。1枠160×160ピクセル、上段がレーザー、下段が電磁砲の放電で、それぞれ左から右に4コマを収録した。

発光と透過を重ねた56本の粒子の方向と速度を固定シードで決め、中心から飛散する様子を描いた。ゲーム側では砲口と接触位置にこの素材を投影する。レーザーは照射経路の散乱光、電磁砲は飛翔体に続く短い光跡を重ねる。水面への照射では到達に合わせて反射と水煙が現れる。

リポジトリのルートで次のコマンドを実行すると、編集用の `assets/blender/chase-energy.blend` と表示用の `src/assets/energy/chase-energy.png` を再生成できる。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b -t 3 --factory-startup --python-exit-code 1 -P scripts/blender/build_chase_energy.py
```
