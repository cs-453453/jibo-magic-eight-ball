'use strict';
// Answer screen "story": a Magic 8 Ball shows its white 8 while Jibo asks, shakes with his wiggle when
// the question is heard, turns over to its window, the die rises in it and the answer pops out to the
// front; "try again" turns the ball back to its 8 (D31). Textures are painted once on a canvas (D20);
// every frame is frameState(t, u, back, breath).
// Look: flat vector shapes in the style of Jibo's emoji, one two-stop diagonal gradient per shape
// and at most one thin white arc as the highlight.

const ease = require('./ease');
const layout = require('./layout');
const makeArt = require('./art');
const prog = ease.prog, lerp = ease.lerp;
const ioSine = ease.easeInOutSine, outCubic = ease.easeOutCubic, outQuad = ease.easeOutQuad;
const ioCubic = ease.easeInOutCubic, outBack = ease.easeOutBack, rotSettle = ease.rotSettle;

const TAU = Math.PI * 2;
const deg = d => d * Math.PI / 180;

// ---------- geometry (1280x720) ----------
const DISC_D = 236;                               // the white 8-disc on the ball's back
const BALL = { x: 640, y: 360, r: 280 };
const FLOOR_Y = BALL.y + BALL.r;                  // rocking pivot
const WIN = { dy: -56, rOut: 160, rIn: 142 };     // the window on the front, upper middle
const WIN_Y = BALL.y + WIN.dy;
const BODY_S = 2 * BALL.r + 8;                    // ball textures: flat look, so no room for a glow
const BLUR_S = 704;                               // the blurred ball needs room for its spread
// the ball's highlight arc (as Jibo's emoji draw it), with its box around the ball centre
const SHINE = (() => {
    const r = BALL.r * 0.855, w = 18, pad = w / 2 + 2, xs = [], ys = [];
    for (let a = 208; a <= 263; a++) { xs.push(r * Math.cos(deg(a))); ys.push(r * Math.sin(deg(a))); }
    return { r: r, w: w, x0: Math.floor(Math.min.apply(null, xs) - pad), x1: Math.ceil(Math.max.apply(null, xs) + pad),
        y0: Math.floor(Math.min.apply(null, ys) - pad), y1: Math.ceil(Math.max.apply(null, ys) + pad) };
})();
const TRI_H = layout.TRI_H;
const CENTROID_DY = TRI_H / 2 - TRI_H / 3;        // face bbox centre (die pivot) to its centroid
const S_WIN = 0.31;                               // die scale inside the window
const ANSWER_Y = layout.ANSWER_Y, REPLAY_Y = layout.REPLAY_Y, REPLAY_SCALE = layout.REPLAY_SCALE;

// ---------- timing (ms; t = 0 is when the question is heard: the shake and Jibo's wiggle start) ----------
const SHAKE_MS = 1900;                            // Jibo's wiggle (shift_10) lasts about 1.9 s (D25)
const TURN_AT = SHAKE_MS, TURN_MS = 900;          // then the ball turns over to its window
const RISE_AT = 3300;                             // the die rises in the window once the turn has settled
const POP_AT = RISE_AT + 1400, HOLD_AT = POP_AT + 1200;
const SPEAK_AT = POP_AT + 600, REPLAY_AT = POP_AT + 4500, REPLAY_MS = layout.REPLAY_MS;
const BACK_TURN = 400, BACK_MS = 1800;            // "try again": the answer fades, then the ball turns back
const BREATH = 0.015, BREATH_MS = 4000;           // the idle ball: calm, barely there

// the ball's scale in the question state
function idleScale(ms) { return 1 + BREATH * Math.sin(TAU * ms / BREATH_MS); }

// A feature on the ball's surface at longitude lam (deg, 0 = facing us) with radius r slides
// sideways and foreshortens so that its outer edge meets the rim at 90 deg (a 2D fake of a turn).
function onSphere(lam, r) {
    const c = Math.cos(deg(lam));
    if (c <= 0.001) return null;
    return { dx: Math.sin(deg(lam)) * (BALL.r - r * c), sx: c, alpha: Math.min(1, c / 0.3) };
}

