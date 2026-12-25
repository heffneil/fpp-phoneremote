/*
 * Phone Remote: the page's behaviour. All decisions that can be wrong live in
 * lib.js (and are tested there); this file draws the screen, talks to FPP and
 * wires up the buttons. Names from FPP are only ever put on the page with
 * textContent, never as markup.
 */
(function () {
    'use strict';

    var lib = window.PhoneRemoteLib;
    var boot = window.PHONE_REMOTE || {};
    var settings = lib.readSettings(boot.settings);

    var HOLD_MS = 1000;
    var REQUEST_TIMEOUT_MS = 6000;
    var LIST_REFETCH_MS = 10000;
    var USER_SCROLL_PAUSE_MS = 8000;
    var MAX_NESTED_FETCHES = 24;
    var SECTION_NAMES = { leadIn: 'At the start', main: 'The show', leadOut: 'At the end' };

    // ---- small helpers -----------------------------------------------------------

    function $(id) {
        return document.getElementById(id);
    }

    function h(tag, className, text) {
        var node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text !== undefined) {
            node.textContent = text;
        }
        return node;
    }

    function icon(id) {
        var ns = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('class', 'ic');
        svg.setAttribute('aria-hidden', 'true');
        var use = document.createElementNS(ns, 'use');
        use.setAttribute('href', '#' + id);
        svg.appendChild(use);
        return svg;
    }

    function store(key, value) {
        try {
            if (value === undefined) {
                return localStorage.getItem('phoneremote.' + key);
            }
            localStorage.setItem('phoneremote.' + key, value);
        } catch (e) {
            return null;
        }
        return null;
    }

    var el = {};
    ['app', 'playlistBtn', 'playlistName', 'state', 'stateText', 'repeatChip', 'repeatText', 'now', 'nowName',
        'nowLeft', 'bar', 'barFill', 'listWrap', 'listNote', 'songs', 'nowPill', 'upNext', 'loaded', 'loadedName', 'loadedNote', 'loadedBack', 'loadedStart', 'idle', 'startBtn', 'startText',
        'startNote', 'nextUp', 'message', 'messageTitle', 'messageBody', 'controls', 'prevBtn', 'nextBtn',
        'stopBtn', 'volBtn', 'volText', 'scrim', 'sheet', 'drawer', 'menuBtn', 'quick', 'quickToggle', 'toast'].forEach(function (id) {
        el[id] = $(id);
    });

    // ---- state ---------------------------------------------------------------------

    var state = {
        view: lib.describeStatus(null),
        heard: false,            // has the player answered at least once
        connected: false,
        failures: 0,
        mode: 'connecting',      // connecting | offline | running | idle | other
        where: { ok: false, reason: 'no-list', offset: 0, currentItem: 0 },
        list: null,              // { name, data, fetchedAt }
        loaded: null,            // { name, list, failed }: a playlist being looked at, not played
        waiting: null,           // lib.waitFor(): the song sent to play next
        listLoading: '',
        listFailed: '',
        rows: {},                // item -> { song, el }
        builtFor: null,
        lastCurrent: -1,
        needsCenter: true,
        lastUserScroll: 0,
        lastPct: 0,
        playlists: null,
        playlistsAt: 0,
        selected: store('playlist') || '',
        repeat: store('repeat') !== 'off',
        volume: null,
        volumeTouchedAt: 0,
        sheet: '',
        sheetOpener: null,
        picked: 0                // the row whose jump sheet is open
    };

    // ---- talking to FPP --------------------------------------------------------------

    async function request(req) {
        var controller = new AbortController();
        var timer = setTimeout(function () { controller.abort(); }, req.timeoutMs || REQUEST_TIMEOUT_MS);
        try {
            var options = { method: req.method, cache: 'no-store', signal: controller.signal, headers: {} };
            if (req.body !== undefined) {
                options.headers['Content-Type'] = 'application/json';
                options.body = JSON.stringify(req.body);
            }
            var res = await fetch(req.url, options);
            if (!res.ok) {
                var err = new Error('HTTP ' + res.status);
                err.status = res.status;
                throw err;
            }
            var text = await res.text();
            try {
                return JSON.parse(text);
            } catch (e) {
                return text;
            }
        } finally {
            clearTimeout(timer);
        }
    }

    // Sends one request built by lib.js. Resolves true when FPP accepted it. A
    // request that carries a fallback (the stop routes) is retried with it on an
    // FPP too old to know the POST form.
    async function act(req, okMessage) {
        if (!req) {
            return false;
        }
        try {
            await lib.sendWithFallback(request, req);
        } catch (e) {
            toast(e.status ? 'FPP refused that (' + e.status + ').' : 'Could not reach the player. Try again.');
            return false;
        }
        if (okMessage) {
            toast(okMessage);
        }
        refreshSoon();
        return true;
    }

    // ---- polling -----------------------------------------------------------------------

    var pollTimer = null;
    var pollPromise = null;

    function schedulePoll() {
        clearTimeout(pollTimer);
        var delay = lib.nextPollDelay({ hidden: document.hidden, failures: state.failures });
        pollTimer = delay === null ? null : setTimeout(poll, delay);
    }

    // Resolves true when the player answered. One request at a time.
    function poll() {
        if (pollPromise) {
            return pollPromise;
        }
        clearTimeout(pollTimer);
        pollPromise = (async function () {
            var answered = false;
            try {
                var status = await request({ method: 'GET', url: 'api/fppd/status' });
                state.failures = 0;
                state.connected = true;
                state.heard = true;
                state.view = lib.describeStatus(status);
                watchWaiting();
                if (state.view.volume !== null && Date.now() - state.volumeTouchedAt > 2500) {
                    state.volume = state.view.volume;
                }
                answered = true;
            } catch (e) {
                state.failures++;
                state.heard = true;
                // One dropped request is not an outage; two in a row is.
                if (state.failures >= 2) {
                    state.connected = false;
                    state.view = lib.describeStatus(null);
                }
            }
            if (answered) {
                wantList();
            }
            safeRender();
            schedulePoll();
            return answered;
        })();
        var done = function () { pollPromise = null; };
        pollPromise.then(done, done);
        return pollPromise;
    }

    function refreshSoon() {
        setTimeout(poll, 350);
        setTimeout(poll, 1600);
    }

    document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
            clearTimeout(pollTimer);
            pollTimer = null;
        } else {
            poll();
        }
    });
    window.addEventListener('pageshow', function () { poll(); });
    window.addEventListener('online', function () { poll(); });

    // ---- the song list -----------------------------------------------------------------

    function isRunning(view) {
        return view.state === 'playing' || view.state === 'stopping' || view.state === 'stoppingAfterLoop';
    }

    function currentList() {
        return state.list ? state.list.data : null;
    }

    function nestedNames(playlist) {
        var names = [];
        ['leadIn', 'mainPlaylist', 'leadOut'].forEach(function (section) {
            (playlist[section] || []).forEach(function (entry) {
                if (entry && entry.type === 'playlist' && entry.name) {
                    names.push(String(entry.name));
                }
            });
        });
        return names;
    }

    function fetchPlaylist(name) {
        return request({ method: 'GET', url: 'api/playlist/' + encodeURIComponent(name) });
    }

    // Reads the playlist file, and any playlists nested inside it, so that
    // positions can be counted the way FPP counts them once it has loaded it.
    async function readList(name) {
        var main = await fetchPlaylist(name);
        if (!main || typeof main !== 'object') {
            throw new Error('bad playlist');
        }
        if (!main.name) {
            main.name = name;
        }
        var subs = {};
        subs[name] = main;
        var queue = nestedNames(main);
        var fetched = 0;
        while (queue.length && fetched < MAX_NESTED_FETCHES) {
            var next = queue.shift();
            if (subs[next] !== undefined) {
                continue;
            }
            fetched++;
            try {
                subs[next] = await fetchPlaylist(next);
                queue = queue.concat(nestedNames(subs[next]));
            } catch (e) {
                subs[next] = null; // reported by buildSongList as a missing playlist
            }
        }
        Object.keys(subs).forEach(function (key) {
            if (subs[key] === null) {
                delete subs[key];
            }
        });
        return { name: name, data: lib.buildSongList(main, subs), fetchedAt: Date.now() };
    }

    // The list of the playlist that is playing. A playlist that is only being looked at
    // is kept apart, in state.loaded, so nothing that follows the show can mix them up.
    async function loadList(name) {
        state.listLoading = name;
        state.listFailed = '';
        try {
            state.list = await readList(name);
            state.needsCenter = true;
        } catch (e) {
            state.listFailed = name;
        } finally {
            state.listLoading = '';
        }
        safeRender();
    }

    // Load: show a playlist's songs. Nothing is sent to the player.
    async function openLoaded(name) {
        if (lib.isShow(state.view, name)) {
            closeLoaded();
            return;
        }
        var loaded = { name: name, list: null, failed: false };
        state.loaded = loaded;
        safeRender();
        try {
            loaded.list = await readList(name);
        } catch (e) {
            loaded.failed = true;
        }
        safeRender();
    }

    function closeLoaded() {
        state.loaded = null;
        state.needsCenter = true;
        state.lastUserScroll = 0;
        safeRender();
    }

    function shownList() {
        return state.loaded ? state.loaded.list : state.list;
    }

    // Fetch the list for what is playing, and again when it no longer matches
    // what FPP reports (the playlist file was edited), but not in a tight loop.
    function wantList() {
        var view = state.view;
        if (!isRunning(view) || !view.playlist) {
            return;
        }
        var list = state.list;
        if (!list || list.name !== view.playlist) {
            if (state.listLoading !== view.playlist && state.listFailed !== view.playlist) {
                loadList(view.playlist);
            } else if (state.listFailed === view.playlist && Date.now() - (state.listRetryAt || 0) > LIST_REFETCH_MS) {
                state.listRetryAt = Date.now();
                loadList(view.playlist);
            }
            return;
        }
        // A list that is not meant to line up with FPP's (random order) is not
        // worth fetching again just because it does not.
        var reason = state.where.reason;
        if (list.data.jumpable && !state.where.ok && (reason === 'changed' || reason === 'mismatch') &&
            !state.listLoading && Date.now() - list.fetchedAt > LIST_REFETCH_MS) {
            loadList(view.playlist);
        }
    }

    // ---- drawing -------------------------------------------------------------------------

    function statePill(view, mode) {
        if (mode === 'connecting') {
            return { text: 'Connecting…', cls: '' };
        }
        if (mode === 'offline') {
            return { text: 'Offline', cls: 'offline' };
        }
        switch (view.state) {
            case 'playing': return { text: 'Playing', cls: 'playing' };
            case 'stopping': return { text: 'Stopping after this song', cls: 'stopping' };
            case 'stoppingAfterLoop': return { text: 'Stopping after this loop', cls: 'stopping' };
            case 'idle': return { text: 'Idle', cls: '' };
            case 'updating': return { text: 'Updating', cls: '' };
            case 'testing': return { text: 'Test mode', cls: '' };
            default: return { text: 'Not ready', cls: '' };
        }
    }

    function idleName() {
        return state.selected || (state.view.next && state.view.next.playlist) || '';
    }

    // From the list, not from the rows: when the playlist has just changed, the rows
    // on the page are still the old one's until renderList builds the new ones.
    function songAt(item) {
        var list = currentList();
        return (list && list.songs.find(function (song) { return song.item === item; })) || null;
    }

    function nowLabel() {
        var view = state.view;
        if (state.where.ok) {
            var song = songAt(state.where.currentItem);
            if (song) {
                return song.label;
            }
        }
        var raw = view.entryType === 'media' ? view.song : (view.sequence || view.song);
        if (raw) {
            return lib.tidyName(raw);
        }
        return view.entryType === 'pause' ? 'Pause' : 'Between songs';
    }

    function renderHeader() {
        var view = state.view;
        var running = state.mode === 'running';
        el.playlistName.textContent = running ? (view.playlist || 'Playlist') : (idleName() || 'Choose a playlist');
        var pill = statePill(view, state.mode);
        el.state.className = 'state ' + pill.cls;
        el.stateText.textContent = pill.text;
        var on = running ? view.repeat : state.repeat;
        el.repeatChip.classList.toggle('on', on);
        el.repeatChip.setAttribute('aria-pressed', on ? 'true' : 'false');
        el.repeatText.textContent = on ? 'Repeat' : 'No repeat';
        el.playlistBtn.disabled = state.mode === 'connecting' || state.mode === 'offline';
    }

    function renderNow() {
        var view = state.view;
        var running = state.mode === 'running';
        el.now.hidden = !running;
        if (!running) {
            state.lastPct = 0;
            return;
        }
        el.nowName.textContent = nowLabel();
        el.upNext.hidden = !state.waiting;
        el.upNext.textContent = state.waiting ? 'Up next: ' + state.waiting.song.label : '';
        el.nowLeft.textContent = lib.formatClock(view.remaining) + ' left';
        var pct = Math.round(view.progress * 1000) / 10;
        if (pct < state.lastPct - 1) {
            // A new song: jump back to the start instead of sweeping backwards.
            el.barFill.style.transition = 'none';
            el.barFill.style.width = pct + '%';
            void el.barFill.offsetWidth;
            el.barFill.style.transition = '';
        } else {
            el.barFill.style.width = pct + '%';
        }
        state.lastPct = pct;
        el.bar.setAttribute('aria-valuenow', String(Math.round(pct)));
    }

    function buildRows() {
        var shown = shownList();
        var list = shown ? shown.data : null;
        el.songs.textContent = '';
        el.songs.scrollTop = 0;
        state.rows = {};
        state.builtFor = shown;
        if (!list) {
            return;
        }
        var sections = {};
        list.songs.forEach(function (song) { sections[song.section] = true; });
        var labelled = Object.keys(sections).length > 1;
        var last = null;
        list.songs.forEach(function (song) {
            if (labelled && song.section !== last) {
                el.songs.appendChild(h('li', 'section', SECTION_NAMES[song.section]));
            }
            last = song.section;
            var li = document.createElement('li');
            var button = h('button', 'row');
            button.type = 'button';
            button.dataset.item = String(song.item);
            button.appendChild(h('span', '', song.label));
            li.appendChild(button);
            el.songs.appendChild(li);
            state.rows[song.item] = { song: song, el: button };
        });
    }

    // In a loaded playlist a row is lit only while one of its own songs has been put
    // into the show.
    function loadedItem() {
        var view = state.view;
        var list = state.loaded.list;
        if (state.mode !== 'running' || !view.parent || !list || view.playlist !== state.loaded.name) {
            return 0;
        }
        var where = lib.reconcile(view, list.data);
        return where.ok ? where.currentItem : 0;
    }

    function paintRows() {
        var loaded = state.loaded !== null;
        var current = loaded ? loadedItem() : (state.where.ok ? state.where.currentItem : 0);
        var inserted = loaded || state.view.parent !== '';
        var list = currentList();
        el.songs.classList.toggle('static', !loaded && (inserted || !list || !list.jumpable));
        Object.keys(state.rows).forEach(function (item) {
            var row = state.rows[item];
            var rowState = lib.rowState(row.song, current, inserted);
            row.el.className = 'row ' + rowState + (state.picked === row.song.item ? ' picked' : '');
            if (rowState === 'current') {
                row.el.setAttribute('aria-current', 'true');
            } else {
                row.el.removeAttribute('aria-current');
            }
        });
    }

    function listNoteText() {
        var view = state.view;
        if (state.loaded) {
            if (!state.loaded.list) {
                return state.loaded.failed ? 'Could not load the song list.' : 'Loading songs…';
            }
            return state.loaded.list.data.songs.length === 0 ? 'This playlist has no songs.' : '';
        }
        if (!state.list || state.list.name !== view.playlist) {
            return state.listFailed === view.playlist ? 'Could not load the song list.' : 'Loading songs…';
        }
        var data = state.list.data;
        if (data.songs.length === 0) {
            return 'This playlist has no songs.';
        }
        if (view.parent) {
            return lib.insertNote(view);
        }
        if (!data.jumpable) {
            return data.exact
                ? 'This playlist plays in random order, so tap to jump is off.'
                : 'This playlist includes another playlist that could not be read, so tap to jump is off.';
        }
        if (!state.where.ok && state.where.reason !== 'no-list') {
            return 'Cannot match the playing song to this list. Refreshing…';
        }
        return '';
    }

    // The bar over a loaded playlist: what it is, that it is not playing, the way back.
    function renderLoaded() {
        var show = state.loaded !== null && (state.mode === 'running' || state.mode === 'idle');
        el.loaded.hidden = !show;
        if (!show) {
            return;
        }
        var running = state.mode === 'running';
        el.loadedName.textContent = state.loaded.name;
        el.loadedNote.textContent = lib.loadedNote(state.view, state.loaded.name);
        el.loadedBack.textContent = running ? 'Back to ' + lib.pickerDefault(state.view, 'the show') : 'Close';
        el.loadedBack.classList.toggle('quiet', !running);
        el.loadedStart.classList.toggle('quiet', running);
        el.loadedStart.disabled = running && state.view.parent === state.loaded.name;
    }

    function renderList() {
        var show = state.mode === 'running' || (state.mode === 'idle' && state.loaded !== null);
        el.listWrap.hidden = !show;
        if (!show) {
            return;
        }
        if (state.builtFor !== shownList()) {
            buildRows();
        }
        paintRows();
        var note = listNoteText();
        el.listNote.hidden = note === '';
        el.listNote.textContent = note;
        el.listNote.classList.toggle('info', note !== '' && note === lib.insertNote(state.view));
        if (state.loaded) {
            el.nowPill.hidden = true;
        } else {
            followCurrent(false);
        }
    }

    function renderIdle() {
        var show = state.mode === 'idle' && !state.loaded;
        el.idle.hidden = !show;
        if (!show) {
            return;
        }
        var name = idleName();
        el.startText.textContent = name ? 'Start ' + name : 'Choose a playlist';
        el.startBtn.disabled = name === '';
        el.startNote.textContent = name ? lib.startNote(state.repeat) : '';
        var next = state.view.next;
        el.nextUp.textContent = '';
        if (next) {
            el.nextUp.appendChild(document.createTextNode('Next scheduled: '));
            el.nextUp.appendChild(h('strong', '', next.playlist));
            el.nextUp.appendChild(document.createTextNode(' · ' + next.startText));
        } else {
            el.nextUp.textContent = 'Nothing is scheduled.';
        }
    }

    function renderMessage() {
        var show = state.mode === 'connecting' || state.mode === 'offline' || state.mode === 'other';
        el.message.hidden = !show;
        if (!show) {
            return;
        }
        var title;
        var body;
        if (state.mode === 'connecting') {
            title = 'Connecting…';
            body = '';
        } else if (state.mode === 'offline') {
            title = 'Cannot reach the player';
            body = 'Check that this phone is on the same Wi-Fi as the show. It keeps trying.';
        } else {
            title = statePill(state.view, state.mode).text;
            body = 'The player is not ready for controls right now.';
        }
        el.messageTitle.textContent = title;
        el.messageBody.textContent = body;
    }

    function shownVolume() {
        return state.volume !== null ? state.volume : state.view.volume;
    }

    function renderControls() {
        var running = state.mode === 'running';
        el.prevBtn.disabled = !running;
        el.nextBtn.disabled = !running;
        el.stopBtn.disabled = !running;
        el.controls.classList.toggle('no-volume', settings.hideVolume);
        el.volBtn.hidden = settings.hideVolume;
        var volume = shownVolume();
        el.volBtn.disabled = !state.connected || volume === null;
        el.volText.textContent = 'Vol ' + (volume === null ? '–' : volume);
    }

    function render() {
        var view = state.view;
        if (!state.heard) {
            state.mode = 'connecting';
        } else if (!state.connected || view.state === 'offline') {
            state.mode = 'offline';
        } else if (isRunning(view)) {
            state.mode = 'running';
        } else {
            state.mode = view.state === 'idle' ? 'idle' : 'other';
        }
        var list = currentList();
        state.where = list && state.mode === 'running'
            ? lib.reconcile(view, list)
            : { ok: false, reason: 'no-list', offset: 0, currentItem: 0 };

        // Once the loaded playlist is the show itself there is nothing left to go back to.
        if (state.loaded && state.mode === 'running' && lib.isShow(view, state.loaded.name)) {
            state.loaded = null;
            state.needsCenter = true;
        }

        renderHeader();
        renderNow();
        renderLoaded();
        renderList();
        renderIdle();
        renderMessage();
        renderControls();

        if ((state.sheet === 'stop' || state.sheet === 'jump' || state.sheet === 'insert') && state.mode !== 'running') {
            closeSheet();
        }
        if (state.sheet === 'startFrom' && state.mode !== 'idle') {
            closeSheet();
        }
        if (state.sheet === 'volume') {
            paintVolume();
        }
        if (sheetRefs.stopNowSub) {
            // A request can start or end while the sheet is open.
            sheetRefs.stopNowSub.textContent = lib.stopNowText(view).sub;
        }
        wantList();
    }

    function safeRender() {
        try {
            render();
        } catch (e) {
            if (window.console) {
                console.error('Phone Remote could not draw the screen', e);
            }
        }
    }

    // ---- following the current song ------------------------------------------------------

    function scrollToRow(row, behavior) {
        var list = el.songs;
        var rowBox = row.el.getBoundingClientRect();
        var listBox = list.getBoundingClientRect();
        var top = rowBox.top - listBox.top + list.scrollTop - list.clientHeight / 3;
        list.scrollTo({ top: Math.max(0, top), behavior: behavior });
    }

    function followCurrent(force) {
        var row = state.where.ok ? state.rows[state.where.currentItem] : null;
        if (!row) {
            updatePill();
            return;
        }
        var changed = state.where.currentItem !== state.lastCurrent;
        state.lastCurrent = state.where.currentItem;
        var quiet = Date.now() - state.lastUserScroll > USER_SCROLL_PAUSE_MS;
        if (force) {
            state.needsCenter = false;
            scrollToRow(row, 'smooth');
        } else if (state.needsCenter) {
            state.needsCenter = false;
            scrollToRow(row, 'auto');
        } else if (changed && quiet) {
            scrollToRow(row, 'smooth');
        }
        updatePill();
    }

    function updatePill() {
        var row = state.mode === 'running' && !state.loaded && state.where.ok ? state.rows[state.where.currentItem] : null;
        if (!row) {
            el.nowPill.hidden = true;
            return;
        }
        var listBox = el.songs.getBoundingClientRect();
        var rowBox = row.el.getBoundingClientRect();
        var direction = null;
        if (rowBox.bottom < listBox.top + 4) {
            direction = 'up';
        } else if (rowBox.top > listBox.bottom - 4) {
            direction = 'down';
        }
        el.nowPill.hidden = direction === null;
        if (direction) {
            el.nowPill.className = 'now-pill ' + direction;
            el.nowPill.querySelector('use').setAttribute('href', direction === 'up' ? '#i-up' : '#i-down');
        }
    }

    var pillQueued = false;
    el.songs.addEventListener('scroll', function () {
        if (pillQueued) {
            return;
        }
        pillQueued = true;
        requestAnimationFrame(function () {
            pillQueued = false;
            updatePill();
        });
    }, { passive: true });
    ['touchstart', 'wheel', 'mousedown', 'keydown'].forEach(function (name) {
        el.songs.addEventListener(name, function () { state.lastUserScroll = Date.now(); }, { passive: true });
    });
    el.nowPill.addEventListener('click', function () {
        state.lastUserScroll = 0;
        followCurrent(true);
    });

    // ---- toast -----------------------------------------------------------------------------

    var toastTimer = null;
    function toast(message) {
        el.toast.textContent = message;
        el.toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { el.toast.hidden = true; }, 3400);
    }

    // ---- sheets ------------------------------------------------------------------------------

    var sheetRefs = {};
    var holdCleanup = null;

    // A sheet rises from the bottom. The playlist picker uses the same machinery but opens in
    // the side drawer, so openSheet takes the element to build into.
    var sheetHost = null;

    function openSheet(kind, build, host) {
        closeSheet();
        sheetHost = host || el.sheet;
        state.sheet = kind;
        state.sheetOpener = document.activeElement;
        sheetRefs = {};
        build(sheetHost);
        sheetHost.hidden = false;
        el.scrim.hidden = false;
        var first = sheetHost.querySelector('button:not(:disabled)');
        if (first) {
            first.focus({ preventScroll: true });
        }
    }

    function closeSheet() {
        if (holdCleanup) {
            holdCleanup();
            holdCleanup = null;
        }
        clearTimeout(volumeTimer);
        state.sheet = '';
        sheetRefs = {};
        el.sheet.hidden = true;
        el.drawer.hidden = true;
        el.scrim.hidden = true;
        el.sheet.textContent = '';
        el.drawer.textContent = '';
        sheetHost = null;
        if (state.picked) {
            state.picked = 0;
            paintRows();
        }
        var opener = state.sheetOpener;
        state.sheetOpener = null;
        if (opener && opener.focus && document.contains(opener)) {
            opener.focus({ preventScroll: true });
        }
    }

    el.scrim.addEventListener('click', closeSheet);
    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && state.sheet) {
            closeSheet();
        }
    });

    function bigButton(label, className, onClick, sub) {
        var button = h('button', 'btn ' + (className || ''));
        button.type = 'button';
        button.appendChild(h('span', '', label));
        if (sub) {
            button.appendChild(h('span', 'sub', sub));
        }
        if (onClick) {
            button.addEventListener('click', onClick);
        }
        return button;
    }

    function cancelButton(label) {
        return bigButton(label || 'Cancel', 'quiet', closeSheet);
    }

    // -- stop --

    function openStopSheet() {
        openSheet('stop', function (sheet) {
            sheet.appendChild(h('div', 'sheet-title', 'Stop the show'));
            sheet.appendChild(bigButton('Stop after this song', '', function () {
                closeSheet();
                act(lib.stopRequest('song'), 'The show will stop after this song.');
            }, 'Finishes the current song, then stops'));
            sheet.appendChild(bigButton('Stop after this loop', '', function () {
                closeSheet();
                act(lib.stopRequest('loop'), 'The show will stop after this loop.');
            }, 'Plays to the end of the playlist, then stops'));
            sheet.appendChild(holdButton());
            sheet.appendChild(cancelButton());
        });
    }

    // "Stop now" ends the show on the spot, so it takes a deliberate hold.
    function holdButton() {
        var button = bigButton('Stop now', 'danger', null, lib.stopNowText(state.view).sub);
        sheetRefs.stopNowSub = button.querySelector('.sub');
        var fill = h('span', 'hold-fill');
        button.insertBefore(fill, button.firstChild);
        var hold = lib.createHold(HOLD_MS, function () { return performance.now(); });
        var frame = 0;
        var timer = 0;

        function tick() {
            fill.style.transform = 'scaleX(' + hold.progress() + ')';
            if (hold.due()) {
                clearTimeout(timer);
                holdCleanup = null;
                closeSheet();
                state.waiting = null; // ends with the level it was waiting on
                act(lib.stopRequest('now'), lib.stopNowText(state.view).done);
                return;
            }
            frame = requestAnimationFrame(tick);
        }
        function begin() {
            cancelAnimationFrame(frame);
            clearTimeout(timer);
            hold.start();
            // Frames draw the fill; this timer makes the hold complete on time even
            // when the browser is slow to deliver them.
            timer = setTimeout(tick, HOLD_MS + 30);
            tick();
        }
        function release() {
            hold.cancel();
            cancelAnimationFrame(frame);
            clearTimeout(timer);
            fill.style.transform = 'scaleX(0)';
        }

        button.addEventListener('pointerdown', function (event) {
            if (event.button === 0 || event.pointerType === 'touch') {
                begin();
            }
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (name) {
            button.addEventListener(name, release);
        });
        button.addEventListener('contextmenu', function (event) { event.preventDefault(); });
        button.addEventListener('keydown', function (event) {
            if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
                event.preventDefault();
                begin();
            }
        });
        button.addEventListener('keyup', release);
        button.addEventListener('blur', release);
        holdCleanup = release;
        return button;
    }

    // -- volume --

    var volumeTimer = null;

    function paintVolume() {
        if (sheetRefs.volumeNow) {
            var volume = shownVolume();
            sheetRefs.volumeNow.textContent = volume === null ? '–' : String(volume);
        }
    }

    function bumpVolume(direction) {
        var next = lib.volumeStep(shownVolume(), direction);
        if (next === null) {
            return;
        }
        state.volume = next;
        state.volumeTouchedAt = Date.now();
        paintVolume();
        renderControls();
        // Several quick taps become one request, with the last level.
        clearTimeout(volumeTimer);
        volumeTimer = setTimeout(function () { act(lib.volumeRequest(next)); }, 250);
    }

    function openVolumeSheet() {
        openSheet('volume', function (sheet) {
            sheet.appendChild(h('div', 'sheet-title', 'Volume'));
            var row = h('div', 'volume-row');
            var down = bigButton('', '', function () { bumpVolume(-1); });
            down.setAttribute('aria-label', 'Volume down');
            down.replaceChild(icon('i-minus'), down.firstChild);
            var up = bigButton('', '', function () { bumpVolume(1); });
            up.setAttribute('aria-label', 'Volume up');
            up.replaceChild(icon('i-plus'), up.firstChild);
            var now = h('div', 'volume-now');
            now.setAttribute('aria-live', 'polite');
            var number = h('span', '', '');
            now.appendChild(number);
            now.appendChild(h('small', '', 'percent'));
            sheetRefs.volumeNow = number;
            row.appendChild(down);
            row.appendChild(now);
            row.appendChild(up);
            sheet.appendChild(row);
            sheet.appendChild(cancelButton('Done'));
            paintVolume();
        });
    }

    // -- jump --

    function refusal(reason) {
        switch (reason) {
            case 'not-playing': return 'Nothing is playing.';
            case 'random': return 'Tap to jump is off for playlists that play in random order.';
            case 'incomplete': return 'This playlist includes another playlist that could not be read, so jumping is off.';
            case 'inserted': return 'A request is playing. You can pick a song when it ends.';
            case 'other-playlist':
            case 'changed':
            case 'mismatch': return 'The playlist changed since it was loaded. Refreshing the list…';
            case 'before-start': return 'That song is before the point this playlist was started from.';
            case 'stopping': return 'The show is stopping after this song, so nothing can be added.';
            case 'already-playing': return 'Something has started playing. Tap the song again.';
            case 'nested': return 'That song is inside another playlist. Load that one to start from it.';
            case 'no-list': return 'The song list has not loaded yet.';
            default: return 'Cannot jump right now.';
        }
    }

    function onRowTap(song) {
        if (state.loaded) {
            onLoadedTap(song);
            return;
        }
        if (state.mode !== 'running') {
            return;
        }
        var list = currentList();
        var plan = list
            ? lib.jumpRequest(state.view, list, song, settings.scheduleProtected)
            : { ok: false, reason: 'no-list' };
        if (!plan.ok) {
            toast(refusal(plan.reason));
            if (plan.reason === 'other-playlist' || plan.reason === 'changed' || plan.reason === 'mismatch') {
                var name = state.view.playlist;
                if (name && !state.listLoading) {
                    loadList(name);
                }
            }
            return;
        }
        openJumpSheet(song);
    }

    function openJumpSheet(song) {
        var again = state.where.ok && state.where.currentItem === song.item;
        var playing = nowLabel();
        openSheet('jump', function (sheet) {
            sheet.appendChild(h('div', 'sheet-kicker', again ? 'Restart' : 'Jump to'));
            sheet.appendChild(h('div', 'sheet-song', song.label));
            var body;
            if (again) {
                body = 'Starts this song again from the beginning. The show carries on from there.';
            } else if (state.view.onSong) {
                body = 'Stops ' + playing + ' now and starts this one. The show carries on from there.';
            } else {
                // Between songs there is nothing to name: a pause, or a command running.
                body = 'Starts this one now. The show carries on from there.';
            }
            sheet.appendChild(h('div', 'sheet-body', body));
            lib.jumpNotice(state.view, song).forEach(function (note) {
                sheet.appendChild(h('div', 'sheet-notice', note));
            });
            var go = bigButton(again ? 'Restart this song' : 'Play this now', 'primary row-style', function () {
                confirmJump(song);
            });
            go.insertBefore(icon('i-play'), go.firstChild);
            sheet.appendChild(go);
            sheet.appendChild(cancelButton());
        });
        // Keep the tapped song bright above the dimmed list, as in the mockup.
        state.picked = song.item;
        paintRows();
    }

    // Reads the live status right before sending: FPP only jumps in place, keeping
    // the schedule's end, when the repeat setting matches the one the show runs with.
    async function confirmJump(song) {
        closeSheet();
        var answered = await poll();
        var list = currentList();
        if (!answered) {
            toast('Could not reach the player. Try again.');
            return;
        }
        var plan = list
            ? lib.jumpRequest(state.view, list, song, settings.scheduleProtected)
            : { ok: false, reason: 'no-list' };
        if (!plan.ok) {
            toast(refusal(plan.reason));
            return;
        }
        if (await act(plan.request, 'Jumping to ' + song.label + '…')) {
            waitingMoved();
            verifyJump(song, 0);
        }
    }

    // FPP can end up somewhere other than asked (a change of repeat in between, say).
    // Say so rather than leaving the show on the wrong song unnoticed.
    // `started` is the list a song was started from, when it was not the one playing.
    function verifyJump(song, attempt, started) {
        setTimeout(async function () {
            await poll();
            var list = started || currentList();
            if (list && lib.landedOn(state.view, list, song)) {
                return;
            }
            if (attempt < 1) {
                verifyJump(song, attempt + 1, started);
                return;
            }
            toast('FPP did not land on ' + song.label + '. It is on ' + nowLabel() + '.');
        }, attempt === 0 ? 1500 : 2500);
    }

    // -- a song in a loaded playlist --

    function onLoadedTap(song) {
        var plan = state.mode === 'running'
            ? lib.insertRequest(state.view, song, 'next')
            : lib.startFromRequest(state.view, state.loaded.list.data, song, state.repeat, settings.scheduleProtected);
        if (!plan.ok) {
            toast(refusal(plan.reason));
            return;
        }
        if (state.mode === 'running') {
            openInsertSheet(song);
        } else {
            openStartFromSheet(song);
        }
        state.picked = song.item;
        paintRows();
    }

    function openInsertSheet(song) {
        var show = lib.pickerDefault(state.view, 'the show');
        openSheet('insert', function (sheet) {
            sheet.appendChild(h('div', 'sheet-kicker', 'Play from ' + state.loaded.name));
            sheet.appendChild(h('div', 'sheet-song', song.label));
            sheet.appendChild(h('div', 'sheet-body', 'Plays this one song. ' + show + ' carries on afterwards.'));
            if (state.waiting) {
                sheet.appendChild(h('div', 'sheet-notice', state.waiting.song.label + ' is up next. Only one song can wait, so this one takes its place.'));
            }
            sheet.appendChild(bigButton('Play next', 'primary', function () {
                confirmInsert(song, 'next');
            }, 'When the song that is on ends'));
            sheet.appendChild(bigButton('Play now', '', function () {
                confirmInsert(song, 'now');
            }, 'Pauses the song that is on, then picks it up again'));
            sheet.appendChild(cancelButton());
        });
    }

    function openStartFromSheet(song) {
        openSheet('startFrom', function (sheet) {
            sheet.appendChild(h('div', 'sheet-kicker', 'Start ' + state.loaded.name + ' at'));
            sheet.appendChild(h('div', 'sheet-song', song.label));
            var go = bigButton('Play from here', 'primary', function () {
                confirmStartFrom(song);
            }, lib.startNote(state.repeat));
            sheet.appendChild(go);
            sheet.appendChild(cancelButton());
        });
    }

    // FPP is told a row number, not a name, so the playlist is read again right before
    // sending, along with the status. Resolves null, having said why, when either says no.
    async function freshLoaded(song) {
        var loaded = state.loaded;
        closeSheet();
        if (!loaded) {
            return null;
        }
        var fresh;
        try {
            fresh = await readList(loaded.name);
        } catch (e) {
            toast('Could not reach the player. Try again.');
            return null;
        }
        if (!(await poll())) {
            toast('Could not reach the player. Try again.');
            return null;
        }
        var same = lib.sameSong(fresh.data, song);
        if (!same) {
            if (state.loaded === loaded) {
                loaded.list = fresh;
                safeRender();
            }
            toast('That playlist was changed. The list is fresh now, so tap the song again.');
            return null;
        }
        return { list: fresh.data, song: same };
    }

    async function confirmInsert(song, when) {
        var fresh = await freshLoaded(song);
        if (!fresh) {
            return;
        }
        var plan = lib.insertRequest(state.view, fresh.song, when);
        if (!plan.ok) {
            toast(refusal(plan.reason));
            return;
        }
        var wait = lib.waitFor(state.view, fresh.song);
        if (await act(plan.request, when === 'now' ? 'Playing ' + song.label + '…' : song.label + ' is up next.')) {
            state.waiting = wait;
            safeRender();
        }
    }

    async function confirmStartFrom(song) {
        var fresh = await freshLoaded(song);
        if (!fresh) {
            return;
        }
        var plan = lib.startFromRequest(state.view, fresh.list, fresh.song, state.repeat, settings.scheduleProtected);
        if (!plan.ok) {
            toast(refusal(plan.reason));
            return;
        }
        if (await act(plan.request, 'Starting at ' + song.label + '…')) {
            verifyJump(fresh.song, 0, fresh.list);
        }
    }

    // FPP does not say what is waiting, so the page watches what comes on instead.
    function watchWaiting() {
        if (!state.waiting) {
            return;
        }
        var outcome = lib.waitOutcome(state.waiting, state.view);
        if (outcome === 'waiting') {
            return;
        }
        var label = state.waiting.song.label;
        state.waiting = null;
        if (outcome === 'missed') {
            toast('Another request went ahead of ' + label + ', so it did not play. Tap it again to try again.');
        }
    }

    function waitingMoved() {
        if (state.waiting) {
            state.waiting.moved = true;
        }
    }

    function startPlaylist(name) {
        state.selected = name;
        store('playlist', name);
        state.loaded = null;
        state.waiting = null;
        act(lib.startRequest(name, state.repeat, settings.scheduleProtected), 'Starting ' + name + '…');
        safeRender();
    }

    // Start on the bar of a loaded playlist. Over a running show it asks first.
    function startLoaded() {
        var name = state.loaded.name;
        if (state.mode !== 'running') {
            startPlaylist(name);
            return;
        }
        var show = lib.pickerDefault(state.view, 'the show');
        openSheet('jump', function (sheet) {
            sheet.appendChild(h('div', 'sheet-kicker', 'Start'));
            sheet.appendChild(h('div', 'sheet-song', name));
            sheet.appendChild(h('div', 'sheet-notice', 'Stops ' + show + ' now and plays this playlist instead. To add just one song, tap the song.'));
            sheet.appendChild(bigButton('Stop ' + show + ' and start', 'danger', function () {
                closeSheet();
                startPlaylist(name);
            }, lib.startNote(state.repeat)));
            sheet.appendChild(cancelButton());
        });
    }

    // -- picker --

    async function fetchPlaylists() {
        if (state.playlists && Date.now() - state.playlistsAt < 30000) {
            return state.playlists;
        }
        var names = await request({ method: 'GET', url: 'api/playlists' });
        state.playlists = Array.isArray(names) ? names.map(String) : [];
        state.playlistsAt = Date.now();
        return state.playlists;
    }

    function openPickerSheet() {
        var running = state.mode === 'running';
        var pending = state.loaded ? state.loaded.name : (running ? lib.pickerDefault(state.view, '') : idleName());

        openSheet('picker', function (sheet) {
            sheet.appendChild(h('div', 'sheet-title', 'Playlists'));
            if (running) {
                sheet.appendChild(h('div', 'sheet-body',
                    'Load only shows the songs. Start stops ' + lib.pickerDefault(state.view, '') + ' now.'));
            }
            var listBox = h('ul', 'picker-list');
            listBox.appendChild(h('li', 'picker-empty', 'Loading…'));
            sheet.appendChild(listBox);

            var repeat = h('button', 'switch');
            repeat.type = 'button';
            repeat.setAttribute('role', 'switch');
            repeat.appendChild(h('span', '', 'Repeat'));
            repeat.appendChild(h('span', 'toggle'));
            repeat.addEventListener('click', function () {
                state.repeat = !state.repeat;
                store('repeat', state.repeat ? 'on' : 'off');
                paint();
                safeRender();
            });
            sheet.appendChild(repeat);

            var start = bigButton('Start', 'primary', function () {
                if (!pending) {
                    return;
                }
                var name = pending;
                closeSheet();
                startPlaylist(name);
            });
            var load = bigButton('Load', '', function () {
                if (!pending) {
                    return;
                }
                var name = pending;
                closeSheet();
                openLoaded(name);
            }, 'See its songs');
            var choices = h('div', 'load-start');
            choices.appendChild(load);
            choices.appendChild(start);
            sheet.appendChild(choices);
            sheet.appendChild(cancelButton('Close'));

            var next = state.view.next;
            var nextLine = h('div', 'drawer-next');
            if (next) {
                nextLine.appendChild(document.createTextNode('Next scheduled: '));
                nextLine.appendChild(h('strong', '', next.playlist));
                nextLine.appendChild(document.createTextNode(' · ' + next.startText));
            } else {
                nextLine.textContent = 'Nothing is scheduled.';
            }
            sheet.appendChild(nextLine);

            function paint() {
                repeat.setAttribute('aria-checked', state.repeat ? 'true' : 'false');
                var label = running && pending && pending === lib.pickerDefault(state.view, '') ? 'Restart' : 'Start';
                start.textContent = '';
                start.appendChild(h('span', '', label));
                start.appendChild(h('span', 'sub', lib.startNote(state.repeat)));
                start.setAttribute('aria-label', label + (pending ? ' ' + pending : ''));
                load.setAttribute('aria-label', 'Load' + (pending ? ' ' + pending : ''));
                start.disabled = !pending;
                load.disabled = !pending;
                Array.prototype.forEach.call(listBox.querySelectorAll('.pick'), function (button) {
                    var chosen = button.dataset.name === pending;
                    button.classList.toggle('chosen', chosen);
                    button.setAttribute('aria-pressed', chosen ? 'true' : 'false');
                });
            }

            fetchPlaylists().then(function (names) {
                if (state.sheet !== 'picker') {
                    return;
                }
                listBox.textContent = '';
                if (names.length === 0) {
                    listBox.appendChild(h('li', 'picker-empty', 'No playlists found.'));
                }
                names.forEach(function (name) {
                    var li = document.createElement('li');
                    var button = h('button', 'pick');
                    button.type = 'button';
                    button.dataset.name = name;
                    button.appendChild(h('span', '', name));
                    if (running && name === state.view.playlist) {
                        button.appendChild(h('span', 'tag', 'Playing'));
                    }
                    button.addEventListener('click', function () {
                        pending = name;
                        paint();
                    });
                    li.appendChild(button);
                    listBox.appendChild(li);
                });
                paint();
                var chosen = listBox.querySelector('.chosen');
                if (chosen) {
                    chosen.scrollIntoView({ block: 'center' });
                }
            }, function () {
                if (state.sheet === 'picker') {
                    listBox.textContent = '';
                    listBox.appendChild(h('li', 'picker-empty', 'Could not load the playlists.'));
                }
            });
            paint();
        }, el.drawer);
    }

    // ---- buttons -------------------------------------------------------------------------

    el.songs.addEventListener('click', function (event) {
        var button = event.target.closest ? event.target.closest('button.row') : null;
        if (!button) {
            return;
        }
        var row = state.rows[button.dataset.item];
        if (row) {
            onRowTap(row.song);
        }
    });

    el.prevBtn.addEventListener('click', function () { waitingMoved(); act(lib.prevRequest()); });
    el.nextBtn.addEventListener('click', function () { waitingMoved(); act(lib.nextRequest()); });
    el.loadedBack.addEventListener('click', closeLoaded);
    el.loadedStart.addEventListener('click', startLoaded);
    el.stopBtn.addEventListener('click', openStopSheet);
    el.volBtn.addEventListener('click', openVolumeSheet);
    el.playlistBtn.addEventListener('click', openPickerSheet);
    el.menuBtn.addEventListener('click', openPickerSheet);

    // A swipe in from the left edge opens the drawer, and a swipe left closes it. Taps and
    // scrolls are left alone (lib.swipeIntent tells them apart). On an iPhone the very edge
    // can also be the system's own "back" swipe, so the menu button stays the sure way in.
    var swipeStart = null;
    document.addEventListener('touchstart', function (event) {
        var touch = event.touches && event.touches.length === 1 ? event.touches[0] : null;
        swipeStart = touch ? { x: touch.clientX, y: touch.clientY } : null;
    }, { passive: true });
    document.addEventListener('touchend', function (event) {
        var touch = event.changedTouches && event.changedTouches[0];
        var start = swipeStart;
        swipeStart = null;
        if (!start || !touch || (state.sheet && state.sheet !== 'picker')) {
            return;
        }
        var intent = lib.swipeIntent({
            start: start,
            end: { x: touch.clientX, y: touch.clientY },
            open: state.sheet === 'picker'
        });
        if (intent === 'open') {
            openPickerSheet();
        } else if (intent === 'close') {
            closeSheet();
        }
    }, { passive: true });
    document.addEventListener('touchcancel', function () { swipeStart = null; }, { passive: true });

    el.repeatChip.addEventListener('click', function () {
        if (state.mode === 'running') {
            toast('Repeat is set when a playlist starts. It cannot be changed while it plays.');
            return;
        }
        state.repeat = !state.repeat;
        store('repeat', state.repeat ? 'on' : 'off');
        safeRender();
    });

    el.startBtn.addEventListener('click', function () {
        var name = idleName();
        if (!name) {
            return;
        }
        startPlaylist(name);
    });

    // ---- BigButtons shortcuts ----------------------------------------------------------------
    // If the BigButtons plugin is installed and has buttons, show them in a strip above the
    // transport bar. A missing or empty config just leaves the strip hidden.

    // The handle flips the strip down out of the way and back up; the choice is remembered.
    var quickCount = 0;
    function showQuick() {
        var open = store('quick') !== 'closed';
        el.quickToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        el.quick.hidden = !open || quickCount === 0;
    }
    el.quickToggle.addEventListener('click', function () {
        store('quick', store('quick') === 'closed' ? 'open' : 'closed');
        showQuick();
    });

    var quickLockTimer = null;
    function lockQuick() {
        Array.prototype.forEach.call(el.quick.children, function (b) { b.disabled = true; });
        clearTimeout(quickLockTimer);
        quickLockTimer = setTimeout(function () {
            Array.prototype.forEach.call(el.quick.children, function (b) { b.disabled = false; });
        }, lib.QUICK_LOCK_MS);
    }

    function renderQuick(items) {
        el.quick.textContent = '';
        items.forEach(function (item) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'quick-btn';
            b.textContent = item.label;
            var color = lib.quickButtonColor(item.color);
            if (color) {
                b.style.background = color;
                b.style.color = lib.quickButtonInk(color);
                b.style.textShadow = 'none';
            }
            b.addEventListener('click', function () {
                // Confirm at once: FPP may hold the call open until the command finishes.
                toast(item.label + ' sent.');
                lockQuick();
                act(lib.quickButtonRequest(item));
            });
            el.quick.appendChild(b);
        });
        el.quick.style.setProperty('--quick-cols', lib.quickColumns(items.length));
        quickCount = items.length;
        el.quickToggle.hidden = items.length === 0;
        showQuick();
    }

    async function loadQuick() {
        try {
            renderQuick(lib.quickButtons(await request({ method: 'GET', url: 'api/configfile/plugin.fpp-BigButtons.json' })));
        } catch (e) {
            renderQuick([]);
        }
    }

    // ---- go ---------------------------------------------------------------------------------

    safeRender();
    poll();
    loadQuick();
})();
