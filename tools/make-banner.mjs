#!/usr/bin/env node
// Development tool, not run on the robot: draws banner.png (1600x900), the Store banner.
// Title on the left, the toy's ball on the right, painted like the ball on the answer screen: a diagonal
// gradient lit from the upper left, a white disc with its 8 cut out and one thin highlight arc, with a
// long soft shadow on the background. The disc's 8 is turned a few degrees.
// The text is rendered with Proxima Nova; no font ships with the skill.
// Needs Playwright with Chromium and the three Proxima Nova files (ProximaNova-Bold.otf,
// ProximaNova-Semibold.ttf, ProximaNova-Regular.ttf, as BEacon uses) in one folder:
//   node tools/make-banner.mjs --fonts <dir> [--out banner.png] [--turn 8] [--playwright <path>]
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'usage: node tools/make-banner.mjs --fonts <dir> [--out banner.png] [--turn 8] [--playwright <path>]';

function usage() {
    console.error(USAGE);
    process.exit(2);
}

// The value after --name, or the fallback when the flag is absent; a flag without a value is a usage error.
function arg(name, fallback) {
    const at = process.argv.indexOf('--' + name);
    if (at < 0) return fallback;
    const value = process.argv[at + 1];
    if (value === undefined || value.startsWith('--')) usage();
    return value;
}

const fontsDir = arg('fonts');
const out = resolve(arg('out', join(ROOT, 'banner.png')));
const turn = Number(arg('turn', 8));
const playwrightPath = arg('playwright');
if (!fontsDir || !Number.isFinite(turn)) usage();

const { chromium } = createRequire(import.meta.url)(playwrightPath ? resolve(playwrightPath) : 'playwright');
const font = (file) => 'data:font/ttf;base64,' + readFileSync(join(fontsDir, file)).toString('base64');
const FONTS = {
    bold: font('ProximaNova-Bold.otf'),
    semibold: font('ProximaNova-Semibold.ttf'),
    regular: font('ProximaNova-Regular.ttf')
};

