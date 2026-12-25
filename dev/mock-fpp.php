<?php
/**
 * Off-device stand-in for FPP, for building and checking the Phone Remote page
 * without going near a real player.
 *
 *   php -S 127.0.0.1:8150 dev/mock-fpp.php        (from the plugin root)
 *   open http://127.0.0.1:8150/plugin.php?plugin=fpp-phoneremote&page=remote.php&nopage=1
 *
 * It serves the plugin the way FPP's plugin.php does, and answers the /api routes
 * the page uses from a small player simulator. The simulator follows FPP's own
 * rules where they decide what the page has to get right:
 *   - every playlist entry takes a position, songs or not;
 *   - a nested "playlist" entry is replaced by that playlist's entries, in place;
 *   - starting at an item drops the entries in front of it (counted in the file's
 *     own entries, before nesting is expanded), and index/count are then relative
 *     to what is left;
 *   - "Start Playlist At Item" jumps in place only when that playlist is already
 *     running with the same repeat setting; otherwise it stops and reloads;
 *   - a playlist inserted for one item holds only that item, names the playlist it
 *     goes back to in breadcrumbs, and "Stop Now" ends only the insert;
 *   - one insert can wait for the current item to end, and a later one replaces it;
 *     Insert Playlist Immediate pauses the current item and resumes it afterwards.
 *
 * It is a model of those rules, not FPP. It proves the page sends what it should
 * and draws what it is given; it does not prove what a real player does.
 *
 * Control routes (not FPP's):
 *   /requests                      what the page sent; status polls are only counted
 *   /reset                         back to idle, empty log, default settings
 *   /scenario?name=NAME            playing | idle | stopping | random | hostile | trimmed | request
 *                                  optional &advance=SECONDS to move into the show
 *   /tick?seconds=N                move the simulated clock forward
 *   /settings?UIStartedPlaylistsProtected=1&disableAudioVolumeSlider=1
 *   /down?on=1                     make /api answer 503, to see the page cope
 *   /era?name=NAME                 which FPP to pretend to be, for the routes that change state:
 *                                    current  (default) 10.3 and later: GET and POST both work
 *                                    old      before 10.3: no POST form of the stop routes (404)
 *                                    eleven   FPP 11: a GET to those routes answers 405
 */

namespace PhoneRemoteMock;

// FPP serves any PHP file in a plugin as a page, and installs the whole repository,
// so this file is reachable on a real player. It runs only under PHP's own built-in
// server, as above. The namespace is for the functions below: PHP declares them
// before it runs anything, so the check cannot stop that, but in their own namespace
// they cannot collide with FPP's.
if (PHP_SAPI !== 'cli-server') {
    return;
}

$ROOT = dirname(__DIR__);
$STATE_DIR = __DIR__ . '/.state';
@mkdir($STATE_DIR . '/plugins', 0777, true);
// FPP finds a plugin by its repoName, not by the folder it was cloned into.
if (!file_exists($STATE_DIR . '/plugins/fpp-phoneremote')) {
    @symlink($ROOT, $STATE_DIR . '/plugins/fpp-phoneremote');
}
$pluginDirectory = $STATE_DIR . '/plugins';

// ---- playlists ---------------------------------------------------------------

function e_cmd($name)
{
    return ['type' => 'command', 'enabled' => 1, 'playOnce' => 0, 'command' => $name, 'args' => []];
}
function e_both($name)
{
    return ['type' => 'both', 'enabled' => 1, 'playOnce' => 0, 'sequenceName' => $name . '.fseq', 'mediaName' => $name . '.mp3'];
}
function e_seq($name)
{
    return ['type' => 'sequence', 'enabled' => 1, 'playOnce' => 0, 'sequenceName' => $name . '.fseq'];
}
function e_media($name)
{
    return ['type' => 'media', 'enabled' => 1, 'playOnce' => 0, 'mediaName' => $name . '.mp3'];
}
function e_pause($seconds)
{
    return ['type' => 'pause', 'enabled' => 1, 'playOnce' => 0, 'duration' => $seconds];
}
function e_nested($name)
{
    return ['type' => 'playlist', 'enabled' => 1, 'playOnce' => 0, 'name' => $name];
}

