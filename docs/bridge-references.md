# 第二次世界大戦期の艦橋

1939〜1945年の姿を基準にする。戦時の写真・識別図を優先し、大和の艦橋内部や測距儀は呉市海事歴史科学館の解説で補う。NHHC は米海軍歴史遺産司令部、IWM は英国帝国戦争博物館を指す。

## 小型艦橋・駆逐艦

| 国 | 参考艦と資料 | 造形の手掛かり |
| --- | --- | --- |
| 日本 | [吹雪型の側面図](https://www.combinedfleet.com/shinon_t.htm)・[特型駆逐艦の比較用写真、響、1941年12月10日](https://commons.wikimedia.org/wiki/File%3AHibiki_II.jpg) | 吹雪型を基本に、中段を絞って上の操舵室を張り出させる。背後に立つ前檣と閉鎖式操舵室の上の露天部を分ける。 |
| 米国 | [フレッチャー級、第二次大戦期の艦橋比較](https://www.abbot.us/fletcher/) | 前面が湾曲した背の高い型と、低く角張った型がある。グレードで操舵室の平面形を変える際の参考。 |
| 英国 | [トライバル級アシャンティ、1942年2月6日、IWM A 7512](https://commons.wikimedia.org/wiki/File%3AHMS_Ashanti.jpg) | 幅のある艦橋上端と、その後ろの前檣を別の輪郭にする。上端の囲いは薄く見せる。 |
| ドイツ | [1936A型、Z23〜Z30、米海軍情報局の1942年7月識別図集](https://www.history.navy.mil/content/history/nhhc/research/library/online-reading-room/title-list-alphabetically/m/master-drawings-german-vessels.html) | 駆逐艦の欄にある Z.1936A の側面を参照。低い艦橋の上に小さな指揮所を載せ、前檣までの段差を見せる。 |

## 大型艦橋・巡洋艦

| 国 | 参考艦と資料 | 造形の手掛かり |
| --- | --- | --- |
| 日本 | [高雄・愛宕、1938〜39年改装後の戦時識別図、NHHC NH 97770](https://www.history.navy.mil/our-collections/photography/numerical-list-of-images/nhhc-series/nh-series/NH-97000/NH-97770.html) | 前部に大きな塊を作り、観測所や見張り台が途中の階から張り出す輪郭を残す。 |
| 米国 | [ボルティモア、1944年10月18日、NHHC NH 91462](https://www.history.navy.mil/content/history/nhhc/our-collections/photography/numerical-list-of-images/nhhc-series/nh-series/NH-91000/NH-91462.html) | 低層の広い甲板と、上に突き出る射撃指揮装置の幅の差を強調する。 |
| 英国 | [タウン級シェフィールド、1941年10月28日、IWM A 6163](https://commons.wikimedia.org/wiki/File%3AHMS_Sheffield_%28C24%29_underway_in_Scapa_Flow_1941.jpg) | 前面に幅のある段を取り、前檣と艦橋の高さを分ける。ベルファストの戦後改装を含む保存時の見取り図は除外する。 |
| ドイツ | [アドミラル・ヒッパー、1942年頃、NHHC NH 71398](https://www.history.navy.mil/our-collections/photography/numerical-list-of-images/nhhc-series/nh-series/NH-71000/NH-71398.html) | 幅広い下部の艦橋から細い塔が立ち、頂部が再び広がる側面を目安にする。 |

## 戦艦用艦橋

| 国 | 参考艦と資料 | 造形の手掛かり |
| --- | --- | --- |
| 日本 | [大和、呉市海事歴史科学館の解説](https://yamato-museum.com/press/wp-content/uploads/tk_2013.pdf#page=2) | 塔状の前檣楼に昼戦・夜戦の観測所や防空指揮所をまとめ、頂部の15m測距儀を左右に長く張り出させる。 |
| 米国 | [アイオワ、1944年12月、NHHC 80-G-K-15631](https://www.history.navy.mil/our-collections/photography/us-navy-ships/battleships/iowa-bb-61/80-G-K-15631.html) | 艦橋前面の張り出しと後方の高い指揮装置を段違いに配置する。戦後の電子装備は除外する。 |
| 英国 | [キング・ジョージ5世、1941年、英海軍撮影・IWM所蔵](https://commons.wikimedia.org/wiki/File%3AHMS_King_George_V_in_1941.jpg) | 箱形の艦橋と左右に張り出す甲板を主な輪郭にして、頂部に小さな指揮所を置く。 |
| ドイツ | [ビスマルク、後部射撃指揮所](https://www.kbismarck.com/photo039.html) | 回転式の指揮所に10.5m測距儀と矩形の FuMO 23 アンテナが付く。後部を低くしても横長の測距儀を残す。 |

## 設計図と3Dの読み方

国名のない初期装備3種は吹雪型・高雄型・大和型に合わせる。国別の研究装備175種は前艦橋と後艦橋を含む。後部は低い指揮所を基本とし、見張り台や測距儀のシルエットで見分ける。

各行の右欄はゲーム用の造形方針。国を代表する一例を選び、同じ縮尺で違いが読めるよう高さや張り出し量を調整する。ローマ数字とギリシャ文字はゲーム内の研究段階を表す。段数や艤装の組み合わせは、個艦の改装年や実測図に一対一では対応しない。

写真・図版は参照に限り、ゲームには収録しない。輪郭は [共通の形状データ](../src/game/data/bridge-shape.ts) で定義し、[3Dモデル](../src/game/rendering/national-bridge.ts) と [一覧用の簡略図](../src/designer/NationalBridgeDrawing.tsx) を生成する。配置図の上面・側面には [3Dモデルの投影](../src/designer/drawing-frame.ts) を使う。
