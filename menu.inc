<?php

# Menu entry for fpp-phoneremote.
#
# PLUGIN_GUIDELINES.md #9.1 allows at most one entry per menu area. The remote
# itself is a full-screen page with no FPP menus around it (it is meant to be
# opened on a phone), so the one entry here is the page that explains it and
# links to it: the address to open, how to put it on a home screen, and what its
# buttons do.

$menuEntries = Array(
	Array(
		'text' => 'Phone Remote',
		'type' => 'status',
		'page' => 'about.php',
		'wrap' => 1
	)
);
