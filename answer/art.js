'use strict';
// Painters and text layout for the answer screen. Every texture is drawn once on a 2D canvas and
// then only moved, scaled, faded or turned: no runtime filters (D20). `create(env)` needs
// env.document and env.font (the CSS font-family list for the answer text).

const lerp = require('./ease').lerp;
const layout = require('./layout');

module.exports = function create(env) {
const doc = env.document, FONT = env.font;
const W = 1280, H = 720;
let measure = null;
function measureCtx() { return measure || (measure = doc.createElement('canvas').getContext('2d')); }

// ---------- helpers ----------
function canvas(w, h) { const c = doc.createElement('canvas'); c.width = w; c.height = h; return c; }
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function roundedPoly(c, pts, r) {
    c.beginPath();
    const n = pts.length;
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const start = mid(pts[n - 1], pts[0]);
    c.moveTo(start[0], start[1]);
    for (let i = 0; i < n; i++) {
        const p = pts[i], q = pts[(i + 1) % n];
        c.arcTo(p[0], p[1], q[0], q[1], r);
    }
    c.closePath();
}
// point-down triangle inside a w x h box at (x, y)
function triPts(x, y, w, h) { return [[x, y], [x + w, y], [x + w / 2, y + h]]; }
function shrinkPts(pts, d) {
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    return pts.map(p => { const dx = p[0] - cx, dy = p[1] - cy, l = Math.hypot(dx, dy); return [p[0] - dx / l * d, p[1] - dy / l * d]; });
}

// ---------- geometry ----------
const TRI_W = layout.TRI_W, TRI_H = layout.TRI_H, DIE_DY = layout.DIE_DY;
const TRI_R = 44;                 // corner rounding
const FACE_PAD = 80;              // room for the pre-painted edge glow
const FACE_TW = TRI_W + 2 * FACE_PAD, FACE_TH = TRI_H + 2 * FACE_PAD;

function buildBg() {
    const c = canvas(W, H), g = c.getContext('2d');
    const lg = g.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0, '#0B0F24'); lg.addColorStop(1, '#03040A');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    const rg = g.createRadialGradient(640, 330, 120, 640, 360, 760);
    rg.addColorStop(0, 'rgba(40,46,110,0.20)'); rg.addColorStop(0.5, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    return c;
}

function softDot(g, x, y, r, rgb, a) {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(${rgb},${a})`); rg.addColorStop(0.45, `rgba(${rgb},${a * 0.55})`); rg.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
}

function buildSpecks(seed, n, rMin, rMax, aMin, aMax, bubbles) {
    const c = canvas(W, H), g = c.getContext('2d'), R = rng(seed);
    for (let i = 0; i < n; i++) {
        const x = 70 + R() * (W - 140), y = R() * H, r = lerp(rMin, rMax, R() * R()), a = lerp(aMin, aMax, R());
        softDot(g, x, y, r, '143,160,255', a);
        if (bubbles) { // tiny highlight, top-left: a bubble rather than a speck
            softDot(g, x - r * 0.3, y - r * 0.3, r * 0.35, '220,228,255', a * 0.9);
        }
        // wrap copies so the vertical tiling is seamless
        if (y < rMax) softDot(g, x, y + H, r, '143,160,255', a);
        if (y > H - rMax) softDot(g, x, y - H, r, '143,160,255', a);
    }
    return c;
}

function buildFace() {
    const c = canvas(FACE_TW, FACE_TH), g = c.getContext('2d');
    const pts = triPts(FACE_PAD, FACE_PAD, TRI_W, TRI_H);
    // edge glow: stacked, growing, very translucent copies
    for (let i = 14; i >= 1; i--) {
        g.fillStyle = `rgba(74,63,232,${0.035})`;
        roundedPoly(g, shrinkPts(pts, -i * 4.2), TRI_R + i * 4);
        g.fill();
    }
    // body: two-stop gradient, royal blue at the wide top, deep violet towards the point
    const lg = g.createLinearGradient(0, FACE_PAD, 0, FACE_PAD + TRI_H);
    lg.addColorStop(0, '#4B6BFF'); lg.addColorStop(0.55, '#3A2BD0'); lg.addColorStop(1, '#2B1A8F');
    g.fillStyle = lg; roundedPoly(g, pts, TRI_R); g.fill();
    // inner light, a soft lit centre where the text sits
    g.save(); roundedPoly(g, pts, TRI_R); g.clip();
    const cx = FACE_PAD + TRI_W / 2, cy = FACE_PAD + TRI_H * 0.36;
    const rg = g.createRadialGradient(cx, cy, 10, cx, cy, TRI_W * 0.5);
    rg.addColorStop(0, 'rgba(108,140,255,0.45)'); rg.addColorStop(1, 'rgba(108,140,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, FACE_TW, FACE_TH);
    // soft darker rim inside the edge: the face looks slightly domed, no outline
    for (let i = 1; i <= 8; i++) {
        g.strokeStyle = `rgba(30,16,110,${0.05})`; g.lineWidth = i * 5;
        roundedPoly(g, pts, TRI_R); g.stroke();
    }
    g.restore();
    return c;
}

// ---------- the die: a real icosahedron, projected once at paint time ----------
// View space: x right, y down, z towards the viewer; edge length 2. In the rest pose the answer face
// looks at the viewer, point down; the die centre projects onto that face's centroid.
const ICO = (() => {
    const P = (1 + Math.sqrt(5)) / 2, V = [];
    [-1, 1].forEach(a => [-1, 1].forEach(b => { V.push([0, a, b * P]); V.push([a, b * P, 0]); V.push([b * P, 0, a]); }));
    const F = [];
    const d2 = (p, q) => Math.pow(p[0] - q[0], 2) + Math.pow(p[1] - q[1], 2) + Math.pow(p[2] - q[2], 2);
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++)
        if (Math.abs(d2(V[i], V[j]) - 4) < 1e-6 && Math.abs(d2(V[j], V[k]) - 4) < 1e-6 && Math.abs(d2(V[i], V[k]) - 4) < 1e-6) F.push([i, j, k]);
    const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const front = F[0];
    const c0 = [0, 1, 2].map(c => (V[front[0]][c] + V[front[1]][c] + V[front[2]][c]) / 3);
    const ez = norm(c0), ey = norm(V[front[0]].map((x, c) => x - c0[c])), ex = cross(ey, ez);
    const VA = V.map(v => [dot(v, ex), dot(v, ey), dot(v, ez)]);
    return { VA, F, front: 0, norm, cross, dot };
})();
const LIGHT = ICO.norm([-0.45, -0.7, 0.55]);
// the rest pose (answer face to the viewer): visible faces only
function icoRest() {
    return ICO.F.map((f, idx) => {
        const p = f.map(i => ICO.VA[i]);
        const ctr = [0, 1, 2].map(i => (p[0][i] + p[1][i] + p[2][i]) / 3);
        return { idx, pts: p, n: ICO.norm(ctr), front: idx === ICO.front };   // centred solid: normal = centre direction
    }).filter(f => f.n[2] > 0.02);
}

// The dye seen through the window while Jibo shakes: a dark indigo
// pool with a soft deep-blue glow in the middle, and a second smaller glow that sloshes against it.
function buildDye() {
    const c = canvas(1400, 1000), g = c.getContext('2d');
    g.translate(700, 500); g.scale(1.25, 1);
    let rg = g.createRadialGradient(0, 20, 0, 0, 0, 460);
    rg.addColorStop(0, 'rgba(11,12,51,0.95)'); rg.addColorStop(0.6, 'rgba(8,9,36,0.6)'); rg.addColorStop(1, 'rgba(3,4,12,0)');
    g.fillStyle = rg; g.fillRect(-560, -500, 1120, 1000);
    rg = g.createRadialGradient(0, -10, 0, 0, 0, 330);
    rg.addColorStop(0, 'rgba(60,80,255,0.30)'); rg.addColorStop(0.55, 'rgba(50,40,200,0.13)'); rg.addColorStop(1, 'rgba(30,20,120,0)');
    g.fillStyle = rg; g.fillRect(-560, -500, 1120, 1000);
    return c;
}
function buildSlosh() {
    const c = canvas(760, 560), g = c.getContext('2d');
    g.translate(380, 280); g.scale(1.35, 1);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, 270);
    rg.addColorStop(0, 'rgba(70,90,255,0.22)'); rg.addColorStop(0.5, 'rgba(56,44,210,0.10)'); rg.addColorStop(1, 'rgba(30,20,120,0)');
    g.fillStyle = rg; g.fillRect(-300, -300, 600, 600);
    return c;
}

function buildFaceDeep() {
    const c = canvas(FACE_TW, FACE_TH), g = c.getContext('2d');
    const pts = triPts(FACE_PAD, FACE_PAD, TRI_W, TRI_H);
    for (let i = 16; i >= -6; i--) {
        g.fillStyle = i > 0 ? 'rgba(43,26,143,0.05)' : 'rgba(43,26,143,0.16)';
        roundedPoly(g, shrinkPts(pts, -i * 4), TRI_R + Math.max(0, i) * 4);
        g.fill();
    }
    return c;
}

// The other visible faces of the die in the rest pose, faint, around the bright answer face
// (texture centre = answer-face bbox centre).
function buildFacets() {
    const S = TRI_W / 2;
    const TW = 1400, TH = 1300, ox = TW / 2, oy = TH / 2 - DIE_DY;   // die centre in texture pixels
    const c = canvas(TW, TH), g = c.getContext('2d');
    icoRest().forEach(f => {
        if (f.front) return;
        const nz = f.n[2], lit = ICO.dot(f.n, LIGHT);
        const pts = shrinkPts(f.pts.map(p => [p[0] * S + ox, p[1] * S + oy]), 7);
        const a = lit > 0.25 ? 0.085 + 0.03 * nz : 0.05 + 0.02 * nz; // lit 9-11 %, shaded 5-7 %
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const lg = g.createLinearGradient(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
        if (lit > 0.25) { lg.addColorStop(0, `rgba(140,155,255,${a})`); lg.addColorStop(1, `rgba(96,86,236,${a * 0.75})`); }
        else { lg.addColorStop(0, `rgba(58,48,176,${a * 0.8})`); lg.addColorStop(1, `rgba(30,26,110,${a})`); }
        g.fillStyle = lg; roundedPoly(g, pts, 18); g.fill();
    });
    // the far rim fades into the fluid
    g.globalCompositeOperation = 'destination-in';
    const rg = g.createRadialGradient(ox, oy, 300, ox, oy, 600);
    rg.addColorStop(0, 'rgba(0,0,0,1)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, TW, TH);
    g.globalCompositeOperation = 'source-over';
    return c;
}

function buildHalo() {
    const c = canvas(1000, 900), g = c.getContext('2d');
    g.translate(500, 450); g.scale(1, 0.9);
    const rg = g.createRadialGradient(0, -40, 40, 0, -40, 470);
    rg.addColorStop(0, 'rgba(60,63,230,0.42)'); rg.addColorStop(0.45, 'rgba(60,63,230,0.16)'); rg.addColorStop(1, 'rgba(60,63,230,0)');
    g.fillStyle = rg; g.fillRect(-500, -520, 1000, 1000);
    return c;
}

// ---------- the eight ball's flat shapes, in the style of Jibo's emoji ----------
const deg = d => d * Math.PI / 180;
function diag(g, cx, cy, r, c0, c1) {
    const lg = g.createLinearGradient(cx - r * 0.7, cy - r * 0.7, cx + r * 0.7, cy + r * 0.7);
    lg.addColorStop(0, c0); lg.addColorStop(1, c1);
    return lg;
}
function disk(g, cx, cy, r, fill) { g.fillStyle = fill; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); }
// the single highlight of a round glossy shape: a thin arc inside the upper-left rim, 10 to 12 o'clock
function highlightArc(g, cx, cy, r, width, alpha) {
    g.save();
    g.lineCap = 'round'; g.lineWidth = width; g.strokeStyle = 'rgba(255,255,255,' + alpha + ')';
    g.beginPath(); g.arc(cx, cy, r, deg(208), deg(263)); g.stroke();
    g.restore();
}
// the white disc of diameter d, without its 8
function buildDisc(d) {
    const c = canvas(d + 4, d + 4), g = c.getContext('2d'), o = c.width / 2;
    disk(g, o, o, d / 2, diag(g, o, o, d / 2, '#F5F5F4', '#CBC9C7'));
    return c;
}
// the toy's 8, as on the menu icon: two equal loops with cut corners, drawn in a 190 px disc and scaled
function buildEight(d) {
    const c = canvas(d, d), g = c.getContext('2d'), k = d / 190;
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

// ---------- text fit ----------
const STOCK = [80, 60, 50, 45, 36];
const PADX = 28, PADTOP = 56;
function splits(words, maxLines) {
    const out = [], n = words.length;
    for (let mask = 0; mask < (1 << (n - 1)); mask++) {
        const lines = []; let cur = [words[0]];
        for (let i = 1; i < n; i++) { if (mask & (1 << (i - 1))) { lines.push(cur.join(' ')); cur = [words[i]]; } else cur.push(words[i]); }
        lines.push(cur.join(' '));
        if (lines.length <= maxLines) out.push(lines);
    }
    return out;
}
// half-width of the triangle at a row y (y from the top edge), rounding-aware enough for text
const halfW = y => (TRI_W / 2) * (1 - y / TRI_H);
// Line breaks as printed on the toy's faces: phrase breaks, lines getting shorter towards the point.
// Unknown text falls back to trying every split.
const BREAKS = {
    'It is certain.': 'It is|certain.', 'It is decidedly so.': 'It is|decidedly|so.',
    'Without a doubt.': 'Without a|doubt.', 'Yes, definitely.': 'Yes,|definitely.',
    'You may rely on it.': 'You may|rely on it.', 'As I see it, yes.': 'As I see|it, yes.',
    'Most likely.': 'Most|likely.', 'Outlook good.': 'Outlook|good.', 'Yes.': 'Yes.',
    'Signs point to yes.': 'Signs point|to yes.', 'Reply hazy, try again.': 'Reply hazy,|try again.',
    'Ask again later.': 'Ask again|later.', 'Better not tell you now.': 'Better not|tell you|now.',
    'Cannot predict now.': 'Cannot|predict|now.', 'Concentrate and ask again.': 'Concentrate|and ask|again.',
    'Don\u2019t count on it.': 'Don\u2019t|count|on it.', 'My reply is no.': 'My reply|is no.',
    'My sources say no.': 'My sources|say no.', 'Outlook not so good.': 'Outlook|not so|good.',
    'Very doubtful.': 'Very|doubtful.'
};
function fitText(text) {
    const words = text.toUpperCase().split(/\s+/);
    const m = measureCtx(), target = TRI_H * 0.34;
    if (BREAKS[text]) {
        const lines = BREAKS[text].toUpperCase().split('|');
        for (const size of STOCK) {
            if (lines.length > 1 && size > 60) continue; // 80 only for one word: keeps the faces alike
            m.font = `bold ${size}px ${FONT}`;
            const lh = Math.round(size * 1.06), widths = lines.map(l => m.measureText(l).width), blockH = lines.length * lh;
            let best = null;
            for (let top = PADTOP; top + blockH < TRI_H - 70; top += 4) {
                let ok = true;
                for (let i = 0; i < lines.length && ok; i++) if (widths[i] / 2 > halfW(top + (i + 1) * lh - lh * 0.12) - PADX) ok = false;
                const dev = Math.abs(top + blockH / 2 - target);
                if (ok && (!best || dev < best.dev)) best = { size, lh, lines, widths, top, dev };
            }
            if (best) return best;
        }
    }
    // Largest stock size first; a size is taken when its best layout sits near the lit centre and has
    // no lonely short word, else the next size down is tried.
    let fallback = null;
    for (const size of STOCK) {
        m.font = `bold ${size}px ${FONT}`;
        const lh = Math.round(size * 1.06);
        let best = null;
        for (const lines of splits(words, 4)) {
            const widths = lines.map(l => m.measureText(l).width);
            const blockH = lines.length * lh;
            const maxW = Math.max(...widths);
            const widow = lines.length > 1 && widths.some(w => w < maxW * 0.25);
            for (let top = PADTOP; top + blockH < TRI_H - 70; top += 4) {
                let ok = true;
                for (let i = 0; i < lines.length && ok; i++) {
                    const bottom = top + (i + 1) * lh - lh * 0.12; // lowest ink row of this line (caps, no descenders)
                    if (widths[i] / 2 > halfW(bottom) - PADX) ok = false;
                }
                if (!ok) continue;
                const centre = top + blockH / 2;
                let shape = 0;
                // a short first line is fine (the toy does it); a line growing towards the point further down is not
                for (let i = 1; i < widths.length; i++) if (widths[i] > widths[i - 1] + 8) shape += (widths[i] - widths[i - 1]) / (i === 1 ? 400 : 50);
                const score = Math.abs(centre - target) / 35 + shape + (lines.length - 1) * 0.5 + (lines.length === 4 ? 1.5 : 0) + (widow ? 3 : 0);
                if (!best || score < best.score) best = { size, lh, lines, widths, top, score, dev: Math.abs(centre - target), widow };
            }
        }
        if (best && best.dev <= 60 && !best.widow && best.score <= 1.6) return best;
        if (best && !fallback) fallback = best;
    }
    return fallback;
}

function drawTextBlock(g, fit, fill, ox, oy) {
    g.font = `bold ${fit.size}px ${FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillStyle = fill;
    fit.lines.forEach((l, i) => g.fillText(l, ox, oy + fit.top + (i + 1) * fit.lh - fit.lh * 0.2));
}
function buildText(fit, murky) {
    const c = canvas(FACE_TW, FACE_TH), g = c.getContext('2d');
    const ox = FACE_TW / 2, oy = FACE_PAD;
    if (murky) {
        // pre-blurred: offset translucent copies in a ring, plus a faint centre
        for (let ring = 1; ring <= 2; ring++) for (let k = 0; k < 8; k++) {
            const a = k / 8 * Math.PI * 2 + ring * 0.4, d = ring * 3.2;
            g.globalAlpha = 0.16; drawTextBlock(g, fit, '#7C84E0', ox + Math.cos(a) * d, oy + Math.sin(a) * d);
        }
        g.globalAlpha = 0.25; drawTextBlock(g, fit, '#8F96EA', ox, oy);
    } else {
        for (let k = 0; k < 8; k++) {
            const a = k / 8 * Math.PI * 2, d = 3;
            g.globalAlpha = 0.10; drawTextBlock(g, fit, '#8EA2FF', ox + Math.cos(a) * d, oy + Math.sin(a) * d);
        }
        g.globalAlpha = 1; drawTextBlock(g, fit, '#E6ECFF', ox, oy);
    }
    return c;
}

return {
    canvas: canvas, FACE_PAD: FACE_PAD, FACE_TW: FACE_TW, FACE_TH: FACE_TH,
    buildBg: buildBg, buildSpecks: buildSpecks, buildFace: buildFace, buildFaceDeep: buildFaceDeep,
    buildDye: buildDye, buildSlosh: buildSlosh, buildFacets: buildFacets, buildHalo: buildHalo,
    diag: diag, disk: disk, highlightArc: highlightArc, buildDisc: buildDisc, buildEight: buildEight,
    fitText: fitText, buildText: buildText
};
};
