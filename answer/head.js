'use strict';
// Answer style "head": Jibo's whole head is the eight ball. Its white 8 shows while he asks; with his
// wiggle the ball turns sideways, the 8 leaves to the left and the ink window comes round from the
// right; then the die (answer/die.js) floats up in it. "Try again" turns the ball on to its 8.
// t = ms since the wiggle began, u = ms since the replay was asked for (-1: not asked), back = ms since
// "try again" (-1: not yet). Every frame is frameState(t, u, back, breath).

const ease = require('./ease');
const layout = require('./layout');
const makeArt = require('./art');
const makeDie = require('./die');
const prog = ease.prog, lerp = ease.lerp, ioSine = ease.easeInOutSine, ioCubic = ease.easeInOutCubic;

const TAU = Math.PI * 2;
const deg = d => d * Math.PI / 180;

const CX = 640, CY = 360;
const BALL_R = 700;                               // the ball is wider than the screen: its edge never shows
const DISC_D = 480;                               // the white disc with the 8
const WIN_OUT = 344, WIN_IN = 320;                // the window's ring, as large as the screen allows
const FACE_S = 0.92;                              // the answer face at this size fits inside the window
const LIFT_S = 0.67, LIFT_Y = 118;                // the window makes room for the replay buttons
const LOOSE = 7;                                  // deg the 8 trails behind Jibo's sway before the turn

const TURN_AT = 450, TURN_END = 1750;             // within the 1.93 s wiggle; the window settles by 2100
const DIE_AHEAD = makeDie.RISE_AT + 150 - TURN_END; // the die starts to rise just before the turn ends
const SPEAK_AT = makeDie.TEXT_AT - DIE_AHEAD;
const REPLAY_AT = SPEAK_AT + 4000;
const BACK_TURN = 450, BACK_MS = 1750;            // "try again": the answer fades, then the ball turns
const BREATH = 0.012, BREATH_MS = 4000;

// Jibo's sway in the wiggle (shift_10), -1..1, from its key poses (ms, side)
const SWAY = [[0, 0], [233, -1], [700, 1], [1167, -1], [1633, 1], [1933, 0]];
function sway(t) {
    for (let i = 1; i < SWAY.length; i++) {
        const a = SWAY[i - 1], b = SWAY[i];
        if (t >= a[0] && t < b[0]) return lerp(a[1], b[1], ioSine(prog(t, a[0], b[0])));
    }
    return 0;
}

// the scale of the 8 in the question state
function idleScale(ms) { return 1 + BREATH * Math.sin(TAU * ms / BREATH_MS); }

// A flat round feature of radius r, lam degrees round the ball (0 = facing us): where it is, its size
// and how far it is squashed sideways; null on the far side.
function place(lam, r) {
    const c = Math.cos(deg(lam));
    if (c <= 0.01) return null;
    const depth = Math.sqrt(BALL_R * BALL_R - r * r);
    const s = 1800 / (1800 + depth * (1 - c));    // further back is a little smaller
    return { x: CX - depth * Math.sin(deg(lam)) * s, y: CY, s: s, sx: s * c };
}

// breath: the last scale of the question state, eased back to 1 as the wiggle starts
function frameState(t, u, back, breath) {
    const returning = back >= 0;
    let lam;
    if (returning) {
        lam = 180 + 180 * ioSine(prog(back, BACK_TURN, BACK_MS - 150));
    } else {
        const trail = sway(t - 90) * ioSine(prog(t, 0, 200)) * (1 - prog(t, TURN_AT, TURN_AT + 400));
        const settle = 5 * Math.sin(Math.PI * prog(t, TURN_END - 250, TURN_END + 350));
        lam = 180 * ioSine(prog(t, TURN_AT, TURN_END)) + LOOSE * trail + settle;
    }
    const disc = place(lam, DISC_D / 2), win = place(lam - 180, WIN_OUT);
    if (disc && !returning) {
        const rest = lerp(breath, 1, ioSine(prog(t, 0, 300)));
        disc.s *= rest;
        disc.sx *= rest;
    }
    // the replay lift, undone before the ball turns back
    const lift = ioCubic(prog(u, 0, layout.REPLAY_MS)) * (1 - ioSine(prog(back, 100, BACK_TURN + 100)));
    const size = lerp(1, LIFT_S, lift), y = CY - LIFT_Y * lift;
    if (win) {
        win.s *= size;
        win.sx *= size;
        win.y = y;
    }
    return { disc: disc, win: win, dieT: t + DIE_AHEAD,
        face: { y: y, s: FACE_S * size, alpha: 1 - ioSine(prog(back, 0, BACK_TURN)) } };
}

