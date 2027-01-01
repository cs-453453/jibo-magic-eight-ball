import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const realSettings = require('../settings.js');

// ---- fakes for the robot's modules ----
let world;
function component(id) {
    return { id, text: '', display: { visible: true, alpha: 1 }, locked: false, lockInput(value) { this.locked = value; } };
}
function makeWorld(over) {
    const w = Object.assign({ speeches: [], turns: [], exited: 0, cleaned: 0, components: {}, scene: null, heard: ['will it rain'], replies: [], gesture: 0 }, over);
    return w;
}
// What the screen shows: the labels, and the replay buttons when they are visible.
function screenNow() {
    const c = world.components;
    return { title: c.title.text, answer: c.answer.text, hint: c.hint.text, ask: c.ask.text,
        buttons: c.yes.display.visible || c.no.display.visible, locked: c.yes.locked && c.no.locked };
}
const fakeJibo = {
    face: { views: {
        ActionData: { CALLBACK: 'cb' }, GESTURE: { SWIPE_DOWN: 'down' }, TRANSITION: { IN: 'in', OUT: 'out' },
        createView(type, config) {
            const components = {};
            config.componentConfigs.forEach(c => { components[c.id] = component(c.id); });
            world.components = components;
            world.config = config;
            return { stage: { addChildAt() {} }, addAction() {}, getComponentById: id => components[id] };
        },
        changeView(options, opened, failed, loaded) { world.opened = opened; world.loaded = loaded; setImmediate(() => { loaded(); world.beforeOpen = screenNow(); opened(); }); },
        viewStackCleanup() { world.cleaned++; return Promise.resolve(); }
    } },
    embodied: { speech: {
        // The voice takes 1.5 s; world.gesture is how long the gesture goes on after it.
        speak(text, options) {
            world.speeches.push({ text, at: Date.now() });
            if (world.hang === text) return new Promise(() => {});
            return new Promise(resolve => setTimeout(resolve, text.indexOf('<es') === 0 ? 1400
                : 1500 + (options.dispatchComplete === 'TTS' ? 0 : world.gesture)));
        },
        stop() { return Promise.resolve(); }
    } },
    jetstream: { startLocalTurn(options) {
        world.turns.push({ options, at: Date.now() });
        const reply = world.heard.length ? world.heard.shift() : world.replies.shift() || '';
        return Promise.resolve({
            cancel() { return Promise.resolve(); },
            promise: new Promise(resolve => setTimeout(() => resolve({ result: { asr: { text: reply } } }), 300))
        });
    } }
};
class FakeBeSkill { constructor() { this.log = { warn() {}, info() {}, error() {} }; } exit() { world.exited++; } }

// A scene the stage can drive; render() calls are recorded.
function fakeScene(over) {
    const calls = [];
    return Object.assign({
        calls, root: { visible: true, alpha: 1, parent: null }, speakAt: 3000, replayAt: 7000, replayMs: 600,
        prepare: () => Promise.resolve(), setAnswer(text) { calls.push(['answer', text]); },
        idle() {}, render(t, u) { calls.push(['render', t, u]); }, destroy() { calls.push(['destroy']); }
    }, over);
}

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
    if (request === 'jibo') return fakeJibo;
    if (request === '@be/be-framework') return { BeSkill: FakeBeSkill };
    if (request === './settings' && parent && /index\.js$/.test(parent.filename)) return { read: () => world.settings, styleOf: realSettings.styleOf };
    if ((request === './die' || request === './story') && parent && /answer[\\/]stage\.js$/.test(parent.filename)) return { create: () => world.scene };
    return originalLoad.apply(this, arguments);
};
global.PIXI = {};
global.document = {};

async function advance(ms) {
    for (let done = 0; done < ms; done += 20) {
        mock.timers.tick(20);
        await new Promise(resolve => setImmediate(resolve));
    }
}

function start(settings, over) {
    mock.timers.reset();
    world = makeWorld(over);
    world.settings = Object.assign({ animation: true, story: false }, settings);
    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000000 });
    const EightBall = require('../index.js');
    const skill = new EightBall();
    skill.open();
    return skill;
}
function finish(skill) {
    return new Promise(resolve => { skill.close(resolve); }).then(() => { mock.timers.reset(); });
}
const texts = () => world.speeches.map(s => s.text);

test('the skill class keeps to Be\'s rules: open and close overridden, refresh and redirect not', () => {
    const EightBall = require('../index.js');
    const proto = EightBall.prototype;
    assert.ok(proto.hasOwnProperty('open') && proto.hasOwnProperty('close'));
    assert.ok(!proto.hasOwnProperty('refresh') && !proto.hasOwnProperty('redirect'));
});

