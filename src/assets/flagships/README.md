# 超兵器3隻の船体

[Blender 5.3.1 用の生成スクリプト](../../../scripts/blender/build_flagships.py)で本作用に新規制作しました。艦形、装甲、艦載機、艤装、配色はすべてスクリプトで作成しています。第三者の素材は使っていません。追加の外部ライセンスや帰属表示の要件はありません。

| 超兵器 | 主な識別点 | 固定部分の三角形数 |
| --- | --- | ---: |
| 疾風 | 波を切る双胴船首、連結桁、左右のタービンとウォータージェット | 15,696 |
| 天蓋 | 片舷に寄せた飛行甲板、格納庫、昇降機、折り畳み翼の駐機機、飛行指揮所 | 17,032 |
| 大和城 | 分割式の舷側防御、傾斜装甲の多層艦橋、左右の動力炉、集合煙突 | 20,980 |

## 再生成

リポジトリ直下で以下を実行し、`src/assets/flagships/flagships.json` を再生成します。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' --background --factory-startup --threads 3 --python-exit-code 1 --python scripts/blender/build_flagships.py
npm test -- tests/unit/flagship-kit.test.ts tests/unit/superweapon-size.test.ts
```

- Blender ではメートル単位で +X が艦首、+Y が左舷、+Z が上です。出力時に Three.js の艦内座標へ変換し、+X が艦首、+Y が上、+Z が右舷になります。全長340 m、最大幅約46.58 m の共通枠を使います。ステージごとの拡大率は戦闘側で適用します。
- 静的な部分を船殻、艤装、発光部の3メッシュに統合します。頂点には塗色番号と近くの凹部の遮蔽度を記録します。三角形の向きと法線は Blender で計算し、光源による影と鋼板の法線・粗さはゲームの描画時に適用します。
- 大和城の防盾は主砲と一緒に旋回し、砲身の補強筒は既存の砲身と一緒に俯仰します。防盾は1基552三角形、補強筒は1本376三角形です。武器の支点と砲口の位置は元の兵装に従います。
- [専用ローダー](../../game/rendering/flagship-kit.ts)が図鑑と戦闘で同じジオメトリを共有します。配布用ビルドは既存の差分符号化と gzip を使い、3隻と主砲追加部品を合計約217 kB の1ファイルにまとめます。
