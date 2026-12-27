# 艦載兵装の射程

設計・研究・戦闘では1座標単位を1mとして同じ射程を使う。海域の一辺は96km。長射程兵器の上限は対角線を切り上げた135,765m。自動射撃には別途索敵と射角の条件がある。弾速と装填間隔はゲーム内時間に合わせている。

## 系統別資料

- [通常主砲と超大口径砲](main-gun-ranges.md)
- [旧式砲・光学・粒子・特殊兵装](special-weapon-ranges.md)
- [機銃・対空砲・ミサイル・噴進砲](air-weapon-ranges.md)
- [魚雷・爆雷・機雷](undersea-weapon-ranges.md)

## 副砲・小型艦砲

[射程設定](../src/game/data/weapon-range.ts)は同じ砲弾の連装数や搭載位置によって変わらない。機銃の迎撃距離と艦砲の対水上最大射程は区別する。次の実例を口径ごとの代表値として使う。

|対象|射程|採用根拠|
|---|---:|---|
|30mm パルス機銃|4,000m|[Bushmaster II](https://www.navweaps.com/Weapons/WNUS_30mm_BushmasterII.php) の最大射程を流用|
|40mm 小艇砲・疾風後部砲|10,076m|[Bofors L/60](https://navweaps.com/Weapons/WNUS_4cm-56_mk12.php) の42度の射表|
|76mm 巡視艇・疾風・速射砲|16,000m|[76mm/62](https://www.navweaps.com/Weapons/WNUS_3-62_mk75.php) の45度の一例|
|88mm 速射砲・バルカン砲|11,950m|[独 SK C/35](https://www.navweaps.com/Weapons/WNGER_88mm-45_skc35.php) の30度の射表|
|102mm 速射砲・ガトリング砲|18,150m|[英 Mark XVI](https://www.navweaps.com/Weapons/WNBR_4-45_mk16.php) の45度の射表|
|114mm 速射砲|22,000m|[英 Mark 8](https://www.navweaps.com/Weapons/WNBR_45-55_mk8.php) の通常弾|
|155～280mm AGS|44,000m|[米155mm AGS](https://www.navweaps.com/Weapons/WNUS_61-62_ags.php) の弾道弾計画値。弾薬開発は中止。架空口径も同じ弾種を仮定|

その他の副砲には通常主砲の同口径の値を使う。100mmは65口径、127mm両用砲は40口径、127mm速射砲は50口径、152mm速射砲は55口径。架空の多銃身砲は同口径の単砲を参考にした。雪村の雪玉は127mm両用砲、マシュマロは40mm小艇砲を基準にした推定値。

沿岸砲は152mm/45相当を基準とし、陸上施設の自動交戦には各砲台の警戒範囲が別途適用される。航空機の爆弾投下は機体の接近動作で決まる。

## 検証

[兵装テスト](../tests/unit/extended-weapons.test.ts)で販売兵装と艦船テンプレートの全IDに固有の射程または砲諸元があることを確かめる。飛行時間は射程を毎tickの速度で割って切り上げる。最後の移動量は残りの射程に制限する。命中・失効した弾はそのtickのイベント処理後、次の弾体更新で取り除く。
