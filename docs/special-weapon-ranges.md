# 旧式砲・特殊砲・特殊副砲の射程

[射程表](../src/game/data/special-weapon-range.ts)の数値は海面上の距離（m）。実在する砲にも型式・弾種・仰角で差がある。特殊兵装の多くは架空であり、公開された試験距離や計画値を基準にゲーム用の値を設定した。現実の対艦性能を示すものではない。

## 旧式砲

| 砲 | 射程 | 根拠 |
|---|---:|---|
| 68ポンド砲 | 3,310 m | [Warrior級の滑腔砲](https://naval-encyclopedia.com/industrial-era/1870-fleets/uk/warrior-class-ironclad.php?amp=1)の仰角15度、最大3,620ヤードに併記された値 |
| 90ポンド砲 | 3,492 m | 型式を特定できないため、両端の採用値を砲弾重量で直線補間し、3,310 + (3,658 − 3,310) × 22 / 42 を四捨五入。ゲーム用の推定 |
| 110ポンド砲 | 3,658 m | [豪州砲兵史協会のアームストロング7インチ後装砲](https://artilleryhistory.org/artillery_register_new/nsw/gun_paddington_110pdr_rbl_armstrong_gun.html)の4,000ヤードを換算 |

## 特殊副砲

| 兵装 | 射程 | 参考にした機材 |
|---|---:|---|
| 連射弓砲・重弩砲 | 183・460 m | [連弩](https://www.atarn.org/chinese/rept_xbow.htm)の最大200ヤードと[バリスタ](https://www.trimontium.co.uk/archive-item/ballista-replica-by-roman-military-research-society/)の約460 m |
| 火炎放射砲 | 110 m | [チャーチル・クロコダイル](https://ciar.org/ttk/mbt/afv_weapons_profile_pack/afv_weapons_profile_20__churchill_and_sherman_specials.pdf#page=13)の好条件での120ヤード |
| 放水砲・消火剤噴射砲 | 150・120 m | [韓国船級の消防船規則](https://www.krs.co.kr/KRRules/KRRules2022/data/DATA_OFFSHORE/english/gc15e000.pdf#page=45)の放水砲の区分を参照。消火剤は小さい方の値を代用。放射距離と搭載時の消火効果は独立 |
| 電波投射砲・広域電波投射砲 | 1,000・2,000 m | [英国防省の無線周波数指向性エネルギー兵器](https://www.gov.uk/government/news/british-soldiers-successfully-test-drone-killer-radiowave-weapon-for-first-time)の1 kmを採用し、架空の広域型は2倍 |

## 光学・粒子砲

[Rheinmetallの50 kWレーザー試験](https://cdn.pressebox.de/f/e4d47debbf72b120/attachments/0540589.attachment#page=1)で標的無人機を撃墜した2 kmを基準とする。試験の距離は最大射程を意味しない。[英国防省のDragonFireの説明](https://www.gov.uk/government/news/advanced-future-military-laser-achieves-uk-first)も実射程は非公開としている。

- 連射レーザーは基準の1倍、パルスは2倍。α〜εは順に1〜5倍。主砲の発展型は照射方式と研究段階により2〜7倍。
- ニュートリノビーム砲は3倍。架空の粒子・プラズマ・高出力ビーム主砲は4〜15倍。拡散型は近距離で複数の弾を放つ役割のため4倍に統一した。

## レールガン・超兵器

[米海軍研究局の初期構想](https://www.onr.navy.mil/media-center/news-releases/navy-begin-tests-electromagnetic-railgun-prototype-launcher)は50〜100海里。1海里を1,852 mとし、基本型は50海里（92,600 m）とした。これは開発目標であり、配備済み艦の射撃実績ではない。

- 小型・閃光は25・40海里、砲塔型・対宙は60・70海里と推定。試製レールキャノンは100海里相当を戦闘海域の対角距離に制限した。
- 架空の重力砲・光子榴弾砲・波動砲は同じ研究系統の電磁レールガン・砲塔型・試製レールキャノンをそれぞれ基準とした。
