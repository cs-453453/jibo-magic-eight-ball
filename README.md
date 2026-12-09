# Magic Eight Ball for Jibo

Ask Jibo a yes-or-no question. He gives a little wiggle, displays one of 20 answers, and gives you four seconds to read it before asking if you want to try again. Say **Yes** or **No**, or tap either button. Swipe down to leave at any time.

## Install on BEam

Requires 5x1 / BEam 3.2.0 or later and working speech recognition. In **BEacon → Store → ⋯ → Upload Skill ZIP**, select the packaged ZIP, then open **Magic Eight Ball** from Jibo’s menu.

To package from source, run this command from the repository root:

```sh
zip jibo-magic-eight-ball.zip manifest.json icon.png README.md LICENSE package.json index.html index.js game.js yes.png no.png
```

The skill uses Jibo’s existing speech service for the question and spoken replay choice. It draws an answer at random and keeps the transcript only in memory during the turn. Touch replay stays available after the voice window times out.

The BEam asset-pack format follows [Still Alive](https://github.com/ZaneThePython/StillAlive).
