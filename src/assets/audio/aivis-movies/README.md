# 作戦間ムービーの日本語ナレーション

[各編の字幕](../../../game/data/campaign-movies.ts)を AivisSpeech Engine 1.3.1 で合成した本作用の音声。話者は[阿井田 茂](https://hub.aivis-project.com/aivm-models/47e53151-a378-46f3-abee-ce13aa07feb1)（CV 古山キリヲ）、Calm、スタイルID 1310138977。[作戦説明](../aivis-briefing/README.md)と同じ ACML 1.0 の音声モデルを使用。

0.2秒、4.7秒、9.7秒から各カットの字幕を読み上げる。音声は各14秒、24 kHzのモノラルMP3。残り3秒の作戦名表示ではBGMを通常音量に戻す。ムービーの順に [本作のオリジナル音源](../patrol/README.md) の night-patrol、northbound、thin-line、silent-bearing、undertow、daybreak を使う。

再生成には上記のモデルを入れた AivisSpeech Engine と Python の av、imageio-ffmpeg、numpy、soundfile が必要。エンジンをローカルで起動し、リポジトリ直下で `python scripts/generate_movie_narration.py` を実行する。出力先はこのフォルダーの movie-1.mp3 から movie-6.mp3。接続先は既定で `http://127.0.0.1:10101`、変更時は環境変数 `AIVIS_ENGINE_URL` を指定する。