// Runs in the browser.
function draw({ fonts, turn }) {
    const BALL = ['#3E3E52', '#101018'];            // gradient from the upper left to the lower right
    const DISC = ['#F5F5F4', '#CBC9C7'];
    const BACKGROUND = ['#2B2B35', '#15151B', '#0B0B0F'];   // graphite, darker than the ball's lit side
    const rad = (degrees) => degrees * Math.PI / 180;
    const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

    // A diagonal gradient across 0.7 radius either way of (cx, cy).
    function diagonal(g, cx, cy, r, from, to) {
        const gradient = g.createLinearGradient(cx - r * 0.7, cy - r * 0.7, cx + r * 0.7, cy + r * 0.7);
        gradient.addColorStop(0, from);
        gradient.addColorStop(1, to);
        return gradient;
    }

    // The ball's long shadow on the background: its silhouette dragged to the lower right, fading out.
    function longShadow(g, cx, cy, R, size) {
        const shadow = canvas(size, size), s = shadow.getContext('2d'), length = R * 140 / 165;
        for (let d = 0; d <= length; d++) {
            s.beginPath();
            s.arc(cx + d, cy + d, R, 0, 7);
            s.fill();
        }
        s.globalCompositeOperation = 'destination-in';
        const fade = s.createLinearGradient(cx, cy, cx + length, cy + length);
        fade.addColorStop(0, 'rgba(0,0,0,1)');
        fade.addColorStop(1, 'rgba(0,0,0,0)');
        s.fillStyle = fade;
        s.fillRect(0, 0, size, size);
        g.globalAlpha = 0.35;
        g.drawImage(shadow, 0, 0);
        g.globalAlpha = 1;
    }

    // One loop of the 8: a rectangle with its corners cut by k.
    function loop(g, x0, y0, x1, y1, k) {
        g.beginPath();
        g.moveTo(x0 + k, y0); g.lineTo(x1 - k, y0); g.lineTo(x1, y0 + k); g.lineTo(x1, y1 - k);
        g.lineTo(x1 - k, y1); g.lineTo(x0 + k, y1); g.lineTo(x0, y1 - k); g.lineTo(x0, y0 + k);
        g.closePath();
        g.stroke();
    }

    // The ball with radius R, its face (disc, 8 cut out) turned clockwise by `degrees`. The disc is
    // 95 of a 200-unit box (the box scaled so the ball is 165 of the icon's 330 px); light and shadow
    // stay where they are when the 8 turns.
    function ball(R, degrees) {
        const unit = R / 165 * 190 / 200, size = Math.ceil(R * 2.9), c = canvas(size, size), g = c.getContext('2d');
        const cx = R, cy = R;
        longShadow(g, cx, cy, R, size);
        g.fillStyle = diagonal(g, cx, cy, R, BALL[0], BALL[1]);
        g.beginPath();
        g.arc(cx, cy, R, 0, 7);
        g.fill();

        const face = canvas(size, size), f = face.getContext('2d');
        f.fillStyle = diagonal(f, cx, cy, 95 * unit, DISC[0], DISC[1]);
        f.beginPath();
        f.arc(cx, cy, 95 * unit, 0, 7);
        f.fill();
        f.globalCompositeOperation = 'destination-out';
        f.translate(cx, cy);
        f.rotate(rad(degrees));
        f.translate(-100 * unit, -100 * unit);
        f.scale(unit, unit);
        f.lineWidth = 11;
        loop(f, 72, 57, 128, 100, 13);
        loop(f, 72, 100, 128, 143, 13);
        g.drawImage(face, 0, 0);

        // the highlight: a thin arc inside the upper-left rim, 10 to 12 o'clock
        g.lineCap = 'round';
        g.lineWidth = R * 18 / 280;
        g.strokeStyle = 'rgba(255,255,255,0.8)';
        g.beginPath();
        g.arc(cx, cy, R * 0.855, rad(208), rad(263));
        g.stroke();
        return c;
    }

    // Short strokes around the ball: the shake.
    function marks(g, cx, cy, R, groups, alpha) {
        g.save();
        g.strokeStyle = `rgba(255,255,255,${alpha})`;
        g.lineCap = 'round';
        g.lineWidth = R * 0.07;
        for (const [degrees, spread] of groups) {
            for (const k of [-1, 0, 1]) {
                const a = rad(degrees + k * spread), r0 = R * 1.14, r1 = R * (k ? 1.30 : 1.36);
                g.beginPath();
                g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
                g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
                g.stroke();
            }
        }
        g.restore();
    }

    return (async () => {
        for (const [name, url] of Object.entries(fonts)) {
            const face = new FontFace('PN-' + name, `url(${url})`);
            await face.load();
            document.fonts.add(face);
        }
        const banner = canvas(1600, 900), g = banner.getContext('2d');
        const background = g.createLinearGradient(0, 0, 1600, 900);
        background.addColorStop(0, BACKGROUND[0]);
        background.addColorStop(0.6, BACKGROUND[1]);
        background.addColorStop(1, BACKGROUND[2]);
        g.fillStyle = background;
        g.fillRect(0, 0, 1600, 900);

        const R = 270, cx = 1170, cy = 430;
        g.drawImage(ball(R, turn), cx - R, cy - R);
        marks(g, cx, cy, R, [[-128, 14], [22, 14]], 0.45);

        g.fillStyle = '#fff';
        g.font = '128px PN-bold';
        g.fillText('Magic', 90, 290);
        g.fillText('Eight Ball', 90, 410);
        g.fillStyle = 'rgba(255,255,255,0.85)';
        g.font = '52px PN-semibold';
        g.fillText('Jibo knows the answer', 96, 495);
        g.fillStyle = 'rgba(255,255,255,0.72)';
        g.font = '36px PN-regular';
        ['Ask a yes-or-no question out loud.', 'Jibo gives a little wiggle', 'and shows one of 20 answers.']
            .forEach((line, i) => g.fillText(line, 96, 600 + i * 52));
        return banner.toDataURL('image/png');
    })();
}

// ---------- lossless packing ----------
// Chromium exports an opaque canvas as RGBA with loosely packed rows. pack() drops the alpha channel
// (every pixel must be opaque, so the picture is unchanged) and filters and deflates the rows the way
// that comes out smallest.

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});

function chunk(type, data) {
    const head = Buffer.alloc(8), tail = Buffer.alloc(4);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'latin1');
    let crc = 0xffffffff;
    for (const byte of Buffer.concat([head.subarray(4), data])) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
    tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
    return Buffer.concat([head, data, tail]);
}

