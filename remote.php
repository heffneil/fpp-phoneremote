<?php
/**
 * Phone Remote: the page itself.
 *
 * FPP's plugin.php includes this with nopage=1, so none of FPP's menus or page
 * frame surround it and the whole screen is the remote. Open:
 *
 *   plugin.php?plugin=fpp-phoneremote&page=remote.php&nopage=1
 *
 * Everything the page shows is drawn by assets/app.js from FPP's own API. The only
 * thing PHP adds is two FPP settings the page honours.
 */

// Without nopage=1, FPP has already printed its own page around this one (its menus,
// a heading). That happens when the Plugins page opens the plugin, and the remote is
// a whole page of its own, so printing it here would nest one page inside another.
// Show the page that explains the remote instead, with the button that opens it.
if (!isset($_GET['nopage'])) {
    include __DIR__ . '/about.php';
    return;
}

$prPlugin = 'fpp-phoneremote';
// FPP serves a plugin's files with "Cache-Control: max-age=31536000" (a year), and a file's
// address never changes, so a phone that has the remote cached would keep the CSS and
// JavaScript it first loaded, whatever the plugin is updated to. A short fingerprint of the
// file's content in the address makes an updated file a new address.
$prAsset = function ($path) use ($prPlugin) {
    $sum = @md5_file(__DIR__ . '/' . $path);
    $stamp = $sum === false ? '' : '&v=' . substr($sum, 0, 10);
    return htmlspecialchars('plugin.php?plugin=' . $prPlugin . '&file=' . $path . '&nopage=1' . $stamp, ENT_QUOTES, 'UTF-8');
};