function playlists()
{
    // Generic names only. "VND - " plays the part of a vendor tag that repeats.
    return [
        'Show' => [
            'name' => 'Show', 'repeat' => 0, 'loopCount' => 0, 'random' => 0,
            'leadIn' => [e_cmd('Radio Stop'), e_both('VND - Opening Fanfare')],
            'mainPlaylist' => [
                e_both('VND - Jingle Rock'),
                e_both('VND - Snow Fall'),
                e_pause(3),
                e_both('VND - Quiet Night'),
                e_both('In-Between Snow'),
                e_both('VND - Frost'),
                e_both('In-Between Snow'),
                e_both('Carol of the Bells'),
                e_both('A Very Long Song Name That Goes On And On And Needs To Wrap Onto A Second Line - Extended Dance Mix (2024) [Official]'),
                e_both('VND - Winter Wonderland'),
                e_seq('Silent Night'),
                e_media('Ave Maria'),
            ],
            'leadOut' => [e_cmd('Radio Start'), e_nested('Twinkle')],
        ],
        'Twinkle' => [
            'name' => 'Twinkle', 'repeat' => 0, 'loopCount' => 0, 'random' => 0,
            'mainPlaylist' => [e_seq('Twinkle White 1'), e_seq('Twinkle White 2'), e_seq('Twinkle White 3')],
        ],
        'Night 5' => [
            'name' => 'Night 5', 'repeat' => 0, 'loopCount' => 0, 'random' => 0,
            'leadIn' => [e_cmd('Radio Stop')],
            'mainPlaylist' => [e_both('Candle Song'), e_both('Dreidel Dance')],
        ],
        'Random Mix' => [
            'name' => 'Random Mix', 'repeat' => 0, 'loopCount' => 0, 'random' => 1,
            'mainPlaylist' => [e_both('Mix One'), e_both('Mix Two'), e_both('Mix Three'), e_both('Mix Four'), e_both('Mix Five')],
        ],
        'Requests' => [
            'name' => 'Requests', 'repeat' => 0, 'loopCount' => 0, 'random' => 0,
            'mainPlaylist' => [
                e_both('VND - Jingle Rock'), e_both('VND - Snow Fall'), e_both('VND - Quiet Night'),
                e_both('Carol of the Bells'), e_both('VND - Frost'), e_seq('Silent Night'),
            ],
        ],
        'Solo' => [
            'name' => 'Solo', 'repeat' => 0, 'loopCount' => 0, 'random' => 0,
            'mainPlaylist' => [e_both('Only Song')],
        ],
        // Names that try to be markup. The page must show them as text.
        'Hostile "><script>window.__xss = 1</script>' => [
            'name' => 'Hostile "><script>window.__xss = 1</script>', 'repeat' => 0, 'loopCount' => 0, 'random' => 0,
            'mainPlaylist' => [
                e_both('<img src=x onerror="window.__xss=1">'),
                e_both('</span><b id="injected">bold</b>'),
                e_both('Plain Song'),
            ],
        ],
    ];
}

function playlistByName($name)
{
    $all = playlists();
    return isset($all[$name]) ? $all[$name] : null;
}

// ---- how FPP loads a playlist --------------------------------------------------

// Playlist::LoadJSONIntoPlaylist: entries go into one section; a nested playlist's
// own sections are all appended to that same section.
function flattenInto(array &$part, array $entries, $startPos, &$maxEntries, &$depth, $section)
{
    for ($c = $startPos; $c < count($entries) && $maxEntries > 0; $c++) {
        $entry = $entries[$c];
        if ($entry['type'] === 'playlist') {
            $depth++;
            if ($depth < 5) {
                $sub = playlistByName($entry['name']);
                $tmp = 999999;
                if ($sub !== null) {
                    foreach (['leadIn', 'mainPlaylist', 'leadOut'] as $s) {
                        if (isset($sub[$s])) {
                            flattenInto($part, $sub[$s], 0, $tmp, $depth, $section);
                        }
                    }
                }
            }
            $depth--;
        } else {
            $entry['section'] = $section;
            $part[] = $entry;
            $maxEntries--;
        }
    }
}

