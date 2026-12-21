// Tests for the "die" answer screen: the frame numbers (pure) and the scene plumbing (fake PIXI).
//   node --test tests/die.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fakes } from './fakes.mjs';

const require = createRequire(import.meta.url);
const die = require('../answer/die.js');
const { frameState, idleState, project } = die;

const ALPHAS = ['dyeA', 'sloshA', 'haloA', 'facetA', 'deepA', 'faceA', 'softA', 'sharpA'];
const PIXELS = ['dyeX', 'dyeY', 'sloshX', 'sloshY'];
const CORNERS = [[-300, -260], [300, -260], [0, 260]];   // the face triangle in group units
const H = 720;
const circ = (a, b) => { const d = Math.abs(a - b) % H; return Math.min(d, H - d); };

function maxStep(a, b) {
  let alpha = 0, px = 0;
  ALPHAS.forEach(k => { alpha = Math.max(alpha, Math.abs(a[k] - b[k])); });
  PIXELS.forEach(k => { px = Math.max(px, Math.abs(a[k] - b[k])); });
  px = Math.max(px, circ(a.speckY, b.speckY), circ(a.bubbleY, b.bubbleY));
  CORNERS.forEach(c => {
    const p = project(a, c[0], c[1]), q = project(b, c[0], c[1]);
    px = Math.max(px, Math.hypot(p[0] - q[0], p[1] - q[1]));
  });
  return { alpha, px };
}

test('every value is finite', () => {
  const us = [-1];
  for (let u = 0; u <= 700; u += 50) us.push(u);
  for (let t = 0; t <= 20000; t += 5) {
    for (const u of us) {
      const s = frameState(t, u);
      for (const k of Object.keys(s)) assert.ok(Number.isFinite(s[k]), `${k} at t=${t} u=${u}`);
    }
  }
  for (let ms = 0; ms <= 120000; ms += 37) {
    const s = idleState(ms);
    for (const k of Object.keys(s)) assert.ok(Number.isFinite(s[k]), `${k} at idle ${ms}`);
  }
});

test('no jumps between 1 ms steps (reveal, hold, replay, idle)', () => {
  let worst = { alpha: 0, px: 0 };
  const take = m => { worst = { alpha: Math.max(worst.alpha, m.alpha), px: Math.max(worst.px, m.px) }; };
  for (let t = 1; t <= 20000; t++) take(maxStep(frameState(t - 1, -1), frameState(t, -1)));
  for (const t0 of [2500, 7000, 15000]) {
    take(maxStep(frameState(t0, -1), frameState(t0, 0)));
    for (let u = 1; u <= 800; u++) take(maxStep(frameState(t0 + u - 1, u - 1), frameState(t0 + u, u)));
  }
  for (let ms = 1; ms <= 60000; ms++) take(maxStep(idleState(ms - 1), idleState(ms)));
  assert.ok(worst.alpha <= 0.005, `alpha step ${worst.alpha}`);
  assert.ok(worst.px <= 1.5, `pixel step ${worst.px}`);
});

test('the end of the reveal is the hold state', () => {
  const s = frameState(3800, -1);
  for (const k of ['pitch', 'yaw', 'roll', 'softA', 'deepA', 'dyeA', 'sloshA']) assert.ok(Math.abs(s[k]) < 1e-9, k);
  for (const k of ['scale', 'faceA', 'sharpA', 'sharpS', 'softS', 'haloA', 'haloS']) assert.ok(Math.abs(s[k] - 1) < 1e-9, k);
  assert.ok(Math.abs(s.cy - die.ANSWER_Y) < 1e-9);
  for (let t = 6200; t <= 20000; t += 3) {
    const h = frameState(t, -1);
    assert.equal(h.facetA, 0); assert.equal(h.dyeA, 0); assert.equal(h.faceA, 1); assert.equal(h.sharpA, 1);
    assert.ok(Math.abs(h.cy - die.ANSWER_Y) <= 4);
    assert.ok(Math.abs(h.roll) <= 0.35 * Math.PI / 180 + 1e-12);
    assert.ok(h.haloA >= 0.64 - 1e-9 && h.haloA <= 1 + 1e-9);
  }
});

