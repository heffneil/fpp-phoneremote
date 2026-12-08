'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../assets/lib.js');
const { show } = require('./fixtures.js');

// The fixture is modelled on GET api/playlist/<name>. Every entry takes a
// position, songs or not (this is how FPP numbers them when it loads a list):
//   leadIn : 1 command, 2 song
//   main   : 3 song, 4 pause, 5 song, 6 song, 7 song
//   leadOut: 8 command

test('buildSongList numbers every entry, hidden ones included, so item matches FPP', () => {
    const list = lib.buildSongList(show());
    assert.deepEqual(list.songs.map((s) => s.item), [2, 3, 5, 6, 7]);
    assert.equal(list.total, 8);
});

test('buildSongList keeps songs only and tidies their names', () => {
    const list = lib.buildSongList(show());
    assert.deepEqual(
        list.songs.map((s) => s.label),
        ['Opening', 'Jingle Rock', 'Snow Fall', 'Quiet Night', 'Frost']
    );
});

test('buildSongList reads the sequence name, or the media name for media-only entries', () => {
    const list = lib.buildSongList(show());
    assert.deepEqual(
        list.songs.map((s) => s.raw),
        ['VND - Opening.fseq', 'VND - Jingle Rock.fseq', 'Snow Fall.fseq', 'Quiet Night.mp3', 'VND - Frost.fseq']
    );
    assert.deepEqual(
        list.songs.map((s) => s.type),
        ['both', 'both', 'sequence', 'media', 'both']
    );
});

test('buildSongList names a media-only entry by its media file, even if it carries a leftover sequence name', () => {
    // reconcile compares a media row against current_song, so the row must hold the media name.
    const list = lib.buildSongList({
        mainPlaylist: [{ type: 'media', mediaName: 'Quiet Night.mp3', sequenceName: 'Left Over.fseq' }]
    });
    assert.equal(list.songs[0].raw, 'Quiet Night.mp3');
});

test('buildSongList records which section each song is in', () => {
    const list = lib.buildSongList(show());
    assert.deepEqual(
        list.songs.map((s) => s.section),
        ['leadIn', 'main', 'main', 'main', 'main']
    );
});

test('buildSongList gives a song with no file name a visible label', () => {
    const list = lib.buildSongList({ mainPlaylist: [{ type: 'both' }] });
    assert.equal(list.songs[0].label, '(unnamed)');
});

test('buildSongList hides a disabled entry but still counts its position', () => {
    const pl = show();
    pl.mainPlaylist.splice(1, 0, { type: 'both', sequenceName: 'Skip Me.fseq', enabled: 0 });
    const list = lib.buildSongList(pl);
    // main is now: 3 Jingle, 4 Skip Me (disabled), 5 pause, 6 Snow, 7 Quiet, 8 Frost
    assert.deepEqual(list.songs.map((s) => s.item), [2, 3, 6, 7, 8]);
});

test('buildSongList treats missing sections as empty', () => {
    const list = lib.buildSongList({ name: 'Only', mainPlaylist: [{ type: 'sequence', sequenceName: 'A.fseq' }] });
    assert.deepEqual(list.songs.map((s) => s.item), [1]);
    assert.equal(list.total, 1);
});

test('buildSongList returns an empty list for a playlist that failed to load', () => {
    const list = lib.buildSongList(null);
    assert.deepEqual(list.songs, []);
    assert.equal(list.total, 0);
    assert.equal(list.jumpable, false);
});

test('buildSongList: a playlist in random order is not jumpable', () => {
    assert.equal(lib.buildSongList(show({ random: 0 })).jumpable, true);
    assert.equal(lib.buildSongList(show({ random: undefined })).jumpable, true);
    assert.equal(lib.buildSongList(show({ random: 1 })).jumpable, false);
    assert.equal(lib.buildSongList(show({ random: '2' })).jumpable, false);
});

// FPP does not keep a "playlist" entry. It replaces it with the nested
// playlist's own entries while loading, so every later position moves.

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
    mainPlaylist: [
        { type: 'sequence', sequenceName: 'C.fseq' },
        { type: 'sequence', sequenceName: 'D.fseq' }
    ],
    leadOut: []
};

test('buildSongList expands a nested playlist in place, as FPP does when loading', () => {
    const list = lib.buildSongList(outer, { Inner: inner });
    // flattened: A 1, [command 2, C 3, D 4], B 5. jsonItem counts the file's own
    // entries (A 1, playlist 2, B 3); songs from inside the nested one have none.
    assert.deepEqual(
        list.songs.map((s) => [s.label, s.item, s.jsonItem]),
        [['A', 1, 1], ['C', 3, null], ['D', 4, null], ['B', 5, 3]]
    );
    assert.equal(list.total, 5);
    assert.equal(list.exact, true);
});

test('buildSongList says so when a nested playlist was not supplied, and stops being jumpable', () => {
    const list = lib.buildSongList(outer);
    assert.equal(list.exact, false);
    assert.deepEqual(list.missingPlaylists, ['Inner']);
    assert.equal(list.jumpable, false);
});

test('buildSongList stops expanding nested playlists after four levels, like FPP', () => {
    const loop = {
        name: 'Loop',
        mainPlaylist: [
            { type: 'sequence', sequenceName: 'S.fseq' },
            { type: 'playlist', name: 'Loop' }
        ]
    };
    // the top level plus four nested levels, each with one song
    const list = lib.buildSongList(loop, { Loop: loop });
    assert.equal(list.songs.length, 5);
    assert.equal(list.total, 5);
});
