<?php

# Runs one of the plugin's pages the way FPP's plugin.php does: a top-level
# include_once, with FPP's settings array and the query string in scope. Prints
# whatever the page prints. FPP's own page frame is not added, so a page that
# prints a whole document shows up here as one.
#
#   php run-page.php <plugin root> <page file> <nopage: 0 or 1>

# A test tool, not a page. FPP serves any PHP file in a plugin as a page, so do
# nothing unless the command line is running this. (Here that matters most: it
# includes whatever page it is told to.)
if (PHP_SAPI !== 'cli') {
	return;
}

$root = $argv[1];
$page = $argv[2];

$settings = array('UIStartedPlaylistsProtected' => '0', 'disableAudioVolumeSlider' => '0');
$_GET = array('plugin' => 'fpp-phoneremote', 'page' => $page);
if ($argv[3] === '1') {
	$_GET['nopage'] = '1';
}

include_once $root . '/' . $page;
