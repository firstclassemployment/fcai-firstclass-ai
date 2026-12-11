<?php
/**
 * FCAI admin screens: Settings, Dashboard, Create Interview, Interviews, Logs.
 * Every screen checks the `fcai_manage` capability and every form/AJAX
 * action verifies a nonce. The central API key is only handled server-side.
 *
 * @package FCAI
 */

if (!defined('ABSPATH')) {
    exit;
}

class FCAI_WP_Admin {

    const CAP = 'fcai_manage';

    public static function activate() {
        add_role('fcai_manager', __('FCAI Manager', 'fcai'), array(
            'read'         => true,
            self::CAP      => true,
        ));
        $admin = get_role('administrator');
        if ($admin) {
            $admin->add_cap(self::CAP);
        }
        add_option('fcai_wp_api_base', 'https://fcai.firstclassemployment.com', '', false);
    }

    public static function deactivate() {
        // Intentionally keep settings/logs on deactivation; uninstall.php removes them.
    }

    public function hooks() {
        add_action('admin_menu', array($this, 'menus'));
        add_action('admin_init', array($this, 'register_settings'));
        add_action('admin_enqueue_scripts', array($this, 'enqueue'));
        // Project font (Maersk Text, embedded in assets/fonts) on the public
        // website + WP login screen — late priority so it wins over theme fonts.
        add_action('wp_enqueue_scripts', array($this, 'enqueue_frontend'), 999);
        add_action('login_enqueue_scripts', array($this, 'enqueue_frontend'), 999);
        add_action('wp_ajax_fcai_create_interview', array($this, 'ajax_create_interview'));
        add_action('wp_ajax_fcai_sync_interview', array($this, 'ajax_sync_interview'));
    }

    public function menus() {
        add_menu_page(
            __('FCAI – First Class AI', 'fcai'),
            __('FCAI', 'fcai'),
            self::CAP,
            'fcai',
            array($this, 'page_dashboard'),
            'dashicons-video-alt3',
            58
        );
        add_submenu_page('fcai', __('FCAI Dashboard', 'fcai'), __('Dashboard', 'fcai'), self::CAP, 'fcai', array($this, 'page_dashboard'));
        add_submenu_page('fcai', __('Create Interview', 'fcai'), __('Create Interview', 'fcai'), self::CAP, 'fcai-create', array($this, 'page_create'));
        add_submenu_page('fcai', __('Interviews', 'fcai'), __('Interviews', 'fcai'), self::CAP, 'fcai-interviews', array($this, 'page_interviews'));
        add_submenu_page('fcai', __('FCAI Settings', 'fcai'), __('Settings', 'fcai'), self::CAP, 'fcai-settings', array($this, 'page_settings'));
        add_submenu_page('fcai', __('FCAI Logs', 'fcai'), __('Logs', 'fcai'), self::CAP, 'fcai-logs', array($this, 'page_logs'));
    }

    public function register_settings() {
        register_setting('fcai_wp', FCAI_WP_API::OPT_BASE, array(
            'type'              => 'string',
            'sanitize_callback' => 'esc_url_raw',
            'default'           => '',
        ));
        register_setting('fcai_wp', FCAI_WP_API::OPT_KEY, array(
            'type'              => 'string',
            'sanitize_callback' => array($this, 'sanitize_key'),
            'default'           => '',
        ));
    }

    public function sanitize_key($value) {
        return sanitize_text_field($value);
    }

    public function enqueue_frontend() {
        wp_enqueue_style('fcai-front', FCAI_WP_URL . 'assets/frontend.css', array(), FCAI_WP_VERSION);
    }

    public function enqueue($hook) {
        if (false === strpos($hook, 'fcai')) {
            return;
        }
        wp_enqueue_style('fcai-admin', FCAI_WP_URL . 'assets/admin.css', array(), FCAI_WP_VERSION);
        // NOTE: no API key or secret is ever localised into JavaScript.
        wp_enqueue_script('fcai-admin', FCAI_WP_URL . 'assets/admin.js', array('jquery'), FCAI_WP_VERSION, true);
        wp_localize_script('fcai-admin', 'fcaiWp', array(
            'ajaxUrl' => admin_url('admin-ajax.php'),
            'nonce'   => wp_create_nonce('fcai_wp_nonce'),
            'i18n'    => array(
                'creating' => __('Creating interview…', 'fcai'),
                'failed'   => __('Request failed. See FCAI → Logs.', 'fcai'),
                'copied'   => __('Copied', 'fcai'),
            ),
        ));
    }