test('plain screen: the original flow, the answer label after the shake, buttons only at the replay', async () => {
    const skill = start({ animation: false });
    await advance(100);
    assert.equal(world.components.ask.text, ' ');
    assert.equal(world.components.hint.text, 'Ask a yes-or-no question');
    assert.equal(world.components.yes.display.visible, false);
    await advance(1500 + 300 + 100);                   // prompt, then the heard turn
    assert.match(texts()[1], /^<es name='shift_10'/);
    assert.equal(world.components.answer.text, '8');
    await advance(1500);
    assert.notEqual(world.components.answer.text, '8');
    const answer = world.components.answer.text;
    await advance(1500 + 4000 + 100);
    assert.equal(world.components.yes.display.visible, true);
    assert.equal(world.components.hint.text, 'Try again?');
    assert.equal(world.components.answer.text, answer);
    assert.equal(world.components.yes.locked, false);
    assert.equal(world.config.componentConfigs.find(c => c.id === 'yes').type, 'ActionButton');
    await finish(skill);
});

test('animated screen: the labels stay empty, the wiggle starts with the scene, the answer waits for the text', async () => {
    world = null;
    const scene = fakeScene();
    const skill = start({ animation: true, story: false }, { scene });
    await advance(100);
    assert.equal(world.components.ask.text, 'Ask a yes-or-no question');
    await advance(1500 + 300);                        // the question is heard at about +1.9 s
    const heardAt = Date.now();
    assert.equal(world.components.answer.text, ' ');
    await advance(100);
    assert.match(texts()[1], /^<es name='shift_10'/);
    const shakeAt = world.speeches[1].at;
    assert.ok(shakeAt - heardAt < 200, 'the wiggle starts as soon as the question is heard: ' + (shakeAt - heardAt));
    assert.equal(scene.calls.filter(c => c[0] === 'answer').length, 1, 'and the scene began with it');
    await advance(4200);
    const spoken = texts()[2];
    assert.ok(spoken && spoken.indexOf('<es') !== 0, 'the answer is spoken');
    assert.ok(world.speeches[2].at - shakeAt >= 3000, 'not before the text is readable (speakAt 3000)');
    assert.equal(world.components.answer.text, ' ', 'the scene draws the answer, not a label');
    assert.equal(world.components.yes.display.visible, false);
    await advance(6000);
    assert.equal(world.components.yes.display.visible, true);
    assert.equal(world.components.again.text, 'Try again?');
    const render = scene.calls.filter(c => c[0] === 'render').pop();
    assert.ok(render[1] > 7000 - 1, 'the replay is offered at or after the scene replayAt, t = ' + render[1]);
    await finish(skill);
    assert.ok(scene.calls.some(c => c[0] === 'destroy'), 'close frees the scene');
});

test('plain screen: the question screen is drawn before the view opens, without the replay buttons', async () => {
    const skill = start({ animation: false });
    await advance(20);
    assert.deepEqual(world.beforeOpen, { title: 'MAGIC EIGHT BALL', answer: '8', hint: 'Ask a yes-or-no question', ask: ' ',
        buttons: false, locked: true });
    await finish(skill);
});

test('animated screen: nothing of the plain screen shows while the scene paints, then the question hint', async () => {
    let paint;
    const scene = fakeScene({ prepare: () => new Promise(resolve => { paint = resolve; }) });
    const skill = start({ animation: true, story: false }, { scene });
    await advance(20);
    const empty = { title: ' ', answer: ' ', hint: ' ', ask: ' ', buttons: false, locked: true };
    assert.deepEqual(world.beforeOpen, empty, 'before the view opens');
    await advance(300);
    assert.deepEqual(screenNow(), empty, 'while Jibo asks and the scene paints');
    paint();
    await advance(20);
    assert.equal(screenNow().ask, 'Ask a yes-or-no question');
    assert.equal(screenNow().title, ' ');
    await finish(skill);
});

test('story screen: after painting, no label shows (no question hint fits under the ball)', async () => {
    let paint;
    const scene = fakeScene({ prepare: () => new Promise(resolve => { paint = resolve; }) });
    const skill = start({ animation: true, story: true }, { scene });
    await advance(100);
    paint();
    await advance(20);
    assert.deepEqual(screenNow(), { title: ' ', answer: ' ', hint: ' ', ask: ' ', buttons: false, locked: true });
    await finish(skill);
});

