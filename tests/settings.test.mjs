import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const settings = createRequire(import.meta.url)('../settings.js');

function folderWith(content) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eightball-test-'));
    if (content !== null) fs.writeFileSync(path.join(dir, 'settings.json'), content);
    return dir;
}

test('a missing file gives the manifest defaults: the head as the ball', () => {
    const values = settings.read([folderWith(null)]);
    assert.deepEqual(values, { animation: true, story: false });
    assert.equal(settings.styleOf(values), 'head');
});

test('the story switch picks the story, the animation switch the plain screen', () => {
    assert.equal(settings.styleOf(settings.read([folderWith('{"story":true}')])), 'story');
    assert.equal(settings.styleOf(settings.read([folderWith('{"animation":false,"story":true}')])), null);
});

test('only booleans count, damaged or oversized files are ignored', () => {
    assert.deepEqual(settings.read([folderWith('{"animation":"no","story":1}')]), { animation: true, story: false });
    assert.deepEqual(settings.read([folderWith('{not json')]), { animation: true, story: false });
    assert.deepEqual(settings.read([folderWith('{"story":true,"x":"' + 'a'.repeat(5000) + '"}')]), { animation: true, story: false });
});

test('the first folder with a usable file wins', () => {
    const values = settings.read([folderWith(null), folderWith('{"story":true}'), folderWith('{"story":false}')]);
    assert.equal(values.story, true);
});
