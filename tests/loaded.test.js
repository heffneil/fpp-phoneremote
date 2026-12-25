'use strict';
// Looking at a playlist without starting it (Load), and playing one song from it.
//
// FPP's own rules, from Playlist.cpp and PlaylistCommands.cpp in 10.4:
//   - "Insert Playlist After Current" and "Insert Playlist Immediate" take rows of the
//     playlist FILE, start and end, counted from 1. The show carries on afterwards and
//     keeps its scheduled end. "Start Playlist At Item" would stop the show for good.
//   - an insert waiting for the song to end sits in a single slot: a later one replaces it;
//   - a show that is stopping after this song drops an insert that is waiting.
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../assets/lib.js');
const { view } = require('./fixtures.js');

const seq = (n) => ({ type: 'sequence', sequenceName: n + '.fseq' });
const inner = { name: 'Inner', leadIn: [{ type: 'command' }], mainPlaylist: [seq('In A'), seq('In B')] };
const list = lib.buildSongList({
    name: 'Other',
    leadIn: [{ type: 'command' }],
    mainPlaylist: [seq('One'), { type: 'playlist', name: 'Inner' }, seq('Two')],
    leadOut: [seq('End')]
}, { Inner: inner });
const song = (label) => list.songs.find((s) => s.label === label);

function playing(f) {
    const v = view(Object.assign({ parent: '', playlist: 'Christmas', entryType: 'sequence', sequence: 'X.fseq', song: '', index: 3 }, f));
    return Object.assign(v, { onSong: ['both', 'sequence', 'media'].includes(v.entryType) });
}
const idle = view({ state: 'idle', playlist: '', index: 0, count: 0, entryType: '', sequence: '' });

test('each song knows the file and the row it comes from, nested or not', () => {
    assert.deepEqual(song('One').source, { playlist: 'Other', row: 2 });
    assert.deepEqual(song('In B').source, { playlist: 'Inner', row: 3 });
    assert.deepEqual(song('Two').source, { playlist: 'Other', row: 4 });
    assert.deepEqual(song('End').source, { playlist: 'Other', row: 5 });
});

test('playing a loaded song next inserts that one row and never starts a playlist', () => {
    const plan = lib.insertRequest(playing(), song('Two'), 'next');
    assert.equal(plan.ok, true);
    assert.deepEqual(plan.request, {
        method: 'POST', url: 'api/command',
        body: { command: 'Insert Playlist After Current', args: ['Other', 4, 4, false] }
    });
});

test('playing a loaded song now inserts it over the current one', () => {
    const plan = lib.insertRequest(playing(), song('One'), 'now');
    assert.deepEqual(plan.request.body, { command: 'Insert Playlist Immediate', args: ['Other', 2, 2, false] });
});

test('a song inside a nested playlist is inserted from the playlist that holds it', () => {
    assert.deepEqual(lib.insertRequest(playing(), song('In A'), 'next').request.body.args, ['Inner', 2, 2, false]);
});

test('a loaded song can be inserted while a request is playing', () => {
    assert.equal(lib.insertRequest(playing({ parent: 'Christmas', playlist: 'Requests' }), song('One'), 'next').ok, true);
});

test('nothing is inserted into a show that is stopping after this song, or that is not running', () => {
    assert.equal(lib.insertRequest(playing({ state: 'stopping' }), song('One'), 'next').reason, 'stopping');
    assert.equal(lib.insertRequest(idle, song('One'), 'next').reason, 'not-playing');
    assert.equal(lib.insertRequest(playing({ state: 'stoppingAfterLoop' }), song('One'), 'next').ok, true);
});

test('an unknown choice sends nothing', () => {
    assert.equal(lib.insertRequest(playing(), song('One'), 'later').ok, false);
});

test('with nothing playing a loaded song starts its playlist from that row', () => {
    const plan = lib.startFromRequest(idle, list, song('Two'), true, false);
    assert.deepEqual(plan.request.body, { command: 'Start Playlist At Item', args: ['Other', 4, true, false, false] });
});

test('starting from a loaded song never replaces a show that has come on meanwhile', () => {
    const plan = lib.startFromRequest(playing(), list, song('Two'), true, false);
    assert.equal(plan.ok, false);
    assert.equal(plan.reason, 'already-playing');
});

