import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Stage } = require('../answer/stage.js');

// A scene that records what the stage asks of it.
function fakeScene(over) {
    const calls = [];
    const root = { visible: true, alpha: 1, parent: null };
    const scene = Object.assign({
        root, speakAt: 3000, replayAt: 7000, replayMs: 600, calls,
        prepare: () => Promise.resolve(),
        setAnswer: text => calls.push(['answer', text]),
        idle: ms => calls.push(['idle', ms]),
        render: (t, u) => calls.push(['render', t, u]),
        destroy: () => calls.push(['destroy'])
    }, over);
    return scene;
}

function makeStage(scene, extra) {
    let now = 10000;
    const frames = [];
    const added = [];
    const view = { stage: { addChildAt: child => added.push(child) } };
    const deps = Object.assign({
        PIXI: {}, document: {}, view, style: 'die', now: () => now, frame: fn => frames.push(fn)
    }, extra);
    const stage = new Stage(deps);
    return { stage, frames, added, advance: ms => { now += ms; }, runFrame: () => frames.shift()() };
}

// Stage.start() loads the style module; the tests set the scene and the ready flag by hand.
const startWith = makeStage;

test('time counts from begin(), the start of the wiggle', async () => {
    const scene = fakeScene();
    const h = startWith(scene);
    h.stage.scene = scene;
    h.stage.ready = true;
    h.stage.begin('Yes.');
    assert.equal(h.stage.time(), 0);
    h.advance(1000);
    assert.equal(h.stage.time(), 1000);
    assert.equal(h.stage.untilSpeak(), 2000);
    h.advance(1500);
    assert.equal(h.stage.untilSpeak(), 500);
    assert.equal(h.stage.untilReplay(), 4500);
});

test('frames: idle before an answer, render with t and u after, reset fades back to idle', () => {
    const scene = fakeScene();
    const h = startWith(scene);
    h.stage.scene = scene;
    h.stage.ready = true;
    h.stage.tick();
    h.runFrame();
    assert.equal(scene.calls[0][0], 'idle');
    h.stage.begin('Yes.');
    h.advance(500);
    h.runFrame();
    assert.deepEqual(scene.calls.pop(), ['render', 500, -1]);
    const fades = [];
    h.stage.deps = Object.assign({}, h.stage.deps, { onReplay: k => fades.push(k) });
    h.stage.replay();
    h.advance(300);
    h.runFrame();
    assert.deepEqual(scene.calls.pop(), ['render', 800, 300]);
    assert.equal(fades.pop(), 0.5);
    h.advance(400);
    h.runFrame();
    assert.equal(fades.pop(), 1);
    h.stage.reset();
    h.advance(100);
    h.runFrame();
    assert.ok(scene.root.alpha < 1 && scene.root.alpha > 0, 'fading out');
    h.advance(400);
    h.runFrame();
    h.advance(300);
    h.runFrame();
    assert.equal(h.stage.mode, 'idle');
    assert.equal(scene.root.alpha, 1);
});

test('nothing is drawn before the textures are painted', () => {
    const scene = fakeScene();
    const h = startWith(scene);
    h.stage.scene = scene;
    h.stage.tick();
    h.runFrame();
    assert.equal(scene.calls.length, 0);
});

test('thirty bad frames in a row mark the stage failed, once, and stop the loop', () => {
    const scene = fakeScene({ idle: () => { throw new Error('boom'); } });
    const failures = [];
    const h = startWith(scene, { onFail: e => failures.push(e) });
    h.stage.scene = scene;
    h.stage.ready = true;
    h.stage.tick();
    for (let i = 0; i < 40 && h.frames.length; i++) h.runFrame();
    assert.equal(failures.length, 1);
    assert.equal(h.stage.usable(), false);
    assert.equal(h.frames.length, 0, 'the loop ended');
});

test('destroy stops the loop, removes the layer and frees the scene once', () => {
    const scene = fakeScene();
    const removed = [];
    scene.root.parent = { removeChild: child => removed.push(child) };
    const h = startWith(scene);
    h.stage.scene = scene;
    h.stage.ready = true;
    h.stage.tick();
    h.stage.destroy();
    h.stage.destroy();
    assert.equal(scene.calls.filter(c => c[0] === 'destroy').length, 1);
    assert.equal(removed.length, 1);
    h.runFrame();
    assert.equal(h.frames.length, 0);
    assert.equal(h.stage.usable(), false);
});

test('painting() is true only until the stage is ready, failed or destroyed', () => {
    const fresh = () => new Stage({ style: 'die' });
    const ready = fresh(), failed = fresh(), gone = fresh();
    assert.equal(fresh().painting(), true);
    ready.ready = true;
    failed.failed = true;
    gone.destroyed = true;
    assert.deepEqual([ready.painting(), failed.painting(), gone.painting()], [false, false, false]);
});

test('the story style leaves no room for the hint under its ball', () => {
    const die = new Stage({ style: 'die' }), story = new Stage({ style: 'story' });
    assert.equal(die.asksBelow(), true);
    assert.equal(story.asksBelow(), false);
});