// Playlist::Load. $startPos is 0-based and counts the file's own entries (nested
// playlists not yet expanded); -1 loads everything.
function loadEntries(array $pl, $startPos)
{
    $leadIn = [];
    $main = [];
    $leadOut = [];
    $max = 999999;
    $orig = 0;
    $depth = 0;
    if (!empty($pl['leadIn'])) {
        $sp = $startPos >= 0 ? $startPos : 0;
        if ($sp < count($pl['leadIn'])) {
            flattenInto($leadIn, $pl['leadIn'], $sp, $max, $depth, 'leadIn');
        }
        $orig += count($pl['leadIn']);
    }
    if (!empty($pl['mainPlaylist'])) {
        $sp = ($startPos >= 0 && $startPos > $orig) ? $startPos - $orig : 0;
        if ($sp < count($pl['mainPlaylist'])) {
            flattenInto($main, $pl['mainPlaylist'], $sp, $max, $depth, 'main');
        }
        $orig += count($pl['mainPlaylist']);
    }
    if (!empty($pl['leadOut'])) {
        $sp = ($startPos >= 0 && $startPos > $orig) ? $startPos - $orig : 0;
        if ($sp < count($pl['leadOut'])) {
            flattenInto($leadOut, $pl['leadOut'], $sp, $max, $depth, 'leadOut');
        }
    }
    if (!empty($pl['random']) && $startPos <= 0) {
        shuffle($main);
    }
    return array_merge($leadIn, $main, $leadOut);
}

// ---- the player ----------------------------------------------------------------

function defaultState()
{
    return [
        'status' => 'idle',        // idle | playing | stopping | stoppingAfterLoop
        'playlist' => '',
        'entries' => [],
        'pos' => 0,
        'repeat' => 0,
        'entryStart' => 0.0,
        'parent' => null,          // the playlist an insert goes back to
        'insert' => null,          // the one insert waiting for the current item to end
        'stop' => null,            // null | song | loop
        'volume' => 43,
        'skew' => 0.0,             // seconds added to the real clock by /tick
        'down' => false,
        'era' => 'current',        // current | old | eleven, see /era above
        'settings' => ['UIStartedPlaylistsProtected' => '0', 'disableAudioVolumeSlider' => '0'],
        'next' => ['playlist' => 'Night 5', 'start_time' => 'Tue Dec  8 @ 05:00 PM - (Everyday)'],
        'polls' => 0,
        'log' => [],
    ];
}

function stateFile()
{
    return __DIR__ . '/.state/player.json';
}

function withState($fn)
{
    $lock = fopen(__DIR__ . '/.state/player.lock', 'c');
    flock($lock, LOCK_EX);
    $file = stateFile();
    $state = is_readable($file) ? json_decode(file_get_contents($file), true) : null;
    if (!is_array($state)) {
        $state = defaultState();
    }
    $result = $fn($state);
    file_put_contents($file, json_encode($state));
    flock($lock, LOCK_UN);
    fclose($lock);
    return $result;
}

function simNow($state)
{
    return microtime(true) + $state['skew'];
}

function isRunning($state)
{
    return in_array($state['status'], ['playing', 'stopping', 'stoppingAfterLoop'], true);
}

function setIdle(&$state)
{
    $state['status'] = 'idle';
    $state['playlist'] = '';
    $state['entries'] = [];
    $state['pos'] = 0;
    $state['repeat'] = 0;
    $state['stop'] = null;
    $state['parent'] = null;
    $state['insert'] = null;
}

