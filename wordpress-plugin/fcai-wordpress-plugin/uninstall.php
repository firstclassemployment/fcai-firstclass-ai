<?php
/**
 * Uninstall FCAI plugin data.
 *
 * @package FCAI
 */

if (!defined('WP_UNINSTALL_PLUGIN')) {
    exit;
}

delete_option('fcai_wp_api_base');
delete_option('fcai_wp_api_key');
delete_option('fcai_wp_logs');

$role = get_role('fcai_manager');
if ($role) {
    $role->remove_cap('fcai_manage');
    remove_role('fcai_manager');
}
$admin = get_role('administrator');
if ($admin) {
    $admin->remove_cap('fcai_manage');
}
