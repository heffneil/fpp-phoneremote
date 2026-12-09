<?php
/**
 * Help / about page: the 'help' menu entry (see menu.inc, one entry per area by
 * guideline #9.1), so the address to open, how to put the remote on a home screen,
 * what each control does and the limits all live here. The remote itself is
 * remote.php, which is the 'status' entry. remote.php also shows this page when FPP
 * opens it inside its own page frame.
 */
$prRemote = 'plugin.php?plugin=fpp-phoneremote&page=remote.php&nopage=1';
$prRemoteHref = htmlspecialchars($prRemote, ENT_QUOTES, 'UTF-8');
?>
<div class="container-fluid">
  <h2>Phone Remote</h2>

  <p>
    A big-button remote for the show that is playing. It lists the playlist by song name,
    highlights the song that is on, and keeps Previous, Next, Stop and Volume under your
    thumb. It is one screen with no menus, made to be used one-handed in the dark, standing
    in the yard. It follows the phone's light or dark setting: set the phone to dark (or to
    switch at sunset) and the remote will not blind you.
  </p>

  <h3>Open it on your phone</h3>
  <p>
    <a class="buttons btn-success" href="<?= $prRemoteHref ?>">Open the remote</a>
  </p>
  <p>
    On the phone, open this address in its browser. The phone has to be on the same network as
    this player.
  </p>
  <p>
    <code id="prAddress">http://(this player's address)/<?= $prRemoteHref ?></code>
  </p>
  <script>
    (function () {
      var out = document.getElementById('prAddress');
      var link = document.createElement('a');
      link.href = <?= json_encode($prRemote, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;
      if (out && link.href) {
        out.textContent = link.href;
      }
    })();
  </script>

  <h3>Put it on the home screen</h3>
  <p>
    Added to the home screen it opens full screen, like an app, without the browser's address
    bar.
  </p>
  <ul>
    <li><strong>iPhone / iPad (Safari)</strong> &mdash; tap Share, then <em>Add to Home Screen</em>.</li>
    <li><strong>Android (Chrome)</strong> &mdash; open the &#8942; menu, then <em>Add to Home screen</em>
        (or <em>Install app</em>).</li>
  </ul>

  <h3>The screen</h3>
  <ul>
    <li><strong>Header</strong> &mdash; the playlist's name, with a state pill (<em>Playing</em>,
        <em>Stopping after this song</em>, <em>Stopping after this loop</em>, <em>Idle</em> or
        <em>Offline</em>) and the Repeat setting. Tap the name to choose another playlist.</li>
    <li><strong>Now playing</strong> &mdash; the song, the time left, and a progress bar.</li>
    <li><strong>The list</strong> &mdash; the songs by name. The current one is lit, songs already
        played are dimmed, and the list keeps the current song in view. If you scroll away, a
        <em>Now playing</em> pill brings you back. The file extension and any tag repeated on every
        name are dropped. Entries that are not songs (commands, pauses) are not listed.</li>
    <li><strong>Bottom bar</strong> &mdash; <em>Previous</em>, <em>Next</em>, <em>Stop</em> and the
        volume. Previous and Next are the same commands as on Status/Control.</li>
    <li>When nothing is playing you get a big <em>Start</em> button for the playlist you used last,
        and the next scheduled one, if there is one.</li>
  </ul>

  <h3>Stopping</h3>
  <p>The Stop button opens three choices, so the one you want is never a slip of the thumb away.</p>
  <ul>
    <li><strong>Stop after this song</strong> &mdash; finishes the song that is playing, then stops.</li>
    <li><strong>Stop after this loop</strong> &mdash; plays to the end of the playlist, then stops.</li>
    <li><strong>Stop now</strong> &mdash; ends the show on the spot, so it has to be pressed and
        <em>held for one second</em>. A tap does nothing.</li>
  </ul>

  <h3>Jumping to a song</h3>
  <p>
    Tap any song in the list. A sheet names the song and asks first (<em>Play this now</em>), so
    a scroll that ends on a row cannot jump the show. The song that was playing is cut off, and
    the show carries on from the new song through the rest of the playlist.
  </p>
  <ul>
    <li>The page moves within the playlist that is already running, with the same Repeat
        setting it is running with, so FPP treats it as a jump rather than a fresh start. A
        couple of seconds later the page checks that the song you tapped did come on, and tells
        you if it did not.</li>
    <li>If a stop is waiting, the sheet says so: a jump cancels a stop you pressed, but a stop
        the schedule asked for will still happen.</li>
    <li>A song in the playlist's ending (its lead-out) finishes the show when it is done, and the
        sheet says so.</li>
    <li>Jumping is switched off for playlists that play in random order, because the list order
        is not the play order. A playlist that nests another playlist works; if the inner one
        cannot be read, jumping is off for that playlist rather than guessed.</li>
  </ul>

  <h3>Starting a playlist</h3>
  <p>
    The playlist name opens the list of playlists. Pick one, choose whether it repeats, and press
    Start. Starting another playlist while one plays stops the first one now.
  </p>
  <ul>
    <li>A playlist started here is a <strong>manual start</strong>. It has no scheduled end, so with
        Repeat on it <em>runs until you stop it</em>; with Repeat off it plays once and stops.
        The button says which.</li>
    <li>Repeat is decided when a playlist starts. It cannot be changed while the playlist
        plays.</li>
    <li>If <em>Protect UI-Started Playlists from Schedule Override</em> is on in FPP's settings, the
        playlists you start here are protected too, exactly like ones started from the Status page.</li>
  </ul>

  <h3>Volume</h3>
  <p>
    The Vol button opens big minus and plus buttons that move the volume five at a time. The
    button is not shown if <em>Disable Volume Slider</em> is on in FPP's settings.
  </p>

  <h3>Good to know</h3>
  <ul>
    <li><strong>Try the jump before you lean on it.</strong> Run a playlist on a quiet evening,
        tap a song or two and watch the show carry on, before using it in front of an audience.
        Stopping, Previous, Next, volume and starting are the same commands FPP's own page sends.</li>
    <li><strong>The phone's screen still sleeps.</strong> A web page can only keep a phone awake over
        https, and this player is plain http. Set the phone's auto-lock to a longer time, or tap
        it now and then. The page stops asking the player for updates while it is hidden, and picks up
        again when you come back.</li>
    <li>It asks the player for the status once a second while it is open, and backs off if the player
        does not answer. After two misses it says the player is offline, and recovers on its own.</li>
    <li>Nothing leaves this network. The page loads no outside fonts, scripts or images. The only
        thing the phone remembers is the last playlist you picked and your Repeat choice, in its own
        browser storage.</li>
    <li>Needs FPP 10.</li>
  </ul>

  <h3>Source and license</h3>
  <p>
    <a href="https://github.com/heffneil/fpp-phoneremote">github.com/heffneil/fpp-phoneremote</a>
  </p>
  <p>
    Copyright &copy; 2026 heffneil. Released under the GNU General Public License, version 2
    &mdash; the same license as Falcon Player itself. Distributed with no warranty of any kind.
  </p>
</div>