test('animated screen on a view without PIXI: the plain question screen is drawn before the view opens', async () => {
    const pixi = global.PIXI;
    delete global.PIXI;
    try {
        const skill = start({ animation: true });
        await advance(20);
        assert.deepEqual(world.beforeOpen, { title: 'MAGIC EIGHT BALL', answer: '8', hint: 'Ask a yes-or-no question', ask: ' ',
            buttons: false, locked: true });
        await finish(skill);
    } finally {
        global.PIXI = pixi;
    }
});

test('animated screen: a scene that fails while painting shows the plain question screen', async () => {
    let spoil;
    const scene = fakeScene({ prepare: () => new Promise((resolve, reject) => { spoil = reject; }) });
    const skill = start({ animation: true }, { scene });
    await advance(100);
    assert.equal(screenNow().title, ' ');
    spoil(new Error('no canvas'));
    await advance(20);
    assert.equal(screenNow().title, 'MAGIC EIGHT BALL');
    assert.equal(screenNow().hint, 'Ask a yes-or-no question');
    assert.equal(screenNow().buttons, false);
    await finish(skill);
});

test('no question heard: Jibo asks once more by voice, without the replay buttons', async () => {
    const skill = start({ animation: true, story: true }, { scene: fakeScene(), heard: ['', 'will it rain'] });
    await advance(1500 + 300 + 100);
    assert.equal(texts()[1], 'I didn’t hear a question. What is your question?');
    assert.equal(screenNow().buttons, false);
    await advance(1500 + 300 + 100);
    assert.equal(world.turns.length, 2);
    assert.equal(screenNow().buttons, false);
    await advance(100);
    assert.match(texts()[2], /^<es name='shift_10'/, 'the question heard on the second try starts the round');
    assert.ok(!texts().includes('Okay, maybe another time.'));
    assert.equal(world.exited, 0);
    await finish(skill);
});

test('every prompt with a reply: Jibo listens when his voice is done, not when his gesture is', async () => {
    const skill = start({ animation: false }, { gesture: 3000, heard: ['', 'will it rain'], replies: ['maybe', 'no'] });
    await advance(25000);
    const prompts = ['What is your yes or no question?', 'I didn’t hear a question. What is your question?',
        'Want to try again?', 'Say yes or no, or tap a button.'];
    assert.equal(world.turns.length, prompts.length);
    prompts.forEach((prompt, i) => {
        const wait = world.turns[i].at - world.speeches.find(s => s.text === prompt).at;
        assert.ok(wait >= 1500 && wait <= 1560, prompt + ' ' + wait + ' ms');
    });
    assert.equal(world.exited, 1);
    await finish(skill);
});

test('no question heard twice: a goodbye that never ends still closes the skill after 10 s', async () => {
    const skill = start({ animation: false }, { heard: [], hang: 'Okay, maybe another time.' });
    await advance(2 * (1500 + 300) + 200);
    assert.equal(texts().pop(), 'Okay, maybe another time.');
    assert.equal(world.components.hint.text, ' ', 'the question hint is gone during the goodbye');
    await advance(9000);
    assert.equal(world.exited, 0);
    await advance(1200);
    assert.equal(world.exited, 1);
    await finish(skill);
});

for (const [when, ms] of [['during the second listen', 1500 + 300 + 1500 + 100], ['during the goodbye', 2 * (1500 + 300) + 200]]) {
    test('close ' + when + ': nothing more is said and the skill does not exit by itself', async () => {
        const skill = start({ animation: false }, { heard: [] });
        await advance(ms);
        const said = texts().length;
        await finish(skill);
        mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
        await advance(12000);
        mock.timers.reset();
        assert.equal(texts().length, said);
        assert.equal(world.exited, 0);
        assert.equal(world.cleaned, 1);
    });
}

test('no question heard twice: Jibo says goodbye and closes, the buttons never show', async () => {
    const skill = start({ animation: false }, { heard: [] });
    let buttons = false;
    for (let i = 0; i < 60; i++) { await advance(100); buttons = buttons || screenNow().buttons; }
    assert.deepEqual(texts(), ['What is your yes or no question?', 'I didn’t hear a question. What is your question?',
        'Okay, maybe another time.']);
    assert.equal(world.turns.length, 2);
    assert.equal(world.exited, 1);
    assert.equal(buttons, false);
    await finish(skill);
});

test('animated screen: a scene that cannot be built leaves the plain screen', async () => {
    const skill = start({ animation: true }, { scene: null });
    await advance(100);
    world.scene = null;
    await advance(1500 + 300 + 1500 + 1500 + 4100);
    assert.equal(world.components.yes.display.visible, true);
    assert.equal(world.components.hint.text, 'Try again?');
    await finish(skill);
});

