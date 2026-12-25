'use strict';

// The remote follows the phone's light or dark setting.
//
// The dark palette is the original look and the default. The light palette replaces it
// inside @media (prefers-color-scheme: light). Every colour lives in one of those two
// places, as a custom property, so the whole picture can be checked without a browser:
// the two palettes name the same colours, nothing is coloured outside them, the text is
// readable in both, and the page head tells the phone which schemes the page has.
//
// The PHP half (the page head) is skipped when PHP is not installed.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'assets/app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// The first :root block is the dark palette; the one inside the light media query is the
// light palette.
const darkBlock = css.match(/^:root\s*\{([^}]*)\}/m);
const lightBlock = css.match(/@media\s*\(prefers-color-scheme:\s*light\)\s*\{\s*:root\s*\{([^}]*)\}/);

function palette(block) {
    const found = {};
    if (block) {
        for (const m of block[1].matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) found[m[1]] = m[2].trim();
    }
    return found;
}

const palettes = { dark: palette(darkBlock), light: palette(lightBlock) };

// ---- colour arithmetic (WCAG 2) ------------------------------------------------------

function parse(value, where) {
    let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
    if (m) {
        let h = m[1];
        if (h.length === 3) h = [...h].map((c) => c + c).join('');
        return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1);
    }
    m = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/i.exec(value);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    throw new Error(where + ' is not a colour this test can read: ' + JSON.stringify(value));
}

// A colour that is partly see-through, laid over an opaque one.
function over(top, bottom) {
    const a = top[3];
    return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1);
}