// Everything render() sets, as numbers. t = ms since the question was heard (0 and below: the question
// state); u = ms since the replay was asked for, or -1; back = ms since "try again" began turning the
// ball back, or -1 (t and u then stay where they were); breath = the idle ball's last scale, eased back
// to rest as the shake starts.
function frameState(t, u, back, breath) {
    t = Math.max(0, t);
    const rU = u == null || u < 0 ? 0 : ioCubic(prog(u, 0, REPLAY_MS));
    const b = back == null || back < 0 ? -1 : back;
    const k = b >= 0 ? ioSine(prog(b, 0, BACK_TURN)) : 0;   // the turn-back's fade of the answer
    const r = t - RISE_AT, p = t - POP_AT;                   // clocks of the rise and of the pop-out

    // 1. the shake, with Jibo's wiggle: rock about the floor point, squash and stretch at twice the rate
    const shaking = t > 0 && t < SHAKE_MS, per = SHAKE_MS / 3;
    const env = ioSine(prog(t, 0, 200)) * (1 - ioSine(prog(t, SHAKE_MS - 550, SHAKE_MS)));
    const rock = shaking ? 5 * env * Math.sin(TAU * t / per) : 0;
    const sq = shaking ? 0.022 * env * Math.cos(2 * TAU * t / per) : 0;
    const rest = lerp(breath == null ? 1 : breath, 1, ioSine(prog(t, 0, 300)));

    // 2. the turn over (180 deg, small overshoot); the turn-back goes on to 360 deg, the 8 side again
    let lam = 180 * ioSine(prog(t, TURN_AT, TURN_AT + TURN_MS)) + 6 * Math.sin(Math.PI * prog(t, TURN_AT + 550, RISE_AT));
    if (b >= 0) {
        lam = 180 + 180 * ioSine(prog(b, BACK_TURN, BACK_TURN + TURN_MS)) +
            6 * Math.sin(Math.PI * prog(b, BACK_TURN + 550, BACK_MS));
    }
    // the ball with its window baked in, while nothing turns
    const front = b >= 0 ? b < BACK_TURN : t >= RISE_AT;

    // 3. pop-out: the ball recedes, cross-fades to its pre-blurred copy and dims; the turn-back undoes it
    const recede = lerp(1 - 0.06 * outCubic(prog(p, 0, 1000)), 1, k);
    const sharpA = lerp(1 - ioSine(prog(p, 0, 700)), 1, k);

    const f = front ? null : onSphere(lam, DISC_D / 2);
    const win = front ? null : onSphere(lam - 180, WIN.rOut);
    const wx = BALL.x + (win ? win.dx : 0);
    const turning = b >= 0 ? b > BACK_TURN && b < BACK_MS : t > TURN_AT && t < RISE_AT;

    const s = {
        t: t, u: u == null ? -1 : u, back: b,
        group: { rot: deg(rock), sx: 1 + sq, sy: 1 - sq, recede: recede * rest },
        masks: { ball: turning, window: b < 0 && r >= 0 && r < 1400 },
        blur: { alpha: 0.65 * ioSine(prog(p, -50, 600)) * lerp(1, 0.75, rU) * (1 - k) },
        disc: { on: !!f, x: f ? BALL.x + f.dx : BALL.x, sx: f ? f.sx : 1, alpha: f ? f.alpha : 0 },
        eight: { on: !!f, alpha: f ? f.alpha : 0 },
        body: { on: !front },
        front: { on: front, alpha: sharpA },
        shine: { on: true, alpha: front ? sharpA : 1 },
        window: { on: !!win, x: wx, sx: win ? win.sx : 1, alpha: win ? win.alpha : 0 },
        glass: front ? { on: true, x: wx, sx: 1, alpha: lerp(1 - prog(p, -250, 0), 1, k) }
            : { on: !!win, x: wx, sx: win ? win.sx : 1, alpha: win ? win.alpha : 0 },
        spill: { on: front, x: wx, alpha: 0.75 * outCubic(prog(r, 400, 1600)) * sharpA * (1 - k) },
        fluid: { on: front, x: wx, alpha: lerp(0.35 * ioSine(prog(r, 0, 300)), 1, ioSine(prog(r, 0, 1400))) * sharpA * (1 - k) },
        die: null
    };

    let die;
    if (r >= 0 && r < 1400) {
        // 4a. the die rises inside the window: small, dark, soft
        const du = prog(r, 0, 1400), uc = outCubic(du), ds = lerp(0.24, S_WIN, uc);
        const soft = outQuad(prog(r, 800, 1400));
        die = {
            on: true, inWindow: true, x: wx, y: WIN_Y + CENTROID_DY * ds + 70 * (1 - uc),
            s: ds, sy: lerp(0.55, 1, outBack(du, 0.9)), rot: deg(-9 * rotSettle(du)),
            halo: 0, haloS: 0.9, facets: 0,
            deep: 0.9 * ioSine(prog(r, 0, 600)) * (1 - prog(r, 900, 1400)),
            face: 0.75 * ioSine(prog(r, 500, 1400)),
            // the murky text grows to the pop-out's start size while it appears, so POP_AT does not jump
            soft: 0.5 * soft, softS: lerp(1, 1.06, soft),
            sharp: 0, sharpS: 1.04
        };
    } else if (r >= 1400) {
        // 4b. the answer pops out to the front, settles, then holds (periodic) and makes room for the replay
        const v = outCubic(prog(p, 0, 1000)), ti = p - 1200;
        let ds = lerp(S_WIN, 1, v) * (1 + 0.012 * Math.sin(Math.PI * prog(p, 900, 1500)));
        let y = lerp(WIN_Y + CENTROID_DY * S_WIN, ANSWER_Y, v);
        const bob = p > 1200 ? 2.5 * Math.sin(TAU * ti / 4000) * prog(p, 1200, 1800) : 0;
        y = lerp(y, REPLAY_Y, rU) + bob;
        ds = lerp(ds, REPLAY_SCALE, rU);
        const breathe = p > 1200 ? 0.82 + 0.18 * Math.cos(TAU * ti / 3300) : 1;
        const haloU = outCubic(prog(p, 0, 900)), sharpU = ioSine(prog(p, 500, 1200));
        die = {
            on: true, inWindow: false, x: BALL.x, y: y, s: ds, sy: 1, rot: 0,
            halo: haloU * breathe, haloS: lerp(0.9, 1, haloU),
            facets: 0.45 * prog(p, 100, 800) * (1 - ioSine(prog(p, 1200, 3000))),
            deep: 0,
            face: lerp(0.75, 1, ioSine(prog(p, 0, 400))),
            soft: lerp(0.5, 0.85, outQuad(prog(p, 0, 300))) * (1 - prog(p, 500, 1100)),
            softS: lerp(1.06, 1, prog(p, 0, 1100)),
            sharp: sharpU, sharpS: lerp(1.04, 1, sharpU)
        };
    } else {
        die = { on: false, inWindow: false, x: wx, y: WIN_Y, s: 0.24, sy: 0.55, rot: 0, halo: 0, haloS: 0.9,
            facets: 0, deep: 0, face: 0, soft: 0, softS: 1, sharp: 0, sharpS: 1.04 };
    }
    if (k > 0) {
        // the turn-back fades the answer out before the ball turns
        ['halo', 'facets', 'deep', 'face', 'soft', 'sharp'].forEach(n => { die[n] *= 1 - k; });
        if (k >= 1) die.on = false;
    }
    s.die = die;
    return s;
}

