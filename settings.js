'use strict';

const fs = require('fs');
const path = require('path');

// BEacon writes the owner's choices here (manifest "settings"); the skill only reads them (D13).
const FILE = 'settings.json';
const LIMIT = 4096;
const DEFAULTS = { animation: true, story: false };

// Where BEacon keeps them: the skill's Knowledge folder (named after the package).
function folders() {
    return ['/opt/jibo/Knowledge/eightball'];
}

function readJson(file) {
    try {
        const stat = fs.statSync(file);
        if (!stat.isFile() || stat.size > LIMIT) return null;
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        return null;
    }
}

// Booleans only; anything else, or a missing file, gives the manifest's default.
function clean(given) {
    const out = {};
    Object.keys(DEFAULTS).forEach(key => {
        out[key] = given && typeof given[key] === 'boolean' ? given[key] : DEFAULTS[key];
    });
    return out;
}

// directories: tests only.
function read(directories) {
    const dirs = directories || folders();
    for (let i = 0; i < dirs.length; i++) {
        const given = readJson(path.join(dirs[i], FILE));
        if (given && typeof given === 'object') return clean(given);
    }
    return clean(null);
}

// The answer screen to build: 'head' (Jibo's head is the ball), 'story' (the ball shakes, turns over and shows the answer) or null (plain text).
function styleOf(values) {
    if (!values.animation) return null;
    return values.story ? 'story' : 'head';
}

module.exports = { read, styleOf };
