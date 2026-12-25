# ローカル版の音楽

指定された MediaHuman の Video フォルダ内の動画7本から、FFmpeg で音声のみを抽出した。原本は変更していない。タイトルと準備では同じ再生位置を引き継ぐ。通常戦では開始曲をステージごとに変え、以下の3曲を順に再生する。

|場面|動画の曲名|ローカルMP3|ゲイン|
|---|---|---|---:|
|タイトル・準備|Warship Gunner – Docks theme（x.mp4）|docks.mp3|−6.1 dB|
|作戦説明・巡航|Druna Skass I Theme|druna-skass.mp3|−4.2 dB|
|通常戦1|Night Raid|night-raid.mp3|−5.0 dB|
|通常戦2・ボス|Sturmwind Theme|sturmwind.mp3|−3.6 dB|
|通常戦3・ボス|Wirbelwind Theme|wirbelwind.mp3|−4.9 dB|
|ボス|Brillodein's Theme|brillodein.mp3|−4.4 dB|
|第30海域ボス|Muspelheim & Habakkuk's Theme|muspelheim.mp3|−7.4 dB|

2曲目以降の出典は動画名にある Naval Ops: Commander。ボスは第10海域が Sturmwind、第20海域が Wirbelwind。それ以外は第30海域を除いて、ステージ番号の1から Brillodein、Sturmwind、Wirbelwind、Brillodein の順を繰り返す。

音声の前後の無音を整理し、冒頭4 ms・末尾120 msのフェードを適用。libmp3lame 品質2で書き出した。実測の統合ラウドネスは−16.5〜−16.4 LUFS。

ローカル音源の再配布許諾と必要な帰属表示は未確認。音源は Git 管理外の `src/assets/audio/local/` に置く。通常の開発サーバーと通常ビルドはこのフォルダの音源を含むため公開しない。7曲が揃わない場合は標準曲で再生する。公開用の `npm run build -- --mode pages` はローカル音源を読み込まず、[標準の28曲](./patrol/README.md)を使う。