function paeth(a, b, c) {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

// What PNG filter 0 to 4 predicts for a byte, from its left, upper and upper-left neighbours.
const PREDICT = [() => 0, (a) => a, (a, b) => b, (a, b) => (a + b) >> 1, paeth];

function readChunks(png) {
    const chunks = [];
    for (let at = 8; at < png.length;) {
        const length = png.readUInt32BE(at);
        chunks.push({ type: png.toString('latin1', at + 4, at + 8), data: png.subarray(at + 8, at + 8 + length) });
        at += 12 + length;
    }
    return chunks;
}

// The pixel rows of an 8-bit RGBA PNG as RGB, with the export's filters undone.
function rgbRows(png) {
    const chunks = readChunks(png), header = chunks.find((c) => c.type === 'IHDR').data;
    const width = header.readUInt32BE(0), height = header.readUInt32BE(4);
    if (header[8] !== 8 || header[9] !== 6 || header[12] !== 0) throw new Error('expected an 8-bit RGBA PNG without interlacing');
    const raw = zlib.inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
    const rowBytes = width * 4, rows = [];
    let above = Buffer.alloc(rowBytes);
    for (let y = 0; y < height; y++) {
        const filter = raw[y * (rowBytes + 1)];
        const line = Buffer.from(raw.subarray(y * (rowBytes + 1) + 1, (y + 1) * (rowBytes + 1)));
        for (let i = 0; i < rowBytes; i++) {
            const left = i >= 4 ? line[i - 4] : 0, upLeft = i >= 4 ? above[i - 4] : 0;
            line[i] = (line[i] + PREDICT[filter](left, above[i], upLeft)) & 255;
        }
        const rgb = Buffer.alloc(width * 3);
        for (let x = 0; x < width; x++) {
            if (line[x * 4 + 3] !== 255) throw new Error('the banner has transparent pixels');
            line.copy(rgb, x * 3, x * 4, x * 4 + 3);
        }
        rows.push(rgb);
        above = line;
    }
    return { width, height, header, rows };
}

// Sum of the residuals read as signed bytes: small when the filter predicts the row well.
function residual(row) {
    return row.reduce((sum, v) => sum + (v < 128 ? v : 256 - v), 0);
}

function pack(png) {
    const { width, height, header, rows } = rgbRows(png);
    const rowBytes = width * 3, zero = Buffer.alloc(rowBytes);
    const filtered = (y, filter) => {
        const line = rows[y], above = y ? rows[y - 1] : zero, row = Buffer.alloc(rowBytes);
        for (let i = 0; i < rowBytes; i++) {
            const left = i >= 3 ? line[i - 3] : 0, upLeft = i >= 3 ? above[i - 3] : 0;
            row[i] = (line[i] - PREDICT[filter](left, above[i], upLeft)) & 255;
        }
        return row;
    };
    // Smooth gradients pack best with one filter for every row, other pictures with a filter chosen per
    // row: build every candidate, deflate each at the highest level and keep the smallest.
    const candidates = [0, 1, 2, 3, 4, 'per row'].map((pick) => {
        const data = Buffer.alloc(height * (rowBytes + 1));
        for (let y = 0; y < height; y++) {
            let filter = pick, row = typeof pick === 'number' ? filtered(y, pick) : null;
            if (!row) {
                let best = Infinity;
                for (let f = 0; f < 5; f++) {
                    const candidate = filtered(y, f), score = residual(candidate);
                    if (score < best) { best = score; filter = f; row = candidate; }
                }
            }
            data[y * (rowBytes + 1)] = filter;
            row.copy(data, y * (rowBytes + 1) + 1);
        }
        return zlib.deflateSync(data, { level: 9, memLevel: 9 });
    });
    const idat = candidates.reduce((best, next) => (next.length < best.length ? next : best));
    const head = Buffer.from(header);
    head[9] = 2; // colour type RGB
    return Buffer.concat([png.subarray(0, 8), chunk('IHDR', head), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

const browser = await chromium.launch();
let url;
try {
    url = await (await browser.newPage()).evaluate(draw, { fonts: FONTS, turn });
} finally {
    await browser.close();
}
const png = pack(Buffer.from(url.split(',')[1], 'base64'));
writeFileSync(out, png);
console.log(`wrote ${out} (${png.length} bytes)`);