// Playlist::SetIdle: an insert hands back to its parent, which carries on with its
// next item. Anything else goes idle.
function endLevel(&$state, $t)
{
    $parent = $state['parent'];
    if ($parent === null || $state['stop'] === 'song') {
        setIdle($state);
        return;
    }
    $elapsed = isset($parent['pausedAt']) ? $parent['pausedAt'] : null;
    unset($parent['pausedAt']);
    $state = array_merge($state, $parent);
    if ($elapsed !== null) {
        $state['entryStart'] = $t - $elapsed;   // Insert Playlist Immediate: pick up where it paused
        return;
    }
    finishEntry($state, $t);
}

// The insert commands with the same start and end item (1-based). After Current waits
// for the item to end (see finishEntry); Immediate passes how far the current item had
// got, which is where it resumes. An insert that takes over from one that is ending
// inherits its parent, as SwitchToInsertedPlaylist does.
function insertItem(&$state, $name, $item, $t, $pausedAt = null)
{
    $ending = $state['parent'] !== null && $pausedAt === null && $state['pos'] + 1 >= count($state['entries']);
    if (!$ending) {
        $level = ['playlist' => $state['playlist'], 'entries' => $state['entries'], 'pos' => $state['pos'], 'repeat' => $state['repeat'], 'parent' => $state['parent']];
        if ($pausedAt !== null) {
            $level['pausedAt'] = $pausedAt;
        }
        $state['parent'] = $level;
    }
    $state['insert'] = null;
    $state['playlist'] = $name;
    $state['entries'] = array_slice(loadEntries(playlistByName($name), $item - 1), 0, 1);
    $state['pos'] = 0;
    $state['repeat'] = 0;
    $state['entryStart'] = $t;
}

function entrySeconds($entry)
{
    if ($entry['type'] === 'pause') {
        return (int) $entry['duration'];
    }
    if ($entry['type'] === 'command') {
        return 1;
    }
    $name = isset($entry['sequenceName']) ? $entry['sequenceName'] : $entry['mediaName'];
    return 120 + (crc32($name) % 90);
}

// Playlist::PlayImpl. $position is 0-based; -1 means "from the start".
function play(&$state, $name, $position, $repeat, $t)
{
    $pl = playlistByName($name);
    if ($pl === null) {
        return 'unknown-playlist';
    }
    if (isRunning($state) && $state['parent'] === null && $state['playlist'] === $name && $repeat === $state['repeat'] && $position >= 0 && !empty($state['entries'])) {
        // Already running with the same repeat: jump inside what is loaded.
        $total = count($state['entries']);
        $state['pos'] = $position >= $total ? 0 : $position;
        $state['entryStart'] = $t;
        $state['status'] = 'playing';
        $state['stop'] = null;
        return 'in-place';
    }
    $state['parent'] = null;
    $state['insert'] = null;
    $state['playlist'] = $name;
    $state['entries'] = loadEntries($pl, $position);
    $state['pos'] = 0;
    $state['repeat'] = $repeat;
    $state['entryStart'] = $t;
    $state['status'] = 'playing';
    $state['stop'] = null;
    return 'reload';
}

function sectionStart($entries, $section)
{
    foreach ($entries as $i => $e) {
        if ($e['section'] === $section) {
            return $i;
        }
    }
    return null;
}

function finishEntry(&$state, $tEnd)
{
    if ($state['stop'] === 'song') {
        setIdle($state);
        return;
    }
    if ($state['insert'] !== null) {
        insertItem($state, $state['insert']['name'], $state['insert']['item'], $tEnd);
        return;
    }
    $entries = $state['entries'];
    $count = count($entries);
    $next = $state['pos'] + 1;
    $leadOutStart = sectionStart($entries, 'leadOut');
    $mainStart = sectionStart($entries, 'main');
    $endOfMain = $leadOutStart === null ? $count : $leadOutStart;
    if ($next === $endOfMain && $state['repeat'] && $mainStart !== null && $state['stop'] !== 'loop') {
        $next = $mainStart;
    }
    if ($next >= $count) {
        endLevel($state, $tEnd);
        return;
    }
    $state['pos'] = $next;
    $state['entryStart'] = $tEnd;
}