    private function guard() {
        if (!current_user_can(self::CAP)) {
            wp_die(esc_html__('You do not have permission to access FCAI.', 'fcai'));
        }
    }

    private function notice_configured() {
        if (!FCAI_WP_API::is_configured()) {
            echo '<div class="notice notice-warning"><p>';
            echo esc_html__('FCAI API is not fully configured yet. Add the central API base URL and key in ', 'fcai');
            echo '<a href="' . esc_url(admin_url('admin.php?page=fcai-settings')) . '">' . esc_html__('FCAI → Settings', 'fcai') . '</a>.';
            echo '</p></div>';
        }
    }

    /* ---------------- Pages ---------------- */

    public function page_dashboard() {
        $this->guard();
        echo '<div class="wrap fcai-wrap">';
        echo '<h1>' . esc_html__('FCAI – First Class AI', 'fcai') . '</h1>';
        echo '<p class="fcai-sub">' . esc_html__('First Class Employment (Private) Limited · Embassy mock interviews powered by Sarah, our AI interviewer.', 'fcai') . '</p>';
        $this->notice_configured();

        $interviews = FCAI_WP_API::is_configured() ? FCAI_WP_API::list_interviews() : new WP_Error('fcai_skipped', '');
        echo '<div class="fcai-cards">';
        if (is_wp_error($interviews)) {
            echo '<div class="fcai-card"><h2>—</h2><p>' . esc_html__('Could not load central data. Check Settings and Logs.', 'fcai') . '</p></div>';
        } else {
            $counts = array('COMPLETED' => 0, 'IN_PROGRESS' => 0, 'LINK_GENERATED' => 0);
            foreach ((array) $interviews as $i) {
                $s = isset($i['status']) ? $i['status'] : '';
                if (isset($counts[$s])) {
                    $counts[$s]++;
                } elseif (in_array($s, array('STARTED', 'NOT_STARTED'), true)) {
                    $counts['IN_PROGRESS']++;
                }
            }
            echo '<div class="fcai-card"><h2>' . esc_html(count((array) $interviews)) . '</h2><p>' . esc_html__('Interviews (recent)', 'fcai') . '</p></div>';
            echo '<div class="fcai-card"><h2>' . esc_html($counts['COMPLETED']) . '</h2><p>' . esc_html__('Completed', 'fcai') . '</p></div>';
            echo '<div class="fcai-card"><h2>' . esc_html($counts['IN_PROGRESS']) . '</h2><p>' . esc_html__('In progress / not started', 'fcai') . '</p></div>';
            echo '<div class="fcai-card"><h2>' . esc_html($counts['LINK_GENERATED']) . '</h2><p>' . esc_html__('Links generated', 'fcai') . '</p></div>';
        }
        echo '</div>';
        echo '<p><a class="button button-primary" href="' . esc_url(admin_url('admin.php?page=fcai-create')) . '">' . esc_html__('+ Create interview invitation', 'fcai') . '</a> ';
        echo '<a class="button" href="' . esc_url(admin_url('admin.php?page=fcai-interviews')) . '">' . esc_html__('View interviews & results', 'fcai') . '</a></p>';
        echo '<p class="description">' . esc_html__('AI evaluations are advisory assessments. Human reviewers in the FCAI central system approve or correct every result.', 'fcai') . '</p>';
        echo '</div>';
    }

