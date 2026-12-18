# Development

## Package

Run this from the repository root. The ZIP is flat, with `manifest.json` at the top:

```sh
zip -r jibo-magic-eight-ball.zip manifest.json icon.png README.md LICENSE package.json index.html index.js game.js settings.js answer
```

`python3 tools/package.py` builds the same ZIP into `dist/` without `zip`, checks the versions and the icon size, and prints the sha256.

`DEVELOPMENT.md`, `banner.png`, `tests/` and `tools/` stay out of the ZIP. The Store reads the banner from the release tag.

The BEam asset-pack format follows [Still Alive](https://github.com/ZaneThePython/StillAlive).

## Tests

```sh
node --test tests/*.test.mjs
```

The answer screens use PIXI 4.6.2 and the tests use fakes for it; the robot runs Node 6, so keep the skill's code to ES2015.
