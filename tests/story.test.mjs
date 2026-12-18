// Unit tests for answer/story.js: the frame numbers (frameState) and the PIXI plumbing of create()
// against a fake PIXI and a fake canvas. Run: node --test tests/story.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fakeEnv } from './fakes.mjs';

const require = createRequire(import.meta.url);
const story = require('../answer/story.js');
const { frameState, idleScale, SHAKE_MS, RISE_AT, POP_AT, SPEAK_AT, REPLAY_AT, BACK_MS, REPLAY_MS, ANSWER_Y, REPLAY_Y, REPLAY_SCALE } = story;

const GROUPS = ['group', 'blur', 'disc', 'eight', 'body', 'front', 'shine', 'window', 'glass', 'spill', 'fluid', 'die'];
const isPos = k => k === 'x' || k === 'y';

function numbers(st) {
    const out = [];
    GROUPS.forEach(g => Object.keys(st[g]).forEach(k => { if (typeof st[g][k] === 'number') out.push([g + '.' + k, st[g][k]]); }));
    return out;
}

test('every number is finite for t in the whole range and any replay time', () => {
    for (const u of [-1, 0, 100, 250, 400, 600, 700]) {
        for (let t = -100; t <= 20000; t += 7) {
            for (const [k, v] of numbers(frameState(t, u))) assert.ok(Number.isFinite(v), `${k} at t=${t} u=${u}: ${v}`);
        }
        for (let b = 0; b <= BACK_MS + 100; b += 7) {
            for (const [k, v] of numbers(frameState(12000, u, b))) assert.ok(Number.isFinite(v), `${k} at back=${b} u=${u}: ${v}`);
        }
    }
});

// Between two 1 ms steps nothing that is on screen may jump.
function assertContinuous(a, b, where) {
    GROUPS.forEach(g => {
        const p = a[g], q = b[g];
        if (p.on === false || q.on === false) {
            // a part that appears or goes must do so from or to nothing; the front (the ball with its window
            // painted in) swaps with the body and the window sprite, which show the same picture
            if (g !== 'front' && g !== 'window' && typeof p.alpha === 'number') {
                const pa = p.on === false ? 0 : p.alpha, qa = q.on === false ? 0 : q.alpha;
                assert.ok(Math.abs(pa - qa) <= 0.03, `${g} pops ${pa} -> ${qa} at ${where}`);
            }
            return;
        }
        Object.keys(p).forEach(k => {
            if (typeof p[k] !== 'number') return;
            const limit = isPos(k) ? 3 : k === 'rot' ? 0.01 : 0.03;
            assert.ok(Math.abs(p[k] - q[k]) <= limit, `${g}.${k} jumps ${p[k]} -> ${q[k]} at ${where}`);
        });
    });
}

test('shake, turn and reveal are continuous in 1 ms steps, including every hand-over', () => {
    let prev = frameState(0, -1, -1, 1.012);
    for (let t = 1; t <= POP_AT + 6000; t++) {
        const st = frameState(t, -1, -1, 1.012);
        assertContinuous(prev, st, 't=' + t);
        prev = st;
    }
});

test('the replay tween is continuous in u and starts where the hold is', () => {
    for (const t of [SPEAK_AT, POP_AT + 2000, REPLAY_AT, 14045]) {
        assertContinuous(frameState(t, -1), frameState(t, 0), 't=' + t + ' u=-1..0');
        let prev = frameState(t, 0);
        for (let u = 1; u <= 700; u++) {
            const st = frameState(t, u);
            assertContinuous(prev, st, 't=' + t + ' u=' + u);
            prev = st;
        }
    }
});

test('the hold is the end state of the pop-out and periodic', () => {
    for (let t = POP_AT + 1500; t <= 20000; t += 37) {
        const d = frameState(t, -1).die;
        assert.equal(d.s, 1);
        assert.equal(d.x, 640);
        assert.ok(Math.abs(d.y - ANSWER_Y) <= 2.5 + 1e-9, 'y ' + d.y);
        assert.equal(d.face, 1);
        assert.equal(d.sharp, 1);
        assert.equal(d.soft, 0);
        assert.ok(d.halo >= 0.64 - 1e-9 && d.halo <= 1 + 1e-9);
    }
    // halo period 3300 ms, bob period 4000 ms: the pattern repeats every 132 s
    for (let t = POP_AT + 3000; t <= POP_AT + 7000; t += 113) {
        const a = frameState(t, -1).die, b = frameState(t + 132000, -1).die;
        Object.keys(a).forEach(k => {
            if (typeof a[k] === 'number') assert.ok(Math.abs(a[k] - b[k]) < 1e-6, k + ' at ' + t);
        });
    }
});

test('the replay ends in its layout', () => {
    for (const t of [POP_AT + 1300, REPLAY_AT, 16700]) {
        const st = frameState(t, REPLAY_MS + 50);
        const bob = frameState(t, -1).die.y - ANSWER_Y;
        assert.equal(st.die.s, REPLAY_SCALE);
        assert.ok(Math.abs(st.die.y - (REPLAY_Y + bob)) < 1e-9);
        assert.ok(Math.abs(st.blur.alpha - 0.65 * 0.75) < 1e-9);
    }
});