function luminance(rgb) {
    const channel = (c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

// A colour named in the table: a palette entry, a literal, or [see-through, what it sits on].
function colour(theme, spec) {
    if (Array.isArray(spec)) return over(colour(theme, spec[0]), colour(theme, spec[1]));
    if (spec.startsWith('#')) return parse(spec, spec);
    const value = palettes[theme][spec];
    assert.ok(value, 'there is no --' + spec + ' in the ' + theme + ' palette');
    return parse(value, '--' + spec + ' in the ' + theme + ' palette');
}

// ---- the palettes --------------------------------------------------------------------

test('the stylesheet has a light palette, and a dark one as the default', () => {
    assert.ok(darkBlock, 'no :root block with the dark palette');
    assert.ok(lightBlock, 'no @media (prefers-color-scheme: light) block with a :root palette');
});

test('the light palette names every themed value the dark palette does, and nothing else', () => {
    // The two safe-area values come from the phone, not from a theme.
    const themed = Object.keys(palettes.dark).filter((name) => !/^safe-/.test(name)).sort();
    assert.ok(themed.length >= 20, 'the dark palette has only ' + themed.length + ' themed values');
    assert.deepEqual(Object.keys(palettes.light).sort(), themed);
});

test('no colour is written outside the two palettes', () => {
    // Anything written directly in a rule would be the same in both themes.
    const rules = css.replace(/:root\s*\{[^}]*\}/g, '');
    // (white and black as whole words only: white-space is not a colour.)
    const literals = rules.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(|(?<![-\w])(?:white|black)(?![-\w])/g) || [];
    assert.deepEqual(literals, [], 'a colour written in a rule changes in one theme only: ' + literals.join(', '));
});

test('each palette tells the browser its colour scheme, so scrollbars and form controls match', () => {
    assert.ok(darkBlock && /color-scheme:\s*dark\b/.test(darkBlock[1]), 'the dark palette must set color-scheme: dark');
    assert.ok(lightBlock && /color-scheme:\s*light\b/.test(lightBlock[1]), 'the light palette must set color-scheme: light');
});

// ---- readability ---------------------------------------------------------------------

const TEXT = 4.5;     // WCAG AA, normal text
const PART = 3;       // WCAG AA, the parts of a control and its focus ring

// [foreground, background, smallest acceptable ratio, where it is used]
const pairs = [
    ['text', 'bg', TEXT, 'the next scheduled start'],
    ['text', 'raised', TEXT, 'Previous, Next, Volume and the sheet buttons'],
    ['text', 'sheet', TEXT, 'sheet titles, song names and the volume number'],
    ['text', 'row-current', TEXT, 'the playlist chosen in the picker'],
    ['muted', 'bg', TEXT, 'state line, time left, notes'],
    ['muted', 'sheet', TEXT, 'sheet captions'],
    ['muted', 'raised', TEXT, 'the small line under a sheet button'],
    ['muted', 'row-current', TEXT, 'the tag beside the chosen playlist'],
    ['row', 'bg', TEXT, 'song names in the list'],
    ['played', 'bg', TEXT, 'songs already played (dimmed on purpose, still readable)'],
    ['row-current-text', 'row-current', TEXT, 'the song that is on'],
    ['teal', 'bg', TEXT, 'the Playing state, and Repeat when it is on'],
    ['amber', 'bg', TEXT, 'the Stopping state and the note above the list'],
    ['blue-text', 'blue-bg', TEXT, 'Start, the Now playing pill, primary buttons'],
    ['red-text', 'red-bg', TEXT, 'Stop and the danger buttons'],
    ['red-text', 'red-hot', TEXT, 'the Stop now label as the hold fills in behind it'],
    ['red-text', 'bg', TEXT, 'the offline state'],
    ['toast-text', 'toast', TEXT, 'the message that appears after a tap'],
    ['notice-text', ['notice-bg', 'sheet'], TEXT, 'the notice on a sheet'],
    ['notice-text', 'sheet', TEXT, 'the note on a loaded playlist'],
    // iOS draws the status bar of a home-screen app in white over the page.
    ['#ffffff', 'status-bg', TEXT, 'the clock and battery of an iPhone, over the page'],
    ['blue-line', 'bg', PART, 'the focus ring'],
    ['blue-line', 'sheet', PART, 'the focus ring on a sheet'],
    ['teal', 'sheet', PART, 'a switch that is on'],
    ['teal', 'track', PART, 'the progress bar against its track']
];

for (const theme of ['dark', 'light']) {
    test('in the ' + theme + ' theme the text and the parts of controls are readable', () => {
        const tooFaint = [];
        for (const [fg, bg, least, where] of pairs) {
            const ratio = contrast(colour(theme, fg), colour(theme, bg));
            if (ratio < least) {
                tooFaint.push(where + ': ' + fg + ' on ' + (Array.isArray(bg) ? bg.join(' over ') : bg) +
                    ' is ' + ratio.toFixed(2) + ':1, needs ' + least + ':1');
            }
        }
        assert.deepEqual(tooFaint, []);
    });
}

test('the strip behind an iPhone status bar is painted from --status-bg', () => {
    // A home-screen app on iOS draws its status bar (always white text) over the page.
    // On a light page that text would vanish, so the strip the bar covers keeps its own colour.
    const rule = css.match(/body::before\s*\{([^}]*)\}/);
    assert.ok(rule, 'no body::before rule paints the strip under the status bar');
    assert.match(rule[1], /height:\s*var\(--safe-top\)/, 'the strip must be as tall as the safe area');
    assert.match(rule[1], /background:\s*var\(--status-bg\)/, 'the strip must use --status-bg');
});

// ---- the page head -------------------------------------------------------------------

const skip = spawnSync('php', ['-v']).status === 0 ? false : 'php is not installed';

function remotePage() {
    const run = spawnSync('php', [path.join(root, 'tests/fixtures/run-page.php'), root, 'remote.php', '1'], { encoding: 'utf8' });
    assert.equal(run.status, 0, 'php failed: ' + run.stderr + run.stdout);
    return run.stdout;
}

test('the page tells the phone it has both a dark and a light scheme', { skip }, () => {
    assert.match(remotePage(), /<meta name="color-scheme" content="dark light">/);
});

test('the browser bar colour follows the scheme and matches the page background', { skip }, () => {
    const metas = [...remotePage().matchAll(/<meta name="theme-color" content="([^"]+)"(?: media="([^"]+)")?>/g)]
        .map((m) => ({ content: m[1].toLowerCase(), media: m[2] }));
    const forDark = metas.find((m) => m.media === '(prefers-color-scheme: dark)');
    const forLight = metas.find((m) => m.media === '(prefers-color-scheme: light)');
    assert.ok(forDark, 'no theme-color for the dark scheme');
    assert.ok(forLight, 'no theme-color for the light scheme');
    assert.equal(forDark.content, palettes.dark.bg.toLowerCase());
    assert.equal(forLight.content, (palettes.light.bg || '').toLowerCase());
});