$prSettings = [];
foreach (['UIStartedPlaylistsProtected', 'disableAudioVolumeSlider'] as $prKey) {
    $prSettings[$prKey] = isset($settings[$prKey]) ? (string) $settings[$prKey] : '';
}
$prBoot = json_encode(['settings' => $prSettings], JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
?>
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#15171b" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#f4f5f7" media="(prefers-color-scheme: light)">
<meta name="color-scheme" content="dark light">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Remote">
<link rel="apple-touch-icon" href="<?= $prAsset('assets/icon-180.png') ?>">
<title>Phone Remote</title>
<link rel="stylesheet" href="<?= $prAsset('assets/app.css') ?>">
</head>
<body>

<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
    <symbol id="i-back" viewBox="0 0 24 24"><path d="M20 5v14l-12-7z"/><path d="M4 5v14"/></symbol>
    <symbol id="i-forward" viewBox="0 0 24 24"><path d="M4 5v14l12-7z"/><path d="M20 5v14"/></symbol>
    <symbol id="i-stop" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="2"/></symbol>
    <symbol id="i-volume" viewBox="0 0 24 24"><path d="M15 8a5 5 0 0 1 0 8"/><path d="M17.7 5a9 9 0 0 1 0 14"/><path d="M6 15h-2a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h2l3.5-4.5a.8.8 0 0 1 1.5.5v14a.8.8 0 0 1-1.5.5l-3.5-4.5"/></symbol>
    <symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/></symbol>
    <symbol id="i-chevron" viewBox="0 0 24 24"><path d="M6 9l6 6l6-6"/></symbol>
    <symbol id="i-repeat" viewBox="0 0 24 24"><path d="M4 12v-3a3 3 0 0 1 3-3h13m-3-3l3 3l-3 3"/><path d="M20 12v3a3 3 0 0 1-3 3h-13m3 3l-3-3l3-3"/></symbol>
    <symbol id="i-play" viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></symbol>
    <symbol id="i-minus" viewBox="0 0 24 24"><path d="M5 12h14"/></symbol>
    <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14"/><path d="M5 12h14"/></symbol>
    <symbol id="i-up" viewBox="0 0 24 24"><path d="M12 5v14"/><path d="M18 11l-6-6l-6 6"/></symbol>
    <symbol id="i-down" viewBox="0 0 24 24"><path d="M12 5v14"/><path d="M18 13l-6 6l-6-6"/></symbol>
</svg>

<div class="app" id="app">

    <header class="top">
        <button class="menu" id="menuBtn" type="button" aria-label="Playlists" aria-haspopup="dialog">
            <svg class="ic" aria-hidden="true"><use href="#i-menu"/></svg>
        </button>
        <div class="top-left">
            <button class="title" id="playlistBtn" type="button" aria-haspopup="dialog">
                <span class="title-text" id="playlistName">Phone Remote</span>
                <svg class="ic" aria-hidden="true"><use href="#i-chevron"/></svg>
            </button>
            <div class="state" id="state" aria-live="polite"><span class="dot"></span><span id="stateText">Connecting…</span></div>
        </div>
        <button class="chip" id="repeatChip" type="button" aria-pressed="false">
            <svg class="ic" aria-hidden="true"><use href="#i-repeat"/></svg><span id="repeatText">Repeat</span>
        </button>
    </header>

    <section class="now" id="now" hidden>
        <div class="now-line">
            <div class="now-name" id="nowName"></div>
            <div class="now-left" id="nowLeft"></div>
        </div>
        <div class="bar" id="bar" role="progressbar" aria-label="Song progress" aria-valuemin="0" aria-valuemax="100"><div class="bar-fill" id="barFill"></div></div>
        <div class="up-next" id="upNext" hidden></div>
    </section>

    <main class="body" id="body">
        <div class="loaded" id="loaded" role="region" aria-label="Loaded playlist" hidden>
            <div class="loaded-name"><span class="loaded-kicker">Loaded:</span> <span id="loadedName"></span></div>
            <div class="loaded-note" id="loadedNote"></div>
            <div class="loaded-actions">
                <button class="loaded-btn" id="loadedBack" type="button"></button>
                <button class="loaded-btn quiet" id="loadedStart" type="button">Start</button>
            </div>
        </div>
        <div class="list-wrap" id="listWrap" hidden>
            <div class="list-note" id="listNote" hidden></div>
            <ol class="songs" id="songs" aria-label="Songs in this playlist"></ol>
            <button class="now-pill up" id="nowPill" type="button" hidden>
                <svg class="ic" aria-hidden="true"><use href="#i-up"/></svg><span>Now playing</span>
            </button>
        </div>

        <div class="idle" id="idle" hidden>
            <button class="start" id="startBtn" type="button">
                <svg class="ic" aria-hidden="true"><use href="#i-play"/></svg><span id="startText">Start</span>
            </button>
            <div class="note" id="startNote"></div>
            <div class="next" id="nextUp"></div>
        </div>

        <div class="message" id="message" hidden>
            <div class="message-title" id="messageTitle"></div>
            <div class="message-body" id="messageBody"></div>
        </div>
    </main>

    <button class="quick-toggle" id="quickToggle" type="button" aria-expanded="true" aria-controls="quick" hidden>
        <svg class="ic" aria-hidden="true"><use href="#i-chevron"/></svg><span>Shortcuts</span>
    </button>
    <div class="quick" id="quick" aria-label="Shortcuts from BigButtons" hidden></div>

    <nav class="controls" id="controls" aria-label="Playback controls">
        <button class="ctl" id="prevBtn" type="button"><svg class="ic" aria-hidden="true"><use href="#i-back"/></svg>Previous</button>
        <button class="ctl" id="nextBtn" type="button"><svg class="ic" aria-hidden="true"><use href="#i-forward"/></svg>Next</button>
        <button class="ctl stop" id="stopBtn" type="button"><svg class="ic" aria-hidden="true"><use href="#i-stop"/></svg>Stop</button>
        <button class="ctl" id="volBtn" type="button"><svg class="ic" aria-hidden="true"><use href="#i-volume"/></svg><span id="volText">Vol</span></button>
    </nav>

    <div class="scrim" id="scrim" hidden></div>
    <div class="sheet" id="sheet" role="dialog" aria-modal="true" hidden></div>
    <aside class="drawer" id="drawer" role="dialog" aria-modal="true" aria-label="Playlists" hidden></aside>
    <div class="toast" id="toast" role="status" aria-live="polite" hidden></div>
</div>

<script>window.PHONE_REMOTE = <?= $prBoot ?>;</script>
<script src="<?= $prAsset('assets/lib.js') ?>"></script>
<script src="<?= $prAsset('assets/app.js') ?>"></script>
</body>
</html>
