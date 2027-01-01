# GitHub Pagesへの公開

公開URL: https://kazukiminemura.github.io/battleship_operation/

GitHubの Settings → Pages → Source は **GitHub Actions** に設定します。
`main` にプッシュしても自動では公開されません。
公開するときは GitHub の Actions → Deploy game to GitHub Pages → Run workflow で
対象ブランチを選び、手動で実行します。テストとビルドが成功すると `dist` だけを公開します。
ソースの `main / (root)` をそのまま公開する方式ではゲームは動作しません。

公開用ビルド・ローカル確認:

```sh
npm run build -- --mode pages
npm run preview -- --mode pages
```

確認URLは `http://localhost:4173/battleship_operation/` です。
`pages` モードでは画像・音声・スクリプトの参照先が `/battleship_operation/` 配下になります。
通常の `npm run dev` は従来通り `/` を使います。

Actionsの成功だけでなく、公開ページでタイトル→設計→出撃まで確認してください。
古い画面が残る場合は再読み込みしてください。