// "Next Playlist Item" and "Prev Playlist Item" while a playlist runs. False for a
// command name the mock does not know; true otherwise, including when idle (FPP
// answers OK and does nothing).
function stepItem(&$state, $name, $t)
{
    if (!isRunning($state)) {
        return true;
    }
    $to = $name === 'Next Playlist Item' ? $state['pos'] + 1 : ($name === 'Prev Playlist Item' ? max(0, $state['pos'] - 1) : null);
    if ($to === null) {
        return false;
    }
    if ($to >= count($state['entries'])) {
        endLevel($state, $t);
    } else {
        $state['pos'] = $to;
        $state['entryStart'] = $t;
    }
    return true;
}

function advance(&$state, $t)
{
    for ($guard = 0; isRunning($state) && $guard < 5000; $guard++) {
        if (!isset($state['entries'][$state['pos']])) {
            setIdle($state);
            return;
        }
        $end = $state['entryStart'] + entrySeconds($state['entries'][$state['pos']]);
        if ($t < $end) {
            return;
        }
        finishEntry($state, $end);
    }
}

function clock($seconds)
{
    $seconds = max(0, (int) $seconds);
    return sprintf('%02d:%02d', intdiv($seconds, 60), $seconds % 60);
}

function statusJson($state, $t)
{
    $names = ['idle' => 'idle', 'playing' => 'playing', 'stopping' => 'stopping gracefully', 'stoppingAfterLoop' => 'stopping gracefully after loop'];
    $out = [
        'fppd' => 'running',
        'status' => $state['status'] === 'idle' ? 0 : 1,
        'status_name' => $names[$state['status']],
        'volume' => $state['volume'],
        'repeat_mode' => $state['status'] === 'idle' ? '0' : $state['repeat'],
        'random' => 0,
        'current_playlist' => ['playlist' => '', 'index' => '0', 'count' => '0', 'type' => '', 'description' => ''],
        'current_sequence' => '',
        'current_song' => '',
        'seconds_played' => '0',
        'seconds_elapsed' => '0',
        'seconds_remaining' => '0',
        'time_elapsed' => '00:00',
        'time_remaining' => '00:00',
        'next_playlist' => $state['next'],
    ];
    if (isRunning($state) && isset($state['entries'][$state['pos']])) {
        if ($state['parent'] !== null) {
            for ($up = $state['parent'], $names = []; $up !== null; $up = $up['parent']) {
                array_unshift($names, $up['playlist']);
            }
            $out['breadcrumbs'] = $names;
        }
        $entry = $state['entries'][$state['pos']];
        $length = entrySeconds($entry);
        $elapsed = max(0, min($length, (int) floor($t - $state['entryStart'])));
        $out['current_playlist'] = [
            'playlist' => $state['playlist'],
            'index' => (string) ($state['pos'] + 1),
            'count' => (string) count($state['entries']),
            'type' => $entry['type'],
            'description' => '',
        ];
        $out['current_sequence'] = isset($entry['sequenceName']) ? $entry['sequenceName'] : '';
        $out['current_song'] = isset($entry['mediaName']) ? $entry['mediaName'] : '';
        $out['seconds_played'] = (string) $elapsed;
        $out['seconds_elapsed'] = (string) $elapsed;
        $out['seconds_remaining'] = (string) ($length - $elapsed);
        $out['time_elapsed'] = clock($elapsed);
        $out['time_remaining'] = clock($length - $elapsed);
    }
    return $out;
}

// ---- helpers for the routes ----------------------------------------------------

function respondJson($data, $code = 200)
{
    http_response_code($code);
    header('Content-Type: application/json');
    echo json_encode($data);
    exit;
}

function logRequest(&$state, $method, $uri, $body, $note = null)
{
    $line = ['method' => $method, 'uri' => $uri];
    if ($body !== null) {
        $line['body'] = $body;
    }
    if ($note !== null) {
        $line['result'] = $note;
    }
    $state['log'][] = $line;
    $state['log'] = array_slice($state['log'], -200);
}

