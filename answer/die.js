'use strict';
// Answer style "die": while Jibo shakes the screen is dark dye; then one face of a 20-sided die floats
// up, turns face-on in projected 3D, glows, and its answer goes from murky to crisp.
// t = ms since the head shake began, u = ms since the replay was asked for (-1: not asked). The shake
// takes 1.8 s, so the reveal runs on r = t - 1000. speakAt 3000: murky text up, sharp text arriving
// (crisp by 3700). replayAt 7000: the hold has settled; the replay then lifts the face and shrinks it
// to 0.82 over 600 ms of u. The hold is periodic (specks wrap once and bubbles twice per 10 s).
// The turning face group is six 9x9-vertex PIXI.mesh.Plane objects moved by one perspective
// projection; textures are painted once, soft ones at half size and shown at scale 2 (D20).
// Switching between idle() and render() blends over 500 ms, so neither switch jumps.

const ease = require('./ease');
const layout = require('./layout');
const makeArt = require('./art');
const prog = ease.prog, lerp = ease.lerp;

const H = 720;
const LOOP = 10000;               // specks and bubbles wrap a whole number of times per LOOP
const SHAKE_EXTRA = 1000;         // the reveal starts this long into the 1.8 s head shake
const SPEAK_AT = 3000, REPLAY_AT = 7000;
const HANDOVER_MS = 500;
const TRI_W = layout.TRI_W, DIE_DY = layout.DIE_DY, REPLAY_MS = layout.REPLAY_MS;
const ANSWER_Y = layout.ANSWER_Y, REPLAY_Y = layout.REPLAY_Y, REPLAY_SCALE = layout.REPLAY_SCALE;
const CAM_D = 4 * TRI_W;          // camera distance: 4x the face width
const VPX = 640, VPY = 360;       // vanishing point = screen centre
const D2R = Math.PI / 180, TAU = Math.PI * 2;
const HALF = 2;                   // soft textures are painted at 1/HALF size
const GRID = 9;                   // vertices per side of each mesh plane

const ALPHAS = ['dyeA', 'sloshA', 'haloA', 'facetA', 'deepA', 'faceA', 'softA', 'sharpA'];
const DYE_POS = ['dyeX', 'dyeY', 'sloshX', 'sloshY', 'sloshSx'];
const POSE = ['cy', 'scale', 'pitch', 'yaw', 'roll', 'haloS', 'softS', 'sharpS'];

function wrap(x, m) { return ((x % m) + m) % m; }

// Every number a frame needs, as a pure function of t and u.
function frameState(t, u) {
    const lt = wrap(t, LOOP);
    const s = {};
    s.speckY = lt / LOOP * H;
    // the stir uses the raw t so it runs once, not every loop
    s.bubbleY = wrap(2 * lt / LOOP * H + H * ease.easeOutQuad(prog(t, 0, 3000)), H);

    // the dye sloshes while Jibo shakes, calms by 3 s and fades out as the halo takes over
    const calm = ease.easeInOutSine(prog(t, 300, 3000));
    const dyeA = 1 - ease.easeInOutSine(prog(t, 2200, 3800));
    const sec = t / 1000;
    const dx = (1 - calm) * 34 * Math.sin(sec * TAU / 0.9);
    const dy = (1 - calm) * 14 * Math.sin(sec * TAU / 1.1 + 0.8);
    s.dyeX = 640 + dx * 0.4; s.dyeY = 380 + dy * 0.4; s.dyeA = dyeA;
    const sx = (1 - calm) * 90 * Math.sin(sec * TAU / 1.3 + 2.1) + 20 * calm;
    const sy = (1 - calm) * 40 * Math.cos(sec * TAU / 1.0 + 0.4);
    s.sloshX = 640 - sx; s.sloshY = 370 + sy;
    s.sloshA = dyeA * lerp(1, 0.7, calm);
    s.sloshSx = 1 + 0.06 * Math.sin(sec * 5.1);

    // the face group: rise, turn face-on (no overshoot), hold with a slow bob, then the replay lift
    const r = t - SHAKE_EXTRA;
    const uY = ease.easeOutCubic(prog(r, 900, 2300));
    const uRe = u < 0 ? 0 : ease.easeInOutCubic(prog(u, 0, REPLAY_MS));
    const idle = prog(r, 2800, 3400), ti = r - 2800, held = r > 2800;
    s.cy = lerp(lerp(ANSWER_Y + 190, ANSWER_Y, uY), REPLAY_Y, uRe) + (held ? 4 * Math.sin(TAU * ti / 4200) * idle : 0);
    s.scale = lerp(lerp(0.84, 1, uY), REPLAY_SCALE, uRe);
    s.pitch = -60 * (1 - ease.easeOutSine(prog(r, 900, 2400))) * D2R;
    s.yaw = 10 * (1 - ease.easeOutSine(prog(r, 900, 2300))) * D2R;
    s.roll = (-8 * (1 - ease.easeOutQuart(prog(r, 900, 2500))) +
        (held ? 0.35 * Math.sin(TAU * ti / 6100) * idle * (1 - uRe) : 0)) * D2R;
    // tipped away from the light the face is darker
    const lit = 0.55 + 0.45 * Math.pow(Math.cos(s.pitch) * Math.cos(s.yaw), 4);
    const haloU = ease.easeOutCubic(prog(r, 1500, 2600));
    s.haloA = haloU * (held ? 0.82 + 0.18 * Math.cos(TAU * ti / 3300) : 1);
    s.haloS = lerp(0.9, 1, haloU);
    s.facetA = prog(r, 1000, 1900) * (1 - ease.easeInOutSine(prog(r, 2300, 5200)));
    s.deepA = 0.9 * ease.easeInOutSine(prog(r, 900, 1400)) * (1 - prog(r, 1900, 2400));
    s.faceA = ease.easeInOutSine(prog(r, 1300, 2300)) * lit;
    s.softA = 0.85 * ease.easeOutQuad(prog(r, 1500, 2100)) * (1 - prog(r, 2100, 2700)) * s.faceA;
    s.softS = lerp(1.06, 1, prog(r, 1500, 2700));
    const sharpU = ease.easeInOutSine(prog(r, 2000, 2700));
    s.sharpA = sharpU * lit;
    s.sharpS = lerp(1.04, 1, sharpU);
    return s;
}