    public function page_create() {
        $this->guard();
        $lookups = FCAI_WP_API::is_configured() ? FCAI_WP_API::lookups() : new WP_Error('fcai_skipped', '');
        echo '<div class="wrap fcai-wrap">';
        echo '<h1>' . esc_html__('Create Interview Invitation', 'fcai') . '</h1>';
        $this->notice_configured();
        if (is_wp_error($lookups)) {
            echo '<div class="notice notice-error"><p>' . esc_html__('Could not load jobs/employers from the central FCAI system. Check Settings.', 'fcai') . '</p></div>';
        }
        ?>
        <form id="fcai-create-form" class="fcai-form">
            <?php wp_nonce_field('fcai_wp_nonce', 'fcai_nonce'); ?>
            <table class="form-table" role="presentation">
                <tr><th scope="row"><label for="fcai-fullName"><?php esc_html_e('Applicant full name *', 'fcai'); ?></label></th>
                    <td><input id="fcai-fullName" class="regular-text" required /></td></tr>
                <tr><th scope="row"><label for="fcai-passportNumber"><?php esc_html_e('Passport number *', 'fcai'); ?></label></th>
                    <td><input id="fcai-passportNumber" class="regular-text" required />
                    <p class="description"><?php esc_html_e('Confidential. The applicant enters this number to verify identity on their interview link. Never display it publicly.', 'fcai'); ?></p></td></tr>
                <tr><th scope="row"><label for="fcai-telephone"><?php esc_html_e('Telephone', 'fcai'); ?></label></th>
                    <td><input id="fcai-telephone" class="regular-text" /></td></tr>
                <tr><th scope="row"><label for="fcai-email"><?php esc_html_e('Email', 'fcai'); ?></label></th>
                    <td><input id="fcai-email" type="email" class="regular-text" /></td></tr>
                <tr><th scope="row"><label for="fcai-dateOfBirth"><?php esc_html_e('Date of birth', 'fcai'); ?></label></th>
                    <td><input id="fcai-dateOfBirth" type="date" /></td></tr>
                <tr><th scope="row"><label for="fcai-jobId"><?php esc_html_e('Job (recommended)', 'fcai'); ?></label></th>
                    <td><select id="fcai-jobId" class="regular-text"><option value=""><?php esc_html_e('— Select job —', 'fcai'); ?></option>
                    <?php if (!is_wp_error($lookups) && isset($lookups['jobs'])) : foreach ((array) $lookups['jobs'] as $job) : ?>
                        <option value="<?php echo esc_attr($job['id']); ?>"><?php echo esc_html($job['title'] . ' — ' . (isset($job['occupation']['name']) ? $job['occupation']['name'] : '')); ?></option>
                    <?php endforeach; endif; ?></select>
                    <p class="description"><?php esc_html_e('Matches Sarah’s occupation-specific question bank.', 'fcai'); ?></p></td></tr>
                <tr><th scope="row"><label for="fcai-applyingPosition"><?php esc_html_e('Position (free text if no job)', 'fcai'); ?></label></th>
                    <td><input id="fcai-applyingPosition" class="regular-text" placeholder="e.g. Electrician" /></td></tr>
                <tr><th scope="row"><label for="fcai-type"><?php esc_html_e('Interview type', 'fcai'); ?></label></th>
                    <td><select id="fcai-type">
                        <option value="EMBASSY_MOCK"><?php esc_html_e('Embassy Mock', 'fcai'); ?></option>
                        <option value="AGENCY"><?php esc_html_e('Agency Interview', 'fcai'); ?></option>
                        <option value="EMPLOYER"><?php esc_html_e('Employer', 'fcai'); ?></option>
                        <option value="TECHNICAL"><?php esc_html_e('Technical (occupation)', 'fcai'); ?></option>
                        <option value="COMMUNICATION"><?php esc_html_e('Communication', 'fcai'); ?></option>
                        <option value="PRACTICE"><?php esc_html_e('Practice', 'fcai'); ?></option>
                    </select></td></tr>
                <tr><th scope="row"><label for="fcai-language"><?php esc_html_e('Language', 'fcai'); ?></label></th>
                    <td><select id="fcai-language">
                        <?php foreach (array('English', 'Sinhala', 'Tamil', 'Greek', 'German', 'French') as $lang) : ?>
                        <option><?php echo esc_html($lang); ?></option>
                        <?php endforeach; ?>
                    </select></td></tr>
                <tr><th scope="row"><label for="fcai-workExperience"><?php esc_html_e('Work experience (summary)', 'fcai'); ?></label></th>
                    <td><textarea id="fcai-workExperience" rows="3" class="large-text"></textarea></td></tr>
            </table>
            <div id="fcai-result" class="fcai-result" hidden></div>
            <p><button type="submit" class="button button-primary" id="fcai-submit"><?php esc_html_e('Create interview & generate secure link', 'fcai'); ?></button></p>
            <p class="description"><?php esc_html_e('The secure link (with one-time token) is shown once here. Send it to the applicant through a private channel only.', 'fcai'); ?></p>
        </form>
        <?php
        echo '</div>';
    }

