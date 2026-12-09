<?php

# Prints, as JSON, the $menuEntries array that menu.inc declares. FPP reads that
# array to find a plugin's page (the Plugins page's Open link), so it has to say
# the same thing as what menu.inc prints.
#
#   php menu-entries.php <path to the plugin's menu.inc>

# A test tool, not a page. FPP serves any PHP file in a plugin as a page, so do
# nothing unless the command line is running this.
if (PHP_SAPI !== 'cli') {
	return;
}

# FPP sets these two before it includes a plugin's menu.inc.
$plugin = 'fpp-phoneremote';
$menu = 'none';

ob_start();
include $argv[1];
ob_end_clean();

echo json_encode($menuEntries);
