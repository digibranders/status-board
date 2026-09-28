<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.plivoAuthID"
            type="text"
            :label="$t('plivoAuthID')"
            required
            :help="$t('plivoAuthIDHelptext')"
        />
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.plivoAuthToken"
            type="password"
            :label="$t('plivoAuthToken')"
            required
            autocomplete="new-password"
            :help="$t('plivoAuthTokenHelptext')"
        />
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.plivoFromNumber"
            type="text"
            :label="$t('plivoFromNumber')"
            placeholder="+15551234567"
            required
            :help="$t('plivoFromNumberHelptext')"
        />
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.plivoToNumber"
            type="text"
            :label="$t('plivoToNumber')"
            placeholder="+15559876543"
            required
            :help="$t('plivoToNumberHelptext')"
        />
    </div>

    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.plivoMessageType"
            :label="$t('plivoMessageType')"
            :options="[
                { value: 'sms', label: 'SMS' },
                { value: 'call', label: $t('plivoVoiceCall') },
            ]"
        />
    </div>

    <div v-if="notificationForm.notification.plivoMessageType === 'call'" class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.plivoAnswerUrl"
            type="url"
            :label="$t('plivoAnswerUrl')"
            placeholder="https://example.com/answer.xml"
            required
            :help="$t('plivoAnswerUrlHelptext')"
        />
    </div>

    <div class="ui-notif__field">
        <i18n-t tag="p" keypath="More info on:" style="margin-top: 8px">
            <a
                v-if="notificationForm.notification.plivoMessageType === 'call'"
                href="https://www.plivo.com/docs/voice/api/call"
                target="_blank"
            >
                https://www.plivo.com/docs/voice/api/call
            </a>
            <a v-else href="https://www.plivo.com/docs/messaging/api/message" target="_blank">
                https://www.plivo.com/docs/messaging/api/message
            </a>
        </i18n-t>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    mounted() {
        if (typeof this.notificationForm.notification.plivoMessageType === "undefined") {
            this.notificationForm.notification.plivoMessageType = "sms";
        }
    },
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}
</style>
