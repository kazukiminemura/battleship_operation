# 通常主砲の最大射程

一辺96kmの戦闘海域で1mを1座標単位とする。下表の数値はNavWeapsの対水上射表から採用した代表値で、各砲名から原資料を確認できる。弾種・装薬・砲塔の仰角制限が異なるため、口径が大きいほど遠くへ届くとは限らない。例えば25.4cm砲の基準は仰角30度の旧式砲である。最大射程は命中を保証しない。

| 口径mm / 砲身長 | 資料 | 仰角 | 最大射程m |
|---|---|---:|---:|
| 100/45 | [仏 Mle 1930](https://www.navweaps.com/Weapons/WNFR_39-45_m1930.php) | 45° | 15,900 |
| 100/55 | [仏 Mle 1945](https://www.navweaps.com/Weapons/WNFR_39-55_m1945.php) | 45° | 17,260 |
| 100/65 | [日 九八式](https://www.navweaps.com/Weapons/WNJAP_39-65_t98.php) | 45° | 19,500 |
| 127/40 | [日 八九式](https://www.navweaps.com/Weapons/WNJAP_5-40_t89.php) | 45° | 14,800 |
| 127/50 | [日 三年式](https://www.navweaps.com/Weapons/WNJAP_5-50_3ns.php) | 45° | 18,380 |
| 140/50 | [日 三年式](https://www.navweaps.com/Weapons/WNJAP_55-50_3ns.php) | 35° | 20,574 |
| 152/45 | [英 Mk XIIB](https://www.navweaps.com/Weapons/WNBR_6-45_mk12.php) | 40° | 19,660 |
| 152/50 | [英 Mk XXIII](https://www.navweaps.com/Weapons/WNBR_6-50_mk23.php) | 45° | 23,300 |
| 152/55 | [伊 1934・1936型 徹甲弾](https://www.navweaps.com/Weapons/WNIT_6-55_m1936.php) | 45° | 25,740 |
| 155/60 | [日 三年式](https://www.navweaps.com/Weapons/WNJAP_61-60_3ns.php) | 45° | 27,400 |
| 203/50 | [日 三年式二号](https://www.navweaps.com/Weapons/WNJAP_8-50_3ns.php) | 45° | 29,400 |
| 254/45 | [露 ポベーダ](https://www.navweaps.com/Weapons/WNRussian_10-45_m1891.php) | 30° | 20,486 |
| 280/52 | [独 SK C/28（実口径283mm）](https://www.navweaps.com/Weapons/WNGER_11-52_skc28.php) | 40° | 36,475 |
| 305/50 | [米 Mk 8](https://www.navweaps.com/Weapons/WNUS_12-50_mk8.php) | 45° | 33,626 |
| 356/45 | [日 四一式](https://www.navweaps.com/Weapons/WNJAP_14-45_t41.php) | 43° | 35,450 |
| 381/42 | [英 Mk I 通常装薬・概算](https://www.navweaps.com/Weapons/WNBR_15-42_mk1.php) | 30° | 29,260 |
| 381/50 | [伊 1934型 徹甲弾](https://www.navweaps.com/Weapons/WNIT_15-50_m1934.php) | 35° | 42,260 |
| 406/45 | [米 Mk 6 徹甲弾（45度近傍の射表）](https://www.navweaps.com/Weapons/WNUS_16-45_mk6.php) | 45.37° | 33,741 |
| 406/45 | [米 Mk 6 榴弾系](https://www.navweaps.com/Weapons/WNUS_16-45_mk6.php) | 45° | 36,741 |
| 406/50 | [米 Mk 7 徹甲弾](https://www.navweaps.com/Weapons/WNUS_16-50_mk7.php) | 45° | 38,720 |
| 410/45 | [日 三年式](https://www.navweaps.com/Weapons/WNJAP_161-45_3ns.php) | 43° | 38,725 |
| 457/40 | [英 Mk I 通常装薬](https://www.navweaps.com/Weapons/WNBR_18-40_mk1.php) | 45° | 33,740 |
| 460/45 | [日 九四式 徹甲弾](https://www.navweaps.com/Weapons/WNJAP_18-45_t94.php) | 45° | 42,030 |

## ゲームでの推定と適用範囲

- [射程データ](../src/game/data/main-gun-range.ts)では、同一口径で資料がある砲身長の間を直線補間する。範囲外は最も近い基準に対し、砲身長の差を120で割った割合を加減する。初期10cm/30は13,913mの推定値。
- 43.2cmは41cmと46cmから補間。46cm超の架空設計は同じ砲身長の46cm砲を基準に、口径比の0.35乗を乗じる。これらはゲーム用の推定である。
- 設計用主砲、従来の対応砲、同型の敵主砲で値を共有する。巡視用20.3cm砲と試験用50cm砲にも同じ計算を適用する。[副砲・小艇砲など各系統の資料](weapon-ranges.md)に専用値をまとめた。
- 砲弾の速度は既存のゲーム内時間で計算し、最大飛行時間を射程に合わせる。10km超の主砲は1kmを超えると散布角を距離kmの平方根で割る。敵主砲の照準誤差には3kmを超えた距離の1.5%を加え、長距離の一斉射撃で静止中の防衛目標に命中が集中するのを抑える。
