<template>
    <div class="mb-3">
        <label for="turbosmtp-consumer-key" class="form-label">{{ $t("turbosmtpConsumerKey") }}</label>
        <HiddenInput
            id="turbosmtp-consumer-key"
            v-model="notificationForm.notification.turbosmtpConsumerKey"
            :required="true"
            autocomplete="new-password"
        ></HiddenInput>
    </div>
    <div class="mb-3">
        <label for="turbosmtp-consumer-secret" class="form-label">{{ $t("turbosmtpConsumerSecret") }}</label>
        <HiddenInput
            id="turbosmtp-consumer-secret"
            v-model="notificationForm.notification.turbosmtpConsumerSecret"
            :required="true"
            autocomplete="new-password"
        ></HiddenInput>
    </div>
    <div class="mb-3">
        <AppSelect
            v-model="notificationForm.notification.turbosmtpRegion"
            :label="$t('Region')"
            :options="[
                { value: 'us', label: 'US (Default)' },
                { value: 'eu', label: 'EU' },
            ]"
        />
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.turbosmtpFromEmail"
            :label="$t('From Email')"
            :required="true"
        />
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.turbosmtpToEmail"
            :label="$t('To Email')"
            :required="true"
            :help="$t('Separate multiple email addresses with commas')"
        />
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.turbosmtpCcEmail"
            :label="$t('smtpCC')"
            :help="$t('Separate multiple email addresses with commas')"
        />
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.turbosmtpBccEmail"
            :label="$t('smtpBCC')"
            :help="$t('Separate multiple email addresses with commas')"
        />
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.turbosmtpSubject"
            :label="$t('Subject:')"
            :help="$t('leave blank for default subject')"
        />
    </div>
    <i18n-t tag="p" keypath="More info on:" style="margin-top: 8px">
        <a href="https://serversmtp.com/turbo-api/" target="_blank">https://serversmtp.com/turbo-api/</a>
    </i18n-t>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        HiddenInput,
    },
    mounted() {
        if (typeof this.notificationForm.notification.turbosmtpRegion === "undefined") {
            this.notificationForm.notification.turbosmtpRegion = "us";
        }
        if (typeof this.notificationForm.notification.turbosmtpSubject === "undefined") {
            this.notificationForm.notification.turbosmtpSubject = "Notification from Your Status Board";
        }
    },
};
</script>