function scenario(&$state, $name, $advanceSeconds)
{
    // The settings and the era are which FPP this is pretending to be, not what it is
    // playing, so a new scenario keeps them.
    $state = array_merge(defaultState(), ['settings' => $state['settings'], 'era' => $state['era'], 'log' => $state['log']]);
    $now = microtime(true);
    switch ($name) {
        case 'playing':
            play($state, 'Show', -1, 1, $now);
            break;
        case 'stopping':
            play($state, 'Show', -1, 1, $now);
            $state['status'] = 'stopping';
            $state['stop'] = 'song';
            break;
        case 'random':
            play($state, 'Random Mix', -1, 1, $now);
            break;
        case 'hostile':
            play($state, 'Hostile "><script>window.__xss = 1</script>', -1, 1, $now);
            break;
        case 'trimmed':
            // Started at file item 6 (the third main entry) the way FPP's own page can.
            play($state, 'Show', 5, 1, $now);
            break;
        case 'request':
            // A viewer asked for item 5 of Requests while Show was playing.
            play($state, 'Show', -1, 1, $now);
            $state['pos'] = 3;
            insertItem($state, 'Requests', 5, $now);
            break;
        case 'idle':
        default:
            break;
    }
    if ($advanceSeconds > 0) {
        $state['skew'] += $advanceSeconds;
        advance($state, simNow($state));
    }
}

// ---- routing -----------------------------------------------------------------

$method = $_SERVER['REQUEST_METHOD'];
$uri = $_SERVER['REQUEST_URI'];
$path = rawurldecode(parse_url($uri, PHP_URL_PATH));
$rawBody = file_get_contents('php://input');
$body = ($rawBody !== '' && $rawBody !== false) ? json_decode($rawBody, true) : null;

if ($path === '/reset') {
    withState(function (&$s) { $s = defaultState(); });
    respondJson(['ok' => true]);
}

if ($path === '/requests') {
    $out = withState(function (&$s) { return ['polls' => $s['polls'], 'requests' => $s['log'], 'state' => ['status' => $s['status'], 'playlist' => $s['playlist'], 'pos' => $s['pos'], 'count' => count($s['entries']), 'repeat' => $s['repeat'], 'volume' => $s['volume']]]; });
    respondJson($out);
}

if ($path === '/scenario') {
    $name = isset($_GET['name']) ? $_GET['name'] : 'idle';
    $adv = isset($_GET['advance']) ? (float) $_GET['advance'] : 0;
    withState(function (&$s) use ($name, $adv) { scenario($s, $name, $adv); $s['log'] = []; });
    respondJson(['ok' => true, 'scenario' => $name]);
}

if ($path === '/tick') {
    $sec = isset($_GET['seconds']) ? (float) $_GET['seconds'] : 0;
    withState(function (&$s) use ($sec) { $s['skew'] += $sec; });
    respondJson(['ok' => true]);
}

if ($path === '/settings') {
    withState(function (&$s) { foreach (['UIStartedPlaylistsProtected', 'disableAudioVolumeSlider'] as $k) { if (isset($_GET[$k])) { $s['settings'][$k] = (string) $_GET[$k]; } } });
    respondJson(['ok' => true]);
}

// A BigButtons config like a real board's, so the shortcut strip can be seen in the simulator.
if ($path === '/api/configfile/plugin.fpp-BigButtons.json') {
    respondJson([['title' => 'Messages', 'buttons' => [
        ['description' => 'PLEASE PULL FORWARD', 'color' => '#2faee0', 'command' => 'Announcement Assistant - Play', 'args' => ['0'], 'multisyncCommand' => false],
        ['description' => 'IN BETWEEN', 'color' => '#ff8800', 'command' => 'Announcement Assistant - Play', 'args' => ['1'], 'multisyncCommand' => false],
        ['description' => 'Lights Off', 'color' => '#222222', 'command' => 'Stop Gracefully', 'args' => [], 'multisyncCommand' => false],
    ]]]);
}

if ($path === '/down') {
    $on = !empty($_GET['on']);
    withState(function (&$s) use ($on) { $s['down'] = $on; });
    respondJson(['ok' => true, 'down' => $on]);
}