test('a stage that finishes painting in the middle of a plain round does not take the screen over', async () => {
    let paint;
    const scene = fakeScene({ prepare: () => new Promise(resolve => { paint = resolve; }) });
    const skill = start({ animation: true }, { scene });
    await advance(1500 + 300 + 400);                  // the question is heard, the scene is still painting
    assert.equal(world.components.hint.text, 'Shaking…');
    paint();
    await advance(100);
    assert.equal(world.components.hint.text, 'Shaking…', 'the labels of the plain round stay');
    assert.notEqual(world.components.title.text, ' ');
    assert.equal(scene.root.visible, false, 'the layer stays hidden for a plain round');
    assert.equal(scene.calls.filter(c => c[0] === 'answer').length, 0);
    await advance(1500 + 1500);
    assert.notEqual(world.components.answer.text, ' ', 'the answer is a label in this round');
    assert.notEqual(world.components.answer.text, '8');
    await advance(4100 + 100);                         // the plain read time, then the replay offer
    assert.equal(world.components.yes.display.visible, true);
    await finish(skill);
});

test('a scene that cannot take the answer: the round goes on with the plain screen', async () => {
    const scene = fakeScene({ setAnswer() { throw new Error('no memory'); } });
    const skill = start({ animation: true }, { scene });
    await advance(1500 + 300 + 100);
    assert.equal(world.components.hint.text, 'Shaking…');
    assert.match(texts()[1], /^<es name='shift_10'/);
    await advance(1500 + 1500);
    assert.notEqual(world.components.answer.text, ' ');
    await advance(4100 + 100);
    assert.equal(world.components.yes.display.visible, true);
    assert.ok(scene.calls.some(c => c[0] === 'destroy'), 'the failed scene was freed');
    await finish(skill);
});

test('close while the scene is still painting leaves nothing behind when it finishes', async () => {
    let paint;
    const scene = fakeScene({ prepare: () => new Promise(resolve => { paint = resolve; }) });
    const skill = start({ animation: true }, { scene });
    await advance(200);
    await finish(skill);
    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
    paint();
    await advance(200);
    mock.timers.reset();
    assert.ok(scene.calls.some(c => c[0] === 'destroy'));
    assert.equal(world.exited, 0);
});

test('close during the wiggle leaves no timer and no later speech', async () => {
    const scene = fakeScene();
    const skill = start({ animation: true }, { scene });
    await advance(1500 + 300 + 500);
    const before = world.speeches.length;
    await finish(skill);
    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
    await advance(8000);
    mock.timers.reset();
    assert.equal(world.speeches.length, before, 'nothing is spoken after close');
    assert.equal(world.exited, 0);
});

test('Try again? Yes on a scene with a way back: the ball turns back, then round 2 begins', async () => {
    const backs = [];
    const scene = fakeScene({ backMs: 1800, back(ms, t, u) { backs.push([ms, t, u]); }, idle(ms) { scene.calls.push(['idle', ms]); } });
    const skill = start({ animation: true, story: true }, { scene, heard: ['will it rain', 'yes', 'is it sunny'] });
    await advance(9500);                                     // question, wiggle, answer, the replay offer at about 8.9 s
    assert.equal(world.components.again.text, 'Try again?');
    await advance(1500);                                     // the replay prompt and the heard "yes"
    assert.ok(backs.length > 0, 'the scene turns back');
    assert.ok(backs.every(b => b[1] === backs[0][1] && b[2] === backs[0][2]), 'from one frozen answer frame');
    await advance(1800 + 100);
    assert.ok(scene.calls.some(c => c[0] === 'idle' && c[1] === 0), 'then the question state from rest');
    await advance(1500 + 300 + 200);
    assert.equal(texts().filter(x => /^<es name='shift_10'/.test(x)).length, 2, 'round 2 wiggles');
    assert.equal(world.exited, 0);
    await finish(skill);
});

test('a scene that fails in the middle of a round: Yes on the plain replay screen still starts round 2', async () => {
    const scene = fakeScene({ render() { throw new Error('lost context'); } });
    const skill = start({ animation: true }, { scene, heard: ['will it rain', 'yes', 'is it sunny'] });
    await advance(1500 + 300 + 1000);                        // 30 bad frames: the plain screen takes over
    assert.ok(scene.calls.some(c => c[0] === 'destroy'), 'the failed scene was freed');
    await advance(1500 + 4100 + 1500 + 300 + 200);           // plain read time, the replay prompt, "yes"
    assert.ok(texts().filter(x => x === 'What is your yes or no question?').length >= 2, 'round 2 asks again');
    assert.equal(world.exited, 0);
    await finish(skill);
});

test.after(() => { Module._load = originalLoad; });
