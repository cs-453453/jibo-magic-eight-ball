'use strict';
// Time helpers for the answer screens: every frame is a pure function of the time (ms).

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// progress of t between a and b, 0..1
const prog = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const lerp = (a, b, u) => a + (b - a) * u;
const easeOutCubic = u => 1 - Math.pow(1 - u, 3);
const easeOutQuart = u => 1 - Math.pow(1 - u, 4);
const easeOutSine = u => Math.sin(u * Math.PI / 2);
const easeOutQuad = u => 1 - (1 - u) * (1 - u);
const easeInOutSine = u => -(Math.cos(Math.PI * u) - 1) / 2;
const easeInOutCubic = u => u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
const easeOutBack = (u, s) => { s = s == null ? 0.9 : s; return 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2); };
const rotSettle = u => Math.pow(1 - u, 2.2) * Math.cos(u * Math.PI * 1.6);

module.exports = { clamp, prog, lerp, easeOutCubic, easeOutQuart, easeOutSine, easeOutQuad,
    easeInOutSine, easeInOutCubic, easeOutBack, rotSettle };
