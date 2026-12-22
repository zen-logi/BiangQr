# Biang

URLから、白黒の点がビャンビャン麺の「𰻞」に見えるQRコードを作るWebアプリです。

![白黒の字形。example.com に数字のフラグメントを追加した見本](docs/biang-art.png)

## 使い方

URLを入力または貼り付けると、プレビューが自動で更新されます。**PNG** または **SVG** を押すと画像を保存できます。入力欄を空にすると `https://example.com/` の見本に戻ります。

`http://` または `https://` で始まる、UTF-8で **120バイト以内** のURLを使えます。日本語にも対応しています。`#`、空白、バックスラッシュ、ユーザー名、パスワードを含むURLは使えません。

字形を作るため、入力URLの末尾に `#` と約1,600〜1,900桁の数字を加えて記録します。この[フラグメント](https://developer.mozilla.org/ja/docs/Web/URI/Reference/Fragment)によって表示が変わるサイトもあるため、使用前にリンク先を確認してください。

印刷時は周囲の白い余白を残し、実際の用紙と大きさで読み取りを試してください。[デンソーウェーブの読み取りに関する注意点](https://www.qrcode.com/howto/trouble.html)も参照してください。

## 仕組み

- [QArt Codes](https://research.swtch.com/qart) の考え方を参考に、バージョン19（93×93マス）、[誤り訂正レベルL](https://www.qrcode.com/about/error_correction.html)を使います。`src/qr/strokes.json` に「𰻞」の輪郭と誤り訂正符号の配置を考慮した数字列を2種類用意しています。
- `src/qr/art.ts` はURL、`#`、調整用の数字0〜4桁をバイトモードで、残りを数字モードで記録します。5バイトと数字12桁がともに40ビットを占めることを利用し、入力の長さが変わっても字画を作るビットの位置を保ちます。日本語などを含む場合はUTF-8を示すECI 26も加えます。
- エンコーダーが自動でマスク6を選んだ候補だけを採用します。どちらの候補でも字形を保てない場合はエラーを表示します。生成後にマスを書き換えたり、文字を重ねたりしません。
- 四辺に[4マス分の白い余白](https://www.qrcode.com/howto/code.html)を設けます。PNGは1マス8ピクセル、全体で808×808ピクセルです。縮小時や斜めからの撮影で読みにくい場合は、コードを大きく表示して正面からお試しください。

## 使用素材とライブラリ

- [Noto Sans CJK JP Regular](https://github.com/notofonts/noto-cjk) の「𰻞」の字形（[SIL OFL 1.1](public/glyph/OFL.txt)）
- [Project Nayuki QR Code generator](https://www.nayuki.io/page/qr-code-generator-library) の `@ribpay/qr-code-generator` 版（[MIT](public/licenses/qr-generator.txt)）
- [Phosphor Icons](https://phosphoricons.com/)（[MIT](public/licenses/phosphor.txt)）

QRコードは株式会社デンソーウェーブの登録商標です。
