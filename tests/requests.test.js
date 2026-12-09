'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../assets/lib.js');
const { show, view } = require('./fixtures.js');

// A request is plain data, {method, url, body}, which app.js sends. Keeping it
// as data lets these tests check exactly what FPP would receive.

// ---- stop, previous, next ------------------------------------------------------

// FPP 11 will answer a GET to any route that changes state with 405 (FPP's
// docs/DEPRECATED.md), and has accepted POST on all of them since 10.3. So every
// request here that changes anything is a POST; an FPP older than 10.3 does not
// know the POST form of the stop routes, so those carry a GET to retry with.

test('stopRequest posts each stop choice to its own FPP route, with a GET to retry with on an FPP older than 10.3', () => {
    assert.deepEqual(lib.stopRequest('song'), {
        method: 'POST',
        url: 'api/playlists/stopgracefully',
        fallback: { method: 'GET', url: 'api/playlists/stopgracefully' }
    });
    assert.deepEqual(lib.stopRequest('loop'), {
        method: 'POST',
        url: 'api/playlists/stopgracefullyafterloop',
        fallback: { method: 'GET', url: 'api/playlists/stopgracefullyafterloop' }
    });
    assert.deepEqual(lib.stopRequest('now'), {
        method: 'POST',
        url: 'api/playlists/stop',
        fallback: { method: 'GET', url: 'api/playlists/stop' }
    });
});

test('stopRequest never falls back to a hard stop for a choice it does not know', () => {
    assert.equal(lib.stopRequest('whatever'), null);
    assert.equal(lib.stopRequest(undefined), null);
});

test('prevRequest and nextRequest post the FPP commands, with no arguments', () => {
    assert.deepEqual(lib.prevRequest(), { method: 'POST', url: 'api/command', body: { command: 'Prev Playlist Item', args: [] } });
    assert.deepEqual(lib.nextRequest(), { method: 'POST', url: 'api/command', body: { command: 'Next Playlist Item', args: [] } });
});

test('every request that changes anything is a POST, so FPP 11 accepts it', () => {
    const songs = lib.buildSongList(show());
    const jump = lib.jumpRequest(view(), songs, songs.songs.find((s) => s.label === 'Frost'), false);
    assert.equal(jump.ok, true);
    const requests = {
        'stop after this song': lib.stopRequest('song'),
        'stop after this loop': lib.stopRequest('loop'),
        'stop now': lib.stopRequest('now'),
        previous: lib.prevRequest(),
        next: lib.nextRequest(),
        volume: lib.volumeRequest(40),
        start: lib.startRequest('Night 5', true, false),
        jump: jump.request
    };
    Object.keys(requests).forEach((name) => assert.equal(requests[name].method, 'POST', name));
});

// ---- sending, with a fallback for an older FPP ---------------------------------------

// `send` is whatever puts a request on the wire (app.js's fetch wrapper); it
// rejects with an error carrying the HTTP status when FPP refuses.
function fakeSend(answers) {
    const sent = [];
    const send = async (req) => {
        sent.push(req);
        const answer = answers[sent.length - 1];
        if (answer instanceof Error) {
            throw answer;
        }
        return answer;
    };
    send.sent = sent;
    return send;
}

function refused(status) {
    const error = new Error('HTTP ' + status);
    error.status = status;
    return error;
}

test('sendWithFallback sends the request once when FPP accepts it', async () => {
    const send = fakeSend([{ status: 'OK' }]);
    const result = await lib.sendWithFallback(send, lib.stopRequest('now'));
    assert.deepEqual(result, { status: 'OK' });
    assert.deepEqual(send.sent.map((r) => r.method), ['POST']);
});

test('sendWithFallback retries with the GET when the player does not know the POST (404 or 405)', async () => {
    for (const status of [404, 405]) {
        const send = fakeSend([refused(status), { status: 'OK' }]);
        const result = await lib.sendWithFallback(send, lib.stopRequest('song'));
        assert.deepEqual(result, { status: 'OK' }, String(status));
        assert.deepEqual(send.sent.map((r) => r.method + ' ' + r.url), [
            'POST api/playlists/stopgracefully',
            'GET api/playlists/stopgracefully'
        ], String(status));
    }
});

test('sendWithFallback does not retry any other failure, so a stop is never sent twice by accident', async () => {
    const failures = [refused(500), refused(403), refused(400), refused(503), new Error('network down')];
    for (const failure of failures) {
        const send = fakeSend([failure, { status: 'OK' }]);
        await assert.rejects(lib.sendWithFallback(send, lib.stopRequest('now')), failure);
        assert.equal(send.sent.length, 1, failure.message);
    }
});

test('sendWithFallback does not retry a request that has no fallback', async () => {
    const send = fakeSend([refused(405), { status: 'OK' }]);
    await assert.rejects(lib.sendWithFallback(send, lib.nextRequest()), { status: 405 });
    assert.equal(send.sent.length, 1);
});

test('sendWithFallback reports the error of the retry when the retry fails too', async () => {
    const send = fakeSend([refused(405), refused(500)]);
    await assert.rejects(lib.sendWithFallback(send, lib.stopRequest('loop')), { status: 500 });
    assert.equal(send.sent.length, 2);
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
