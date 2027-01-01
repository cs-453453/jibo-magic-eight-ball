// Tests for the die in its ink: the frame numbers (pure) and the scene plumbing (fake PIXI).
//   node --test tests/die.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fakes } from './fakes.mjs';

const require = createRequire(import.meta.url);
const die = require('../answer/die.js');
const { frameState, project } = die;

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

test('every value is finite, also before the ink comes into view', () => {
  for (let t = -2000; t <= 20000; t += 5) {
    const s = frameState(t);
    for (const k of Object.keys(s)) assert.ok(Number.isFinite(s[k]), `${k} at t=${t}`);
  }
});

test('no jumps between 1 ms steps (reveal, hold)', () => {
  let worst = { alpha: 0, px: 0 };
  const take = m => { worst = { alpha: Math.max(worst.alpha, m.alpha), px: Math.max(worst.px, m.px) }; };
  for (let t = 1; t <= 20000; t++) take(maxStep(frameState(t - 1), frameState(t)));
  assert.ok(worst.alpha <= 0.005, `alpha step ${worst.alpha}`);
  assert.ok(worst.px <= 1.5, `pixel step ${worst.px}`);
});

test('the end of the reveal is the hold state', () => {
  const s = frameState(3800);
  for (const k of ['pitch', 'yaw', 'roll', 'softA', 'deepA', 'dyeA', 'sloshA']) assert.ok(Math.abs(s[k]) < 1e-9, k);
  for (const k of ['scale', 'faceA', 'sharpA', 'sharpS', 'softS', 'haloA', 'haloS']) assert.ok(Math.abs(s[k] - 1) < 1e-9, k);
  assert.ok(Math.abs(s.cy - die.ANSWER_Y) < 1e-9);
  for (let t = 6200; t <= 20000; t += 3) {
    const h = frameState(t);
    assert.equal(h.facetA, 0); assert.equal(h.dyeA, 0); assert.equal(h.faceA, 1); assert.equal(h.sharpA, 1);
    assert.ok(Math.abs(h.cy - die.ANSWER_Y) <= 4);
    assert.ok(Math.abs(h.roll) <= 0.35 * Math.PI / 180 + 1e-12);
    assert.ok(h.haloA >= 0.64 - 1e-9 && h.haloA <= 1 + 1e-9);
  }
});

test('the sharp text only fades in, and TEXT_AT lands while it arrives', () => {
  let prev = 0;
  for (let t = 0; t <= 7000; t++) {
    const a = frameState(t).sharpA;
    assert.ok(a >= prev - 1e-12, `sharpA fell at ${t}`);
    prev = a;
  }
  assert.ok(Math.abs(frameState(3700).sharpA - 1) < 1e-9);
  const at = frameState(die.TEXT_AT);
  assert.ok(at.softA > 0.3 && at.sharpA < 0.1);
});

// ---------- plumbing with a fake PIXI ----------
test('scene plumbing: prepare, answer, frames, destroy', async () => {
  const f = fakes();
  const scene = die.create({ PIXI: f.PIXI, document: f.document, font: 'sans-serif' });
  const [bg, , , dye, , group] = scene.root.children;
  const [, , deep, face, soft, sharp] = group.children;
  await scene.prepare();
  assert.equal(f.made.length, 9);
  assert.equal(bg.scale.x, 2);

  scene.setAnswer('Yes.');
  scene.setAnswer('Very doubtful.');
  assert.equal(f.made.length, 13);
  assert.ok(f.made[9].destroyed && f.made[10].destroyed);
  assert.equal(soft.texture, f.made[11]);

  const at = { y: 360, s: 0.9, alpha: 1 };
  scene.render(4200, at);
  assert.ok(face.visible && sharp.visible && !deep.visible && !soft.visible && !dye.visible);
  assert.deepEqual([group.position.x, group.position.y, group.scale.x, group.alpha], [640, 360, 0.9, 1]);
  const s = frameState(4200), tl = project(s, -380, -340);   // the face texture's top-left corner
  assert.ok(Math.abs(face.vertices[0] - tl[0]) < 1e-3 && Math.abs(face.vertices[1] - tl[1]) < 1e-3);
  assert.ok(Array.from(face.vertices).every(Number.isFinite));
  scene.render(4200, { y: 360, s: 0.9, alpha: 0 });
  assert.equal(group.visible, false, 'a faded answer is not drawn');

  scene.destroy();
  assert.ok(f.made.filter(t => !t.destroyed).length === 0);
  assert.equal(scene.root.transform, null);
  scene.render(100, at);   // no-op after destroy
});
