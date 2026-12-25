# fpp-phoneremote

A big-button remote for your phone, for the show FPP is playing.

It lists the playlist by song name, lights the song that is on, and keeps
**Previous**, **Next**, **Stop** and **Volume** under your thumb. Tap any song to
jump to it and the show carries on from there. One screen, no menus. It follows
your phone's light or dark setting, so a phone set to dark does not blind you in
the yard.

<table>
  <tr>
    <td align="center" valign="top" width="33%">
      <img src="https://raw.githubusercontent.com/heffneil/fpp-phoneremote/screenshots/list.png" width="260" alt="The playlist as a list of song names: the song that is playing is lit with a progress bar and the time left, songs already played are dimmed, and Previous, Next, Stop and Volume sit in a bar along the bottom."><br>
      <sub><b>The show.</b> The current song is lit, played songs are dimmed.</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="https://raw.githubusercontent.com/heffneil/fpp-phoneremote/screenshots/jump.png" width="260" alt="Tapping a song opens a sheet that names it, says the song playing now will be stopped and the show will carry on from there, with a Play this now button and a Cancel button."><br>
      <sub><b>Tap a song</b> to jump to it. A sheet asks first.</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="https://raw.githubusercontent.com/heffneil/fpp-phoneremote/screenshots/stop.png" width="260" alt="The Stop sheet offers Stop after this song, Stop after this loop, and Stop now, which has to be pressed and held for one second."><br>
      <sub><b>Stop three ways.</b> Stop now needs a one-second hold.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="33%">
      <img src="https://raw.githubusercontent.com/heffneil/fpp-phoneremote/screenshots/volume.png" width="260" alt="The Volume sheet with large minus and plus buttons around the current level, 43 percent."><br>
      <sub><b>Volume</b> with big minus and plus buttons.</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="https://raw.githubusercontent.com/heffneil/fpp-phoneremote/screenshots/playlists.png" width="260" alt="The playlist picker lists the playlists, marks the one that is playing, and has a Repeat switch and a Restart button that says it runs until you stop it."><br>
      <sub><b>Pick a playlist.</b> The button says what Start will do.</sub>
    </td>
    <td align="center" valign="top" width="33%">
      <img src="https://raw.githubusercontent.com/heffneil/fpp-phoneremote/screenshots/idle.png" width="260" alt="With nothing playing the page shows one large Start button for the playlist, a note that it runs until you stop it, and the next scheduled playlist."><br>
      <sub><b>Nothing playing.</b> One big Start button, and what is scheduled next.</sub>
    </td>
  </tr>
</table>

*The page on a phone-sized screen in its dark look, running against the simulator in
`dev/`, so the songs and playlists are sample data rather than a real show. The pictures live on
the `screenshots` branch, not on `master`: FPP installs a plugin with
`git clone --single-branch`, so pictures kept on `master` would be copied onto
every player for nothing.*

## What it gives you

- **The playlist as a list of names.** The current song is lit, songs already
  played are dimmed, and the list keeps the current song in view. The file
  extension and any vendor tag repeated on every name are dropped. Entries that
  are not songs (commands, pauses) are not listed.
- **Now playing**: the song, the time left, a progress bar, and the state
  (Playing, Stopping after this song, Stopping after this loop, Idle, Offline).
- **A fixed bottom bar**: Previous, Next, Stop, Volume.
- **Your BigButtons shortcuts, above the bar.** If the BigButtons plugin is installed and has
  buttons, they appear in a strip (sharing the full width, scrolling sideways if there are many) just above Previous / Next / Stop, in the colours
  you gave them. Tap one to run its command. Buttons that open a web address or carry a slider
  are left out; use the BigButtons page for those. Phone Remote only reads BigButtons' saved
  buttons and never changes them. The small "Shortcuts" handle above the strip flips it down out of the way and back up, and
  remembers your choice. With no BigButtons, the strip and handle are not shown.
- **A side drawer for playlists.** The menu button at the top left, or a swipe in from the left
  edge, slides out the playlist picker with the Repeat switch, the Start or Restart button and
  the next scheduled playlist. Tap the dimmed page, swipe back left or press Escape to close it.
  The bottom bar is not part of the drawer and stays where it is. On an iPhone the very edge can
  also be the system's own back swipe, so the menu button is the sure way in.
- **Light or dark, to match the phone.** The page follows the phone's own light or
  dark setting and changes when the setting does (a phone set to switch at sunset
  gets both). The colours for text and controls are held to readable contrast in
  both by the tests.
