<?php

# Prints, as JSON, what FPP puts in each of its four menus for the plugins found
# in the directory given as the first argument. It calls FPP's own function (see
# fpp-list-plugin-entries.php), so the answer is what FPP would show.
#
#   php fpp-menu-harness.php <a directory that holds the plugin as fpp-phoneremote>

# A test tool, not a page. FPP serves any PHP file in a plugin as a page, so do
# nothing unless the command line is running this.
if (PHP_SAPI !== 'cli') {
	return;
}

$pluginDirectory = $argv[1];
require __DIR__ . '/fpp-list-plugin-entries.php';

$menus = array();
foreach (array('status', 'content', 'output', 'help') as $menu) {
	ob_start();
	list_plugin_entries($menu);
	$menus[$menu] = ob_get_clean();
}
echo json_encode($menus);
