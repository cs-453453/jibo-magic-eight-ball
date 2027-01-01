// Tests for the "head" answer screen: the frame numbers (pure) and the scene plumbing (fake PIXI).
//   node --test tests/head.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fakes } from './fakes.mjs';

const require = createRequire(import.meta.url);
const head = require('../answer/head.js');
const { frameState } = head;
const REPLAY_MS = 600, END = head.REPLAY_AT + REPLAY_MS;
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-9);

test('the question state: the 8 in the middle, no window', () => {
  const s = frameState(0, -1, -1, 1);
  assert.equal(s.win, null);
  assert.ok(near(s.disc.x, 640) && near(s.disc.y, 360) && near(s.disc.s, 1) && near(s.disc.sx, 1));
});

test('the 8 leaves to the left, then the window comes round from the right and rests in the middle', () => {
  let discLeft = false, winRight = false;
  for (let t = head.TURN_AT + 400; t <= head.TURN_END; t += 5) {
    const s = frameState(t, -1, -1, 1);
    assert.ok(!(s.disc && s.win), 'never both at ' + t);
    if (s.disc) { assert.ok(s.disc.x <= 640); discLeft = discLeft || s.disc.x < 200; }
    if (s.win && t < head.TURN_END - 250) { assert.ok(s.win.x >= 640); winRight = winRight || s.win.x > 1100; }
  }
  assert.ok(discLeft && winRight);
  const rest = frameState(head.TURN_END + 350, -1, -1, 1);
  assert.equal(rest.disc, null);
  assert.ok(near(rest.win.x, 640) && near(rest.win.s, 1) && near(rest.win.sx, 1));
});

test('no jumps: between 1 ms steps, and from the answer into the way back and the question state', () => {
  const step = (a, b, what) => ['disc', 'win'].forEach(k => {
    if (!a[k] || !b[k]) {
      // a feature appears and goes only on its edge
      const part = a[k] || b[k];
      if (part) assert.ok(part.sx < 0.03, k + ' ' + what);
      return;
    }
    assert.ok(near(a[k].x, b[k].x, 3) && near(a[k].y, b[k].y, 1) && near(a[k].sx, b[k].sx, 0.02), k + ' ' + what);
  });
  const breath = head.idleScale(1000);
  step(frameState(0, -1, -1, breath), frameState(1, -1, -1, breath), 'start');
  for (let t = 1; t <= 9000; t++) step(frameState(t - 1, -1, -1, breath), frameState(t, -1, -1, breath), 't ' + t);
  for (let u = 1; u <= 800; u++) {
    step(frameState(head.REPLAY_AT + u - 1, u - 1, -1, 1), frameState(head.REPLAY_AT + u, u, -1, 1), 'u ' + u);
  }
  step(frameState(END, REPLAY_MS, -1, 1), frameState(END, REPLAY_MS, 0, 1), 'back starts');
  for (let b = 1; b <= head.BACK_MS; b++) step(frameState(END, REPLAY_MS, b - 1, 1), frameState(END, REPLAY_MS, b, 1), 'b ' + b);
  step(frameState(END, REPLAY_MS, head.BACK_MS, 1), frameState(0, -1, -1, head.idleScale(0)), 'back ends');
});

test('the window makes room for the replay buttons and the answer is gone before the ball turns back', () => {
  const s = frameState(END, REPLAY_MS, -1, 1);
  assert.ok(s.win.y - 344 * s.win.s >= 0, 'on the screen');
  assert.ok(s.win.y + 344 * s.win.s <= 480, 'above the hint and the buttons');
  assert.equal(s.face.y, s.win.y);
  assert.equal(frameState(END, REPLAY_MS, 450, 1).face.alpha, 0);
});

test('Jibo speaks when the text is readable, after the turn', () => {
  assert.equal(head.SPEAK_AT, 2700);
  assert.equal(head.REPLAY_AT, 6700);
  assert.equal(frameState(head.SPEAK_AT, -1, -1, 1).dieT, require('../answer/die.js').TEXT_AT);
});

test('scene plumbing: the 8, the window and its ink, destroy', async () => {
  const f = fakes();
  const scene = head.create({ PIXI: f.PIXI, document: f.document, font: 'sans-serif' });
  const [ink, win, disc] = scene.root.children;
  await scene.prepare();
  assert.equal(f.made.length, 12);
  assert.equal(ink.mask, win.children[0], 'the ink only shows through the window');
  assert.ok(!ink.visible && !win.visible && !disc.visible, 'nothing shows before the first frame');
  scene.idle(1000);
  assert.ok(disc.visible && !win.visible && !ink.visible);
  scene.setAnswer('Yes.');
  scene.render(1400, -1);
  assert.ok(!disc.visible && win.visible && ink.visible);
  assert.equal(ink.position.x, win.position.x - 640);
  scene.render(END, REPLAY_MS);
  scene.back(head.BACK_MS, END, REPLAY_MS);
  assert.ok(disc.visible && !win.visible && !ink.visible);
  scene.destroy();
  scene.destroy();
  assert.equal(f.made.filter(t => !t.destroyed).length, 0);
  scene.idle(0); scene.render(0, -1); scene.back(0, 0, -1);   // no-ops after destroy
});

test('closing while the ink is still being painted leaves no texture behind', async () => {
  const f = fakes();
  const scene = head.create({ PIXI: f.PIXI, document: f.document, font: 'sans-serif' });
  const painting = scene.prepare();
  await new Promise(resolve => setTimeout(resolve, 0));
  scene.destroy();
  await painting;
  assert.equal(f.made.filter(t => !t.destroyed).length, 0);
});
