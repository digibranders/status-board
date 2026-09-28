<template>
    <div class="mb-3">
        <label for="telnyx-api-key" class="form-label">{{ $t("telnyxApiKey") }}</label>
        <HiddenInput
            id="telnyx-api-key"
            v-model="notificationForm.notification.telnyxApiKey"
            :required="true"
            autocomplete="new-password"
        ></HiddenInput>
        <div class="form-text">{{ $t("telnyxApiKeyHelptext") }}</div>
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.telnyxPhoneNumber"
            :label="$t('telnyxPhoneNumber')"
            placeholder="+15551234567"
            :required="true"
            :help="$t('telnyxPhoneNumberHelptext')"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.telnyxToNumber"
            :label="$t('telnyxToNumber')"
            placeholder="+15559876543"
            :required="true"
            :help="$t('telnyxToNumberHelptext')"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.telnyxMessagingProfileId"
            :label="$t('telnyxMessagingProfileId')"
            :help="$t('telnyxMessagingProfileIdHelptext')"
        />
    </div>

    <div class="mb-3">
        <i18n-t tag="p" keypath="More info on:" style="margin-top: 8px">
            <a href="https://developers.telnyx.com/docs/messaging/messages/send-sms-mms" target="_blank">
                https://developers.telnyx.com/docs/messaging
            </a>
        </i18n-t>
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        HiddenInput,
    },
};
</script>
