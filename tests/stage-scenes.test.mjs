// The Stage driving the real scenes (answer/die.js and answer/story.js) on fake PIXI objects:
// the contract between the two (replayMs, hand-over after a reset, memory on failure).
//   node --test tests/stage-scenes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fakes, fakeEnv } from './fakes.mjs';

const require = createRequire(import.meta.url);
const { Stage } = require('../answer/stage.js');

// A stage on the real scene of `style`, on a manual clock and frame loop.
async function build(style, extra) {
    const env = style === 'die' ? fakes() : fakeEnv();
    let now = 100000;
    const frames = [];
    const added = [];
    const stage = new Stage(Object.assign({
        PIXI: env.PIXI || env.env.PIXI, document: env.document || env.env.document, style,
        view: { stage: { addChildAt: child => added.push(child) } },
        now: () => now, frame: fn => frames.push(fn)
    }, extra));
    await stage.start();
    const frame = () => { const fn = frames.shift(); if (fn) fn(); };
    const run = ms => { for (let done = 0; done < ms; done += 16) { now += 16; frame(); } };
    return { stage, env, run, added, advance: ms => { now += ms; } };
}

for (const style of ['die', 'story']) {
    test(style + ': the replay fade reaches the skill as a number from 0 to 1', async () => {
        const fades = [];
        const h = await build(style, { onReplay: k => fades.push(k) });
        assert.ok(h.stage.usable());
        assert.equal(h.added.length, 1);
        assert.equal(h.stage.begin('Very doubtful.'), true);
        h.run(h.stage.scene.replayAt + 200);
        h.stage.replay();
        h.run(900);
        assert.ok(fades.length > 10 && fades.every(k => Number.isFinite(k) && k >= 0 && k <= 1), fades.join());
        assert.equal(fades[fades.length - 1], 1);
        h.stage.destroy();
    });

    test(style + ': after a reset no part of the old answer fades back in', async () => {
        const h = await build(style);
        h.stage.begin('Yes.');
        h.run(h.stage.scene.replayAt + 200);
        h.stage.replay();
        h.run(700);
        const root = h.stage.scene.root;
        h.stage.reset();
        const parts = style === 'die' ? root.children.slice(7, 11) : [];   // deep, face, soft, sharp
        // the die fades over 500 ms; the story turns its ball back instead (backMs)
        const frames = Math.ceil((h.stage.scene.backMs || 500) / 16) + 10;
        for (let i = 0; i < frames && h.stage.mode !== 'idle'; i++) {
            h.run(16);
            // once the layer is visible again the answer's own sprites must be gone
            if (root.alpha > 0.05 && h.stage.resetSwitched) {
                parts.forEach(p => assert.ok(!(p.visible && p.alpha > 0.02), 'old answer shows at layer alpha ' + root.alpha));
            }
        }
        assert.equal(h.stage.mode, 'idle');
        assert.equal(root.alpha, 1);
        if (style === 'die') {
            const [, , , dye, , , , deep, face, soft, sharp] = root.children;
            assert.ok(!face.visible && !soft.visible && !sharp.visible && !deep.visible, 'no answer left');
            assert.ok(dye.visible);
        } else {
            const die = root.children[1].children[0];
            assert.ok(die && !die.visible, 'the answer is gone after the turn-back');
        }
        h.run(2000);   // keeps drawing idle frames without throwing
        assert.ok(h.stage.usable());
        h.stage.destroy();
    });

    test(style + ': failing frees every texture and takes the layer away', async () => {
        const h = await build(style);
        const live = style === 'die' ? () => h.env.made.filter(t => !t.destroyed).length : () => h.env.live();
        assert.ok(live() > 0);
        h.stage.fail(new Error('boom'));
        assert.equal(live(), 0);
        assert.equal(h.stage.usable(), false);
        assert.equal(h.stage.untilSpeak(), 0);
        assert.equal(h.stage.begin('Yes.'), false);
    });
}
