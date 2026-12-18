# Development

## Package

Run this from the repository root. The ZIP is flat, with `manifest.json` at the top:

```sh
zip jibo-magic-eight-ball.zip manifest.json icon.png README.md package.json index.html index.js game.js yes.png no.png
```

`DEVELOPMENT.md` and `banner.png` stay out of the ZIP. The Store reads the banner from the release tag.

## Icon

`icon.png` is drawn by `node tools/make-icon.mjs` (needs Playwright with Chromium; pass the path to `node_modules/playwright` if it is installed elsewhere). The ball itself is the menu button, so keep the icon and `buttonColor` in `manifest.json` together.

The BEam asset-pack format follows [Still Alive](https://github.com/ZaneThePython/StillAlive).
