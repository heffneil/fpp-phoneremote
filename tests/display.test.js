'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../assets/lib.js');

// ---- the clock -----------------------------------------------------------------

test('formatClock shows minutes and seconds', () => {
    assert.equal(lib.formatClock(0), '0:00');
    assert.equal(lib.formatClock(5), '0:05');
    assert.equal(lib.formatClock(102), '1:42');
    assert.equal(lib.formatClock(599), '9:59');
});

test('formatClock adds hours once past an hour', () => {
    assert.equal(lib.formatClock(3600), '1:00:00');
    assert.equal(lib.formatClock(3725), '1:02:05');
});

test('formatClock drops fractions and never shows a negative or a non-number', () => {
    assert.equal(lib.formatClock(61.9), '1:01');
    assert.equal(lib.formatClock(-4), '0:00');
    assert.equal(lib.formatClock(NaN), '0:00');
    assert.equal(lib.formatClock(undefined), '0:00');
});

// ---- rows ----------------------------------------------------------------------

test('rowState dims songs before the current one and marks the current one', () => {
    assert.equal(lib.rowState({ item: 3 }, 5), 'played');
    assert.equal(lib.rowState({ item: 5 }, 5), 'current');
    assert.equal(lib.rowState({ item: 6 }, 5), 'upcoming');
});

test('rowState leaves every row plain when the position is not known', () => {
    assert.equal(lib.rowState({ item: 3 }, 0), 'upcoming');
});

// ---- what the jump sheet warns about -----------------------------------------------

test('jumpNotice has nothing to say about an ordinary jump', () => {
    assert.deepEqual(lib.jumpNotice({ state: 'playing' }, { section: 'main' }), []);
    assert.deepEqual(lib.jumpNotice({ state: 'playing' }, { section: 'leadIn' }), []);
});

test('jumpNotice says a pending stop is cancelled by a jump, but a scheduled one still happens', () => {
    ['stopping', 'stoppingAfterLoop'].forEach((state) => {
        const notes = lib.jumpNotice({ state }, { section: 'main' });
        assert.equal(notes.length, 1, state);
        assert.match(notes[0], /cancel/i, state);
        assert.match(notes[0], /schedule/i, state);
    });
});

test('jumpNotice says the show finishes after a song in the ending', () => {
    const notes = lib.jumpNotice({ state: 'playing' }, { section: 'leadOut' });
    assert.equal(notes.length, 1);
    assert.match(notes[0], /ending/i);
});

test('jumpNotice gives both warnings when both apply', () => {
    assert.equal(lib.jumpNotice({ state: 'stopping' }, { section: 'leadOut' }).length, 2);
});

// ---- starting from idle ----------------------------------------------------------

test('startNote says a repeating start runs until stopped, and a single pass ends by itself', () => {
    assert.equal(lib.startNote(true), 'Runs until you stop it');
    assert.equal(lib.startNote(false), 'Plays once, then stops');
});

// ---- FPP settings ----------------------------------------------------------------

test('readSettings reads the two FPP settings the page honours, which arrive as strings', () => {
    assert.deepEqual(
        lib.readSettings({ UIStartedPlaylistsProtected: '1', disableAudioVolumeSlider: '0' }),
        { scheduleProtected: true, hideVolume: false }
    );
    assert.deepEqual(
        lib.readSettings({ UIStartedPlaylistsProtected: '0', disableAudioVolumeSlider: '1' }),
        { scheduleProtected: false, hideVolume: true }
    );
});

test('readSettings treats a missing setting, or no settings at all, as off', () => {
    assert.deepEqual(lib.readSettings({}), { scheduleProtected: false, hideVolume: false });
    assert.deepEqual(lib.readSettings(null), { scheduleProtected: false, hideVolume: false });
});