test('a scene that cannot take the answer fails the stage: begin() says false and the scene is freed', () => {
    const scene = fakeScene({ setAnswer: () => { throw new Error('no memory'); } });
    const failures = [];
    const h = startWith(scene, { onFail: e => failures.push(e) });
    h.stage.scene = scene;
    h.stage.ready = true;
    assert.equal(h.stage.begin('Yes.'), false);
    assert.equal(failures.length, 1);
    assert.equal(h.stage.usable(), false);
    assert.equal(scene.calls.filter(c => c[0] === 'destroy').length, 1);
    assert.equal(h.stage.begin('Yes.'), false, 'a failed stage never starts a reveal');
});

test('once the stage is gone no wait is left to sleep on', () => {
    const scene = fakeScene();
    const h = startWith(scene);
    h.stage.scene = scene;
    h.stage.ready = true;
    h.stage.begin('Yes.');
    h.stage.destroy();
    assert.equal(h.stage.untilSpeak() + h.stage.untilReplay(), 0);
});

test('setVisible hides and shows the layer, and does nothing without a scene', () => {
    const scene = fakeScene();
    const h = startWith(scene);
    h.stage.setVisible(false);
    h.stage.scene = scene;
    h.stage.ready = true;
    h.stage.setVisible(false);
    assert.equal(scene.root.visible, false);
    h.stage.tick();
    h.runFrame();
    assert.equal(scene.calls.length, 0, 'a hidden layer draws nothing');
    h.stage.setVisible(true);
    assert.equal(scene.root.visible, true);
});

test('a reset hands the scene over to idle once, while the layer is invisible, and keeps the idle clock going', () => {
    const scene = fakeScene();
    const h = startWith(scene);
    h.stage.scene = scene;
    h.stage.ready = true;
    h.stage.tick();
    h.stage.begin('Yes.');
    h.advance(2000);
    h.runFrame();
    h.stage.reset();
    h.advance(260);                      // second half of the 500 ms reset
    h.runFrame();
    const idles = scene.calls.filter(c => c[0] === 'idle').map(c => c[1]);
    assert.equal(idles.length, 3, 'first the hand-over pair, then the frame itself: ' + idles);
    assert.equal(idles[1] - idles[0], 1000);
    assert.equal(idles[2], idles[1]);
    h.advance(300);
    h.runFrame();
    assert.equal(h.stage.mode, 'idle');
    assert.ok(scene.calls.filter(c => c[0] === 'idle').pop()[1] >= idles[1], 'the clock never goes back');
});

// ---------- a scene with its own way back (backMs, back) ----------
function backScene() { return fakeScene({ backMs: 1800, back: (ms, t, u) => fakeBack.push([ms, t, u]) }); }
let fakeBack = [];
function inReplay(scene) {
    const h = startWith(scene);
    h.stage.scene = scene;
    h.stage.ready = true;
    h.stage.tick();
    h.stage.begin('Yes.');
    h.advance(8000);
    h.runFrame();
    h.stage.replay();
    h.advance(700);
    h.runFrame();
    return h;
}

test('a reset plays the scene\'s own way back from the frozen answer frame, then idles from 0', () => {
    fakeBack = [];
    const scene = backScene();
    const h = inReplay(scene);
    h.stage.reset();
    h.advance(500);
    h.runFrame();
    h.advance(500);
    h.runFrame();
    assert.deepEqual(fakeBack, [[500, 8700, 700], [1000, 8700, 700]], 'the answer frame stays where it was');
    assert.equal(scene.root.alpha, 1, 'no fade');
    h.advance(900);
    h.runFrame();
    assert.equal(h.stage.mode, 'idle');
    assert.deepEqual(scene.calls.pop(), ['idle', 0]);
    h.advance(100);
    h.runFrame();
    assert.deepEqual(scene.calls.pop(), ['idle', 100], 'the idle clock starts again at the end of the way back');
});

test('a new answer during the way back starts the reveal, and destroy during it stops drawing', () => {
    fakeBack = [];
    const scene = backScene();
    const h = inReplay(scene);
    h.stage.reset();
    h.advance(300);
    h.runFrame();
    assert.equal(h.stage.begin('No.'), true);
    h.advance(100);
    h.runFrame();
    assert.deepEqual(scene.calls.pop(), ['render', 100, -1]);
    h.stage.reset();
    h.advance(100);
    h.runFrame();
    h.stage.destroy();
    const drawn = fakeBack.length;
    while (h.frames.length) h.runFrame();
    assert.equal(fakeBack.length, drawn, 'nothing is drawn after destroy');
});

test('a reset after the stage failed does nothing and does not throw', () => {
    const scene = backScene();
    const h = inReplay(scene);
    h.stage.fail(new Error('boom'));
    assert.doesNotThrow(() => h.stage.reset());
    assert.notEqual(h.stage.mode, 'reset', 'a failed stage starts no way back');
    assert.equal(h.stage.usable(), false);
});