    public function page_interviews() {
        $this->guard();
        echo '<div class="wrap fcai-wrap">';
        echo '<h1>' . esc_html__('Interviews & Results', 'fcai') . '</h1>';
        $this->notice_configured();
        $result = FCAI_WP_API::is_configured() ? FCAI_WP_API::list_interviews() : new WP_Error('fcai_skipped', '');
        if (is_wp_error($result)) {
            echo '<div class="notice notice-error"><p>' . esc_html($result->get_error_message()) . '</p></div>';
        } else {
            echo '<table class="widefat striped fcai-table"><thead><tr>';
            foreach (array(__('Reference', 'fcai'), __('Applicant', 'fcai'), __('Status', 'fcai'), __('Score (/100)', 'fcai'), __('Created', 'fcai'), __('Actions', 'fcai')) as $h) {
                echo '<th>' . esc_html($h) . '</th>';
            }
            echo '</tr></thead><tbody>';
            if (empty($result)) {
                echo '<tr><td colspan="6">' . esc_html__('No interviews found on the central system yet.', 'fcai') . '</td></tr>';
            }
            foreach ((array) $result as $i) {
                $ref = isset($i['reference']) ? $i['reference'] : '';
                $status = isset($i['status']) ? $i['status'] : '';
                $name = isset($i['applicant']['fullName']) ? $i['applicant']['fullName'] : '—';
                $score = isset($i['overallScore']) && null !== $i['overallScore'] ? $i['overallScore'] : '—';
                $created = isset($i['createdAt']) ? $i['createdAt'] : '';
                echo '<tr>';
                echo '<td><code>' . esc_html($ref) . '</code></td>';
                echo '<td>' . esc_html($name) . '</td>';
                echo '<td><span class="fcai-status fcai-status-' . esc_attr(strtolower($status)) . '">' . esc_html(str_replace('_', ' ', $status)) . '</span></td>';
                echo '<td>' . esc_html($score) . '</td>';
                echo '<td>' . esc_html($created) . '</td>';
                echo '<td><button type="button" class="button button-small fcai-sync" data-reference="' . esc_attr($ref) . '">' . esc_html__('Sync status', 'fcai') . '</button> <span class="fcai-sync-result"></span></td>';
                echo '</tr>';
            }
            echo '</tbody></table>';
            echo '<p class="description">' . esc_html__('Scores are advisory AI assessments pending human review in the central FCAI system.', 'fcai') . '</p>';
        }
        echo '</div>';
    }

    public function page_settings() {
        $this->guard();
        echo '<div class="wrap fcai-wrap">';
        echo '<h1>' . esc_html__('FCAI Connection Settings', 'fcai') . '</h1>';
        echo '<form method="post" action="options.php">';
        settings_fields('fcai_wp');
        echo '<table class="form-table" role="presentation">';
        echo '<tr><th scope="row"><label for="fcai_wp_api_base">' . esc_html__('Central FCAI API base URL', 'fcai') . '</label></th>';
        echo '<td><input id="fcai_wp_api_base" name="' . esc_attr(FCAI_WP_API::OPT_BASE) . '" class="regular-text" value="' . esc_attr(get_option(FCAI_WP_API::OPT_BASE, '')) . '" placeholder="https://fcai.firstclassemployment.com" />';
        echo '<p class="description">' . esc_html__('No trailing slash needed. Production example: https://fcai.firstclassemployment.com (local development: http://localhost:3000)', 'fcai') . '</p></td></tr>';
        $key = (string) get_option(FCAI_WP_API::OPT_KEY, '');
        echo '<tr><th scope="row"><label for="fcai_wp_api_key">' . esc_html__('FCAI API key (WORDPRESS_API_KEY)', 'fcai') . '</label></th>';
        echo '<td><input id="fcai_wp_api_key" type="password" autocomplete="off" name="' . esc_attr(FCAI_WP_API::OPT_KEY) . '" class="regular-text" value="' . esc_attr($key) . '" />';
        echo '<p class="description">' . esc_html__('Server-side only. Never shown in frontend JavaScript. Must match WORDPRESS_API_KEY on the central server (or the key set in FCAI → Settings → WordPress). Leave masked field behaviour to your password manager; clearing the field disconnects the plugin.', 'fcai') . '</p></td></tr>';
        echo '</table>';
        submit_button(__('Save FCAI connection settings', 'fcai'));
        echo '</form></div>';
    }