- **Stop with three choices** — after this song, after this loop, or now. *Stop
  now* has to be pressed and held for a second, so it cannot be tapped by
  accident.
- **Tap a song to jump to it**, behind a confirm sheet that names the song. The
  sheet warns if a stop is waiting, or if the song is in the playlist's ending.
  A couple of seconds after a jump the page checks that the right song came on and
  says so if not.
- **Knows when a request is playing.** While a playlist inserted into the show runs (a
  Remote Falcon request, for example), the requested song is lit and a line above the
  list says what the show goes back to. Tapping a song is off until it ends, because FPP
  would replace the show with the request list. *Stop now* says that it ends only the
  request; the other two stops end the show.
- **Load or Start.** Picking a playlist offers both. *Load* only shows its songs and
  sends nothing to the player; a bar says it is not the one playing and has the button
  back to the one that is. Tap a song in it to *play next* (when the song that is on
  ends) or *play now* (the song that is on is paused and picks up again afterwards).
  Either way only that song plays and the show carries on. If something else, such as a
  viewer's request, takes the waiting song's place, the page says so. With nothing
  playing, tapping a song starts the playlist from there.
- **Pick another playlist** from the name in the header, with a Repeat switch. The
  Start button says what it will do: *Runs until you stop it* or *Plays once, then
  stops*.
- **An idle screen** with a big Start button for the playlist you used last and
  the next scheduled one.
- Honours two FPP settings: *Protect UI-Started Playlists from Schedule Override*
  and *Disable Volume Slider*.

There is no Pause button.

## Installing

FPP's Plugin Manager, or by hand into `<mediadir>/plugins/`. Requires **FPP 10**
or later.

**Tested on**

- **FPP 10.4**, a real show player, 2026-12-08: start, Next, tap-to-jump and Stop,
  with the lights and music running. That was before Stop, Previous and Next were
  changed to POST requests (FPP's own docs say POST has been accepted for them
  since 10.3).
- **FPP 10.5** and the **nightly** build (`10.x-master-3470`), 2026-12-09, in FPP's
  official Docker images: the menu entries and Help page, starting a playlist,
  Previous, Next, tap-to-jump, all three Stop choices, switching playlists and
  Volume, with the page looked at in both its dark and its light look (a desktop
  browser set to each). Docker is not a supported FPP platform and has no lights
  or sound, so those were not exercised there.

Then **Status/Control → Phone Remote** (under *Plugins*, at the bottom of that menu)
opens the remote. **Help → Phone Remote - Help** shows the address to open on a phone
and how to put the remote on its home screen. The remote itself is at:

```
http://<your player>/plugin.php?plugin=fpp-phoneremote&page=remote.php&nopage=1
```

The phone has to be on the same network as the player. Nothing is installed on the
phone: it is a web page, and *Add to Home Screen* makes it open full screen.

FPP gives a plugin no way to put a button on the Status/Control page itself, only in
its menus, so the menu entry is as close to it as a plugin can get.

## How it works

The page is plain HTML, CSS and JavaScript, with no outside scripts, fonts or
images. It polls FPP's own API once a second (backing off when the player does not
answer, and stopping while the page is hidden), and sends the same commands the
Status page sends:

| What | Request |
|---|---|
| status | `GET api/fppd/status` |
| playlists | `GET api/playlists`, `GET api/playlist/<name>` |
| previous / next | `POST api/command` with `Prev Playlist Item` or `Next Playlist Item` |
| stop | `POST api/playlists/stopgracefully`, `…/stopgracefullyafterloop`, `…/stop` |
| volume | `POST api/system/volume` |
| start, and jump | `POST api/command` with `Start Playlist At Item` |
| one song from a loaded playlist | `POST api/command` with `Insert Playlist After Current` or `Insert Playlist Immediate` |

Everything that changes anything is a POST. FPP has accepted POST on those routes
since 10.3, and FPP 11 will answer a GET to them with 405 (FPP's own
`docs/DEPRECATED.md`). An FPP older than 10.3 has no POST form of the stop routes;
if one answers a stop with 404 or 405, the page sends that same stop once more as a
GET. Nothing else is ever retried.

FPP serves a plugin's files through `plugin.php` with a one-year cache, so the page
asks for its own stylesheet, scripts and icon with a short fingerprint of each file
on the address (`&v=…`). When a file changes its address changes, and a phone that
has the remote cached picks up the new one the next time the page opens.

### Jumping, and why it is careful

A jump is `Start Playlist At Item`. FPP treats that as a move *within* the running
playlist only if it is the same playlist **and the repeat setting passed matches
the one the playlist is running with**; otherwise it stops and reloads the
playlist as a fresh, manual start. So the page always passes the live repeat
setting back, and it reads the status again immediately before sending.

