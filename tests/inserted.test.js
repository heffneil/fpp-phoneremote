'use strict';
// A playlist inserted into the running show: a Remote Falcon request, say. FPP
// loads only the entries it was asked for, numbers them from 1, and names the
// playlist it goes back to in `breadcrumbs`.
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../assets/lib.js');
const { show, view } = require('./fixtures.js');

const list = lib.buildSongList(show());

// Item 5 (Snow Fall) of Show, inserted on its own into Christmas.
function request(fields) {
    return view(Object.assign({
        parent: 'Christmas', index: 1, count: 1,
        entryType: 'sequence', sequence: 'Snow Fall.fseq', song: ''
    }, fields));
}

test('describeStatus names the playlist an insert goes back to', () => {
    const status = { status_name: 'playing', breadcrumbs: ['Christmas'], current_playlist: { playlist: 'Requests' } };
    assert.equal(lib.describeStatus(status).parent, 'Christmas');
});

test('describeStatus takes the innermost playlist when inserts are stacked', () => {
    const status = { status_name: 'playing', breadcrumbs: ['Christmas', 'Requests'] };
    assert.equal(lib.describeStatus(status).parent, 'Requests');
});

test('describeStatus has no parent when nothing was inserted', () => {
    assert.equal(lib.describeStatus({ status_name: 'playing' }).parent, '');
    assert.equal(lib.describeStatus({ status_name: 'playing', breadcrumbs: [] }).parent, '');
    assert.equal(lib.describeStatus(null).parent, '');
});

test('reconcile finds a requested song by name, since FPP loaded only that entry', () => {
    const r = lib.reconcile(request(), list);
    assert.equal(r.ok, true);
    assert.equal(r.currentItem, 5);
});

test('reconcile finds a requested media-only song by its media name', () => {
    const r = lib.reconcile(request({ entryType: 'media', sequence: '', song: 'Quiet Night.mp3' }), list);
    assert.equal(r.ok, true);
    assert.equal(r.currentItem, 6);
});

test('reconcile uses the position when a whole playlist was inserted and a song repeats in it', () => {
    const twice = lib.buildSongList({
        name: 'Show',
        mainPlaylist: ['A', 'B', 'A'].map((n) => ({ type: 'sequence', sequenceName: n + '.fseq' }))
    });
    const r = lib.reconcile(request({ index: 3, count: 3, sequence: 'A.fseq' }), twice);
    assert.equal(r.currentItem, 3);
});

test('reconcile still reports a requested song the list does not have, so the list is read again', () => {
    const r = lib.reconcile(request({ sequence: 'New Song.fseq' }), list);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'mismatch');
});

test('reconcile does not match by name when nothing was inserted', () => {
    assert.equal(lib.reconcile(request({ parent: '' }), list).reason, 'mismatch');
});

test('jumpRequest refuses during an insert, which FPP would answer by replacing the show', () => {
    const plan = lib.jumpRequest(request(), list, list.songs[0], false);
    assert.equal(plan.ok, false);
    assert.equal(plan.reason, 'inserted');
    assert.equal(plan.request, undefined);
});

test('rowState leaves the other rows plain during an insert, as none of them has been played', () => {
    assert.equal(lib.rowState({ item: 3 }, 5, true), 'upcoming');
    assert.equal(lib.rowState({ item: 5 }, 5, true), 'current');
});

test('insertNote says what the show goes back to', () => {
    assert.equal(lib.insertNote(request()), 'Playing a request, then back to Christmas.');
    assert.equal(lib.insertNote(request({ state: 'stoppingAfterLoop' })), 'Playing a request, then back to Christmas.');
});

test('insertNote does not promise the show carries on when it is stopping', () => {
    assert.equal(lib.insertNote(request({ state: 'stopping' })), 'Playing a request, then the show stops.');
});

test('insertNote is empty when nothing was inserted', () => {
    assert.equal(lib.insertNote(view()), '');
});

test('stopNowText says that Stop now ends only the request', () => {
    const text = lib.stopNowText(request());
    assert.match(text.sub, /only this request/);
    assert.match(text.sub, /Christmas carries on/);
    assert.match(text.sub, /hold/i);
    assert.equal(text.done, 'Request ended. Going back to Christmas.');
});

test('stopNowText is the ordinary stop when nothing was inserted or the show is already stopping', () => {
    const ordinary = { sub: 'Press and hold for 1 second', done: 'Stopped.' };
    assert.deepEqual(lib.stopNowText(view()), ordinary);
    assert.deepEqual(lib.stopNowText(request({ state: 'stopping' })), ordinary);
});

test('pickerDefault offers the show, not the request list, while a request plays', () => {
    assert.equal(lib.pickerDefault(request(), 'Old'), 'Christmas');
    assert.equal(lib.pickerDefault(view(), 'Old'), 'Show');
    assert.equal(lib.pickerDefault(view({ state: 'idle', playlist: '' }), 'Old'), 'Old');
});
