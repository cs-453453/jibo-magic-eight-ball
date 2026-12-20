# Development

## Package

Run this from the repository root. The ZIP is flat, with `manifest.json` at the top:

```sh
zip jibo-magic-eight-ball.zip manifest.json icon.png README.md package.json index.html index.js game.js yes.png no.png
```

`DEVELOPMENT.md` and `banner.png` stay out of the ZIP. The Store reads the banner from the release tag.

The BEam asset-pack format follows [Still Alive](https://github.com/ZaneThePython/StillAlive).

## Banner

`banner.png` (1600x900) is drawn by `node tools/make-banner.mjs --fonts <dir>`. It needs:

- Playwright with Chromium (`npm install playwright && npx playwright install chromium`); pass `--playwright <path to node_modules/playwright>` if it is installed elsewhere;
- a licensed copy of Proxima Nova, as BEacon uses it, with `ProximaNova-Bold.otf`, `ProximaNova-Semibold.ttf` and `ProximaNova-Regular.ttf` in `<dir>`. The font only renders the text; it is not shipped.

`--turn <degrees>` turns the 8 on the ball's disc clockwise (default 8) and `--out <file>` writes somewhere else. The ball is painted like the one on the answer screen. The tool packs the PNG losslessly: same pixels, no alpha channel, and the PNG filter and deflate level 9 that give the smallest file.
