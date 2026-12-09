<?php
/**
 * Simple ring-buffer logger stored in a WP option (last 100 entries).
 * Secrets are never logged.
 *
 * @package FCAI
 */

if (!defined('ABSPATH')) {
    exit;
}

class FCAI_WP_Logger {

    const OPTION = 'fcai_wp_logs';
    const MAX = 100;

    /**
     * @param string $message Log message (already sanitised by caller).
     */
    public static function log($message) {
        $logs = get_option(self::OPTION, array());
        if (!is_array($logs)) {
            $logs = array();
        }
        $logs[] = array(
            'time'    => gmdate('Y-m-d H:i:s'),
            'user'    => get_current_user_id(),
            'message' => sanitize_text_field($message),
        );
        if (count($logs) > self::MAX) {
            $logs = array_slice($logs, -self::MAX);
        }
        update_option(self::OPTION, $logs, false);
    }

    public static function all() {
        $logs = get_option(self::OPTION, array());
        return is_array($logs) ? array_reverse($logs) : array();
    }

    public static function clear() {
        delete_option(self::OPTION);
    }
}