// The question state: the dye calm and slow, specks and bubbles drifting gently, no face.
function idleState(ms) {
    const s = {};
    s.speckY = wrap(ms, 2 * LOOP) / (2 * LOOP) * H;
    s.bubbleY = wrap(ms, 12000) / 12000 * H;
    s.dyeX = 640 + 5 * Math.sin(TAU * ms / 9000);
    s.dyeY = 380 + 3 * Math.sin(TAU * ms / 11000 + 0.8);
    s.dyeA = 1;
    s.sloshX = 625 - 16 * Math.sin(TAU * ms / 7000 + 2.1);
    s.sloshY = 370 + 8 * Math.cos(TAU * ms / 8300 + 0.4);
    s.sloshA = 0.9 + 0.1 * Math.sin(TAU * ms / 6400);
    s.sloshSx = 1 + 0.03 * Math.sin(TAU * ms / 5200);
    s.cy = ANSWER_Y; s.scale = 1; s.pitch = 0; s.yaw = 0; s.roll = 0;
    s.haloS = 1; s.softS = 1; s.sharpS = 1;
    s.haloA = 0; s.facetA = 0; s.deepA = 0; s.faceA = 0; s.softA = 0; s.sharpA = 0;
    return s;
}

// The face group's projection: pitch, yaw, roll about the face centroid (where the die centre
// projects), then a perspective divide. Writes the screen point of group point (x, y) to out[o..o+1].
function groupMap(cx, cy, base, pitch, yaw, roll) {
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cw = Math.cos(yaw), sw = Math.sin(yaw);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const py = -DIE_DY * base;
    return function (x, y, out, o) {
        let X = x * base, Y = y * base - py, Z = 0;
        let Y1 = Y * cp - Z * sp, Z1 = Y * sp + Z * cp; Y = Y1; Z = Z1;
        let X1 = X * cw + Z * sw; Z1 = -X * sw + Z * cw; X = X1; Z = Z1;
        X1 = X * cr - Y * sr; Y1 = X * sr + Y * cr; X = X1; Y = Y1;
        X += cx - VPX; Y += cy + py - VPY;
        const k = CAM_D / (CAM_D + Z);
        out[o] = VPX + X * k; out[o + 1] = VPY + Y * k;
    };
}

// Screen point of group point (x, y) in frame state s (for tests).
function project(s, x, y) {
    const out = [0, 0];
    groupMap(640, s.cy, s.scale, s.pitch, s.yaw, s.roll)(x, y, out, 0);
    return out;
}

// A hand-over frame: alphas and dye positions cross-fade; the face keeps the pose of whichever side
// shows it.
function mix(from, to, k, toIdle) {
    const s = {};
    Object.keys(to).forEach(key => { s[key] = to[key]; });
    ALPHAS.concat(DYE_POS).forEach(key => { s[key] = lerp(from[key], to[key], k); });
    if (toIdle) POSE.forEach(key => { s[key] = from[key]; });
    return s;
}

