<?php

# Menu entries for fpp-phoneremote.
#
# $menuEntries says what the plugin offers; the loop at the bottom is what puts it
# in FPP's menus. FPP shows only what this file PRINTS, so an array with no loop
# gives no menu entry at all. The loop is the one from FPP's plugin template.
#
# PLUGIN_GUIDELINES.md #9.1 allows at most one entry per menu area:
#
#   status  Status/Control > Phone Remote. Opens the remote itself, at once, the way
#           a phone sees it, so wrap is 0: none of FPP's menus or page frame around it.
#   help    Help > Phone Remote - Help. The page that explains it: the address to open
#           on a phone, how to put it on a home screen, what its buttons do.
#
# FPP has no way for a plugin to put a button on the Status/Control page itself,
# only in its menus.

$menuEntries = Array(
	Array(
		'text' => 'Phone Remote',
		'type' => 'status',
		'page' => 'remote.php',
		'wrap' => 0
	),
	Array(
		'text' => 'Phone Remote - Help',
		'type' => 'help',
		'page' => 'about.php',
		'wrap' => 1
	)
);

##############################################################################
# Display the menu entries for this plugin.
#
# FPP sets two variables before it includes this file:
# $plugin - the name of the plugin's directory (fpp-phoneremote)
# $menu - the menu area being drawn (status/content/output/help)
foreach ($menuEntries as $entry)
{
	if ($entry['type'] != $menu)
		continue;

	if (preg_match('/^http.?:\/\//', $entry['page']))
	{
		printf("<li><a href='%s' target='_blank'>%s</a></li>\n",
			$entry['page'], $entry['text']);
	}
	else
	{
		$nopage = '';
		if (isset($entry['wrap']) && ($entry['wrap'] == 0))
			$nopage = '&nopage=1';

		printf("<li><a href='plugin.php?plugin=%s&page=%s%s'>%s</a></li>\n",
			$plugin, $entry['page'], $nopage, $entry['text']);
	}
}
?>
