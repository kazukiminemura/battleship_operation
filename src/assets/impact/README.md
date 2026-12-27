# 艦への命中時の飛散素材

本作専用のオリジナル素材。外部のモデル・画像・映像・テクスチャは使用していない。追加の帰属表示は不要。

[砲戦の観察記録](../../../docs/gameplay-video-reference.md) の連続射撃中の視認性を考慮し、飛散は火球と残煙よりも早く収束させる。既存の [火球](../blast/README.md) と組み合わせ、艦への命中時だけ表示する。シミュレーションの破壊半径を示す輪は既存の判定値を使う。

Blender 5.3.1 と Cycles で、固定シードの放射方向と初速から3次元の細長い破片と飛沫を生成する。減速と落下を加えた各時点の形状を正投影で一括レンダリングする。左から金属片、水しぶき、レーザー、電磁弾、燃料の5列。各列は上から時間順に16コマで、各コマは192×128ピクセル。発光と衝撃環はゲーム側で重ねる。

リポジトリのルートで次を実行すると、編集用の `assets/blender/impact.blend` と表示用の `src/assets/impact/impact.png` が更新される。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' --background --factory-startup --threads 3 --python-exit-code 1 --python scripts/blender/build_impact.py
```

## 一覧の標的艦

`target.png` は本作の [戦艦モデル](../../../assets/blender/battleship-kit.blend) を使った透過画像。Blender の Cycles で喫水線より下を隠し、俯角28度で正投影する。画像は672×304ピクセルで、176×80ピクセルに縮小すると艦の全長が約167ピクセルになる。外部素材の追加や追加の帰属表示はない。

リポジトリのルートから次を実行すると、元のモデルを変更せずに画像を再生成できる。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' --background --factory-startup --threads 3 --python-exit-code 1 --python scripts/blender/build_impact_target.py
```
