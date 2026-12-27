# 対空兵装・ミサイル・噴進砲の射程

[射程表](../src/game/data/air-weapon-range.ts)はメートル単位。ゲームの汎用名に近い実例を選び、対空砲は迎撃に使える距離、誘導弾は公表射程を基準とした。長射程兵器の上限は海域の対角線を切り上げた135,765 m。自動射撃には別途目標の捕捉が必要で、射程は命中を保証しない。

## ミサイルと噴進砲の基本装填時間

設計と実戦は[戦闘用の兵装設定](../src/game/simulation/weapon-strategies.ts)を共有する。次の値は装填速度の補正前で、装填完了後の自動射撃待ちは含まない。

| 兵装 | 秒 |
|---|---:|
| 短距離SAM・艦対空SAM | 5 |
| 軽対艦ミサイル | 8 |
| 艦対艦ミサイル | 10 |
| 重対艦ミサイル・20cm 12連装噴進砲 | 12 |
| 長射程ミサイル・多弾頭ミサイルVLS | 15 |
| 巡航ミサイル・次元誘導ミサイル | 18 |
| 特殊弾頭ミサイルVLS・大型ミサイル | 20 |

## 機銃・対空砲・囮

連装数による射程の差は設けない。高度を含まない平面上で迎撃するため、対空高度を参考にした値はゲーム用の推定である。

| 対象 | 採用距離 | 根拠・推定 |
|---|---:|---|
| 20 mm 機銃、全方位15 mm | 910 m | [エリコン20 mm](https://navweaps.com/Weapons/WNUS_2cm-70_mk234.php) の手動照準時の実効距離。15 mm も同等と推定 |
| 25 mm 機銃、大和25 mm | 1,500 m | [九六式25 mm](https://www.navweaps.com/Weapons/WNJAP_25mm-60_mg.php) の有効高度3,000 mの半分を手動照準の目安とした |
| 30 mm 機銃、全方位25 mm | 2,000 m | [AK-630](https://navweaps.com/Weapons/WNRussian_30mm-54_ak-630.php) の照準射程4,000 mの半分を採用 |
| CIWS、機関砲・全方位20 mm | 1,500 m | [ファランクス](https://weaponsystems.net/system/508-20mm%20Mk%2015%20Phalanx) の対ミサイル実効距離の上端 |
| 中対空砲40 mm | 2,290 m | [ボフォースL/60](https://www.navweaps.com/Weapons/WNUS_4cm-56_mk12.php) のレーダー射撃指揮時 |
| 自動照準30、37、40 mm、防空速射砲 | 4,000、3,000、4,000、4,000 m | 30 mm はAK-630。37、40 mm と防空速射砲は[ボフォースL/70](https://weaponsystems.net/system/932-Bofors%20L/70) の実効距離3〜4 kmの範囲で設定 |
| 57 mm、重対空砲、大和127 mm | 7,600、7,600、9,400 m | [SAK-57](https://weaponsystems.net/system/1591-57mm%20Bofors%20SAK-57) と[八九式](https://navweaps.com/Weapons/WNJAP_5-40_t89.php) の対空高度を平面上の半径に転用 |
| 光子CIWS、パルスレーザーⅠ・Ⅱ | 3,000、4,000、6,000 m | 架空。CIWSの2倍、AK-630と同等、その1.5倍 |
| チャフⅠ・Ⅱ、囮魚雷発射機 | 1,000、2,000、1,000 m | [Chemring CCM216](https://www.chemring.com/~/media/Files/C/Chemring-V3/documents/countermeasures/2022%20datasheets/58611%20PDS.pdf) の展開距離。囮魚雷もゲーム上は同じ迎撃用途のためⅠ相当と推定 |

## 誘導弾

発射機の連装数やVLS自体が射程を決めるわけではない。発射機名しかない場合は下表の弾を搭載すると仮定した。

| 対象 | 基準 | 参考資料 |
|---|---:|---|
| 短距離SAM・対空発射機、複合防空・対空VLSⅠ・対空対潜VLS | 9、15 km | [RAM 初期型とBlock 2](https://weaponsystems.net/system/1602-RIM-116%20RAM) |
| 艦対空SAM、対空VLSⅡ | 50 km | [ESSM](https://missilethreat.csis.org/defsys/evolved-seasparrow-missile-essm/) |
| 軽対艦・疾風07・2連装、標準艦対艦・4連装・多目的発射機・多弾頭発射機・照明VLS | 40、70 km | [エグゾセ MM38、MM40](https://missilethreat.csis.org/missile/exocet/) |
| 重対艦、対艦VLSⅠ、多目的VLS、多弾頭VLS | 124 km | [ハープーン Block II](https://missilethreat.csis.org/missile/harpoon/) |
| 長射程、対艦VLSⅡ、特殊弾頭VLS、大型、次元誘導 | 180 km | [エグゾセ MM40 Block 3](https://missilethreat.csis.org/missile/exocet/) 相当。次元誘導など架空兵器にも海域上限を適用 |
| 巡航ミサイル | 1,600 km | [米海軍 TLAM-E](https://www.navy.mil/Resources/Fact-Files/Display-FactFiles/Article/2169229/tomahawk-cruise-missile/) を参考に海域上限を適用 |
| 対潜ロケットⅠ・拡散型、同Ⅱ・高速Ⅰ | 2.8、5.8 km | [RBU-2500](https://weaponsystems.net/system/1543-RBU-2500%2BSmerch)、[RBU-6000](https://weaponsystems.net/system/528-RBU-6000%20Smerch-2) |
| 高速対潜ロケットⅡ・対潜ミサイル発射機、対潜VLSⅠ・Ⅱ | 19、22 km | [RUR-5](https://weaponsystems.net/system/581-RUR-5%2BASROC)、[VL-ASROC](https://weaponsystems.net/system/1421-RUM-139%2BVL-ASROC) |

## 噴進砲・特殊投射兵装

- 12 cmは[日本海軍12 cm噴進砲](https://www.navweaps.com/Weapons/WNJAP_12cm_AA_Rocket.php)の時限信管設定の上端1,500 m。20 cmは[四式二十糎噴進砲](https://en.wikipedia.org/wiki/Type_4_20_cm_rocket_launcher)の2,500 mを参考にした。
- 28〜80 cmは20 cmを起点に、口径1 cmにつき125 mで3,500〜10,000 mに設定した。架空の大型機種を含むゲーム上の外挿である。
- 多弾頭噴進砲と集束爆弾発射機は[BM-21](https://weaponsystems.net/system/806-BM-21%20Grad)の標準弾相当の20 kmとした。
- 風船爆弾・大型風船爆弾は着点を指定する近距離投射物として扱い、20 cm噴進砲と同距離および2倍に設定した。史実の漂流距離とは異なる。