if ($path === '/era') {
    $era = isset($_GET['name']) ? $_GET['name'] : 'current';
    if (!in_array($era, ['current', 'old', 'eleven'], true)) {
        respondJson(['ok' => false, 'error' => 'name must be current, old or eleven'], 400);
    }
    withState(function (&$s) use ($era) { $s['era'] = $era; });
    respondJson(['ok' => true, 'era' => $era]);
}

if (strpos($path, '/api/') === 0) {
    $api = substr($path, 5);

    $result = withState(function (&$state) use ($method, $uri, $api, $body) {
        if ($state['down']) {
            return [503, ['error' => 'mock player is down']];
        }
        $t = simNow($state);
        advance($state, $t);

        if ($api === 'fppd/status') {
            $state['polls']++;
            return [200, statusJson($state, $t)];
        }
        if ($api === 'playlists') {
            return [200, array_keys(playlists())];
        }
        if (strpos($api, 'playlist/') === 0) {
            $pl = playlistByName(substr($api, 9));
            return $pl === null ? [404, ['error' => 'no such playlist']] : [200, $pl];
        }
        if ($api === 'system/volume') {
            if ($method === 'POST') {
                $v = isset($body['volume']) ? (int) $body['volume'] : null;
                if ($v === null || $v < 0 || $v > 100) {
                    logRequest($state, $method, $uri, $body, 'rejected');
                    return [400, ['error' => 'bad volume']];
                }
                $state['volume'] = $v;
                logRequest($state, $method, $uri, $body);
                return [200, ['status' => 'OK']];
            }
            return [200, ['status' => 'OK', 'volume' => $state['volume']]];
        }
        // How an FPP of each era treats the routes that change state (see /era).
        $stopRoute = in_array($api, ['playlists/stop', 'playlists/stopgracefully', 'playlists/stopgracefullyafterloop'], true);
        $getCommand = strpos($api, 'command/') === 0 && $method === 'GET';
        if (($stopRoute || $getCommand) && $state['era'] === 'eleven' && $method === 'GET') {
            logRequest($state, $method, $uri, null, 'refused: FPP 11 needs POST');
            return [405, ['error' => 'a GET to a route that changes state is refused']];
        }
        if ($stopRoute && $state['era'] === 'old' && $method === 'POST') {
            logRequest($state, $method, $uri, null, 'refused: no POST route before FPP 10.3');
            return [404, ['error' => 'Not Found']];
        }
        if ($stopRoute) {
            if ($api === 'playlists/stop') {
                endLevel($state, $t);
            } elseif (isRunning($state)) {
                $state['status'] = $api === 'playlists/stopgracefully' ? 'stopping' : 'stoppingAfterLoop';
                $state['stop'] = $api === 'playlists/stopgracefully' ? 'song' : 'loop';
            }
            logRequest($state, $method, $uri, null);
            return [200, ['status' => 'OK']];
        }
        if ($getCommand) {
            if (!stepItem($state, substr($api, 8), $t)) {
                logRequest($state, $method, $uri, null, 'unknown-command');
                return [404, ['error' => 'unknown command']];
            }
            logRequest($state, $method, $uri, null);
            return [200, ['status' => 'OK']];
        }
        if ($api === 'command' && $method === 'POST') {
            $cmd = isset($body['command']) ? $body['command'] : '';
            $args = isset($body['args']) && is_array($body['args']) ? $body['args'] : [];
            if ($cmd === 'Start Playlist At Item' && count($args) >= 1) {
                $item = isset($args[1]) ? (int) $args[1] : 1;
                $repeat = isset($args[2]) && ($args[2] === true || $args[2] === 'true' || $args[2] === 1 || $args[2] === '1') ? 1 : 0;
                $how = play($state, (string) $args[0], $item - 1, $repeat, $t);
                logRequest($state, $method, $uri, $body, $how);
                return $how === 'unknown-playlist' ? [404, ['error' => $how]] : [200, ['status' => 'OK', 'message' => 'Playlist Starting']];
            }
            if (($cmd === 'Insert Playlist After Current' || $cmd === 'Insert Playlist Immediate') && count($args) >= 3 && $args[1] === $args[2]) {
                if (playlistByName((string) $args[0]) === null) {
                    logRequest($state, $method, $uri, $body, 'unknown-playlist');
                    return [200, ['status' => 'OK']];
                }
                if (!isRunning($state)) {
                    play($state, (string) $args[0], (int) $args[1] - 1, 0, $t);
                    $state['entries'] = array_slice($state['entries'], 0, 1);
                } elseif ($cmd === 'Insert Playlist Immediate') {
                    insertItem($state, (string) $args[0], (int) $args[1], $t, $t - $state['entryStart']);
                } else {
                    $state['insert'] = ['name' => (string) $args[0], 'item' => (int) $args[1]];
                }
                logRequest($state, $method, $uri, $body);
                return [200, ['status' => 'OK', 'message' => 'Playlist Inserted']];
            }
            if (($cmd === 'Next Playlist Item' || $cmd === 'Prev Playlist Item') && count($args) === 0) {
                stepItem($state, $cmd, $t);
                logRequest($state, $method, $uri, $body);
                return [200, ['status' => 'OK']];
            }
            logRequest($state, $method, $uri, $body, 'unknown-command');
            return [400, ['error' => 'unknown command']];
        }
        return [404, ['error' => 'not in the mock: ' . $api]];
    });
    respondJson($result[1], $result[0]);
}

