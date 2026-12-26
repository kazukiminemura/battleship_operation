# 初期艦のBlender兵装

3Dドックと海戦は、対象の兵装IDに対して同じモデルを読み込む。砲身と発射管を独立した部品にし、装備データの本数だけ配置する。1 m は船体と同じ0.045描画単位。正面はBlenderの+Y、ゲーム内のローカル−Z。保存済みの向きに合わせ、初期53.3 cmと艦種別61 cm発射管は90°と270°、その他の魚雷発射管は0°と180°で船体の前後方向になる。

## 資料で確認した数値

| 搭載先 | 口径 | 砲の全長 | 資料 |
| --- | ---: | ---: | --- |
| 駆逐艦主砲 | 127 mm | 6.483 m | [NavWeaps 三年式](https://www.navweaps.com/Weapons/WNJAP_5-50_3ns.php) |
| 巡洋艦主砲 | 203.2 mm | 10.310 m | [NavWeaps 三年式二号](https://www.navweaps.com/Weapons/WNJAP_8-50_3ns.php) |
| 戦艦主砲 | 460 mm | 21.130 m | [NavWeaps 九四式](https://www.navweaps.com/Weapons/WNJAP_18-45_t94.php) |
| 巡洋艦・戦艦副砲 | 127 mm | 5.284 m | [NavWeaps 八九式](https://www.navweaps.com/Weapons/WNJAP_5-40_t89.php) |

全長は砲尾を含む Gun Length oa を使い、砲塔内に入る部分もモデルに含めた。巡洋艦と戦艦の砲軸間隔はそれぞれ1.90 m、3.50 m。61 cm発射管は[九三式魚雷](https://www.navweaps.com/Weapons/WTJAP_WWII.php)の直径610 mm、全長9.0 mを参照した。

## 大戦期を参考にした甲板兵装

内径と連装数で形を決める。連装数が増すと架台や防盾が広がり、各銃口・砲口・管口の内径は変わらない。外形は既存のBlender部品とThree.jsで独自に造形した。参考資料の画像・モデルは使用していない。実在しない組み合わせや寸法不明の箇所はゲーム用の推定形状。

- 通常副砲は76・88 mmが[後部開放式](../src/game/rendering/open-secondary.ts)。100〜140 mmは[八九式](https://www.navweaps.com/Weapons/WNJAP_5-40_t89.php)を参考にした防盾付き高角砲。それより大型は[三年式15.5 cm砲](https://www.navweaps.com/Weapons/WNJAP_61-60_3ns.php)を参考にした砲塔で、152 mm以上は測距儀付き。砲身長はゲームの設定を優先する。
- [機銃・機関砲](../src/game/rendering/aa-mount.ts)は[20 mmエリコン](https://www.navweaps.com/Weapons/WNUS_2cm-70_mk234.php)のドラム弾倉、[九六式25 mm](https://www.navweaps.com/Weapons/WNJAP_25mm-60_mg.php)の箱型弾倉、[40 mmボフォース](https://www.navweaps.com/Weapons/WNUS_4cm-56_mk12.php)の水冷部とクリップ給弾を参考にした。内径未指定の重対空砲は57 mm相当。戦艦の初期連装機銃のうち大型煙突に近い左右の一組は、張り出しを避けて1マス後方へ移した。
- [魚雷発射管](../src/game/rendering/torpedo-mount.ts)は単装〜五連装。610 mm以上の三連装以上は[九二式の飛沫防盾](https://www.bulletpicker.com/pdf/USNTMJ-200D-01-3.pdf#page=3)、610 mm未満の四・五連装は[米海軍の五連装発射管](https://www.destroyers.org/tcs-ships/ordnance-photos-and-articles/the-21-in-quintuple-mk-14-and-mk-15-torpedo-tubes/)の円筒防盾を参考にした。その他は操作輪が露出する。内径未指定の特殊・対潜魚雷は弾体と同じ610 mm相当。

## 推定値とゲーム独自仕様

通常主砲は[砲の諸元](../src/game/simulation/gun-profiles.ts)と連装数で[大戦期風の砲塔](../src/game/rendering/wartime-housing.ts)を組み立てる。砲身・防水布は既存のBlender部品、砲塔は水平断面をつないだ自作のThree.jsモデル。艦種にかかわらず同じ構成には同じ形状を使う。

- 内径140 mm以下は[三年式12.7 cm砲](https://www.navweaps.com/Weapons/WNJAP_5-50_3ns.php)の単装・連装を参考に、背の高い防盾、照準覆い、丸いハッチを設けた。
- 140 mm超〜280 mmは[三年式二号20.3 cm砲](https://www.navweaps.com/Weapons/WNJAP_8-50_3ns.php)を参考に、側面の測距儀と天蓋の通風口を設けた。
- 280 mm超は傾斜した前面装甲と測距儀を備える。四連装は[英国35.6 cm Mark VII](https://www.navweaps.com/Weapons/WNBR_14-45_mk7.php)を参考に左右二門ずつを組にした。430 mm以上の三連装などは[九四式46 cm砲](https://www.navweaps.com/Weapons/WNJAP_18-45_t94.php)を参考に、前面の傾斜を強め、天蓋を絞った。

形状の境界、装甲の角度、窓やハッチの配置、5〜7連装などの架空構成はゲーム用の推定。従来の実寸モデルには上表の全長を使い、開発砲は内径と砲身長の口径倍数から全長を求める。旧式ポンド砲の内径は造形用の推定値。

[特殊兵器](../src/game/rendering/energy-mount.ts)はThree.jsの基本形状を組み合わせた自作モデル。電磁砲は平行レール・固定帯・冷却口、レーザーはジンバル・照射レンズ・追尾センサー、粒子砲は環状の加速部を持つ。実在の装置を採寸したものではない。新規の外部素材は使用しない。

発射管全長9.60 m、管軸間隔0.89 m、砲塔の外形と砲尾位置、12.7 cm砲の軸間隔、装甲や覆いの形状は造形上の推定値。ゲームでは戦艦にも魚雷とミサイルを搭載する。基数と搭載位置は遊びやすさを考慮したゲーム用の構成。初期艦以外の装備は同じIDなら同じモデルを使い、対象外の装備は既存モデルを使う。

自由配置は既存の占有マスに加え、ドックと同じ組み立て処理で砲塔・砲台、各砲身、発射台、各発射管の外接直方体を測る。設計図には船体の前後と左右それぞれの縮尺で投影し、甲板の反り・砲台高・向き・連装数を反映する。戦艦の多段艦橋と大型煙突は基部の各段も判定に含む。赤い枠は干渉箇所を示す。以前の設計に干渉があれば、出撃前に移動・回転・高さ変更が必要になる。

設計時の判定は配置した向きで行う。戦闘では出撃時に船体を除く甲板上の構造物と兵装を測定し、主砲・副砲・対空砲ごとに旋回途中の干渉を判定する。艦橋・煙突のメッシュを複数の箱に分け、旋回する砲塔・砲身は向きと高さを持つ箱として扱う。外接直方体で判定するため、傾斜した装甲の角などでは実際の表面に隙間があっても配置できない場合がある。

旋回の更新は毎秒30回。ゲーム上の旋回速度は主砲が毎秒2ラジアン、副砲と対空砲が毎秒4ラジアン。最短方向で干渉する手前まで進み、逆方向への自動迂回はしない。手動の射撃指示は旋回待ちのため最大2秒保持する。照準できない砲は射撃せず、弾薬も消費しない。魚雷発射管とミサイル発射機は固定の障害物として扱う。

射程・装填・散布界には既存のゲーム用兵装データを使う。戦艦の初期主砲は40.6 cmから46 cmに変わり、既存の装填時間4.5秒で30秒間に初弾込み7斉射となる。従来の40.6 cmは3.6秒で9斉射。

## 再生成

プロジェクト用に独自生成したメッシュ。外部の3D素材や画像は使用していない。次の操作は編集用の `assets/blender/armament-kit.blend` とゲーム用の `src/game/rendering/assets/armament-kit.json` を上書きする。船体の組み立て見本とは別ファイルで、ゲームの初期兵装は `weapon-catalog.ts` と `default-armament.ts` が決める。

```powershell
uv run --python 3.11 --with bpy==4.5.0 python scripts/blender/build_armament.py
npm test -- tests/unit/metric-armament.test.ts tests/unit/default-armament.test.ts tests/unit/naval-tactics.test.ts
```
