// Fake PIXI and document objects for the scene tests (no GPU, no canvas).

export function fakes() {
  const made = [];
  class Point { constructor() { this.x = 0; this.y = 0; } set(x, y) { this.x = x; this.y = y === undefined ? x : y; } }
  class Node { constructor() { this.position = new Point(); this.pivot = new Point(); this.scale = new Point(); this.scale.set(1); this.anchor = new Point(); this.alpha = 1; this.visible = true; this.transform = {}; } destroy() { this.transform = null; } }
  class Container extends Node {
    constructor() { super(); this.children = []; }
    addChild(c) { this.children.push(c); return c; }
    destroy(o) { super.destroy(); if (o && o.children) this.children.forEach(c => c.destroy(o)); this.children = []; }
  }
  class Sprite extends Node { constructor(t) { super(); this.texture = t; } }
  class Graphics extends Container { beginFill() {} drawCircle() {} endFill() {} }
  class Texture {
    constructor(c) { this.canvas = c; this.destroyed = false; }
    destroy() { this.destroyed = true; }
    static fromCanvas(c) { const t = new Texture(c); made.push(t); return t; }
  }
  Texture.EMPTY = new Texture(null);
  class Plane extends Container {
    constructor(t, vx, vy) { super(); this.texture = t; this.vertices = new Float32Array(vx * vy * 2); this._glDatas = {}; }
    refresh() {}
  }
  const PIXI = { Container, Sprite, Graphics, Texture, SCALE_MODES: { LINEAR: 1 }, mesh: { Plane } };
  const noop = () => {};
  function context() {
    const state = { font: '10px x' };
    return new Proxy(state, {
      get(target, k) {
        if (k in target) return target[k];
        if (k === 'measureText') return s => ({ width: s.length * 0.6 * parseFloat(/(\d+)px/.exec(target.font)[1]) });
        if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
        return noop;
      },
      set(target, k, v) { target[k] = v; return true; }
    });
  }
  const document = { createElement: () => ({ width: 0, height: 0, getContext: context }) };
  return { PIXI, document, made };
}


// A fuller fake (parents, masks, Graphics) for the story scene.
export function fakeEnv(masks) {
    let live = 0;
    class Point { constructor(v) { this.set(v || 0); } set(x, y) { this.x = x; this.y = y == null ? x : y; } }
    class Container {
        constructor() {
            this.children = []; this.parent = null; this.position = new Point(); this.scale = new Point(1);
            this.pivot = new Point(); this.anchor = new Point(); this.rotation = 0; this.alpha = 1;
            this.visible = true; this.renderable = true; this._mask = null; this.destroyed = false;
        }
        get mask() { return this._mask; }
        set mask(m) { if (this._mask) this._mask.renderable = true; this._mask = m; if (m) m.renderable = false; }
        addChild(c) { if (c.parent) c.parent.removeChild(c); c.parent = this; this.children.push(c); return c; }
        removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parent = null; }
        destroy(o) { if (o && o.children) this.children.slice().forEach(c => c.destroy(o)); this.destroyed = true; }
    }
    class Sprite extends Container { constructor(t) { super(); this.texture = t; } }
    class Graphics extends Container { beginFill() {} drawCircle() {} endFill() {} }
    const Texture = {
        EMPTY: { empty: true },
        fromCanvas(c) { live++; let gone = false; return { canvas: c, destroy() { if (!gone) { gone = true; live--; } } }; }
    };
    const gradient = () => ({ addColorStop() {} });
    function context() {
        const state = { font: '10px x' };
        return new Proxy(state, {
            get(o, k) {
                if (k in o) return o[k];
                if (k === 'measureText') return text => ({ width: String(text).length * parseFloat(/(\d+)px/.exec(o.font)[1]) * 0.6 });
                if (k === 'createLinearGradient' || k === 'createRadialGradient') return gradient;
                return () => {};
            },
            set(o, k, v) { o[k] = v; return true; }
        });
    }
    const document = { createElement: () => ({ width: 0, height: 0, getContext: () => context() }) };
    const env = { PIXI: { Container, Sprite, Graphics, Texture }, document, font: 'sans-serif' };
    if (masks === false) env.masks = false;
    return { env, live: () => live, Graphics };
}
