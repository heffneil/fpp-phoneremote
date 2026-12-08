'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../assets/lib.js');
const { show, view } = require('./fixtures.js');

// A request is plain data, {method, url, body}, which app.js sends. Keeping it
// as data lets these tests check exactly what FPP would receive.

// ---- stop, previous, next ------------------------------------------------------

test('stopRequest sends each stop choice to its own FPP route', () => {
    assert.deepEqual(lib.stopRequest('song'), { method: 'GET', url: 'api/playlists/stopgracefully' });
    assert.deepEqual(lib.stopRequest('loop'), { method: 'GET', url: 'api/playlists/stopgracefullyafterloop' });
    assert.deepEqual(lib.stopRequest('now'), { method: 'GET', url: 'api/playlists/stop' });
});

test('stopRequest never falls back to a hard stop for a choice it does not know', () => {
    assert.equal(lib.stopRequest('whatever'), null);
    assert.equal(lib.stopRequest(undefined), null);
});

test('prevRequest and nextRequest call the FPP commands, with the spaces encoded', () => {
    assert.deepEqual(lib.prevRequest(), { method: 'GET', url: 'api/command/Prev%20Playlist%20Item' });
    assert.deepEqual(lib.nextRequest(), { method: 'GET', url: 'api/command/Next%20Playlist%20Item' });
});

// ---- volume --------------------------------------------------------------------

test('volumeStep moves five points at a time', () => {
    assert.equal(lib.volumeStep(43, 1), 48);
    assert.equal(lib.volumeStep(43, -1), 38);
});

test('volumeStep stops at 0 and 100', () => {
    assert.equal(lib.volumeStep(98, 1), 100);
    assert.equal(lib.volumeStep(100, 1), 100);
    assert.equal(lib.volumeStep(3, -1), 0);
});

test('volumeStep does not guess when the current volume is unknown', () => {
    assert.equal(lib.volumeStep(null, 1), null);
});

test('volumeRequest posts the level to FPP', () => {
    assert.deepEqual(lib.volumeRequest(48), { method: 'POST', url: 'api/system/volume', body: { volume: 48 } });
});

// ---- starting a playlist from idle -----------------------------------------------

test('startRequest starts the playlist from its first item, the way FPP\'s own page does', () => {
    assert.deepEqual(lib.startRequest('Night 5', true, false), {
        method: 'POST',
        url: 'api/command',
        body: { command: 'Start Playlist At Item', args: ['Night 5', 1, true, false, false] }
    });
});

test('startRequest passes the repeat choice and the schedule protection through', () => {
    const args = lib.startRequest('Night 5', false, true).body.args;
    assert.equal(args[2], false);
    assert.equal(args[4], true);
});

// ---- jumping to a song while a show plays ----------------------------------------

const list = lib.buildSongList(show());
const rowFor = (label) => list.songs.find((s) => s.label === label);

test('jumpRequest asks FPP to start the same playlist at the tapped song', () => {
    const result = lib.jumpRequest(view(), list, rowFor('Frost'), false);
    assert.equal(result.ok, true);
    assert.deepEqual(result.request, {
        method: 'POST',
        url: 'api/command',
        body: { command: 'Start Playlist At Item', args: ['Show', 7, true, false, false] }
    });
});

test('jumpRequest sends the repeat setting the show is running with, so FPP jumps in place', () => {
    const on = lib.jumpRequest(view({ repeat: true }), list, rowFor('Frost'), false);
    const off = lib.jumpRequest(view({ repeat: false }), list, rowFor('Frost'), false);
    assert.equal(on.request.body.args[2], true);
    assert.equal(off.request.body.args[2], false);
});

test('jumpRequest passes the schedule protection setting through', () => {
    const result = lib.jumpRequest(view(), list, rowFor('Frost'), true);
    assert.equal(result.request.body.args[4], true);
});

test('jumpRequest counts from the entries FPP still holds when it trimmed the front', () => {
    // Started at item 5, so FPP keeps 5..8 and calls Snow Fall item 1. Frost is
    // item 7 in the full list and item 3 in what FPP holds.
    const trimmed = view({ index: 1, count: 4, entryType: 'sequence', sequence: 'Snow Fall.fseq', song: '' });
    const result = lib.jumpRequest(trimmed, list, rowFor('Frost'), false);
    assert.equal(result.ok, true);
    assert.equal(result.request.body.args[1], 3);
});

test('jumpRequest refuses a song in the part FPP dropped when it trimmed the front', () => {
    const trimmed = view({ index: 1, count: 4, entryType: 'sequence', sequence: 'Snow Fall.fseq', song: '' });
    const result = lib.jumpRequest(trimmed, list, rowFor('Jingle Rock'), false);
    assert.deepEqual([result.ok, result.reason], [false, 'before-start']);
});

test('jumpRequest still works while a stop is pending, because a jump cancels a hand-pressed one', () => {
    assert.equal(lib.jumpRequest(view({ state: 'stopping' }), list, rowFor('Frost'), false).ok, true);
    assert.equal(lib.jumpRequest(view({ state: 'stoppingAfterLoop' }), list, rowFor('Frost'), false).ok, true);
});

test('jumpRequest refuses when nothing is playing', () => {
    ['idle', 'offline', 'unknown', 'updating', 'testing'].forEach((state) => {
        const result = lib.jumpRequest(view({ state }), list, rowFor('Frost'), false);
        assert.deepEqual([state, result.ok, result.reason], [state, false, 'not-playing']);
    });
});

test('jumpRequest refuses a playlist in random order, where positions mean nothing', () => {
    const random = lib.buildSongList(show({ random: 1 }));
    const result = lib.jumpRequest(view(), random, random.songs[4], false);
    assert.deepEqual([result.ok, result.reason], [false, 'random']);
});

test('jumpRequest refuses a list that could not be fully expanded', () => {
    const partial = lib.buildSongList({
        name: 'Show',
        mainPlaylist: [{ type: 'sequence', sequenceName: 'A.fseq' }, { type: 'playlist', name: 'Missing' }]
    });
    const result = lib.jumpRequest(view({ count: 2 }), partial, partial.songs[0], false);
    assert.deepEqual([result.ok, result.reason], [false, 'incomplete']);
});

test('jumpRequest refuses when the show is no longer the playlist the list was fetched for', () => {
    const result = lib.jumpRequest(view({ playlist: 'Other' }), list, rowFor('Frost'), false);
    assert.deepEqual([result.ok, result.reason], [false, 'other-playlist']);
});

test('jumpRequest refuses when the song FPP is playing is not where the list says it should be', () => {
    const result = lib.jumpRequest(view({ sequence: 'Something Else.fseq' }), list, rowFor('Frost'), false);
    assert.deepEqual([result.ok, result.reason], [false, 'mismatch']);
});

// ---- checking that a jump landed ---------------------------------------------------

test('landedOn is true once FPP is playing the song that was tapped', () => {
    const now = view({ index: 7, sequence: 'VND - Frost.fseq', song: 'Frost.mp3' });
    assert.equal(lib.landedOn(now, list, rowFor('Frost')), true);
});

test('landedOn is false while FPP is still on another song', () => {
    assert.equal(lib.landedOn(view(), list, rowFor('Frost')), false);
});

test('landedOn is false when the position cannot be checked against the list', () => {
    const now = view({ index: 7, playlist: 'Other', sequence: 'VND - Frost.fseq' });
    assert.equal(lib.landedOn(now, list, rowFor('Frost')), false);
    assert.equal(lib.landedOn(view({ state: 'idle', playlist: '', index: 0, count: 0 }), list, rowFor('Frost')), false);
});
