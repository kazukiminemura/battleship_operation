# 戦闘開始時の作戦指示

AivisSpeech Engine 1.3.1 で、[阿井田 茂](https://hub.aivis-project.com/aivm-models/47e53151-a378-46f3-abee-ce13aa07feb1)（CV 古山キリヲ）のノーマル音声を合成。モデルは v1.0.0、ライセンスは ACML 1.0。音声モデル自体は同梱しない。

[orders.json](orders.json) の objective は作戦説明と共通の字幕、text は読み上げ用の台詞。各 id に対応する MP3 を生成し、目的と達成条件が一致する海域で共有する。音声はモノラル、24 kHz、80 kbps。通常プレイにエンジンのインストールは不要。

## 再生成

上記モデルを導入した AivisSpeech Engine を起動し、Python と PyAV（生成時 v19.0.1）を用意してリポジトリのルートで実行する。接続先の既定値は http://127.0.0.1:10101 。変更には環境変数 `AIVIS_ENGINE_URL` を使う。

```powershell
python scripts/generate_aivis_orders.py
```

一部だけを生成する場合は末尾に `boats convoy` のように id を指定する。台詞の変更後は `npx vitest run tests/unit/mission-announcement.test.ts` で全海域との対応を確認する。