test('the idle ball breathes and hands over to the shake without a pop', () => {
    assert.equal(idleScale(0), 1);
    for (const ms of [0, 700, 1000, 2500, 3999]) {
        const s = idleScale(ms);
        assert.ok(Math.abs(s - 1) <= 0.015 + 1e-12);
        assert.equal(frameState(0, -1, -1, s).group.recede, s);
        assert.equal(frameState(300, -1, -1, s).group.recede, 1);
    }
});

test('while Jibo asks and while the ball shakes, its 8 side faces us; then it turns to the window', () => {
    for (const t of [0, 500, 1000, SHAKE_MS - 1]) {
        const st = frameState(t, -1);
        assert.ok(st.disc.on && st.eight.on && st.body.on, 't=' + t);
        assert.equal(st.window.on, false);
        assert.equal(st.die.on, false);
    }
    assert.ok(frameState(SHAKE_MS / 2, -1).group.rot !== 0, 'the ball rocks during the shake');
    assert.equal(frameState(SHAKE_MS + 1, -1).group.rot, 0, 'and is still when it turns');
    const turned = frameState(RISE_AT, -1);
    assert.ok(turned.front.on && !turned.disc.on, 'the window faces us once the turn has settled');
    assert.ok(frameState(RISE_AT + 10, -1).die.on, 'the die rises');
});

test('the turn-back starts where the answer is, is continuous, and ends in the question state at rest', () => {
    for (const [t, u] of [[REPLAY_AT + 700, 700], [14045, 2000], [POP_AT + 1500, -1]]) {
        assertContinuous(frameState(t, u), frameState(t, u, 0), 't=' + t + ' back -1..0');
        let prev = frameState(t, u, 0);
        for (let b = 1; b <= BACK_MS; b++) {
            const st = frameState(t, u, b);
            assertContinuous(prev, st, 't=' + t + ' back=' + b);
            prev = st;
        }
        const end = frameState(t, u, BACK_MS), rest = frameState(0, -1, -1, 1);
        ['group', 'disc', 'eight', 'body', 'front', 'shine', 'window', 'glass', 'spill', 'fluid'].forEach(g => {
            assert.equal(end[g].on, rest[g].on, g + '.on');
            if (rest[g].on === false) return;      // a hidden part's other numbers do not show
            Object.keys(rest[g]).forEach(k => {
                const a = end[g][k], b = rest[g][k];
                if (typeof b === 'number') assert.ok(Math.abs(a - b) < 1e-6, g + '.' + k + ' ' + a + ' vs ' + b);
                else assert.equal(a, b, g + '.' + k);
            });
        });
        assert.equal(end.die.on, false);
        assert.ok(end.blur.alpha < 1e-9);
    }
});

// ---------- create(): plumbing with a fake PIXI ----------
function walk(node, fn) { fn(node); (node.children || []).forEach(c => walk(c, fn)); }
function masked(root) { let n = 0; walk(root, x => { if (x.mask) n++; }); return n; }

test('create(): textures are painted, masked only when needed, freed after use and on destroy', async () => {
    const f = fakeEnv();
    const scene = story.create(f.env);
    assert.equal(scene.speakAt, SPEAK_AT);
    assert.ok(SPEAK_AT > POP_AT && SPEAK_AT < POP_AT + 1000);
    assert.equal(scene.replayAt, REPLAY_AT);
    assert.equal(scene.backMs, BACK_MS);
    await scene.prepare();
    const painted = f.live();
    assert.ok(painted >= 14, 'painted ' + painted);
    scene.setAnswer('Reply hazy, try again.');
    assert.equal(f.live(), painted + 2);
    scene.render(1000, -1);
    assert.equal(masked(scene.root), 0, 'no mask during the shake');
    scene.render(2500, -1);
    assert.equal(masked(scene.root), 1, 'ball mask during the turn');
    scene.render(RISE_AT + 700, -1);
    assert.equal(masked(scene.root), 1, 'window mask while the die rises');
    let renderedMasks = 0;
    walk(scene.root, x => { if (x instanceof f.Graphics && x.renderable) renderedMasks++; });
    assert.equal(renderedMasks, 0, 'a mask is never drawn itself');
    scene.render(POP_AT + 200, -1);
    assert.equal(masked(scene.root), 0);
    scene.render(POP_AT + 3200, -1);
    assert.equal(f.live(), painted + 2 - 3, 'the hold frees the die\'s deep face, facets and murky text, keeps the ball');
    scene.render(REPLAY_AT, 300);
    scene.back(900, REPLAY_AT, 300);
    assert.equal(masked(scene.root), 1, 'ball mask while it turns back');
    scene.idle(0);
    await scene.prepare();
    assert.equal(f.live(), painted + 1, 'question state repaints what the turn freed');
    scene.render(0, -1);
    scene.destroy();
    assert.equal(f.live(), 0);
    assert.ok(scene.root.destroyed);
    scene.render(0, -1);  // after destroy: no-op, no throw
});

test('create() with env.masks === false never builds or sets a mask', async () => {
    const f = fakeEnv(false);
    const scene = story.create(f.env);
    await scene.prepare();
    scene.setAnswer('Yes.');
    let graphics = 0;
    walk(scene.root, x => { if (x instanceof f.Graphics) graphics++; });
    assert.equal(graphics, 0);
    for (const t of [-1000, 2000, 2999, 3500]) { scene.render(t, -1); assert.equal(masked(scene.root), 0); }
    scene.destroy();
    assert.equal(f.live(), 0);
});
