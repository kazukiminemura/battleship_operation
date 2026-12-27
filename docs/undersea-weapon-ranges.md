# 魚雷・爆雷・機雷の射程

[射程表](../src/game/data/undersea-weapon-range.ts)は魚雷枠の43種を対象とする。単位はm。魚雷は航走距離、爆雷は投射距離、機雷は敷設点までの距離を扱う。効果半径やソナーの探知距離は別の値。複数の雷速がある場合は選んだ型の最長設定を採用した。ゲーム内の速度や誘導方式には実物と異なる部分がある。

## 通常魚雷の基本装填時間

53.3cm標準魚雷は15秒、61cm重魚雷の駆逐艦用と巡洋艦用は18秒、戦艦用は20秒。設計と戦闘は[共通の秒数](../src/game/data/default-armament.ts)を使用する。同じ兵装を搭載した敵艦・僚艦にも適用する。自艦では装填速度の強化が適用され、自動射撃時は装填完了後に指揮値に応じた待ち時間が加わる。

## 実在兵器から採った代表値

| ゲーム内の兵装 | 射程m | 比較対象と資料 |
|---|---:|---|
| 53.3cm 標準 | 7,000 | [九二式、28〜30ノット](https://www.navweaps.com/Weapons/WTJAP_WWII.php) |
| 61cm 重魚雷3種 | 15,000 | [九〇式、35ノット](https://www.navweaps.com/Weapons/WTJAP_PreWWII.php) |
| 45・53.3・61cm 酸素 | 5,500・12,000・40,000 | [九七式・九五式一型・九三式一型](https://www.navweaps.com/Weapons/WTJAP_WWII.php)。九三式は36〜38ノット時。48〜50ノット時には20,000m |
| 32.4・48.3・53.3cm 誘導 | 7,300・13,650・32,000 | [米海軍 Mk 46 Mod 5・Mk 45・Mk 48 Mod 0](https://www.navweaps.com/Weapons/WTUS_PostWWII.php)。Mk 48 は55ノット時の非公式推定 |
| 対潜誘導魚雷・改良型 | 5,490・7,300 | [Mk 44・Mk 46 Mod 5](https://www.navweaps.com/Weapons/WTUS_PostWWII.php) |
| 爆雷投射機・重爆雷投射機 | 250・910 | [英海軍 Squid・Limbo](https://www.navweaps.com/Weapons/WAMBR_ASW.php)。前方投射式を参考に、ゲームでは艦尾投射に転用 |
| 噴進爆雷砲 | 5,800 | [RBU-6000](https://www.kchf.ru/arms/rbu/rbu6000.htm) |

## 推定値と架空兵器

| 兵装 | 射程m | 設定の根拠 |
|---|---:|---|
| 56cm 標準 | 10,000 | 53.3〜61cmの標準魚雷を口径で線形補間して千m単位に丸めた |
| 68〜100cm 標準 | 20,000 | [八年式二号、27ノット](https://www.navweaps.com/Weapons/WTJAP_PreWWII.php)を大型通常魚雷の共通基準にした |
| 32.4・48.3・56cm 酸素 | 4,000・8,000・22,000 | 32.4cmは45cmの射程を口径比で縮小。ほかは前後の実在口径から線形補間し、千m単位に丸めた |
| 45cm 誘導 | 12,000 | 32.4〜48.3cmの誘導魚雷から口径で線形補間し、千m単位に丸めた |
| 68〜100cm 酸素・56〜100cm 誘導 | 40,000・32,000 | 推測で延伸せず各系列の最大参照口径に合わせた |
| 触発機雷敷設魚雷 | 12,900 | [Mk 67 自走機雷の約8マイル](https://www.usni.org/magazines/proceedings/2023/december/mine-warfare-could-be-key)を陸マイルとして換算、百m単位で丸めた |
| 機雷投射機・誘導・時限 | 910 | 短距離投射用に Limbo の投射距離を流用 |
| 超音速魚雷 | 7,000 | [高速魚雷 Shkval 初期型の推定値](https://navweaps.com/Weapons/WTRussian_post-WWII.php)。名称の「超音速」は架空設定 |
| 特殊弾頭・光子・量子・雪樽 | 13,650・32,000・40,000・5,490 | 特殊弾頭は Mk 45、光子は大型誘導魚雷、量子は九三式、雪樽は短距離の Mk 44 に合わせた |