// A texture may be freed once t passes the time after which it is not shown again this turn. The ball's
// own textures stay: the turn-back needs them (D31).
const FREE_AFTER = [['faceDeep', POP_AT], ['textSoft', HOLD_AT], ['facets', POP_AT + 3000]];
// answer-independent textures, in the order prepare() paints them
const STATIC = ['body', 'disc', 'eight', 'shine', 'window', 'front', 'glass', 'fluid', 'spill', 'blur',
    'face', 'faceDeep', 'facets', 'halo'];
// without these the scene is not worth showing: a failed paint hands over to the plain screen (D17)
const ESSENTIAL = ['body', 'front', 'face'];

function create(env) {
    const PIXI = env.PIXI;
    const useMasks = env.masks !== false;
    const art = makeArt(env);
    const canvas = art.canvas;

    // ---------- painters (one per shape, so the look can be tuned on its own) ----------
    function diag(g, cx, cy, r, c0, c1) {
        const lg = g.createLinearGradient(cx - r * 0.7, cy - r * 0.7, cx + r * 0.7, cy + r * 0.7);
        lg.addColorStop(0, c0); lg.addColorStop(1, c1);
        return lg;
    }
    function disk(g, cx, cy, r, fill) { g.fillStyle = fill; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill(); }
    // the single highlight of a round glossy shape: a thin arc inside the upper-left rim, 10 to 12 o'clock
    function highlightArc(g, cx, cy, r, width, alpha) {
        g.save();
        g.lineCap = 'round'; g.lineWidth = width; g.strokeStyle = 'rgba(255,255,255,' + alpha + ')';
        g.beginPath(); g.arc(cx, cy, r, deg(208), deg(263)); g.stroke();
        g.restore();
    }

    // the white 8-disc on the ball's back
    function paintDisc() {
        const D = DISC_D, c = canvas(D + 4, D + 4), g = c.getContext('2d'), o = c.width / 2;
        disk(g, o, o, D / 2, diag(g, o, o, D / 2, '#F5F5F4', '#CBC9C7'));
        return c;
    }
    // the toy's 8, as on the menu icon: two equal loops with cut corners, drawn in a 190 px disc and scaled
    function paintEight() {
        const D = DISC_D, c = canvas(D, D), g = c.getContext('2d'), k = D / 190;
        const loop = (y0, y1) => {
            const x0 = 67, x1 = 123, q = 13;
            g.moveTo(x0 + q, y0); g.lineTo(x1 - q, y0); g.lineTo(x1, y0 + q); g.lineTo(x1, y1 - q);
            g.lineTo(x1 - q, y1); g.lineTo(x0 + q, y1); g.lineTo(x0, y1 - q); g.lineTo(x0, y0 + q); g.closePath();
        };
        g.scale(k, k);
        g.strokeStyle = '#111114'; g.lineWidth = 11; g.lineJoin = 'miter';
        g.beginPath(); loop(52, 95); loop(95, 138); g.stroke();
        return c;
    }
    function paintBall(g, o) { disk(g, o, o, BALL.r, diag(g, o, o, BALL.r, '#3E3E52', '#101018')); }
    // the ball's highlight, its own small sprite so the window turning past never covers it
    function paintShine(g, o) { highlightArc(g, o, o, SHINE.r, SHINE.w, 0.8); }
    function shineCanvas() {
        const c = canvas(SHINE.x1 - SHINE.x0, SHINE.y1 - SHINE.y0), g = c.getContext('2d');
        g.translate(-SHINE.x0, -SHINE.y0); paintShine(g, 0);
        c.offX = (SHINE.x0 + SHINE.x1) / 2; c.offY = (SHINE.y0 + SHINE.y1) / 2;
        return c;
    }
    function paintWindow(g, wx, wy) {
        disk(g, wx, wy, WIN.rOut, diag(g, wx, wy, WIN.rOut, '#4A4A5E', '#1A1A24'));
        disk(g, wx, wy, WIN.rIn, diag(g, wx, wy, WIN.rIn, '#0B0C33', '#03040C'));
    }
    // the window's glass: the same single arc, smaller
    function paintGlass(g, wx, wy) { highlightArc(g, wx, wy, WIN.rIn - 16, 6, 0.5); }
    // the violet dye glow, a disc the size of the window (k = paint scale)
    function paintFluid(g, cx, cy, k) {
        const rg = g.createRadialGradient(cx, cy - 8 * k, 0, cx, cy, WIN.rIn * k);
        rg.addColorStop(0, 'rgba(60,80,255,0.50)'); rg.addColorStop(0.6, 'rgba(50,40,200,0.22)'); rg.addColorStop(1, 'rgba(30,20,120,0.05)');
        disk(g, cx, cy, WIN.rIn * k, rg);
    }
    // the glow ring around the window
    function paintSpill(g, cx, cy, k) {
        const rg = g.createRadialGradient(cx, cy, (WIN.rIn - 6) * k, cx, cy, 250 * k);
        rg.addColorStop(0, 'rgba(74,107,255,0)'); rg.addColorStop(0.07, 'rgba(74,107,255,0.55)');
        rg.addColorStop(0.35, 'rgba(70,60,230,0.18)'); rg.addColorStop(1, 'rgba(60,40,200,0)');
        g.fillStyle = rg; g.fillRect(cx - 260 * k, cy - 260 * k, 520 * k, 520 * k);
    }
    function ballCanvas(withWindow) {
        const c = canvas(BODY_S, BODY_S), g = c.getContext('2d'), o = BODY_S / 2;
        paintBall(g, o);
        if (withWindow) paintWindow(g, o, o + WIN.dy);
        return c;
    }
    function single(paint, size) {
        const c = canvas(size, size);
        paint(c.getContext('2d'), size / 2, size / 2, 1);
        return c;
    }
    function halfSize(paint, size) {
        const c = canvas(size / 2, size / 2);
        paint(c.getContext('2d'), size / 4, size / 4, 0.5);
        return c;
    }
    function shrink(src) {
        const c = canvas(Math.round(src.width / 2), Math.round(src.height / 2));
        c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
        src.width = src.height = 0;
        return c;
    }
    // The resting ball with its glowing window, blurred once by a downscale/upscale chain (no filter):
    // 704 -> 44 -> 352 px, shown at 2x.
    function paintBlur() {
        const src = canvas(BLUR_S, BLUR_S), g = src.getContext('2d'), o = BLUR_S / 2, wy = o + WIN.dy;
        paintBall(g, o); paintShine(g, o); paintWindow(g, o, wy);
        g.save(); g.globalAlpha = 0.75; paintSpill(g, o, wy, 1); g.restore();
        paintFluid(g, o, wy, 1); paintFluid(g, o, wy, 1);
        paintGlass(g, o, wy);
        let c = src;
        for (let i = 0; i < 4; i++) c = shrink(c);
        for (let i = 0; i < 3; i++) {
            const n = canvas(c.width * 2, c.height * 2);
            n.getContext('2d').drawImage(c, 0, 0, n.width, n.height);
            c.width = c.height = 0; c = n;
        }
        return c;
    }
    // the answer text, cropped to its block (most of the 760x680 face is empty)
    let fit = null;
    function paintText(murky) {
        if (!fit) return null;
        const big = art.buildText(fit, murky), pad = 24;
        const maxW = Math.max.apply(null, fit.widths);
        const x0 = Math.max(0, Math.floor(art.FACE_TW / 2 - maxW / 2 - pad));
        const y0 = Math.max(0, Math.floor(art.FACE_PAD + fit.top - pad));
        const w = Math.min(art.FACE_TW - x0, 2 * Math.ceil((art.FACE_TW / 2 - x0))) & ~1;
        const h = Math.min(art.FACE_TH - y0, Math.ceil(fit.lines.length * fit.lh + 2 * pad)) & ~1;
        const c = canvas(w, h);
        c.getContext('2d').drawImage(big, x0, y0, w, h, 0, 0, w, h);
        big.width = big.height = 0;
        c.offX = x0 + w / 2 - art.FACE_TW / 2; c.offY = y0 + h / 2 - art.FACE_TH / 2;
        return c;
    }
    const PAINT = {
        disc: paintDisc, eight: paintEight,
        body: () => ballCanvas(false), front: () => ballCanvas(true), shine: shineCanvas,
        window: () => single(paintWindow, 2 * WIN.rOut + 4),
        glass: () => single(paintGlass, 2 * WIN.rIn + 4),
        fluid: () => halfSize(paintFluid, 2 * WIN.rIn + 4),
        spill: () => halfSize(paintSpill, 520),
        blur: paintBlur,
        face: art.buildFace, faceDeep: art.buildFaceDeep,
        facets: () => shrink(art.buildFacets()),     // soft: half size, shown at 2x
        halo: () => shrink(art.buildHalo()),
        textSoft: () => paintText(true), textSharp: () => paintText(false)
    };

    // ---------- display tree ----------
    const root = new PIXI.Container();
    const ballGroup = new PIXI.Container();     // rocks about the floor point
    const ballInner = new PIXI.Container();     // recedes about the ball centre
    const features = new PIXI.Container();      // on the ball's surface: masked by the ball while it turns
    const windowContents = new PIXI.Container(); // dye glow and the rising die: masked by the window
    const dieLayer = new PIXI.Container();
    const die = new PIXI.Container();
    ballGroup.position.set(BALL.x, FLOOR_Y); ballGroup.pivot.set(BALL.x, FLOOR_Y);
    ballInner.position.set(BALL.x, BALL.y); ballInner.pivot.set(BALL.x, BALL.y);
    root.addChild(ballGroup); root.addChild(dieLayer);
    ballGroup.addChild(ballInner);

    const sprites = {};
    function sprite(name, parent) {
        const sp = new PIXI.Sprite(PIXI.Texture.EMPTY);
        sp.anchor.set(0.5); sp.visible = false;
        parent.addChild(sp);
        sprites[name] = sp;
        return sp;
    }
    ['blur', 'body', 'front'].forEach(n => sprite(n, ballInner));
    ballInner.addChild(features);
    ['disc', 'eight', 'window', 'spill'].forEach(n => sprite(n, features));
    features.addChild(windowContents);
    sprite('fluid', windowContents);
    sprite('glass', features);
    sprite('shine', ballInner);
    ['halo', 'facets', 'faceDeep', 'face', 'textSoft', 'textSharp'].forEach(n => sprite(n, die));

    // Stencil masks, kept in these few lines: with env.masks === false the scene only loses its clipping.
    function circleMask(x, y, r) {
        if (!useMasks) return null;
        const g = new PIXI.Graphics();
        g.beginFill(0xffffff); g.drawCircle(x, y, r); g.endFill();
        g.renderable = false;
        ballInner.addChild(g);
        return g;
    }
    function setMask(target, g, on) {
        if (!g) return;
        const m = on ? g : null;
        if (target.mask !== m) target.mask = m;
        g.renderable = false;   // PIXI makes a released mask renderable again
    }
    const ballMask = circleMask(BALL.x, BALL.y, BALL.r - 3);
    const windowMask = circleMask(BALL.x, WIN_Y, WIN.rIn);

    // ---------- textures ----------
    const tex = {};
    function need(name) {
        if (tex[name] === undefined) {
            const c = PAINT[name]();
            tex[name] = c ? { c: c, t: PIXI.Texture.fromCanvas(c) } : null;
            if (c) sprites[name].texture = tex[name].t;
        }
        return tex[name];
    }
    function free(name) {
        const e = tex[name];
        delete tex[name];
        if (!e) return;
        sprites[name].texture = PIXI.Texture.EMPTY;
        e.t.destroy(true);
        e.c.width = e.c.height = 0;
    }

    // answering: a reveal has begun, so painting freed textures again would fight render()'s freeing
    let destroyed = false, preparing = null, restScale = 1, answering = false;
    function prepare() {
        if (preparing) return preparing;
        preparing = new Promise((resolve, reject) => {
            const step = () => {
                if (destroyed || answering) { resolve(); return; }
                const name = STATIC.find(n => tex[n] === undefined);
                if (!name) { resolve(); return; }
                try { need(name); } catch (e) {
                    tex[name] = null;
                    if (ESSENTIAL.indexOf(name) >= 0) { reject(e); return; }
                }
                if (tex[name] === null && ESSENTIAL.indexOf(name) >= 0) { reject(new Error('answer screen: no texture for ' + name)); return; }
                setTimeout(step, 0);
            };
            setTimeout(step, 0);
        });
        const done = () => { preparing = null; };
        preparing.then(done, done);
        return preparing;
    }

    // ---------- applying a frame ----------
    function show(name, on, alpha) {
        const sp = sprites[name];
        if (!on || !(alpha > 0.001) || !need(name)) { sp.visible = false; return null; }
        sp.visible = true; sp.alpha = Math.min(1, alpha);
        return sp;
    }
    function apply(st) {
        ballGroup.rotation = st.group.rot;
        ballGroup.scale.set(st.group.sx, st.group.sy);
        ballInner.scale.set(st.group.recede);
        setMask(features, ballMask, st.masks.ball);
        setMask(windowContents, windowMask, st.masks.window);

        let sp = show('blur', true, st.blur.alpha);
        if (sp) { sp.position.set(BALL.x, BALL.y); sp.scale.set(BLUR_S / tex.blur.c.width); }
        sp = show('body', st.body.on, 1);
        if (sp) sp.position.set(BALL.x, BALL.y);
        sp = show('front', st.front.on, st.front.alpha);
        if (sp) sp.position.set(BALL.x, BALL.y);
        sp = show('disc', st.disc.on, st.disc.alpha);
        if (sp) { sp.position.set(st.disc.x, BALL.y); sp.scale.set(st.disc.sx, 1); }
        sp = show('eight', st.eight.on, st.eight.alpha);
        if (sp) { sp.position.set(st.disc.x, BALL.y); sp.scale.set(st.disc.sx, 1); }
        sp = show('window', st.window.on, st.window.alpha);
        if (sp) { sp.position.set(st.window.x, WIN_Y); sp.scale.set(st.window.sx, 1); }
        sp = show('spill', st.spill.on, st.spill.alpha);
        if (sp) { sp.position.set(st.spill.x, WIN_Y); sp.scale.set(2); }
        sp = show('fluid', st.fluid.on, st.fluid.alpha);
        if (sp) { sp.position.set(st.fluid.x, WIN_Y); sp.scale.set(2); }
        sp = show('glass', st.glass.on, st.glass.alpha);
        if (sp) { sp.position.set(st.glass.x, WIN_Y); sp.scale.set(st.glass.sx, 1); }
        sp = show('shine', st.shine.on, st.shine.alpha);
        if (sp) {
            sp.position.set(BALL.x + tex.shine.c.offX, BALL.y + tex.shine.c.offY);
        }

        const d = st.die, parent = d.inWindow ? windowContents : dieLayer;
        if (die.parent !== parent) parent.addChild(die);
        die.visible = d.on;
        if (!d.on) return;
        die.position.set(d.x, d.y); die.rotation = d.rot; die.scale.set(d.s, d.s * d.sy);
        sp = show('halo', true, d.halo);
        if (sp) { sp.position.set(0, -30); sp.scale.set(2 * d.haloS); }
        sp = show('facets', true, d.facets);
        if (sp) sp.scale.set(2);
        show('faceDeep', true, d.deep);
        show('face', true, d.face);
        sp = show('textSoft', true, d.soft);
        if (sp) { sp.scale.set(d.softS); sp.position.set(tex.textSoft.c.offX * d.softS, tex.textSoft.c.offY * d.softS); }
        sp = show('textSharp', true, d.sharp);
        if (sp) { sp.scale.set(d.sharpS); sp.position.set(tex.textSharp.c.offX * d.sharpS, tex.textSharp.c.offY * d.sharpS); }
    }

    const scene = {
        root: root,
        speakAt: SPEAK_AT,
        replayAt: REPLAY_AT,
        replayMs: REPLAY_MS,
        backMs: BACK_MS,
        prepare: prepare,
        setAnswer(text) {
            answering = true;
            free('textSoft'); free('textSharp');
            fit = text ? art.fitText(String(text)) : null;
            need('textSoft'); need('textSharp');
            scene.render(0, -1);
        },
        // the question state: the ball's 8 side, breathing very slightly
        idle(ms) {
            if (destroyed) return;
            answering = false;
            restScale = idleScale(ms);
            apply(frameState(0, -1, -1, restScale));
            // textures freed during the last answer come back in small steps while Jibo listens
            if (!preparing && STATIC.some(n => tex[n] === undefined)) prepare();
        },
        render(t, u) {
            if (destroyed) return;
            const st = frameState(t, u, -1, restScale);
            apply(st);
            FREE_AFTER.forEach(p => { if (st.t >= p[1] && tex[p[0]] !== undefined) free(p[0]); });
        },
        // "try again": ms since the turn-back began, with t and u of the last answer frame (D31)
        back(ms, t, u) {
            if (destroyed) return;
            apply(frameState(t, u, ms, 1));
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            Object.keys(tex).forEach(free);
            root.destroy({ children: true });
        }
    };
    return scene;
}

module.exports = {
    create: create, frameState: frameState, idleScale: idleScale,
    SHAKE_MS: SHAKE_MS, RISE_AT: RISE_AT, POP_AT: POP_AT, SPEAK_AT: SPEAK_AT, REPLAY_AT: REPLAY_AT, REPLAY_MS: REPLAY_MS,
    BACK_MS: BACK_MS,
    ANSWER_Y: ANSWER_Y, REPLAY_Y: REPLAY_Y, REPLAY_SCALE: REPLAY_SCALE
};
