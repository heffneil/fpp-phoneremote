'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../assets/lib.js');

// Shapes follow what fppd builds in Playlist::GetCurrentStatus and
// httpAPI.cpp: counts and seconds are strings, repeat_mode is a number while a
// playlist runs and the string "0" when idle.
const playing = {
    fppd: 'running',
    status: 1,
    status_name: 'playing',
    volume: 43,
    repeat_mode: 1,
    random: 0,
    current_playlist: { playlist: 'Show', index: '7', count: '59', type: 'both', description: '' },
    current_sequence: 'VND - Frost.fseq',
    current_song: 'Frost.mp3',
    seconds_played: '102',
    seconds_elapsed: '102',
    seconds_remaining: '98',
    time_elapsed: '01:42',
    time_remaining: '01:38'
};

const idle = {
    fppd: 'running',
    status: 0,
    status_name: 'idle',
    volume: 43,
    repeat_mode: '0',
    current_playlist: { playlist: '', index: '0', count: '0', type: '', description: '' },
    current_sequence: '',
    current_song: '',
    seconds_played: '0',
    seconds_remaining: '0',
    next_playlist: { playlist: 'Night 5', start_time: 'Tue Dec  8 @ 04:58 PM - (Everyday)' }
};

function pick(object, keys) {
    const out = {};
    keys.forEach((k) => { out[k] = object[k]; });
    return out;
}

test('describeStatus turns a playing status into numbers and names', () => {
    const view = lib.describeStatus(playing);
    assert.deepEqual(
        pick(view, ['state', 'playlist', 'index', 'count', 'entryType', 'sequence', 'song', 'elapsed', 'remaining', 'repeat', 'volume']),
        {
            state: 'playing',
            playlist: 'Show',
            index: 7,
            count: 59,
            entryType: 'both',
            sequence: 'VND - Frost.fseq',
            song: 'Frost.mp3',
            elapsed: 102,
            remaining: 98,
            repeat: true,
            volume: 43
        }
    );
});

test('describeStatus says whether what is running is a song, as opposed to a pause or a command', () => {
    ['both', 'sequence', 'media'].forEach((type) => {
        const view = lib.describeStatus({ status_name: 'playing', current_playlist: { playlist: 'Show', type } });
        assert.equal(view.onSong, true, type);
    });
    ['pause', 'command', 'script', ''].forEach((type) => {
        const view = lib.describeStatus({ status_name: 'playing', current_playlist: { playlist: 'Show', type } });
        assert.equal(view.onSong, false, 'type "' + type + '"');
    });
    assert.equal(lib.describeStatus(null).onSong, false);
});

test('describeStatus reports progress as the played share of the song', () => {
    assert.equal(lib.describeStatus(playing).progress, 0.51);
});

test('describeStatus reports no progress when nothing is playing', () => {
    assert.equal(lib.describeStatus(idle).progress, 0);
});

test('describeStatus maps fppd status names to states', () => {
    const table = [
        ['idle', 'idle'],
        ['playing', 'playing'],
        ['stopping gracefully', 'stopping'],
        ['stopping gracefully after loop', 'stoppingAfterLoop'],
        ['stopped', 'offline'],
        ['updating', 'updating'],
        ['testing', 'testing'],
        ['something fppd added later', 'unknown']
    ];
    table.forEach(([name, state]) => {
        assert.equal(lib.describeStatus({ fppd: 'running', status_name: name }).state, state, name);
    });
});

test('describeStatus treats a missing status as offline without throwing', () => {
    const view = lib.describeStatus(null);
    assert.equal(view.state, 'offline');
    assert.equal(view.index, 0);
    assert.equal(view.volume, null);
});

test('describeStatus reads repeat_mode however fppd spells it', () => {
    [1, '1', true].forEach((v) => {
        assert.equal(lib.describeStatus({ status_name: 'playing', repeat_mode: v }).repeat, true, String(v));
    });
    [0, '0', false, undefined].forEach((v) => {
        assert.equal(lib.describeStatus({ status_name: 'playing', repeat_mode: v }).repeat, false, String(v));
    });
});

test('describeStatus never lets a bad number through as NaN or negative time', () => {
    const view = lib.describeStatus({
        status_name: 'playing',
        current_playlist: { playlist: 'Show', index: 'abc', count: undefined },
        seconds_elapsed: '12',
        seconds_remaining: '-3'
    });
    assert.equal(view.index, 0);
    assert.equal(view.count, 0);
    assert.equal(view.remaining, 0);
    assert.equal(view.elapsed, 12);
});

test('describeStatus never reports a negative position', () => {
    const view = lib.describeStatus({ status_name: 'playing', current_playlist: { playlist: 'Show', index: '-5', count: '-1' } });
    assert.equal(view.index, 0);
    assert.equal(view.count, 0);
});

test('describeStatus falls back to seconds_played when seconds_elapsed is absent', () => {
    const view = lib.describeStatus({ status_name: 'playing', seconds_played: '30', seconds_remaining: '70' });
    assert.equal(view.elapsed, 30);
    assert.equal(view.progress, 0.3);
});

test('describeStatus reads the volume from a number or a string, and null when absent', () => {
    assert.equal(lib.describeStatus({ status_name: 'idle', volume: '43' }).volume, 43);
    assert.equal(lib.describeStatus({ status_name: 'idle' }).volume, null);
});

test('describeStatus keeps a volume of zero, which is muted rather than unknown', () => {
    assert.equal(lib.describeStatus({ status_name: 'idle', volume: 0 }).volume, 0);
    assert.equal(lib.describeStatus({ status_name: 'idle', volume: '0' }).volume, 0);
});

test('describeStatus tidies the next scheduled playlist for display', () => {
    assert.deepEqual(lib.describeStatus(idle).next, {
        playlist: 'Night 5',
        startText: 'Tue Dec 8 @ 04:58 PM'
    });
});

test('describeStatus has no next playlist when nothing is scheduled', () => {
    const none = { status_name: 'idle', next_playlist: { playlist: 'No playlist scheduled.', start_time: '' } };
    assert.equal(lib.describeStatus(none).next, null);
    assert.equal(lib.describeStatus({ status_name: 'idle' }).next, null);
});
