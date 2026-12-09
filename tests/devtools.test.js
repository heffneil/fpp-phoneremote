'use strict';

// FPP serves any PHP file in a plugin as a page (plugin.php?plugin=NAME&page=PATH),
// and installs the whole repository, so the scripts that exist only for building and
// testing the plugin are reachable on a real player. They must do nothing there.
//
// php-cgi stands in for a web server: the same PHP, run through a web SAPI. Without
// it these tests are skipped.
//
// Some of the scripts read their input from $argv. A web server can fill $argv from
// the query string (register_argc_argv), so each is run here with arguments that
// would make it do real work if it were not guarded.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const skip = spawnSync('php-cgi', ['-v']).status === 0 ? false : 'php-cgi is not installed';

const devOnly = [
    { file: 'dev/mock-fpp.php', args: [] },
    { file: 'tests/fixtures/fpp-list-plugin-entries.php', args: [] },
    // a directory holding plugins: it would list their menus
    { file: 'tests/fixtures/fpp-menu-harness.php', args: [path.dirname(root)] },
    // a file to include: it would run it
    { file: 'tests/fixtures/menu-entries.php', args: [path.join(root, 'menu.inc')] },
    // a plugin root and a page: it would run the page
    { file: 'tests/fixtures/run-page.php', args: [root, 'remote.php', '1'] }
];

function phpString(text) {
    return "'" + String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

// Includes the file the way FPP's plugin.php would (a top-level include), under a web
// SAPI, then reports what it printed and which functions it left in the global
// namespace (FPP and its other plugins share that one, and PHP will not declare a
// function twice). The marker is only reached if the file let the request carry on,
// as FPP's own page frame needs it to.
function includeAsPage(file, args) {
    const probe = [
        '<?php $argv = array(' + ['web'].concat(args).map(phpString).join(', ') + '); $argc = count($argv);',
        '$before = get_defined_functions();',
        'ob_start(); include ' + phpString(path.join(root, file)) + '; $printed = ob_get_clean();',
        '$added = array_values(array_filter(array_diff(get_defined_functions()["user"], $before["user"]), function ($name) { return strpos($name, ' + phpString('\\') + ') === false; }));',
        'echo "\\n--probe--", json_encode(array("sapi" => PHP_SAPI, "printed" => $printed, "added" => $added));'
    ].join('\n');
    const run = spawnSync('php-cgi', ['-q', '-d', 'display_errors=0'], { input: probe, encoding: 'utf8' });
    const at = run.stdout.indexOf('--probe--');
    return {
        reachedTheEnd: at >= 0,
        raw: run.stdout.slice(0, 300),
        report: at >= 0 ? JSON.parse(run.stdout.slice(at + '--probe--'.length)) : null
    };
}

devOnly.forEach(({ file, args }) => {
    test(file + ' does nothing when a web server runs it', { skip }, () => {
        const result = includeAsPage(file, args);
        assert.ok(result.reachedTheEnd, 'it ended the request itself, which FPP would then have cut off: ' + JSON.stringify(result.raw));
        assert.equal(result.report.sapi, 'cgi-fcgi', 'this really ran as a web request');
        assert.equal(result.report.printed, '', 'it printed something into the page: ' + JSON.stringify(result.report.printed.slice(0, 120)));
        assert.deepEqual(result.report.added, [], 'it declared global functions inside FPP\'s own process');
    });
});
