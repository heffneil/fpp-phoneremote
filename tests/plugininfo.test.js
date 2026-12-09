'use strict';

// pluginInfo.json is what FPP's Plugin Manager, the submission check and xLights Labs
// read. These pin the parts that are there on purpose.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const info = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'pluginInfo.json'), 'utf8'));

test('release notes come from the git history, so the Plugin Manager can show what an update changes', () => {
    // FPP 10+ offers a Release Notes link only when this is set. "gitHistory" lists the
    // commits between the installed clone and the branch tip, and needs no GitHub Release.
    assert.equal(info.releaseNotesStyle, 'gitHistory');
});
