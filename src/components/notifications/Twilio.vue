<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.twilioAccountSID"
            :label="$t('twilioAccountSID')"
            :required="true"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.twilioApiKey"
            :label="$t('twilioApiKey')"
            :help="$t('twilioApiKeyHelptext')"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.twilioMessagingServiceSID"
            :label="$t('twilioMessagingServiceSID')"
        />
        <i18n-t key="twilioMessagingServiceSIDHelptext" tag="div" class="form-text">
            <template #twillo_messaging_service_help_link>
                <a href="https://help.twilio.com/articles/223134387-What-is-a-Message-SID-" target="_blank">
                    Twilio Messaging Service
                </a>
            </template>
        </i18n-t>
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.twilioAuthToken"
            :label="$t('twilioAuthToken')"
            :required="true"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.twilioFromNumber"
            :label="$t('twilioFromNumber')"
            :required="true"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.twilioToNumber"
            :label="$t('twilioToNumber')"
            :required="true"
        />
    </div>

    <div class="mb-3">
        <i18n-t tag="p" keypath="More info on:" style="margin-top: 8px">
            <a href="https://www.twilio.com/docs/sms" target="_blank">https://www.twilio.com/docs/sms</a>
        </i18n-t>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
};
</script>
