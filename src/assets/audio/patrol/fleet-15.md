# 追加サウンドトラック「外洋艦隊」

15曲とも本作用に OpenAI Sound で生成したインスト曲。参考動画の録音や外部のサンプルは使用していない。利用条件は OpenAI の出力に関する利用規約に従う。

FFmpegで末尾の無音を整理し、表のゲインを適用。ピークをリミッターで抑え、冒頭5 ms、末尾は準備・通常戦で550 ms、巡航・ボス交戦で180 msのフェードを適用した。48 kHzステレオ、libmp3lame品質2。BPMは生成時の指定値、LUFSは書き出したMP3の実測値。

|用途|曲名|ファイル|秒数|BPM|ゲイン dB|LUFS|
|---|---|---|---:|---:|---:|---:|
|出撃準備|乾ドック|[drydock.mp3](./drydock.mp3)|57.53|120|+3.6|-16.5|
|出撃準備|青図の余白|[blueprint.mp3](./blueprint.mp3)|72|100|+4.1|-16.6|
|作戦説明・巡航|鏡の海|[glass-sea.mp3](./glass-sea.mp3)|72|80|+6.1|-16.5|
|作戦説明・巡航|無音方位|[silent-bearing.mp3](./silent-bearing.mp3)|64|90|+6.1|-16.5|
|作戦説明・巡航|北上航路|[northbound.mp3](./northbound.mp3)|72|100|+6.3|-16.5|
|通常戦闘|赤方偏移|[red-shift.mp3](./red-shift.mp3)|72|160|+2.6|-16.5|
|通常戦闘|針路急変|[vector.mp3](./vector.mp3)|64|150|+3.8|-16.5|
|通常戦闘|鉄の雨|[iron-rain.mp3](./iron-rain.mp3)|72|120|-0.4|-16.5|
|通常戦闘|離岸流|[rip-current.mp3](./rip-current.mp3)|72|140|+7|-16.5|
|通常戦闘|防衛線|[thin-line.mp3](./thin-line.mp3)|75|128|+0.8|-16.6|
|通常戦闘|空を裂く火|[skyfire.mp3](./skyfire.mp3)|72|160|+3.8|-16.5|
|ボス交戦|深海の巨影|[leviathan.mp3](./leviathan.mp3)|80|96|+2.2|-16.5|
|ボス交戦|白い暴風|[whiteout.mp3](./whiteout.mp3)|72|160|+0.3|-16.5|
|ボス交戦|黒い軌道|[black-orbit.mp3](./black-orbit.mp3)|80|144|+8.9|-16.5|
|ボス交戦|最後の子午線|[last-meridian.mp3](./last-meridian.mp3)|84|160|+7|-16.5|
