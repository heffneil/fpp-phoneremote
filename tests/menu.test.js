'use strict';

// How the plugin shows up in FPP's menus, and what its remote page does when it
// is opened from FPP rather than from a phone.
//
// These run PHP, because the thing under test is PHP that FPP executes: menu.inc
// and remote.php. The menu tests call FPP's own list_plugin_entries (copied into
// tests/fixtures/), so they see what FPP would print. Without PHP they are skipped.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const fixtures = path.join(__dirname, 'fixtures');
const skip = spawnSync('php', ['-v']).status === 0 ? false : 'php is not installed';

function php(args) {
    const run = spawnSync('php', args, { encoding: 'utf8' });
    assert.equal(run.status, 0, 'php failed: ' + run.stderr + run.stdout);
    return run.stdout;
}

// What FPP prints into each of its menus for this plugin: { status, content, output, help }.
function fppMenus() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phoneremote-menu-'));
    try {
        // FPP names the plugin after its directory, and the plugin is installed as fpp-phoneremote.
        fs.symlinkSync(root, path.join(dir, 'fpp-phoneremote'));
        return JSON.parse(php([path.join(fixtures, 'fpp-menu-harness.php'), dir]));
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

function links(html) {
    return html.match(/<a [^>]*>[^<]*<\/a>/g) || [];
}

test('Status/Control lists Phone Remote, and it opens the remote itself', { skip }, () => {
    const status = fppMenus().status;
    const found = links(status);
    assert.equal(found.length, 1, 'one entry under Status/Control, got: ' + JSON.stringify(status));
    assert.match(found[0], /href='plugin\.php\?_menu=status&plugin=fpp-phoneremote&page=remote\.php&nopage=1'/);
    assert.match(found[0], />Phone Remote<\/a>$/);
    assert.match(status, /Plugins - - -/, 'it sits in the Plugins part of the menu, as the other plugins do');
});

test('Help lists one page that explains it', { skip }, () => {
    const help = fppMenus().help;
    const found = links(help);
    assert.equal(found.length, 1, 'one entry under Help, got: ' + JSON.stringify(help));
    assert.match(found[0], /href='plugin\.php\?_menu=help&plugin=fpp-phoneremote&page=about\.php'/);
    assert.doesNotMatch(found[0], /nopage/, 'the explanation is shown inside FPP\'s page frame');
    assert.match(found[0], />Phone Remote - Help<\/a>$/);
});

test('it adds nothing to the other menus, not even the Plugins heading', { skip }, () => {
    const menus = fppMenus();
    assert.equal(menus.content, '');
    assert.equal(menus.output, '');
});

test('menu.inc declares the same pages FPP will list (FPP reads the array to find the plugin\'s page)', { skip }, () => {
    const entries = JSON.parse(php([path.join(fixtures, 'menu-entries.php'), path.join(root, 'menu.inc')]));

    const types = entries.map((entry) => entry.type);
    assert.equal(new Set(types).size, types.length, 'at most one entry per menu area (PLUGIN_GUIDELINES #9.1)');
    entries.forEach((entry) => {
        assert.ok(['status', 'content', 'output', 'help'].includes(entry.type), entry.type + ' is not a menu area');
        assert.ok(fs.existsSync(path.join(root, entry.page)), entry.page + ' does not exist');
    });

    const byType = {};
    entries.forEach((entry) => { byType[entry.type] = entry; });
    assert.equal(byType.status.page, 'remote.php');
    assert.equal(byType.status.wrap, 0, 'the remote is a page of its own, with no FPP frame around it');
    assert.equal(byType.help.page, 'about.php');
    assert.equal(byType.help.wrap, 1);
});

test('the remote opened with nopage=1 is the whole remote, as on a phone', { skip }, () => {
    const html = php([path.join(fixtures, 'run-page.php'), root, 'remote.php', '1']);
    assert.match(html, /^\s*<!DOCTYPE html>/);
    assert.match(html, /window\.PHONE_REMOTE = \{"settings":\{"UIStartedPlaylistsProtected":"0","disableAudioVolumeSlider":"0"\}\}/,
        'FPP\'s two settings reach the page');
});

test('the remote opened inside FPP\'s page frame (the Plugins page does this) explains itself instead of nesting a second page', { skip }, () => {
    const html = php([path.join(fixtures, 'run-page.php'), root, 'remote.php', '0']);
    assert.doesNotMatch(html, /<!DOCTYPE|<html|<body/i, 'FPP has already printed those; a second set would be nested inside it');
    assert.match(html, /Open the remote/, 'the way into the real remote is on the page');
    assert.match(html, /remote\.php&amp;nopage=1/, 'and it opens it without the frame');
});
