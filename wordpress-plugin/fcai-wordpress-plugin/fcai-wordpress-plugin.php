<?php
/**
 * Plugin Name:       FCAI – First Class AI Interview Integration
 * Plugin URI:        https://jobapp.lk
 * Description:        Connects JobApp.lk to the FCAI central platform (First Class Employment) — create embassy mock interviews, generate secure applicant links, and view status/results.
 * Version:           1.0.0
 * Author:            First Class Employment (Private) Limited
 * Author URI:        https://jobapp.lk
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Requires at least: 5.8
 * Requires PHP:      7.4
 * Text Domain:       fcai
 *
 * @package FCAI
 */

if (!defined('ABSPATH')) {
    exit;
}

define('FCAI_WP_VERSION', '1.0.0');
define('FCAI_WP_DIR', plugin_dir_path(__FILE__));
define('FCAI_WP_URL', plugin_dir_url(__FILE__));

require_once FCAI_WP_DIR . 'includes/class-fcai-api.php';
require_once FCAI_WP_DIR . 'includes/class-fcai-logger.php';
require_once FCAI_WP_DIR . 'admin/class-fcai-admin.php';

register_activation_hook(__FILE__, array('FCAI_WP_Admin', 'activate'));
register_deactivation_hook(__FILE__, array('FCAI_WP_Admin', 'deactivate'));

/**
 * Initialise the admin integration.
 */
function fcai_wp_init() {
    $admin = new FCAI_WP_Admin();
    $admin->hooks();
}
add_action('plugins_loaded', 'fcai_wp_init');
