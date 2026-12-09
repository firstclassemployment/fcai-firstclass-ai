/* FCAI WordPress admin interactions. No API secrets are present in this file. */
(function ($) {
    'use strict';

    $(document).on('submit', '#fcai-create-form', function (e) {
        e.preventDefault();
        var $btn = $('#fcai-submit');
        var $box = $('#fcai-result');
        $btn.prop('disabled', true).text(fcaiWp.i18n.creating);
        $box.prop('hidden', true).empty();

        $.post(fcaiWp.ajaxUrl, {
            action: 'fcai_create_interview',
            nonce: fcaiWp.nonce,
            fullName: $('#fcai-fullName').val(),
            passportNumber: $('#fcai-passportNumber').val(),
            telephone: $('#fcai-telephone').val(),
            email: $('#fcai-email').val(),
            dateOfBirth: $('#fcai-dateOfBirth').val(),
            jobId: $('#fcai-jobId').val(),
            applyingPosition: $('#fcai-applyingPosition').val(),
            type: $('#fcai-type').val(),
            language: $('#fcai-language').val(),
            workExperience: $('#fcai-workExperience').val()
        }).done(function (resp) {
            if (resp && resp.success && resp.data) {
                var d = resp.data;
                var html = '<p><strong>' + $('<span>').text(d.reference || '').html() + '</strong> created (' +
                    $('<span>').text(d.status || '').html() + ').</p>' +
                    '<p>Secure applicant link (send privately, shown once):<br>' +
                    '<code class="fcai-link">' + $('<span>').text(d.link || '').html() + '</code></p>' +
                    '<p><button type="button" class="button fcai-copy" data-link="' + $('<span>').text(d.link || '').html() + '">Copy link</button></p>';
                $box.removeClass('fcai-error').addClass('fcai-success').html(html).prop('hidden', false);
            } else {
                $box.removeClass('fcai-success').addClass('fcai-error')
                    .text((resp.data && resp.data.message) || fcaiWp.i18n.failed).prop('hidden', false);
            }
        }).fail(function (xhr) {
            var msg = (xhr.responseJSON && xhr.responseJSON.data && xhr.responseJSON.data.message) || fcaiWp.i18n.failed;
            $box.removeClass('fcai-success').addClass('fcai-error').text(msg).prop('hidden', false);
        }).always(function () {
            $btn.prop('disabled', false).text('Create interview & generate secure link');
        });
    });

    $(document).on('click', '.fcai-copy', function () {
        var link = $(this).data('link');
        if (navigator.clipboard) {
            navigator.clipboard.writeText(link);
        }
        $(this).text(fcaiWp.i18n.copied);
    });

    $(document).on('click', '.fcai-sync', function () {
        var $btn = $(this);
        var $out = $btn.siblings('.fcai-sync-result');
        $btn.prop('disabled', true);
        $.post(fcaiWp.ajaxUrl, {
            action: 'fcai_sync_interview',
            nonce: fcaiWp.nonce,
            reference: $btn.data('reference')
        }).done(function (resp) {
            if (resp && resp.success && resp.data) {
                var d = resp.data;
                var label = d.status || '';
                if (d.overallScore !== null && typeof d.overallScore !== 'undefined') {
                    label += ' · ' + d.overallScore + '/100';
                }
                $out.text(label);
            } else {
                $out.text((resp.data && resp.data.message) || fcaiWp.i18n.failed);
            }
        }).fail(function () {
            $out.text(fcaiWp.i18n.failed);
        }).always(function () {
            $btn.prop('disabled', false);
        });
    });
})(jQuery);
