'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../assets/lib.js');

// Names in FPP playlists arrive as file names ("VND - Jingle Rock.fseq"). The
// phone list shows just the song, so the extension and a vendor tag in front
// are dropped, but only when that is certain to be noise.

test('tidyName drops a known sequence or media extension', () => {
    assert.equal(lib.tidyName('Jingle Rock.fseq'), 'Jingle Rock');
    assert.equal(lib.tidyName('Jingle Rock.mp3'), 'Jingle Rock');
});

test('tidyName matches the extension case-insensitively', () => {
    assert.equal(lib.tidyName('LOUD SONG.FSEQ'), 'LOUD SONG');
});

test('tidyName keeps a dot that is not a file extension', () => {
    assert.equal(lib.tidyName('Mix 2.0'), 'Mix 2.0');
});

test('tidyName removes a leading tag only when that tag is in the given set', () => {
    const tags = new Set(['VND']);
    assert.equal(lib.tidyName('VND - Jingle Rock.fseq', tags), 'Jingle Rock');
    assert.equal(lib.tidyName('VND - Jingle Rock.fseq', new Set()), 'VND - Jingle Rock');
    assert.equal(lib.tidyName('Other - Jingle Rock.fseq', tags), 'Other - Jingle Rock');
});

test('tidyName removes at most one tag', () => {
    const tags = new Set(['VND', 'Star']);
    assert.equal(lib.tidyName('VND - Star - Night.fseq', tags), 'Star - Night');
});

test('tidyName never turns a non-empty name into an empty label', () => {
    assert.equal(lib.tidyName('.fseq'), '.fseq');
    assert.equal(lib.tidyName('VND - .fseq', new Set(['VND'])), 'VND -');
});

test('tidyName treats a missing name as empty', () => {
    assert.equal(lib.tidyName(undefined), '');
    assert.equal(lib.tidyName(null), '');
});

// A tag is only trusted when it repeats. "Solo - Tune" with one occurrence is
// an artist, not a vendor, and must keep its first word.

test('findVendorTags returns leading tags that occur at least three times', () => {
    const names = [
        'VND - A.fseq',
        'VND - B.fseq',
        'VND - C.fseq',
        'Solo - D.fseq',
        'E.fseq'
    ];
    assert.deepEqual([...lib.findVendorTags(names)], ['VND']);
});

test('findVendorTags respects the minimum count', () => {
    const names = ['VND - A.fseq', 'VND - B.fseq'];
    assert.deepEqual([...lib.findVendorTags(names)], []);
    assert.deepEqual([...lib.findVendorTags(names, 2)], ['VND']);
});

test('findVendorTags only looks at the start of the name', () => {
    const names = ['X - VND - A.fseq', 'Y - VND - B.fseq', 'Z - VND - C.fseq'];
    assert.deepEqual([...lib.findVendorTags(names)], []);
});

test('findVendorTags ignores names without a separator and tags with spaces', () => {
    const names = [
        'In-Between Snow.fseq',
        'In-Between Snow.fseq',
        'In-Between Snow.fseq',
        'Two Words - A.fseq',
        'Two Words - B.fseq',
        'Two Words - C.fseq'
    ];
    assert.deepEqual([...lib.findVendorTags(names)], []);
});
