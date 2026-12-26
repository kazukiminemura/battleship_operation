# Battleship Operation Docs

[変更箇所の早見表](./solid-refactoring.md#変更箇所の早見表) から、艦船設計・HUD・戦場描画・砲塔・僚艦・航空機・音声の実装と対応するテストを探せます。

この docs は、3D 海戦アクションと艦船設計を中核にした Web ゲームを、最初から検証しやすく作るための開発文書です。

参照したゲームは「鋼鉄の咆哮3 ウォーシップコマンダー」です。ただし本プロジェクトは既存作品の複製ではなく、以下の体験要素を抽象化して独自の Web ゲームとして実装します。

- プレイヤー艦と僚艦を編成してミッション海域へ出撃する
- 艦船、潜水艦、航空機、兵装、艦隊を設計・成長させる
- 海上、海中、航空、支援攻撃を含むリアルタイム戦闘を扱う
- ルート選択やミッション成否でキャンペーンが分岐する
- 巨大ボス、特殊兵器、修理、補給、二次災害などの戦闘イベントを扱う

## 文書構成

- [敵航空機の3Dモデルと飛行性能](./blender-aircraft.md)
- [全60海域の難度と比較結果](./campaign-balance.md)
- [作戦範囲と目標枠](./operation-bounds.md)

- [部位損傷・応急班・兵装の使い分け](./damage-control.md)
- [海域ごとの攻略と艦隊指揮](./operations.md)
- [艦歴・回収品・周回夜戦](./career.md)

- [キャンペーン](./campaign.md) — 全60話の航路と海岸線データの再生成

- [product-brief.md](./product-brief.md): ゲームの体験目標、スコープ、主要ループ
- [harness-engineering.md](./harness-engineering.md): ハーネスエンジニアリング方針
- [simulation-contracts.md](./simulation-contracts.md): シミュレーションの決定性、tick、乱数、イベント契約
- [solid-refactoring.md](./solid-refactoring.md): SOLID 原則に基づく責務分離とリファクタリング手順
- [test-strategy.md](./test-strategy.md): テスト階層、CI、ゴールデンリプレイ、E2E
- [data-and-fixtures.md](./data-and-fixtures.md): マスターデータ、fixture、シナリオデータ管理
- [roadmap.md](./roadmap.md): 実装ロードマップと検証ゲート

## 最初に守る原則

1. ゲームロジックは描画から分離する。
2. 戦闘シミュレーションは seed と入力列から再現できる。
3. 兵装、艦船、ミッションはデータ駆動で定義する。
4. テストは「楽しいか」だけでなく「壊れた場所を特定できるか」を重視する。
5. Web ブラウザ差異、フレームレート差、入力遅延を前提にハーネスを用意する。
6. SOLID 原則に基づき、変更理由ごとに module を分ける。