test('the replay ends at the documented layout', () => {
  for (const t of [7000 + die.REPLAY_MS, 9000, 19999]) {
    const s = frameState(t, die.REPLAY_MS + (t % 97));
    assert.equal(s.scale, die.REPLAY_SCALE);
    assert.ok(Math.abs(s.cy - die.REPLAY_Y) <= 4);
    assert.ok(Math.abs(s.roll) < 1e-12);
  }
  // with the face at rest the top edge and the tip sit where the hint and buttons expect them
  const s = frameState(7000, die.REPLAY_MS);
  const bob = s.cy - die.REPLAY_Y;
  assert.ok(Math.abs(project(s, 0, -260)[1] - bob - 61) < 2);
  // the rounded tip sits r (44 px, scaled) above the sharp corner, above the hint at y 486
  assert.ok(project(s, 0, 260)[1] - bob - 44 * die.REPLAY_SCALE < 486);
});

test('the sharp text only fades in, and speakAt lands while it arrives', () => {
  let prev = 0;
  for (let t = 0; t <= 7000; t++) {
    const a = frameState(t, -1).sharpA;
    assert.ok(a >= prev - 1e-12, `sharpA fell at ${t}`);
    prev = a;
  }
  assert.ok(Math.abs(frameState(3700, -1).sharpA - 1) < 1e-9);
  const at = frameState(die.SPEAK_AT, -1);
  assert.ok(at.softA > 0.3 && at.sharpA < 0.1);
  assert.equal(die.REPLAY_AT, 7000);
});

// ---------- plumbing with a fake PIXI ----------
test('scene plumbing: prepare, answer, frames, hand-over, destroy', async () => {
  const f = fakes();
  const scene = die.create({ PIXI: f.PIXI, document: f.document, font: 'sans-serif' });
  const kids = scene.root.children;
  assert.equal(kids.length, 13);
  const [bg, , , dye, , , , deep, face, soft, sharp] = kids;
  await scene.prepare();
  assert.equal(f.made.length, 9);
  assert.equal(bg.scale.x, 2);

  scene.setAnswer('Yes.');
  scene.setAnswer('Very doubtful.');
  assert.equal(f.made.length, 13);
  assert.ok(f.made[9].destroyed && f.made[10].destroyed);
  assert.equal(soft.texture, f.made[11]);

  scene.render(4200, -1);
  assert.ok(face.visible && sharp.visible && !deep.visible && !soft.visible && !dye.visible);
  const s = frameState(4200, -1), tl = project(s, -380, -340);   // the face texture's top-left corner
  assert.ok(Math.abs(face.vertices[0] - tl[0]) < 1e-3 && Math.abs(face.vertices[1] - tl[1]) < 1e-3);
  assert.ok(Array.from(face.vertices).every(Number.isFinite));

  // idle after the hold: the face fades out over the hand-over, the dye fades in
  scene.idle(10000);
  assert.ok(face.visible && Math.abs(face.alpha - 1) < 1e-9);
  scene.idle(10250);
  assert.ok(face.alpha > 0 && face.alpha < 1 && dye.alpha > 0 && dye.alpha < 1);
  scene.idle(10600);
  assert.ok(!face.visible && dye.visible);

  // render after idle starts where idle left off
  scene.idle(20000);
  const x = dye.position.x, y = dye.position.y;
  scene.render(0, -1);
  assert.ok(Math.abs(dye.position.x - x) < 1e-9 && Math.abs(dye.position.y - y) < 1e-9);
  scene.render(600, -1);
  assert.ok(Math.abs(dye.position.x - frameState(600, -1).dyeX) < 1e-9);

  scene.destroy();
  assert.ok(f.made.filter(t => !t.destroyed).length === 0);
  assert.equal(scene.root.transform, null);
  scene.render(100, -1);   // no-op after destroy
});
