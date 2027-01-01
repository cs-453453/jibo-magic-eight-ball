# Magic Eight Ball for Jibo

Ask Jibo a yes-or-no question. He gives a little wiggle, displays one of 20 answers, and then asks if you want to try again. Say **Yes** or **No**, or tap either button. Swipe down to leave at any time.

Jibo’s whole head is the ball: it shows the white 8 while he asks. When he wiggles, the 8 turns away, the window comes round and the answer floats up out of the dark blue as a glowing triangle.

## Settings

In **BEacon → Store → Magic Eight Ball → Settings**:

- **Animated answer screen**: on by default; off shows the answer as plain text.
- **Story version**: needs the animated screen to be on. The eight ball shakes along with Jibo, turns over and the answer pops out of its window. It takes a couple of seconds longer than the default.

To open it by voice, say “Hey Jibo, magic eight ball”, “Hey Jibo, ask the magic eight ball” or “Hey Jibo, play magic eight ball”.

## Install on BEam

Requires 5x1 / BEam 3.2.0 or later and working speech recognition. In **BEacon → Store → ⋯ → Upload ZIP**, select the packaged ZIP, then open **Magic Eight Ball** from Jibo’s menu. BEacon asks you to allow the microphone: the skill needs it to hear your question and your yes or no.

## Privacy

The skill uses Jibo’s existing speech service for the question and spoken replay choice, so what you say is handled like anything else you say to Jibo. It draws an answer at random and keeps the transcript only in memory during the turn. Touch replay stays available after the voice window times out.
