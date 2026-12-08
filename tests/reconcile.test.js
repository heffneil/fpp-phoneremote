'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../assets/lib.js');
const { show } = require('./fixtures.js');

// Positions as FPP numbers them (see fixtures.js): 2 Opening, 3 Jingle Rock,
// 4 pause, 5 Snow Fall (sequence), 6 Quiet Night (media), 7 Frost; total 8.
const list = lib.buildSongList(show());

// A status with nothing filled in, so each test names only what it relies on.
function view(fields) {
    return Object.assign({
        state: 'playing', playlist: 'Show', index: 0, count: 8,
        entryType: '', sequence: '', song: ''
    }, fields);
}

test('reconcile finds the playing song when FPP loaded the whole playlist', () => {
    const r = lib.reconcile(view({ index: 5, entryType: 'sequence', sequence: 'Snow Fall.fseq' }), list);
    assert.equal(r.ok, true);
    assert.equal(r.offset, 0);
    assert.equal(r.currentItem, 5);
});

test('reconcile accounts for a playlist FPP trimmed when it was started at an item', () => {
    // Started at item 5: FPP keeps entries 5..8, so it reports count 4 and
    // calls Snow Fall position 1.
    const r = lib.reconcile(view({ index: 1, count: 4, entryType: 'sequence', sequence: 'Snow Fall.fseq' }), list);
    assert.equal(r.ok, true);
    assert.equal(r.offset, 4);
    assert.equal(r.currentItem, 5);
});

test('reconcile refuses when the song FPP is playing is not the one the list expects', () => {
    const r = lib.reconcile(view({ index: 5, entryType: 'sequence', sequence: 'Other.fseq' }), list);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'mismatch');
});

test('reconcile checks a media-only entry by its media name', () => {
    assert.equal(lib.reconcile(view({ index: 6, entryType: 'media', song: 'Quiet Night.mp3' }), list).ok, true);
    assert.equal(lib.reconcile(view({ index: 6, entryType: 'media', song: 'x.mp3' }), list).reason, 'mismatch');
});

test('reconcile checks a sequence-and-media entry by its sequence name', () => {
    const ok = view({ index: 7, entryType: 'both', sequence: 'VND - Frost.fseq', song: 'Frost.mp3' });
    assert.equal(lib.reconcile(ok, list).ok, true);
    const bad = view({ index: 7, entryType: 'both', sequence: 'VND - Jingle Rock.fseq', song: 'Frost.mp3' });
    assert.equal(lib.reconcile(bad, list).reason, 'mismatch');
});

test('reconcile refuses when FPP has more entries than the list, so the file changed', () => {
    const r = lib.reconcile(view({ index: 5, count: 9, entryType: 'sequence', sequence: 'Snow Fall.fseq' }), list);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'changed');
});

test('reconcile refuses a list that belongs to another playlist', () => {
    const r = lib.reconcile(view({ playlist: 'Other', index: 5, entryType: 'sequence', sequence: 'Snow Fall.fseq' }), list);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'other-playlist');
});

test('reconcile refuses a list that could not be fully expanded', () => {
    const partial = Object.assign({}, list, { exact: false });
    const r = lib.reconcile(view({ index: 5, entryType: 'sequence', sequence: 'Snow Fall.fseq' }), partial);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'incomplete');
});

test('reconcile still reports a position while a command or pause is running', () => {
    const r = lib.reconcile(view({ index: 4, entryType: 'pause' }), list);
    assert.equal(r.ok, true);
    assert.equal(r.currentItem, 4);
});

test('reconcile refuses when FPP is on a song at a position where the list has none', () => {
    // Position 4 is the pause. FPP calling it a song means the playlist on disk
    // is not the one that was fetched, even though the entry count still matches.
    const r = lib.reconcile(view({ index: 4, entryType: 'sequence', sequence: 'Snow Fall.fseq' }), list);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'mismatch');
});

test('reconcile has nothing to match while idle', () => {
    const r = lib.reconcile(view({ state: 'idle', playlist: '', index: 0, count: 0 }), list);
    assert.deepEqual([r.ok, r.offset, r.currentItem], [true, 0, 0]);
});

test('reconcile counts a nested playlist the way FPP loaded it', () => {
    const outer = {
        name: 'Outer',
        mainPlaylist: [
            { type: 'sequence', sequenceName: 'A.fseq' },
            { type: 'playlist', name: 'Inner' },
            { type: 'sequence', sequenceName: 'B.fseq' }
        ]
    };
    const inner = {
        leadIn: [{ type: 'command', command: 'X' }],
        mainPlaylist: [{ type: 'sequence', sequenceName: 'C.fseq' }, { type: 'sequence', sequenceName: 'D.fseq' }]
    };
    const flat = lib.buildSongList(outer, { Inner: inner });
    const r = lib.reconcile(
        { state: 'playing', playlist: 'Outer', index: 3, count: 5, entryType: 'sequence', sequence: 'C.fseq', song: '' },
        flat
    );
    assert.equal(r.ok, true);
    assert.equal(r.currentItem, 3);
});
