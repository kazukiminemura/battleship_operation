# 第二次世界大戦期の煙突とゲーム内の形状

[米海軍の艦艇識別手引き『Ship Shapes』](https://www.history.navy.mil/content/history/nhhc/research/library/online-reading-room/title-list-alphabetically/s/ship-shapes-anatomy-and-types-of-naval-vessels.html)を参考に、煙突の傾き、胴の太さ、上端の覆いを見分ける手掛かりにした。下表の艦は各系統の参考例で、同じ国の全艦に共通する特徴とは限らない。写真・図版は観察にのみ使用し、形状はコードで生成する。

## 小型煙突

| 国 | 実艦・資料で確認する箇所 | ゲームでの表現 |
| --- | --- | --- |
| 日本 | [暁型](https://naval-encyclopedia.com/ww2/japan/akatsuki-class-destroyer.php?amp=1)は前煙突が細い。[響の1941年の写真](https://commons.wikimedia.org/wiki/File%3AHibiki_II.jpg)で前後を比較できる。 | 細身の楕円形を艦尾へ傾け、上端に縁を付ける。 |
| 米国 | [フレッチャー級の識別資料](https://www.ibiblio.org/hyperwar/USN/ref/ONI/ONI-54/ONI-54-R-Sup4/ONI-54-R-Sup4.pdf#page=37)には幅のある後傾した煙突が2基ある。[第2煙突の近景](https://www.history.navy.mil/our-collections/photography/numerical-list-of-images/nhhc-series/nh-series/80-G-K-06000/80-G-K-6067.html)も参照。 | 丸みの強い胴に緩い後傾を付け、上端までほぼ同じ太さにする。 |
| 英国 | トライバル級の[アシャンティの1942年の写真](https://commons.wikimedia.org/wiki/File%3AHMS_Ashanti.jpg)と、[ズールーの後煙突を低くした改修記録](https://uboat.net/allies/warships/4428.html)を参照。 | 後煙突を手掛かりに背を抑え、側面をやや平たくする。 |
| ドイツ | [1936A型](https://naval-encyclopedia.com/ww2/germany/1936a-type-destroyers.php)は前方のボイラー4基の煙路を太い前煙突にまとめ、上端に覆いを付けた。 | 幅のある基部から立ち上げ、上端の覆いを艦尾側に絞る。 |

## 大型煙突

| 国 | 実艦・資料で確認する箇所 | ゲームでの表現 |
| --- | --- | --- |
| 日本 | [大和の1941年の公試写真](https://commons.wikimedia.org/wiki/File%3AYamato_sea_trials_1.jpg)では艦橋後方に太い煙突が1基あり、艦尾へ大きく傾く。 | 前後に長い裾から胴を絞り、頂部を後ろに張り出す。 |
| 米国 | [アイオワの米海軍識別図](https://www.ibiblio.org/hyperwar/NHC/NewPDFs/USN/ONI%20Recognition%20Manuals%20and%20other%20material/ONI%20FM.30-50.Recognition.Manual.Naval.Vessels.pdf#page=14)の側面図と上面図で、前後2基の輪郭を比較できる。 | 角を丸めた箱形の胴に薄い縁を付け、傾きを小さくする。 |
| 英国 | [キング・ジョージ5世級の米海軍識別資料](https://www.ibiblio.org/hyperwar/NHC/NewPDFs/USN/ONI%20Recognition%20Manuals%20and%20other%20material/ONI%20201.UK.Naval.Vessels.pdf#page=10)は、間隔が広く、背が高く側面の平たい煙突2基を識別点に挙げる。 | 平たい側面と直立に近い輪郭を強調し、上端を水平にする。 |
| ドイツ | [米海軍のドイツ艦識別資料](https://www.ibiblio.org/hyperwar/USN/ref/ONI/ONI-204/)でビスマルク級の単煙突を参照。[『Ship Shapes』の煙突比較](https://www.ibiblio.org/hyperwar/USN/ref/ONI/ONI-223/ONI-223.pdf#page=29)では大型ドイツ艦の覆いが目立つ。 | 太い胴の上に段を付け、出口が艦尾へ寄る大きな覆いを設ける。 |

## ゲーム内の配置とグレード

1部品は煙突1基分。実艦に煙突が2基ある場合も、ゲームでは個別に配置する。グレード I〜VII はゲーム独自の段階で、実艦の建造順や改装年とは対応しない。

[形状定義](../src/game/data/funnel-shape.ts)では、I〜II、III〜V、VI〜VII の3段階で配置枠を設定する。マス数は艦幅方向 × 艦首尾方向で、船体への収まりと操作性を基準にした。隣接グレードで同じ枠を使う場合も、高さ、傾き、胴の輪郭を変える。補強帯、配管、開口部の仕切りはグレードの識別用に簡略化した。[重量・排煙能力](../src/game/data/exhaust.ts)は同じ大きさとグレードなら各国共通とする。