The position it sends is worked out from FPP's own numbering, which is not the
row number on the screen. FPP counts every entry in the playlist, songs or not,
including commands, pauses and disabled entries; a playlist nested inside another
is expanded in place; and a playlist started at an item has everything before that
item cut off the front. The page rebuilds the same list, checks that the song FPP
reports at the position it computed is the one it expects, and refuses to jump
(and refreshes the list) if it does not match.

Tap-to-jump is switched off for playlists that play in random order, and for a
playlist that nests another one the page cannot read.

A playlist started from this page is a manual start and has no scheduled end.

### One song from a loaded playlist

`Start Playlist At Item` on another playlist stops the running show for good, so a
song picked from a loaded playlist is inserted instead. FPP plays that one row and
goes back to the show, which keeps its scheduled end. The insert commands count rows
of the playlist file, so the page reads the file again right before sending and
refuses if the row now holds another song. FPP keeps one waiting insert, a later one
replaces it, and it does not report which one is waiting; the page therefore watches
what comes on. It refuses while the show is stopping after the current song, because
FPP would drop the insert.

This follows FPP 10.4's source (`Playlist.cpp`, `PlaylistCommands.cpp`) and has been
run against the simulator only, not yet on a real player.

### Status of the jump

The jump logic follows FPP's source (`PlaylistCommands.cpp`, `Playlist.cpp`,
`Player.cpp`), is covered by unit tests, and has been exercised against a
simulated player. It has also been run on a real player (FPP 10.4, 2026-12-08):
each jump landed on the song at the position the page worked out, as fppd's log
shows, and the music switched at once. On FPP 10.5 and the nightly (in Docker,
2026-12-09) a jump to the fourth song of a six-song playlist landed on it. Still
unchecked, and worth watching the first time:

- that a jump during a scheduled playlist leaves the schedule's end time alone;
- that a stop which the *schedule* asked for is still honoured after a jump;
- how the scheduler treats a playlist started by hand over a scheduled one.

Try it on a spare player in player mode, on a quiet evening, before relying on it
in a show.

## Development

No build step, no dependencies. Needs Node (for the tests) and PHP (for the
simulator, and for the menu tests, which are skipped without it).

```bash
npm test
```

runs the unit tests (Node's built-in runner). The logic that decides what the
buttons do lives in `assets/lib.js`, with no DOM, so it is tested directly;
`assets/app.js` is the DOM glue around it. `tests/menu.test.js` runs `menu.inc`
through FPP's own menu function (a copy is in `tests/fixtures/`), because FPP
shows a plugin in its menus only if `menu.inc` prints the entry.
`tests/theme.test.js` checks that the light and dark colour sets cover the same
names, that no colour is written outside them, and that every pair of text and
background, and of control and its background, is readable in both.

To see the page without a player, run the simulator:

```bash
php -S 127.0.0.1:8150 dev/mock-fpp.php
```

and open `http://127.0.0.1:8150/plugin.php?plugin=fpp-phoneremote&page=remote.php&nopage=1`.
It emulates `plugin.php`, the FPP API calls above, and a player that plays through
a playlist, applying FPP's jump rules, so a jump moves the show in it. Control
routes let you change the situation:

| Route | Does |
|---|---|
| `/scenario?name=playing` | `playing`, `idle`, `stopping`, `random`, `hostile`, `trimmed` |
| `/tick?seconds=30` | advance the simulated clock |
| `/settings?UIStartedPlaylistsProtected=1&disableAudioVolumeSlider=1` | change the FPP settings |
| `/down?on=1` | make the player's API answer 503, to see the page cope |
| `/era?name=old` | `current` (default), `old` (before FPP 10.3: no POST form of the stop routes) or `eleven` (FPP 11: a GET that changes state answers 405) |
| `/requests` | what the page has sent |
| `/reset` | back to idle, with an empty log and the default settings |

`dev/make-icons.py` draws `icon.png` and `assets/icon-180.png` (standard library
only: `python3 -I dev/make-icons.py`).

## Privacy

Nothing leaves your network. The page talks only to the player it was loaded from.
The phone's browser remembers the last playlist you picked and your Repeat choice
in its own storage; nothing is stored on the player. The `privacy` block in
`pluginInfo.json` says the same.

## License

Copyright &copy; 2026 heffneil. GNU General Public License, version 2, the same as
Falcon Player itself. See `LICENSE`. No warranty of any kind.
