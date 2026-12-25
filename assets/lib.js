/*
 * Pure logic for the Phone Remote page. No DOM, no network: everything here is
 * a function of its arguments so it can be unit-tested with `npm test`.
 * Loaded as a classic script in the browser (window.PhoneRemoteLib) and with
 * require() under Node.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.PhoneRemoteLib = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // ---- song names --------------------------------------------------------

    var EXTENSIONS = /\.(fseq|eseq|mp3|mp4|m4a|aac|wav|ogg|flac|mov|mkv|webm|avi)$/i;
    var LEADING_TAG = /^([A-Za-z0-9_]{2,14}) - /;

    function stripExtension(raw) {
        return String(raw === undefined || raw === null ? '' : raw).replace(EXTENSIONS, '');
    }

    // The label shown for a sequence or media file. A leading "TAG - " is only
    // removed when the caller says that tag is known noise (see findVendorTags).
    function tidyName(raw, tags) {
        if (raw === undefined || raw === null) {
            return '';
        }
        var name = String(raw);
        var withoutExt = stripExtension(name);
        if (withoutExt === '') {
            return name;
        }
        var match = LEADING_TAG.exec(withoutExt);
        if (match && tags && tags.has(match[1])) {
            var rest = withoutExt.slice(match[0].length).trim();
            if (rest !== '') {
                return rest;
            }
        }
        return withoutExt.trim();
    }

    // Leading tags ("VND" in "VND - Jingle Rock.fseq") that repeat across a
    // playlist. A tag seen once is more likely an artist than a vendor.
    function findVendorTags(names, minCount) {
        var min = minCount === undefined ? 3 : minCount;
        var counts = new Map();
        (names || []).forEach(function (n) {
            var match = LEADING_TAG.exec(stripExtension(n));
            if (match) {
                counts.set(match[1], (counts.get(match[1]) || 0) + 1);
            }
        });
        var tags = new Set();
        counts.forEach(function (count, tag) {
            if (count >= min) {
                tags.add(tag);
            }
        });
        return tags;
    }

    // ---- the song list -------------------------------------------------------

    var SONG_TYPES = { both: true, sequence: true, media: true };
    var SECTIONS = [['leadIn', 'leadIn'], ['mainPlaylist', 'main'], ['leadOut', 'leadOut']];
    // FPP stops loading nested playlists when its depth counter reaches 5.
    var MAX_NESTING = 5;

    function isDisabled(entry) {
        return entry.enabled !== undefined && Number(entry.enabled) === 0;
    }

    // Turns the JSON of GET api/playlist/<name> into the rows the phone shows,
    // numbered the way FPP numbers entries once it has loaded the playlist:
    // every entry takes a position, and a nested "playlist" entry is replaced by
    // the entries of the playlist it names. `subs` maps nested playlist names to
    // their JSON.
    function buildSongList(playlist, subs) {
        var result = {
            name: '',
            jumpable: false,
            exact: true,
            missingPlaylists: [],
            total: 0,
            songs: []
        };
        if (!playlist) {
            return result;
        }
        result.name = playlist.name || '';

        var position = 0;
        var jsonPosition = 0;

        // `file` is the playlist the entries are written in; its rows count every
        // entry across its sections, which is how FPP's insert commands count.
        function walk(entries, section, depth, file) {
            (entries || []).forEach(function (entry) {
                file.row++;
                if (depth === 0) {
                    jsonPosition++;
                }
                if (entry.type === 'playlist') {
                    var nextDepth = depth + 1;
                    if (nextDepth < MAX_NESTING) {
                        var inner = subs && subs[entry.name];
                        if (!inner) {
                            if (result.missingPlaylists.indexOf(entry.name) < 0) {
                                result.missingPlaylists.push(entry.name);
                            }
                        } else {
                            var innerFile = { name: String(entry.name), row: 0 };
                            SECTIONS.forEach(function (s) {
                                walk(inner[s[0]], section, nextDepth, innerFile);
                            });
                        }
                    }
                    return;
                }
                position++;
                if (!SONG_TYPES[entry.type] || isDisabled(entry)) {
                    return;
                }
                var raw = entry.type === 'media' ? entry.mediaName : (entry.sequenceName || entry.mediaName);
                result.songs.push({
                    item: position,
                    jsonItem: depth === 0 ? jsonPosition : null,
                    source: { playlist: file.name, row: file.row },
                    section: section,
                    type: entry.type,
                    raw: raw || '',
                    label: ''
                });
            });
        }

        var outerFile = { name: result.name, row: 0 };
        SECTIONS.forEach(function (s) {
            walk(playlist[s[0]], s[1], 0, outerFile);
        });

        var tags = findVendorTags(result.songs.map(function (song) { return song.raw; }));
        result.songs.forEach(function (song) {
            song.label = tidyName(song.raw, tags) || '(unnamed)';
        });
        result.total = position;
        result.exact = result.missingPlaylists.length === 0;
        result.jumpable = result.exact && !(Number(playlist.random) > 0);
        return result;
    }

    // ---- live status ---------------------------------------------------------

    var STATES = {
        'idle': 'idle',
        'playing': 'playing',
        'stopping gracefully': 'stopping',
        'stopping gracefully after loop': 'stoppingAfterLoop',
        'stopped': 'offline',
        'updating': 'updating',
        'testing': 'testing'
    };

    function toNumber(value) {
        var n = parseFloat(value);
        return isFinite(n) ? n : 0;
    }

    function toBool(value) {
        if (typeof value === 'string') {
            var v = value.trim().toLowerCase();
            return v === '1' || v === 'true' || v === 'yes' || v === 'on';
        }
        if (typeof value === 'number') {
            return value > 0;
        }
        return value === true;
    }

    // "Tue Dec  8 @ 04:58 PM - (Everyday)" -> "Tue Dec 8 @ 04:58 PM"
    function tidyStartText(text) {
        return String(text).replace(/\s+/g, ' ').replace(/ - \(.*\)$/, '').trim();
    }

    // FPP lists the playlists an inserted one goes back to, outermost first. It
    // leaves the field out when nothing was inserted.
    function innermost(breadcrumbs) {
        return Array.isArray(breadcrumbs) && breadcrumbs.length ? String(breadcrumbs[breadcrumbs.length - 1]) : '';
    }

    // Turns GET api/fppd/status into the few things the page draws from.
    function describeStatus(status) {
        var s = status || {};
        var cp = s.current_playlist || {};
        var state = status ? (STATES[String(s.status_name || '').toLowerCase()] || 'unknown') : 'offline';

        var elapsed = Math.max(0, toNumber(s.seconds_elapsed !== undefined ? s.seconds_elapsed : s.seconds_played));
        var remaining = Math.max(0, toNumber(s.seconds_remaining));
        var total = elapsed + remaining;

        var next = null;
        var np = s.next_playlist;
        if (np && np.playlist && np.start_time) {
            next = { playlist: String(np.playlist), startText: tidyStartText(np.start_time) };
        }

        return {
            state: state,
            playlist: String(cp.playlist || ''),
            parent: innermost(s.breadcrumbs),
            index: Math.max(0, Math.trunc(toNumber(cp.index))),
            count: Math.max(0, Math.trunc(toNumber(cp.count))),
            entryType: String(cp.type || ''),
            onSong: SONG_TYPES[String(cp.type || '')] === true,
            sequence: String(s.current_sequence || ''),
            song: String(s.current_song || ''),
            elapsed: elapsed,
            remaining: remaining,
            progress: total > 0 ? elapsed / total : 0,
            repeat: toBool(s.repeat_mode),
            volume: (s.volume === undefined || s.volume === null || s.volume === '') ? null : toNumber(s.volume),
            next: next
        };
    }

    // ---- finding the playing row ---------------------------------------------

    // Says where FPP's "index of count" lands in the list. When a playlist is
    // started at an item, FPP drops the entries in front of it and numbers what is
    // left from 1, so `offset` is how many it dropped. The name FPP reports is
    // checked against the row at that position: a playlist edited since it was
    // fetched is noticed here instead of the wrong row being highlighted, or the
    // wrong song being jumped to.
    //
    // A playlist inserted into the running show (a Remote Falcon request) can also
    // have entries dropped from its end, so its position may say nothing. Then the
    // song is looked up by name. That is good enough to light a row, but not to
    // jump from: jumpRequest refuses during an insert.
    function isPlaying(view, song) {
        return (song.type === 'media' ? view.song : view.sequence) === song.raw;
    }

    function reconcile(view, list) {
        if (!view.playlist) {
            return { ok: true, offset: 0, currentItem: 0 };
        }
        if (list.name !== view.playlist) {
            return { ok: false, reason: 'other-playlist' };
        }
        if (!list.exact) {
            return { ok: false, reason: 'incomplete' };
        }
        var offset = list.total - view.count;
        if (offset < 0) {
            return { ok: false, reason: 'changed' };
        }
        var item = view.index + offset;
        var row = list.songs.find(function (song) { return song.item === item; });
        var playing = row ? isPlaying(view, row) : !SONG_TYPES[view.entryType];
        if (!playing) {
            var named = view.parent ? list.songs.find(function (song) { return isPlaying(view, song); }) : null;
            if (named) {
                return { ok: true, offset: 0, currentItem: named.item };
            }
            return { ok: false, reason: 'mismatch' };
        }
        return { ok: true, offset: offset, currentItem: item };
    }

    // ---- requests ------------------------------------------------------------
    // Each builder returns {method, url, body?, fallback?} for app.js to send.
    // Nothing here touches the network.
    //
    // Everything that changes anything is a POST. FPP has accepted POST on every
    // such route since 10.3, and FPP 11 will answer a GET to them with 405 (FPP's
    // docs/DEPRECATED.md). An FPP older than 10.3 has no POST form of the stop
    // routes, so those carry a `fallback` GET, which sendWithFallback() retries
    // with.

    var STOP_ROUTES = {
        song: 'api/playlists/stopgracefully',
        loop: 'api/playlists/stopgracefullyafterloop',
        now: 'api/playlists/stop'
    };

    // A choice this does not know gets no request, never a default: the
    // fallback must not be the hard stop.
    function stopRequest(kind) {
        if (!Object.prototype.hasOwnProperty.call(STOP_ROUTES, kind)) {
            return null;
        }
        return {
            method: 'POST',
            url: STOP_ROUTES[kind],
            fallback: { method: 'GET', url: STOP_ROUTES[kind] }
        };
    }

    // The same bare {command, args} body the start and jump requests use. The two
    // commands sent this way take no arguments.
    function commandRequest(name) {
        return { method: 'POST', url: 'api/command', body: { command: name, args: [] } };
    }

    function prevRequest() {
        return commandRequest('Prev Playlist Item');
    }

    function nextRequest() {
        return commandRequest('Next Playlist Item');
    }

    var VOLUME_STEP = 5;

    // `direction` is 1 or -1. Null when the current volume is not known.
    function volumeStep(current, direction) {
        if (current === null || current === undefined) {
            return null;
        }
        return Math.min(100, Math.max(0, current + direction * VOLUME_STEP));
    }

    function volumeRequest(volume) {
        return { method: 'POST', url: 'api/system/volume', body: { volume: volume } };
    }

    // Sends `req` with `send` (app.js's fetch wrapper, which rejects with an
    // error carrying the HTTP `status` when FPP refuses). When FPP says it does
    // not know the route or the method (404 or 405) and the request carries a
    // fallback, sends the fallback once. Any other failure is passed on as it is:
    // only that refusal says the first request did nothing, while a network error
    // or a 500 might mean it got through.
    function sendWithFallback(send, req) {
        return Promise.resolve().then(function () {
            return send(req);
        }).catch(function (e) {
            if (req.fallback && e && (e.status === 404 || e.status === 405)) {
                return send(req.fallback);
            }
            throw e;
        });
    }

    // The same command FPP's own Player Status page posts. `item` counts from 1.
    function startAtItem(playlist, item, repeat, scheduleProtected) {
        return {
            method: 'POST',
            url: 'api/command',
            body: { command: 'Start Playlist At Item', args: [playlist, item, repeat, false, scheduleProtected] }
        };
    }

    function startRequest(playlist, repeat, scheduleProtected) {
        return startAtItem(playlist, 1, repeat, scheduleProtected);
    }

    var RUNNING = { playing: true, stopping: true, stoppingAfterLoop: true };

    // Jumping to a song is the same command as starting the playlist at that
    // item. FPP only jumps in place, keeping the schedule's stop time, when the
    // repeat setting it is given matches the one the show is running with, so the
    // live repeat setting is sent rather than anything the page remembers.
    function jumpRequest(view, list, row, scheduleProtected) {
        if (!RUNNING[view.state]) {
            return { ok: false, reason: 'not-playing' };
        }
        // FPP does not move within an inserted playlist: it would stop every level
        // and start this one on its own, and the show would not come back.
        if (view.parent) {
            return { ok: false, reason: 'inserted' };
        }
        if (!list.jumpable) {
            return { ok: false, reason: list.exact ? 'random' : 'incomplete' };
        }
        var where = reconcile(view, list);
        if (!where.ok) {
            return { ok: false, reason: where.reason };
        }
        // FPP counts from the entries it still holds, not from the file.
        var item = row.item - where.offset;
        if (item < 1) {
            return { ok: false, reason: 'before-start' };
        }
        return { ok: true, request: startAtItem(view.playlist, item, view.repeat, scheduleProtected) };
    }

    // True once FPP reports it is playing `row`. Checked after a jump so the page
    // can say so when FPP ended up somewhere else.
    function landedOn(view, list, row) {
        var where = reconcile(view, list);
        return where.ok && where.currentItem === row.item;
    }

    // ---- a playlist that is loaded, not playing -----------------------------------
    // Load shows a playlist's songs and sends nothing. A song picked from it while a
    // show runs is inserted: FPP plays that one row and goes back to the show, which
    // keeps its scheduled end. "Start Playlist At Item" would replace the show.

    var INSERT_COMMANDS = {
        next: 'Insert Playlist After Current',  // when the current song ends
        now: 'Insert Playlist Immediate'        // pauses the current song, resumes it afterwards
    };

    function insertRequest(view, song, when) {
        if (!Object.prototype.hasOwnProperty.call(INSERT_COMMANDS, when)) {
            return { ok: false, reason: 'unknown' };
        }
        if (!RUNNING[view.state]) {
            return { ok: false, reason: 'not-playing' };
        }
        // FPP drops a waiting insert when it stops after the song.
        if (view.state === 'stopping') {
            return { ok: false, reason: 'stopping' };
        }
        var from = song.source;
        return {
            ok: true,
            request: {
                method: 'POST',
                url: 'api/command',
                body: { command: INSERT_COMMANDS[when], args: [from.playlist, from.row, from.row, false] }
            }
        };
    }

    // With nothing playing, a loaded playlist starts at the song that was picked.
    function startFromRequest(view, list, song, repeat, scheduleProtected) {
        if (view.state !== 'idle') {
            return { ok: false, reason: 'already-playing' };
        }
        if (song.jsonItem === null) {
            return { ok: false, reason: 'nested' };
        }
        return { ok: true, request: startAtItem(list.name, song.jsonItem, repeat, scheduleProtected) };
    }

    // The song in a fresh copy of its list, or null when the playlist was edited and
    // the row now holds something else.
    function sameSong(list, song) {
        return list.songs.find(function (s) {
            return s.source.playlist === song.source.playlist && s.source.row === song.source.row &&
                s.type === song.type && s.raw === song.raw;
        }) || null;
    }

    // True when `name` is the show itself, not one song of it inserted into another.
    function isShow(view, name) {
        return RUNNING[view.state] === true && !view.parent && view.playlist === name;
    }

    function loadedNote(view, name) {
        if (!RUNNING[view.state]) {
            return 'Not playing. Nothing is on.';
        }
        if (view.parent === name) {
            return 'A request is playing, then this one carries on.';
        }
        if (view.parent && view.playlist === name) {
            return 'One song from here is on, then back to ' + view.parent + '.';
        }
        return 'Not playing. ' + pickerDefault(view, 'Another playlist') + ' is on.';
    }

    // A song inserted to play next. FPP keeps one waiting insert and does not report
    // it, so a viewer's request that arrives later silently takes its place. The page
    // remembers what it asked for and watches what comes on.
    function songKey(view) {
        return [view.parent, view.playlist, view.index, view.sequence, view.song].join('\n');
    }

    function waitFor(view, song) {
        return { song: song, during: songKey(view), moved: false };
    }

    // 'waiting', 'on', 'missed' (something else came on) or 'dropped' (the show is
    // ending). Set `moved` after Next, Previous or a jump: FPP keeps the insert waiting
    // through those, so the wait carries over to the song they lead to.
    function waitOutcome(wait, view) {
        if (view.state === 'idle' || view.state === 'stopping') {
            return 'dropped';
        }
        if (!RUNNING[view.state] || !view.onSong || view.sequence === 'Global Pause') {
            return 'waiting';
        }
        if (view.parent && songKey(view) !== wait.during && isPlaying(view, wait.song)) {
            return 'on';
        }
        var key = songKey(view);
        if (key === wait.during) {
            return 'waiting';
        }
        if (wait.moved) {
            wait.moved = false;
            wait.during = key;
            return 'waiting';
        }
        return 'missed';
    }

    // ---- what the page shows ---------------------------------------------------

    // 102 -> "1:42", 3725 -> "1:02:05". Anything that is not a positive number is 0:00.
    function formatClock(seconds) {
        var total = Math.max(0, Math.floor(Number(seconds)) || 0);
        var h = Math.floor(total / 3600);
        var m = Math.floor((total % 3600) / 60);
        var s = total % 60;
        var ss = (s < 10 ? '0' : '') + s;
        if (h > 0) {
            return h + ':' + (m < 10 ? '0' : '') + m + ':' + ss;
        }
        return m + ':' + ss;
    }

    // 'played' rows are dimmed. With no known position (currentItem 0) every row
    // is 'upcoming', which is drawn plain. So are the rows before an inserted song:
    // the list was not played down to it.
    function rowState(row, currentItem, inserted) {
        if (row.item < currentItem && !inserted) {
            return 'played';
        }
        return row.item === currentItem ? 'current' : 'upcoming';
    }

    // The line above the list while an inserted playlist runs, or '' when none does.
    function insertNote(view) {
        if (!view.parent) {
            return '';
        }
        return view.state === 'stopping'
            ? 'Playing a request, then the show stops.'
            : 'Playing a request, then back to ' + view.parent + '.';
    }

    // FPP's "Stop Now" ends only the innermost playlist. During an insert the show
    // carries on, unless it was already stopping.
    function stopNowText(view) {
        if (view.parent && view.state !== 'stopping') {
            return {
                sub: 'Ends only this request, then ' + view.parent + ' carries on. Press and hold for 1 second',
                done: 'Request ended. Going back to ' + view.parent + '.'
            };
        }
        return { sub: 'Press and hold for 1 second', done: 'Stopped.' };
    }

    // The playlist the picker has chosen when it opens: the show itself, never the
    // request list, since starting that would replace the show.
    function pickerDefault(view, fallback) {
        return view.parent || view.playlist || fallback;
    }

    // Extra lines for the jump sheet. The jump itself is always allowed; these
    // say what it will and will not do.
    function jumpNotice(view, row) {
        var notes = [];
        if (view.state === 'stopping' || view.state === 'stoppingAfterLoop') {
            notes.push('A stop is pending. Jumping cancels a stop you pressed; a scheduled stop will still happen.');
        }
        if (row.section === 'leadOut') {
            notes.push('This song is in the ending, so the show finishes after it.');
        }
        return notes;
    }

    // A playlist chosen by hand is a manual start: it has no scheduled end.
    function startNote(repeat) {
        return repeat ? 'Runs until you stop it' : 'Plays once, then stops';
    }

    // The FPP settings this page honours. They arrive as strings, or not at all.
    function readSettings(raw) {
        var s = raw || {};
        return {
            scheduleProtected: toBool(s.UIStartedPlaylistsProtected),
            hideVolume: toBool(s.disableAudioVolumeSlider)
        };
    }

    // ---- timing ----------------------------------------------------------------

    var POLL_MS = 1000;
    var POLL_MAX_MS = 10000;

    // Milliseconds until the next status request, or null to stop asking (the page
    // is hidden). Doubles after each failure so a player that is down is not
    // hammered, and a phone in a pocket does not drain its battery trying.
    function nextPollDelay(state) {
        if (state.hidden) {
            return null;
        }
        return Math.min(POLL_MAX_MS, POLL_MS * Math.pow(2, state.failures));
    }

    // A press-and-hold. `clock` returns milliseconds and is injected so tests can
    // move time by hand. due() is true once per hold, when the full time is up.
    function createHold(durationMs, clock) {
        var startedAt = null;
        function held() {
            return startedAt === null ? 0 : clock() - startedAt;
        }
        return {
            start: function () { startedAt = clock(); },
            cancel: function () { startedAt = null; },
            progress: function () { return Math.min(1, held() / durationMs); },
            due: function () {
                if (startedAt !== null && held() >= durationMs) {
                    startedAt = null;
                    return true;
                }
                return false;
            }
        };
    }

    // A swipe that opens or closes the side drawer. It opens from a swipe right that starts in
    // the strip along the left edge, and closes on a swipe left once it is open. A drag that
    // is mostly vertical is the song list scrolling, and a short one is a tap that wandered,
    // so neither counts.
    var SWIPE_EDGE_PX = 32;
    var SWIPE_MIN_PX = 60;

    // ---- BigButtons shortcuts ---------------------------------------------------------------
    // The BigButtons plugin keeps its buttons in plugin.fpp-BigButtons.json: a list of tabs,
    // each with a list of buttons. Phone Remote shows them in a strip above the transport bar.
    // Buttons that open a URL or carry a slider need BigButtons' own page, so they are left out.

    function quickButtons(config) {
        var out = [];
        if (!Array.isArray(config)) {
            return out;
        }
        config.forEach(function (tab) {
            if (!tab || !Array.isArray(tab.buttons)) {
                return;
            }
            tab.buttons.forEach(function (b) {
                if (!b || !b.command || b.command === 'Browser URL' || b.adjustable !== undefined) {
                    return;
                }
                out.push({
                    label: String(b.description || b.command),
                    color: b.color,
                    command: b.command,
                    args: Array.isArray(b.args) ? b.args : [],
                    multisync: b.multisyncCommand === true,
                    hosts: b.multisyncHosts || ''
                });
            });
        });
        return out;
    }

    // FPP can hold a command call open until the command finishes (an announcement plays for
    // seconds; a queued one waits for the one before it), so shortcuts wait 30 seconds, not
    // the 6 seconds every other request gets.
    var QUICK_TIMEOUT_MS = 30000;

    // After a tap every shortcut is locked for 3 seconds. The announcement plugin has only a few
    // stream slots, and taps that pile up can use them all and fail.
    var QUICK_LOCK_MS = 3000;

    function quickButtonRequest(item) {
        var body = { command: item.command, args: item.args, multisyncCommand: item.multisync };
        if (item.multisync) {
            body.multisyncHosts = item.hosts;
        }
        return { method: 'POST', url: 'api/command', body: body, timeoutMs: QUICK_TIMEOUT_MS };
    }

    // Up to two buttons share one row; more are split over two rows, the longer row on top.
    function quickColumns(count) {
        return count <= 2 ? count : Math.ceil(count / 2);
    }

    // Only a plain hex colour is passed on to a style; anything else gets the CSS default.
    function quickButtonColor(value) {
        var m = /^#?([0-9a-fA-F]{6})$/.exec(String(value || ''));
        return m ? '#' + m[1] : '';
    }

    // Black or white, whichever reads better on the given hex colour (WCAG relative luminance).
    function quickButtonInk(hex) {
        var m = /^#([0-9a-f]{6})$/i.exec(hex);
        if (!m) {
            return '';
        }
        var lum = [0, 2, 4].map(function (i) {
            var c = parseInt(m[1].substr(i, 2), 16) / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        var L = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
        return L > 0.179 ? '#000000' : '#ffffff';
    }

    function swipeIntent(gesture) {
        if (!gesture || !gesture.start || !gesture.end) {
            return null;
        }
        var dx = gesture.end.x - gesture.start.x;
        var dy = gesture.end.y - gesture.start.y;
        if (Math.abs(dy) * 2 > Math.abs(dx)) {
            return null;
        }
        if (!gesture.open && dx >= SWIPE_MIN_PX && gesture.start.x <= SWIPE_EDGE_PX) {
            return 'open';
        }
        if (gesture.open && dx <= -SWIPE_MIN_PX) {
            return 'close';
        }
        return null;
    }

    return {
        swipeIntent: swipeIntent,
        QUICK_TIMEOUT_MS: QUICK_TIMEOUT_MS,
        QUICK_LOCK_MS: QUICK_LOCK_MS,
        quickButtons: quickButtons,
        quickButtonRequest: quickButtonRequest,
        quickButtonColor: quickButtonColor,
        quickButtonInk: quickButtonInk,
        quickColumns: quickColumns,
        tidyName: tidyName,
        findVendorTags: findVendorTags,
        buildSongList: buildSongList,
        describeStatus: describeStatus,
        reconcile: reconcile,
        landedOn: landedOn,
        formatClock: formatClock,
        rowState: rowState,
        insertNote: insertNote,
        stopNowText: stopNowText,
        pickerDefault: pickerDefault,
        jumpNotice: jumpNotice,
        startNote: startNote,
        readSettings: readSettings,
        nextPollDelay: nextPollDelay,
        createHold: createHold,
        stopRequest: stopRequest,
        prevRequest: prevRequest,
        nextRequest: nextRequest,
        sendWithFallback: sendWithFallback,
        volumeStep: volumeStep,
        volumeRequest: volumeRequest,
        startRequest: startRequest,
        jumpRequest: jumpRequest,
        insertRequest: insertRequest,
        startFromRequest: startFromRequest,
        sameSong: sameSong,
        isShow: isShow,
        loadedNote: loadedNote,
        waitFor: waitFor,
        waitOutcome: waitOutcome
    };
});