if ($path === '/plugin.php') {
    // Settings the way FPP's config.php makes them available to a plugin page.
    $settings = withState(function (&$s) { return $s['settings']; });
    $pluginName = isset($_GET['plugin']) ? htmlspecialchars($_GET['plugin'], ENT_QUOTES, 'UTF-8') : '';
    $wrapped = !isset($_GET['nopage']);

    if ($pluginName === '' || !is_dir($pluginDirectory . '/' . $pluginName)) {
        http_response_code(404);
        echo 'Plugin invalid';
        exit;
    }

    if (!empty($_GET['page'])) {
        $pageName = htmlspecialchars($_GET['page'], ENT_QUOTES, 'UTF-8');
        $pageFile = $pluginDirectory . '/' . $pluginName . '/' . $pageName;
        if (!file_exists($pageFile)) {
            http_response_code(404);
            echo "Error with plugin, requesting a page that doesn't exist: $pluginName/$pageName";
            exit;
        }
        if ($wrapped) {
            $info = json_decode(file_get_contents($pluginDirectory . '/' . $pluginName . '/pluginInfo.json'), true);
            echo '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">';
            echo '<title>' . htmlspecialchars($info['name']) . '</title>';
            echo '<style>body{font-family:system-ui,sans-serif;max-width:56rem;margin:1.5rem auto;padding:0 1rem;line-height:1.5}</style></head><body>';
            echo '<h1 class="title">' . htmlspecialchars($info['name']) . '</h1><div class="pageContent">';
        }
        include_once $pageFile;
        if ($wrapped) {
            echo '</div></body></html>';
        }
        exit;
    }

    if (!empty($_GET['file'])) {
        $file = $pluginDirectory . '/' . $pluginName . '/' . htmlspecialchars($_GET['file'], ENT_QUOTES, 'UTF-8');
        if (!file_exists($file)) {
            http_response_code(404);
            echo "Error with plugin, requesting a file that doesn't exist";
            exit;
        }
        // The same table as FPP's plugin.php, wrong svg type included.
        $types = ['gif' => 'image/gif;', 'png' => 'image/png;', 'svg' => 'image/svg;', 'jpeg' => 'image/jpg;', 'jpg' => 'image/jpg;', 'js' => 'text/javascript;', 'json' => 'application/json;', 'css' => 'text/css;'];
        $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
        header('Content-type: ' . (isset($types[$ext]) ? $types[$ext] : 'text/plain;'));
        readfile($file);
        exit;
    }
    http_response_code(404);
    echo 'Plugin invalid, no main page exists';
    exit;
}

http_response_code(404);
echo 'Not found: ' . htmlspecialchars($path);