function create(env) {
    const PIXI = env.PIXI;
    const art = makeArt(env);
    const root = new PIXI.Container();
    const owned = [];             // [texture, canvas] pairs this scene made
    let destroyed = false, preparing = null;

    function sprite(anchor) {
        const sp = new PIXI.Sprite(PIXI.Texture.EMPTY);
        sp.anchor.set(anchor);
        sp.visible = false;
        root.addChild(sp);
        return sp;
    }
    // a mesh plane of logical size w x h (texture pixels may be fewer), dy = its offset in the group
    function plane(w, h, dy) {
        const mesh = new PIXI.mesh.Plane(PIXI.Texture.EMPTY, GRID, GRID);
        mesh.visible = false;
        return { mesh: mesh, w: w, h: h, dy: dy };
    }
    const bg = sprite(0);
    const specks = [sprite(0), sprite(0)];
    const dye = sprite(0.5), slosh = sprite(0.5);
    const FTW = art.FACE_TW, FTH = art.FACE_TH;
    const P = {
        halo: plane(1000, 900, -30), facets: plane(1400, 1300, 0), deep: plane(FTW, FTH, 0),
        face: plane(FTW, FTH, 0), soft: plane(FTW, FTH, 0), sharp: plane(FTW, FTH, 0)
    };
    const ORDER = ['halo', 'facets', 'deep', 'face', 'soft', 'sharp'];
    ORDER.forEach(k => root.addChild(P[k].mesh));
    const bubbles = [sprite(0), sprite(0)];

    function texture(c) {
        const t = PIXI.Texture.fromCanvas(c, PIXI.SCALE_MODES.LINEAR);
        owned.push([t, c]);
        return t;
    }
    function release(c) { c.width = 0; c.height = 0; }
    function halfSize(c) {
        const h = art.canvas(Math.ceil(c.width / HALF), Math.ceil(c.height / HALF));
        h.getContext('2d').drawImage(c, 0, 0, h.width, h.height);
        release(c);
        return h;
    }
    function free(t) {
        for (let i = 0; i < owned.length; i++) {
            if (owned[i][0] !== t) continue;
            try { t.destroy(true); } catch (e) { /* already gone with the stage */ }
            release(owned[i][1]);
            owned.splice(i, 1);
            return;
        }
    }

    // Answer-independent textures, one per step so the open stays responsive.
    function prepare() {
        if (preparing) return preparing;
        const steps = [
            () => { bg.texture = texture(halfSize(art.buildBg())); bg.scale.set(HALF); },
            () => { const t = texture(halfSize(art.buildSpecks(7, 70, 1.5, 4.5, 0.18, 0.5, false)));
                specks.forEach(sp => { sp.texture = t; sp.scale.set(HALF); }); },
            () => { const t = texture(halfSize(art.buildSpecks(31, 14, 5, 11, 0.10, 0.22, true)));
                bubbles.forEach(sp => { sp.texture = t; sp.scale.set(HALF); }); },
            () => { dye.texture = texture(halfSize(art.buildDye())); },
            () => { slosh.texture = texture(halfSize(art.buildSlosh())); },
            () => { P.face.mesh.texture = texture(art.buildFace()); },
            () => { P.deep.mesh.texture = texture(halfSize(art.buildFaceDeep())); },
            () => { P.facets.mesh.texture = texture(halfSize(art.buildFacets())); },
            () => { P.halo.mesh.texture = texture(halfSize(art.buildHalo())); }
        ];
        preparing = new Promise((resolve, reject) => {
            let i = 0;
            function next() {
                if (destroyed || i >= steps.length) { resolve(); return; }
                try { steps[i++](); } catch (e) { reject(e); return; }
                setTimeout(next, 0);
            }
            setTimeout(next, 0);
        });
        return preparing;
    }

    // ---------- drawing a frame state ----------
    const tmp = [0, 0];
    function placePlane(p, alpha, scale, map) {
        const mesh = p.mesh;
        mesh.visible = alpha > 0.001;
        if (!mesh.visible) return;
        mesh.alpha = alpha;
        // a texture change rebuilds the vertex array: let it happen before we write ours
        mesh.refresh();
        // PIXI 4.6.2's mesh renderer uploads `vertices` on every draw, so no dirty flag is needed
        const v = mesh.vertices, n = GRID - 1;
        for (let j = 0, k = 0; j < GRID; j++) {
            for (let i = 0; i < GRID; i++, k += 2) {
                map((i / n - 0.5) * p.w * scale, (j / n - 0.5) * p.h * scale + p.dy, tmp, 0);
                v[k] = tmp[0]; v[k + 1] = tmp[1];
            }
        }
    }
    function placeLoop(pair, off) {
        pair[0].visible = true; pair[0].position.set(0, -off);
        pair[1].visible = off > 0; pair[1].position.set(0, H - off);
    }
    function apply(s) {
        bg.visible = true;
        placeLoop(specks, s.speckY);
        dye.visible = s.dyeA > 0.001; dye.alpha = s.dyeA;
        dye.position.set(s.dyeX, s.dyeY); dye.scale.set(HALF);
        slosh.visible = s.sloshA > 0.001; slosh.alpha = s.sloshA;
        slosh.position.set(s.sloshX, s.sloshY); slosh.scale.set(HALF * s.sloshSx, HALF);
        const map = groupMap(640, s.cy, s.scale, s.pitch, s.yaw, s.roll);
        placePlane(P.halo, s.haloA, s.haloS, map);
        placePlane(P.facets, s.facetA, 1, map);
        placePlane(P.deep, s.deepA, 1, map);
        placePlane(P.face, s.faceA, 1, map);
        placePlane(P.soft, s.softA, s.softS, map);
        placePlane(P.sharp, s.sharpA, s.sharpS, map);
        placeLoop(bubbles, s.bubbleY);
    }

    // ---------- idle / render hand-over ----------
    let mode = 'render', shown = null, blend = null;
    const phase = { speckY: 0, bubbleY: 0 };   // keeps specks and bubbles in place across a switch
    function show(kind, clock, target) {
        if (kind !== mode) {
            if (shown) {
                phase.speckY = shown.speckY - target.speckY;
                phase.bubbleY = shown.bubbleY - target.bubbleY;
                blend = { from: shown, start: clock };
            }
            mode = kind;
        }
        target.speckY = wrap(target.speckY + phase.speckY, H);
        target.bubbleY = wrap(target.bubbleY + phase.bubbleY, H);
        let s = target;
        if (blend) {
            const k = clock < blend.start ? 1 : ease.easeInOutSine(prog(clock, blend.start, blend.start + HANDOVER_MS));
            if (k >= 1) blend = null;
            else s = mix(blend.from, target, k, kind === 'idle');
        }
        apply(s);
        shown = s;
    }

    function render(t, u) {
        if (destroyed) return;
        show('render', t, frameState(t, u == null ? -1 : u));
    }
    function idle(ms) {
        if (destroyed) return;
        show('idle', ms, idleState(ms));
    }

    // Paints the answer's two text textures and frees the previous ones.
    function setAnswer(text) {
        if (destroyed) return;
        const fit = art.fitText(String(text));
        const old = [P.soft.mesh.texture, P.sharp.mesh.texture];
        P.soft.mesh.texture = texture(fit ? art.buildText(fit, true) : art.canvas(2, 2));
        P.sharp.mesh.texture = texture(fit ? art.buildText(fit, false) : art.canvas(2, 2));
        old.forEach(free);
        // a fading old face must not show the new words
        if (blend) { blend.from.softA = 0; blend.from.sharpA = 0; }
        if (mode === 'render') render(0, -1);
    }

    function destroy() {
        if (destroyed) return;
        destroyed = true;
        ORDER.forEach(k => {
            const datas = P[k].mesh._glDatas || {};
            // Mesh has no destroy of its own in PIXI 4.6.2: free its GL buffers here
            Object.keys(datas).forEach(id => {
                const d = datas[id];
                ['vao', 'vertexBuffer', 'uvBuffer', 'indexBuffer'].forEach(b => {
                    try { if (d[b]) d[b].destroy(); } catch (e) { /* context already lost */ }
                });
            });
            P[k].mesh._glDatas = {};
        });
        owned.slice().forEach(pair => free(pair[0]));
        try { if (root.transform) root.destroy({ children: true }); } catch (e) { /* the SDK may have destroyed the stage */ }
    }

    return {
        root: root, speakAt: SPEAK_AT, replayAt: REPLAY_AT, replayMs: REPLAY_MS,
        prepare: prepare, setAnswer: setAnswer, idle: idle, render: render, destroy: destroy
    };
}

module.exports = {
    create: create, frameState: frameState, idleState: idleState, project: project,
    SPEAK_AT: SPEAK_AT, REPLAY_AT: REPLAY_AT, REPLAY_MS: REPLAY_MS,
    ANSWER_Y: ANSWER_Y, REPLAY_Y: REPLAY_Y, REPLAY_SCALE: REPLAY_SCALE
};
