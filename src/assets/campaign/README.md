# 作戦間ムービーの船体

本作専用のオリジナル素材。プロジェクトの利用条件に従う。外部のモデル、テクスチャ、映像は使用しておらず、追加の第三者帰属表示は不要。

| 画像 | Blenderのモデル | 場面 |
| --- | --- | --- |
| passage.png、harbor.png、home.png | [定期船](../../../scripts/blender/build_movie_ferry.py) | 宮古の夜、欠航中の港、帰港船団 |
| flagship.png、screen.png | [戦艦・巡洋艦](../../../docs/blender-battleship.md) | 紀伊水道の艦隊 |
| rescue.png | 同じ資料の駆逐艦 | 玄界灘の捜索 |

Blender 5.3.1 の Cycles で各艦の喫水線より上を透過画像に描画。船体の基準位置は画像上の (512, 384)。[海面と船の移動](../../game/ui/movie-sea.ts)、[無線機などのカット](../../game/ui/movie-insert.ts)は本作の Canvas 描画で合成する。[日本語ナレーションとBGM](../audio/aivis-movies/README.md)はゲーム内のボイスと音楽の音量設定に従う。

リポジトリ直下で次を実行する。先に手作業で変更したファイルを退避すること。1行目は定期船の .blend を、2行目はこのフォルダーの6枚を再生成する。

```powershell
blender --background --factory-startup --python-exit-code 1 --python scripts/blender/build_movie_ferry.py
blender --background --factory-startup --python-exit-code 1 --python scripts/blender/render_movie_fleet.py
```