function create(env) {
    const PIXI = env.PIXI;
    const art = makeArt(env);
    const die = makeDie.create(env);
    const root = new PIXI.Container();
    const ink = new PIXI.Container();             // what is seen through the window
    const win = new PIXI.Container(), disc = new PIXI.Container();
    const textures = [];
    let destroyed = false, preparing = null, restScale = 1;

    ink.addChild(die.root);
    // hidden until the first frame places them
    [ink, win, disc].forEach(c => { c.visible = false; root.addChild(c); });
    const hole = new PIXI.Graphics();
    hole.beginFill(0xffffff); hole.drawCircle(0, 0, WIN_IN + 3); hole.endFill();
    win.addChild(hole);
    ink.mask = hole;                              // the ring covers the mask's hard edge

    function paintRing() {
        const c = art.canvas(2 * WIN_OUT + 4, 2 * WIN_OUT + 4), g = c.getContext('2d'), o = c.width / 2;
        g.fillStyle = art.diag(g, o, o, WIN_OUT, '#4A4A5E', '#1A1A24');
        g.beginPath(); g.arc(o, o, WIN_OUT, 0, TAU); g.arc(o, o, WIN_IN, 0, TAU, true); g.fill();
        // the ink darkens under the rim
        const shade = g.createRadialGradient(o, o, WIN_IN - 60, o, o, WIN_IN + 2);
        shade.addColorStop(0, 'rgba(2,3,10,0)'); shade.addColorStop(1, 'rgba(2,3,10,0.75)');
        art.disk(g, o, o, WIN_IN + 1, shade);
        art.highlightArc(g, o, o, WIN_IN - 24, 9, 0.4);
        return c;
    }
    function sprite(parent, canvas) {
        const t = PIXI.Texture.fromCanvas(canvas), sp = new PIXI.Sprite(t);
        textures.push([t, canvas]);
        sp.anchor.set(0.5);
        parent.addChild(sp);
    }

    // Paints the 8, the window and the ink; the 8 and window in one step, the ink in several.
    function prepare() {
        if (preparing) return preparing;
        preparing = new Promise(resolve => {
            sprite(disc, art.buildDisc(DISC_D));
            sprite(disc, art.buildEight(DISC_D));
            sprite(win, paintRing());
            resolve();
        }).then(() => die.prepare());
        return preparing;
    }

    function put(part, at) {
        part.visible = !!at;
        if (!at) return;
        part.position.set(at.x, at.y);
        part.scale.set(at.sx, at.s);
    }
    function apply(s) {
        put(disc, s.disc);
        put(win, s.win);
        ink.visible = !!s.win;
        if (!s.win) return;
        ink.position.set(s.win.x - CX, 0);        // the ink comes round with the window
        die.render(s.dieT, s.face);
    }

    return {
        root: root, speakAt: SPEAK_AT, replayAt: REPLAY_AT, replayMs: layout.REPLAY_MS, backMs: BACK_MS,
        prepare: prepare,
        setAnswer: die.setAnswer,
        // the question state: the 8, breathing very slightly
        idle(ms) {
            if (destroyed) return;
            restScale = idleScale(ms);
            apply(frameState(0, -1, -1, restScale));
        },
        render(t, u) {
            if (!destroyed) apply(frameState(t, u, -1, restScale));
        },
        // "try again": ms since the turn-back began, with t and u of the last answer frame
        back(ms, t, u) {
            if (!destroyed) apply(frameState(t, u, ms, 1));
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            die.destroy();
            textures.forEach(pair => {
                try { pair[0].destroy(true); } catch (e) { /* already gone with the stage */ }
                pair[1].width = pair[1].height = 0;
            });
            try { if (root.transform) root.destroy({ children: true }); } catch (e) { /* the SDK may have destroyed the stage */ }
        }
    };
}

module.exports = {
    create: create, frameState: frameState, idleScale: idleScale,
    TURN_AT: TURN_AT, TURN_END: TURN_END, SPEAK_AT: SPEAK_AT, REPLAY_AT: REPLAY_AT, BACK_MS: BACK_MS
};
