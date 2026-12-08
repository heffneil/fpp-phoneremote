'use strict';
// Shared test data. Not a test file itself (the runner only picks up *.test.js).

// Modelled on GET api/playlist/<name>, with generic names. FPP numbers every
// entry when it loads a playlist, songs or not:
//   leadIn : 1 command, 2 Opening
//   main   : 3 Jingle Rock, 4 pause, 5 Snow Fall, 6 Quiet Night, 7 Frost
//   leadOut: 8 command                                           -> total 8
function show(overrides) {
    return Object.assign({
        name: 'Show',
        random: 0,
        leadIn: [
            { type: 'command', command: 'Radio Stop' },
            { type: 'both', sequenceName: 'VND - Opening.fseq', mediaName: 'Opening.mp3' }
        ],
        mainPlaylist: [
            { type: 'both', sequenceName: 'VND - Jingle Rock.fseq', mediaName: 'Jingle Rock.mp3' },
            { type: 'pause', duration: 5 },
            { type: 'sequence', sequenceName: 'Snow Fall.fseq' },
            { type: 'media', mediaName: 'Quiet Night.mp3' },
            { type: 'both', sequenceName: 'VND - Frost.fseq', mediaName: 'Frost.mp3' }
        ],
        leadOut: [{ type: 'command', command: 'Radio Start' }]
    }, overrides);
}

// What describeStatus returns, for a show that is playing. Override per test.
function view(fields) {
    return Object.assign({
        state: 'playing',
        playlist: 'Show',
        index: 3,
        count: 8,
        entryType: 'both',
        sequence: 'VND - Jingle Rock.fseq',
        song: 'Jingle Rock.mp3',
        repeat: true
    }, fields);
}

module.exports = { show, view };
