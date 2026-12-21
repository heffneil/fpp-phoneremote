'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('../assets/lib.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// ---- the swipe that opens and closes the side drawer ---------------------------------
// A swipe in from the left edge opens the drawer; a swipe back toward the left edge
// closes it. Anything else is a scroll or a tap and must be left alone, or the song list
// could not be scrolled without the drawer jumping open.

const swipe = (from, to, open) => lib.swipeIntent({ start: from, end: to, open: !!open });

test('swipeIntent opens the drawer on a swipe right that starts at the left edge', () => {
    assert.equal(swipe({ x: 6, y: 300 }, { x: 140, y: 312 }), 'open');
});

test('swipeIntent ignores a swipe right that starts away from the edge', () => {
    assert.equal(swipe({ x: 120, y: 300 }, { x: 260, y: 305 }), null);
});

test('swipeIntent ignores a short drag from the edge', () => {
    assert.equal(swipe({ x: 6, y: 300 }, { x: 40, y: 302 }), null);
});

test('swipeIntent ignores a mostly vertical drag from the edge, which is a scroll', () => {
    assert.equal(swipe({ x: 6, y: 200 }, { x: 90, y: 420 }), null);
});

test('swipeIntent closes an open drawer on a swipe left', () => {
    assert.equal(swipe({ x: 250, y: 300 }, { x: 100, y: 305 }, true), 'close');
});

test('swipeIntent leaves an open drawer alone on a swipe right or a short swipe left', () => {
    assert.equal(swipe({ x: 100, y: 300 }, { x: 250, y: 300 }, true), null);
    assert.equal(swipe({ x: 250, y: 300 }, { x: 220, y: 300 }, true), null);
});

test('swipeIntent does not open an already open drawer, and does not close a shut one', () => {
    assert.equal(swipe({ x: 6, y: 300 }, { x: 140, y: 300 }, true), null);
    assert.equal(swipe({ x: 250, y: 300 }, { x: 100, y: 300 }, false), null);
});

test('swipeIntent copes with a missing touch', () => {
    assert.equal(lib.swipeIntent({ start: null, end: { x: 1, y: 1 }, open: false }), null);
    assert.equal(lib.swipeIntent(null), null);
});

// ---- the page has the drawer -----------------------------------------------------------

test('the page has a menu button and a drawer, and the script looks both up', () => {
    const page = read('remote.php');
    const app = read('assets/app.js');
    for (const id of ['menuBtn', 'drawer']) {
        assert.match(page, new RegExp('id="' + id + '"'), id + ' is missing from the page');
        assert.match(app, new RegExp("'" + id + "'"), id + ' is not looked up by the script');
    }
});

test('the drawer slides in from the left and respects reduced motion', () => {
    const css = read('assets/app.css');
    assert.match(css, /\.drawer\s*\{[^}]*left:\s*0/);
    assert.match(css, /prefers-reduced-motion[\s\S]*?\.drawer\s*\{\s*animation:\s*none/);
});

test('the playlist picker opens in the drawer, not the bottom sheet', () => {
    const app = read('assets/app.js');
    assert.match(app, /openSheet\('picker'[\s\S]*?\},\s*el\.drawer\)/);
});