    public function page_logs() {
        $this->guard();
        echo '<div class="wrap fcai-wrap">';
        echo '<h1>' . esc_html__('FCAI Logs', 'fcai') . '</h1>';
        $logs = FCAI_WP_Logger::all();
        if (empty($logs)) {
            echo '<p>' . esc_html__('No log entries yet.', 'fcai') . '</p>';
        } else {
            echo '<table class="widefat striped"><thead><tr><th>' . esc_html__('Time (UTC)', 'fcai') . '</th><th>' . esc_html__('User ID', 'fcai') . '</th><th>' . esc_html__('Message', 'fcai') . '</th></tr></thead><tbody>';
            foreach ($logs as $log) {
                echo '<tr><td>' . esc_html($log['time']) . '</td><td>' . esc_html($log['user']) . '</td><td>' . esc_html($log['message']) . '</td></tr>';
            }
            echo '</tbody></table>';
        }
        echo '</div>';
    }

    /* ---------------- AJAX ---------------- */

    private function ajax_guard() {
        if (!current_user_can(self::CAP)) {
            wp_send_json_error(array('message' => __('Permission denied.', 'fcai')), 403);
        }
        check_ajax_referer('fcai_wp_nonce', 'nonce');
    }

    public function ajax_create_interview() {
        $this->ajax_guard();
        $payload = array(
            'fullName'         => sanitize_text_field(wp_unslash(isset($_POST['fullName']) ? $_POST['fullName'] : '')),
            'passportNumber'   => sanitize_text_field(wp_unslash(isset($_POST['passportNumber']) ? $_POST['passportNumber'] : '')),
            'telephone'        => sanitize_text_field(wp_unslash(isset($_POST['telephone']) ? $_POST['telephone'] : '')),
            'email'            => sanitize_email(wp_unslash(isset($_POST['email']) ? $_POST['email'] : '')),
            'dateOfBirth'      => sanitize_text_field(wp_unslash(isset($_POST['dateOfBirth']) ? $_POST['dateOfBirth'] : '')),
            'jobId'            => sanitize_text_field(wp_unslash(isset($_POST['jobId']) ? $_POST['jobId'] : '')),
            'applyingPosition' => sanitize_text_field(wp_unslash(isset($_POST['applyingPosition']) ? $_POST['applyingPosition'] : '')),
            'type'             => sanitize_text_field(wp_unslash(isset($_POST['type']) ? $_POST['type'] : 'EMBASSY_MOCK')),
            'language'         => sanitize_text_field(wp_unslash(isset($_POST['language']) ? $_POST['language'] : 'English')),
            'workExperience'   => sanitize_textarea_field(wp_unslash(isset($_POST['workExperience']) ? $_POST['workExperience'] : '')),
        );
        $payload = array_filter($payload, function ($v) {
            return '' !== $v && null !== $v;
        });
        if (empty($payload['fullName']) || empty($payload['passportNumber'])) {
            wp_send_json_error(array('message' => __('Full name and passport number are required.', 'fcai')), 400);
        }
        $result = FCAI_WP_API::create_interview($payload);
        if (is_wp_error($result)) {
            wp_send_json_error(array('message' => $result->get_error_message()), 502);
        }
        FCAI_WP_Logger::log('Created interview ' . (isset($result['reference']) ? $result['reference'] : '') . ' via WordPress plugin.');
        wp_send_json_success($result);
    }

    public function ajax_sync_interview() {
        $this->ajax_guard();
        $reference = sanitize_text_field(wp_unslash(isset($_POST['reference']) ? $_POST['reference'] : ''));
        if ('' === $reference) {
            wp_send_json_error(array('message' => __('Missing reference.', 'fcai')), 400);
        }
        $result = FCAI_WP_API::get_interview($reference);
        if (is_wp_error($result)) {
            wp_send_json_error(array('message' => $result->get_error_message()), 502);
        }
        wp_send_json_success($result);
    }
}
