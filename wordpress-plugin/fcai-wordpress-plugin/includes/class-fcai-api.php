<?php
/**
 * Server-side client for the central FCAI API.
 * The API key is read from WP options on the server only and is NEVER
 * printed into pages or enqueued JavaScript.
 *
 * @package FCAI
 */

if (!defined('ABSPATH')) {
    exit;
}

class FCAI_WP_API {

    const OPT_BASE = 'fcai_wp_api_base';
    const OPT_KEY = 'fcai_wp_api_key';

    public static function base_url() {
        $base = get_option(self::OPT_BASE, '');
        return $base ? rtrim($base, '/') : '';
    }

    public static function is_configured() {
        return '' !== self::base_url() && '' !== (string) get_option(self::OPT_KEY, '');
    }

    /**
     * Authenticated request to the central FCAI backend.
     *
     * @param string $method HTTP method.
     * @param string $path   API path beginning with /api/...
     * @param array  $body   Optional JSON body.
     * @return array|WP_Error Decoded JSON `data` payload, or WP_Error.
     */
    public static function request($method, $path, $body = null) {
        $base = self::base_url();
        $key = (string) get_option(self::OPT_KEY, '');
        if ('' === $base || '' === $key) {
            return new WP_Error('fcai_not_configured', __('FCAI API is not configured. Add the API base URL and key in FCAI → Settings.', 'fcai'));
        }
        $args = array(
            'method'  => $method,
            'timeout' => 30,
            'headers' => array(
                'Content-Type'    => 'application/json',
                'X-FCAI-API-Key'  => $key,
            ),
        );
        if (null !== $body) {
            $args['body'] = wp_json_encode($body);
        }
        $url = $base . $path;
        $response = 'GET' === $method ? wp_remote_get($url, $args) : wp_remote_request($url, $args);
        if (is_wp_error($response)) {
            FCAI_WP_Logger::log('API ' . $method . ' ' . $path . ' failed: ' . $response->get_error_message());
            return $response;
        }
        $code = wp_remote_retrieve_response_code($response);
        $decoded = json_decode(wp_remote_retrieve_body($response), true);
        if (!is_array($decoded) || empty($decoded['success'])) {
            $msg = isset($decoded['error']) ? $decoded['error'] : ('HTTP ' . $code);
            FCAI_WP_Logger::log('API ' . $method . ' ' . $path . ' error ' . $code . ': ' . $msg);
            return new WP_Error('fcai_api_error', sprintf(__('FCAI API error (%1$d): %2$s', 'fcai'), $code, $msg));
        }
        return isset($decoded['data']) ? $decoded['data'] : array();
    }

    /**
     * Create an applicant interview on the central platform.
     *
     * @param array $payload Applicant + interview fields.
     * @return array|WP_Error { reference, applicantCode, status, link }
     */
    public static function create_interview($payload) {
        return self::request('POST', '/api/wp/interviews', $payload);
    }

    /**
     * List interviews (optionally filtered by status).
     *
     * @param string $status Optional status filter.
     */
    public static function list_interviews($status = '') {
        $path = '/api/wp/interviews' . ($status ? '?status=' . urlencode($status) : '');
        return self::request('GET', $path);
    }

    /**
     * Single interview status/result by reference.
     */
    public static function get_interview($reference) {
        return self::request('GET', '/api/wp/interviews?reference=' . urlencode($reference));
    }

    /**
     * Jobs/employers/countries/visas for dropdowns.
     */
    public static function lookups() {
        return self::request('GET', '/api/wp/lookups');
    }
}