test('starting from a song inside a nested playlist is refused: FPP starts at rows of the outer file', () => {
    assert.equal(lib.startFromRequest(idle, list, song('In A'), true, false).reason, 'nested');
});

test('sameSong finds a song again in a fresh copy of its playlist, and notices when it moved', () => {
    assert.ok(lib.sameSong(list, song('Two')));
    const edited = lib.buildSongList({ name: 'Other', mainPlaylist: [seq('Two'), seq('One')] });
    assert.equal(lib.sameSong(edited, song('Two')), null);
});

test('loadedNote says the loaded playlist is not the one playing', () => {
    assert.equal(lib.loadedNote(playing(), 'Other'), 'Not playing. Christmas is on.');
    assert.equal(lib.loadedNote(playing({ playlist: 'Requests', parent: 'Christmas' }), 'Other'), 'Not playing. Christmas is on.');
    assert.equal(lib.loadedNote(idle, 'Other'), 'Not playing. Nothing is on.');
});

test('loadedNote explains when one song of the loaded playlist, or its request, is on', () => {
    assert.equal(lib.loadedNote(playing({ playlist: 'Other', parent: 'Christmas' }), 'Other'), 'One song from here is on, then back to Christmas.');
    assert.equal(lib.loadedNote(playing({ playlist: 'Requests', parent: 'Other' }), 'Other'), 'A request is playing, then this one carries on.');
});

test('a loaded playlist stops being "loaded" once it is the show itself', () => {
    assert.equal(lib.isShow(playing({ playlist: 'Other' }), 'Other'), true);
    assert.equal(lib.isShow(playing({ playlist: 'Other', parent: 'Christmas' }), 'Other'), false);
    assert.equal(lib.isShow(playing(), 'Other'), false);
    assert.equal(lib.isShow(idle, 'Other'), false);
});

// ---- the song that is waiting ----------------------------------------------------------

test('a waiting song waits while the same song plays and in the gap after it', () => {
    const w = lib.waitFor(playing(), song('One'));
    assert.equal(lib.waitOutcome(w, playing({ elapsed: 50 })), 'waiting');
    assert.equal(lib.waitOutcome(w, playing({ index: 4, entryType: 'pause', sequence: '' })), 'waiting');
    // A playlist's own pause between songs keeps the type of the song it leads to.
    assert.equal(lib.waitOutcome(w, playing({ index: 4, sequence: 'Global Pause' })), 'waiting');
});

test('a waiting song has come on when FPP reports it from its own playlist', () => {
    const w = lib.waitFor(playing(), song('One'));
    assert.equal(lib.waitOutcome(w, playing({ parent: 'Christmas', playlist: 'Other', index: 1, sequence: 'One.fseq' })), 'on');
});

test('a waiting song was missed when another song came on, such as a viewer request', () => {
    const w = lib.waitFor(playing(), song('One'));
    assert.equal(lib.waitOutcome(w, playing({ parent: 'Christmas', playlist: 'Requests', index: 1, sequence: 'Y.fseq' })), 'missed');
    assert.equal(lib.waitOutcome(w, playing({ index: 4, sequence: 'Z.fseq' })), 'missed');
});

test('a waiting song is dropped when the show is stopping or over', () => {
    const w = lib.waitFor(playing(), song('One'));
    assert.equal(lib.waitOutcome(w, playing({ state: 'stopping' })), 'dropped');
    assert.equal(lib.waitOutcome(w, idle), 'dropped');
});

test('after Next, which skips past a waiting song, it waits for the end of the new song', () => {
    const w = lib.waitFor(playing(), song('One'));
    w.moved = true;
    assert.equal(lib.waitOutcome(w, playing()), 'waiting');
    assert.equal(lib.waitOutcome(w, playing({ index: 4, sequence: 'Z.fseq' })), 'waiting');
    assert.equal(lib.waitOutcome(w, playing({ index: 5, sequence: 'Q.fseq' })), 'missed');
});

test('a player that cannot be reached says nothing about a waiting song', () => {
    const w = lib.waitFor(playing(), song('One'));
    assert.equal(lib.waitOutcome(w, lib.describeStatus(null)), 'waiting');
});
