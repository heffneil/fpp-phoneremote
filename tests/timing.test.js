'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../assets/lib.js');

// ---- how often to ask the player ---------------------------------------------------

test('nextPollDelay asks every second while the player answers', () => {
    assert.equal(lib.nextPollDelay({ hidden: false, failures: 0 }), 1000);
});

test('nextPollDelay backs off while the player does not answer, up to ten seconds', () => {
    const delays = [1, 2, 3, 4, 5, 9].map((failures) => lib.nextPollDelay({ hidden: false, failures }));
    assert.deepEqual(delays, [2000, 4000, 8000, 10000, 10000, 10000]);
});

test('nextPollDelay says to stop asking while the page is hidden', () => {
    assert.equal(lib.nextPollDelay({ hidden: true, failures: 0 }), null);
    assert.equal(lib.nextPollDelay({ hidden: true, failures: 3 }), null);
});

// ---- press and hold ----------------------------------------------------------------
// "Stop now" ends the show on the spot, so it takes a deliberate one-second hold.

function fakeClock() {
    let now = 0;
    const clock = () => now;
    clock.set = (ms) => { now = ms; };
    return clock;
}

test('a hold that has not started has no progress and is not due', () => {
    const hold = lib.createHold(1000, fakeClock());
    assert.equal(hold.progress(), 0);
    assert.equal(hold.due(), false);
});

test('a hold reports how much of the time has been held', () => {
    const clock = fakeClock();
    const hold = lib.createHold(1000, clock);
    clock.set(100);
    hold.start();
    clock.set(350);
    assert.equal(hold.progress(), 0.25);
    assert.equal(hold.due(), false);
});

test('a hold is due once the full time has passed, and only once', () => {
    const clock = fakeClock();
    const hold = lib.createHold(1000, clock);
    hold.start();
    clock.set(999);
    assert.equal(hold.due(), false);
    clock.set(1000);
    assert.equal(hold.due(), true);
    assert.equal(hold.due(), false);
    assert.equal(hold.progress(), 0);
});

test('letting go early cancels the hold, even if the time passes afterwards', () => {
    const clock = fakeClock();
    const hold = lib.createHold(1000, clock);
    hold.start();
    clock.set(900);
    hold.cancel();
    clock.set(1500);
    assert.equal(hold.due(), false);
    assert.equal(hold.progress(), 0);
});

test('a cancelled hold counts from the new start when pressed again', () => {
    const clock = fakeClock();
    const hold = lib.createHold(1000, clock);
    hold.start();
    clock.set(900);
    hold.cancel();
    clock.set(1000);
    hold.start();
    clock.set(1999);
    assert.equal(hold.due(), false);
    clock.set(2000);
    assert.equal(hold.due(), true);
});
