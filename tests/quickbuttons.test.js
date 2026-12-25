'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('../assets/lib.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// The BigButtons plugin keeps its buttons in plugin.fpp-BigButtons.json: a list of tabs,
// each with a list of buttons. Phone Remote shows those buttons above the transport bar.

const config = [
    { title: 'Messages', buttons: [
        { description: 'PULL FORWARD', color: '#2faee0', command: 'Announcement Assistant - Play', args: ['0'], multisyncCommand: false },
        { description: 'IN BETWEEN', color: '#ff8800', command: 'Announcement Assistant - Play', args: ['1'], multisyncCommand: false }
    ] },
    { title: 'Show', buttons: [
        { description: 'Lights Off', color: '#222222', command: 'Stop Gracefully', args: [], multisyncCommand: true, multisyncHosts: '10.0.0.5' }
    ] }
];

test('quickButtons flattens every tab into one list in order', () => {
    const items = lib.quickButtons(config);
    assert.deepEqual(items.map((b) => b.label), ['PULL FORWARD', 'IN BETWEEN', 'Lights Off']);
    assert.equal(items[0].color, '#2faee0');
});

test('quickButtons returns an empty list for a missing or malformed config', () => {
    assert.deepEqual(lib.quickButtons(null), []);
    assert.deepEqual(lib.quickButtons({ not: 'a list' }), []);
    assert.deepEqual(lib.quickButtons([{ buttons: 'nope' }, null]), []);
});

test('quickButtons skips buttons that open a URL or carry a slider', () => {
    const items = lib.quickButtons([{ buttons: [
        { description: 'Open site', command: 'Browser URL', args: ['http://x'] },
        { description: 'Volume', command: 'Volume Set', args: ['50'], adjustable: { 1: 'number' } },
        { description: 'Keep', command: 'Stop Now', args: [] }
    ] }]);
    assert.deepEqual(items.map((b) => b.label), ['Keep']);
});

test('quickButtons skips a button with no command and labels a nameless one by its command', () => {
    const items = lib.quickButtons([{ buttons: [
        { description: 'No command', command: '' },
        { command: 'Stop Now', args: [] }
    ] }]);
    assert.deepEqual(items.map((b) => b.label), ['Stop Now']);
});

test('quickButtonRequest posts the command and its args like BigButtons does', () => {
    const req = lib.quickButtonRequest(lib.quickButtons(config)[0]);
    assert.deepEqual(req, { method: 'POST', url: 'api/command', body: {
        command: 'Announcement Assistant - Play', args: ['0'], multisyncCommand: false },
        timeoutMs: lib.QUICK_TIMEOUT_MS });
});

test('quickButtonRequest carries the multisync hosts only when multisync is on', () => {
    const req = lib.quickButtonRequest(lib.quickButtons(config)[2]);
    assert.equal(req.body.multisyncCommand, true);
    assert.equal(req.body.multisyncHosts, '10.0.0.5');
});

test('quickButtonColor falls back to nothing for a bad colour so the CSS default applies', () => {
    assert.equal(lib.quickButtonColor('#2faee0'), '#2faee0');
    assert.equal(lib.quickButtonColor('ff8800'), '#ff8800');
    assert.equal(lib.quickButtonColor('red;background:url(x)'), '');
    assert.equal(lib.quickButtonColor(undefined), '');
});

