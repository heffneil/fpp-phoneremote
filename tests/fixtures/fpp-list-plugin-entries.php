<?php

# This is FPP's own function for putting a plugin's entries into its menus, copied
# verbatim from FalconChristmas/fpp v10.4, www/menu.inc (GPL-2.0, like this plugin).
# The menu tests run the plugin's menu.inc through it, so they see what FPP
# would print. FPP only shows what menu.inc PRINTS: an array alone shows nothing.

# A test tool, not a page. FPP serves any PHP file in a plugin as a page, and PHP
# declares a top-level function before it runs anything, so the function is declared
# only when the command line is running this. (Declared inside an if, PHP waits.)
if (PHP_SAPI === 'cli') {

function list_plugin_entries($menu)
{
    global $pluginDirectory;
    $menukey = $menu;
    if ($menu == "output") {
        $menukey = "input-output";
    }
    if ($menu && file_exists($pluginDirectory)) {
        $handle = opendir($pluginDirectory);
        if ($handle) {
            $first = 1;
            while (($plugin = readdir($handle)) !== false) {
                if (!in_array($plugin, array('.', '..'))) {
                    // Old naming convention ${MENU}_menu.inc
                    if (file_exists($pluginDirectory . "/" . $plugin . "/" . $menu . "_menu.inc")) {
                        if ($first) {
                            $first = 0;
                            echo '<h6 class="dropdown-header">- - - - - - - Plugins - - - - - - -</h6>';
                        }

                        ob_start();
                        -include_once($pluginDirectory . "/" . $plugin . "/" . $menu . "_menu.inc");
                        $buffer = ob_get_clean();
                        $buffer = str_replace(array("<li>", "</li>", "</li\n>"), "", $buffer);
                        $buffer = str_replace("<a ", "<a class=\"dropdown-item\" ", $buffer);
                        $buffer = str_replace("plugin.php?plugin", "plugin.php?_menu=" . $menukey . "&plugin", $buffer);
                        echo $buffer;
                    }

                    // New single menu.inc file which has some logic in it to display relevant menus.
                    // See the example in the fpp-plugin-Template plugin
                    if (file_exists($pluginDirectory . "/" . $plugin . "/menu.inc")) {
                        ob_start();
                        -include($pluginDirectory . "/" . $plugin . "/menu.inc");
                        $buffer = ob_get_clean();
                        $buffer = str_replace(array("<li>", "</li>"), "", $buffer);
                        $buffer = str_replace("<a ", "<a class=\"dropdown-item\" ", $buffer);
                        $buffer = str_replace("plugin.php?plugin", "plugin.php?_menu=" . $menukey . "&plugin", $buffer);
                        if ($first && !empty($buffer)) {
                            $first = 0;
                            echo '<h6 class="dropdown-header">- - - - - - - Plugins - - - - - - -</h6>';
                        }

                        echo $buffer;
                    }
                }
            }
        }
    }
}

}
