'use strict';

// How the remote page asks for its own files.
//
// FPP serves every file a plugin hands out through plugin.php (the stylesheet, the
// scripts, the icon) with "Cache-Control: max-age=31536000": a year. The address of a
// file never changes, so a phone that has loaded the remote once keeps using the CSS and
// JavaScript it first got, whatever the plugin is updated to. A new look, or a fix in the
// script, would never reach it, and a new page running old script is a mismatch waiting
// to break.
//
// So each address carries a short fingerprint of the file's content (&v=...). When the
// file changes, its address changes, and the phone fetches it again.
//
// These run PHP, because the address is built in remote.php. Without PHP they are skipped.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const skip = spawnSync('php', ['-v']).status === 0 ? false : 'php is not installed';

function renderRemote(pluginRoot) {
    const run = spawnSync('php', [path.join(root, 'tests/fixtures/run-page.php'), pluginRoot, 'remote.php', '1'], { encoding: 'utf8' });
    assert.equal(run.status, 0, 'php failed: ' + run.stderr + run.stdout);
    return run.stdout;
}

// Every address the page uses to fetch one of the plugin's own files: { file, v }.
function ownFiles(html) {
    const found = [];
    for (const m of html.matchAll(/(?:href|src)="(plugin\.php\?plugin=fpp-phoneremote&amp;file=([^&"]+)&amp;nopage=1[^"]*)"/g)) {
        const stamp = /&amp;v=([0-9a-f]+)(?:&|$)/.exec(m[1]);
        found.push({ file: m[2], v: stamp ? stamp[1] : null });
    }
    return found;
}

function fingerprint(file) {
    return crypto.createHash('md5').update(fs.readFileSync(path.join(root, file))).digest('hex').slice(0, 10);
}

test('the page loads its stylesheet, both scripts and its icon from its own files', { skip }, () => {
    const files = ownFiles(renderRemote(root)).map((f) => f.file).sort();
    assert.deepEqual(files, ['assets/app.css', 'assets/app.js', 'assets/icon-180.png', 'assets/lib.js']);
});

test('each of those addresses carries a fingerprint of the file as it is now', { skip }, () => {
    for (const { file, v } of ownFiles(renderRemote(root))) {
        assert.equal(v, fingerprint(file), file + ' has no matching &v= fingerprint in its address, so an update would not reach a phone that cached it');
    }
});

test('changing a file changes its address, and leaves the others alone', { skip }, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phoneremote-assets-'));
    try {
        fs.copyFileSync(path.join(root, 'remote.php'), path.join(dir, 'remote.php'));
        fs.cpSync(path.join(root, 'assets'), path.join(dir, 'assets'), { recursive: true });

        const before = Object.fromEntries(ownFiles(renderRemote(dir)).map((f) => [f.file, f.v]));
        fs.appendFileSync(path.join(dir, 'assets/app.css'), '\n/* a later release */\n');
        const after = Object.fromEntries(ownFiles(renderRemote(dir)).map((f) => [f.file, f.v]));

        assert.notEqual(after['assets/app.css'], before['assets/app.css'], 'the stylesheet changed but its address did not');
        assert.equal(after['assets/app.js'], before['assets/app.js'], 'an untouched file got a new address');
        assert.equal(after['assets/lib.js'], before['assets/lib.js'], 'an untouched file got a new address');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