test('the page has a quick-button strip above the transport bar and the script fills it', () => {
    const page = read('remote.php');
    assert.ok(page.indexOf('id="quick"') > -1 && page.indexOf('id="quick"') < page.indexOf('id="controls"'));
    const app = read('assets/app.js');
    assert.match(app, /plugin\.fpp-BigButtons\.json/);
    assert.match(app, /lib\.quickButtons\(/);
});

test('the strip stays out of sight when empty', () => {
    const css = read('assets/app.css');
    assert.match(css, /\.quick\[hidden\]\s*\{\s*display:\s*none/);
});

test('quickButtonInk picks black or white text so a pale or dark button stays readable', () => {
    assert.equal(lib.quickButtonInk('#ffff00'), '#000000');
    assert.equal(lib.quickButtonInk('#2faee0'), '#000000');
    assert.equal(lib.quickButtonInk('#222222'), '#ffffff');
    assert.equal(lib.quickButtonInk('#0000ff'), '#ffffff');
});

// ---- stretch, and the flip-up / flip-down handle ------------------------------------------

test('shortcuts sit at most three across, and a short last row is filled', () => {
    const css = read('assets/app.css');
    assert.match(css, /\.quick\s*\{[^}]*display:\s*grid/);
    assert.match(css, /\.quick\s*\{[^}]*grid-template-columns:\s*repeat\(var\(--quick-cols, 2\), minmax\(0, 1fr\)\)/);
    assert.match(css, /\.quick-btn:last-child:nth-child\(3n \+ 5\)\s*\{[^}]*grid-column:\s*span 2/);
    assert.match(css, /\.quick-btn:last-child:nth-child\(3n \+ 7\)\s*\{[^}]*grid-column:\s*span 3/);
    assert.match(read('assets/app.js'), /'--quick-cols', lib\.quickColumns\(items\.length\)/);
});

test('quickColumns goes up to three across, with four as two and two', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(lib.quickColumns), [1, 2, 3, 2, 3, 3, 3, 3, 3]);
});

test('many shortcuts scroll inside the strip instead of pushing the song list off the page', () => {
    const css = read('assets/app.css');
    assert.match(css, /\.quick\s*\{[^}]*max-height:\s*40vh/);
    assert.match(css, /\.quick\s*\{[^}]*overflow-y:\s*auto/);
    // Without this, rows shrink to fit the capped strip and a long label spills out of its button.
    assert.match(css, /\.quick\s*\{[^}]*grid-auto-rows:\s*max-content/);
});

test('the page has a handle above the strip that flips it up and down', () => {
    const page = read('remote.php');
    assert.match(page, /id="quickToggle"[^>]*aria-expanded/);
    assert.ok(page.indexOf('id="quickToggle"') < page.indexOf('id="quick"'));
    assert.match(page, /<symbol id="i-down"/);
});

test('the script remembers whether the strip is flipped down and the handle shows only with buttons', () => {
    const app = read('assets/app.js');
    assert.match(app, /store\('quick'/);
    assert.match(app, /el\.quickToggle\.addEventListener\('click'/);
    assert.match(app, /el\.quickToggle\.hidden\s*=\s*items\.length === 0/);
    assert.match(app, /aria-expanded/);
});

test('the handle is hidden when there are no buttons', () => {
    assert.match(read('assets/app.css'), /\.quick-toggle\[hidden\]\s*\{\s*display:\s*none/);
});

// ---- a command that runs for a while must not read as "can't reach the player" -------------
// FPP's command call can stay open until the command finishes (an announcement plays for
// several seconds, and a queued one waits for the one before it). The page's normal 6 second
// limit turned that into a false "Could not reach the player" while the sound played.

test('a shortcut waits longer than the normal request limit, but not minutes', () => {
    assert.ok(lib.QUICK_TIMEOUT_MS > 6000 && lib.QUICK_TIMEOUT_MS <= 30000);
});

test('request() honours a per-request timeout', () => {
    assert.match(read('assets/app.js'), /req\.timeoutMs\s*\|\|\s*REQUEST_TIMEOUT_MS/);
});

test('a shortcut confirms at once instead of after the command finishes', () => {
    const app = read('assets/app.js');
    const i = app.indexOf("b.addEventListener('click'");
    const block = app.slice(i, app.indexOf('});', i));
    assert.match(block, /toast\(item\.label \+ ' sent\.'\)/);
    assert.doesNotMatch(block, /act\(lib\.quickButtonRequest\(item\), item\.label/);
});

// ---- a short lockout so overlapping taps can't use up the announcement slots ---------------

test('after a tap the shortcuts are locked for 3 seconds', () => {
    assert.equal(lib.QUICK_LOCK_MS, 3000);
});

test('a tap locks every shortcut at once and unlocks them after the lockout', () => {
    const app = read('assets/app.js');
    const i = app.indexOf("b.addEventListener('click'");
    const block = app.slice(i, app.indexOf('});', i));
    assert.match(block, /lockQuick\(\)/);
    assert.match(app, /function lockQuick\(\)[\s\S]*?disabled\s*=\s*true[\s\S]*?lib\.QUICK_LOCK_MS/);
});

test('a locked shortcut looks dimmed', () => {
    assert.match(read('assets/app.css'), /\.quick-btn:disabled\s*\{[^}]*opacity/);
});
