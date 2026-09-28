<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.resendApiKey"
            type="password"
            :label="$t('resendApiKey')"
            required
            autocomplete="new-password"
        />
        <i18n-t tag="div" keypath="resendApiHelp" class="ui-notif__help">
            <a href="https://resend.com/api-keys" target="_blank">https://resend.com/api-keys</a>
        </i18n-t>
    </div>
    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.resendFromEmail" type="text" :label="$t('resendFromEmail')" required />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.resendFromName"
            type="text"
            :label="$t('resendFromName')"
            :help="$t('resendLeaveBlankForDefaultName')"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.resendToEmail" type="text" :label="$t('resendToEmail')" required />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.resendSubject"
            type="text"
            :label="$t('resendSubject')"
            :help="$t('resendLeaveBlankForDefaultSubject')"
        />
    </div>
    <i18n-t tag="p" keypath="More info on:" style="margin-top: 8px">
        <a href="https://resend.com/docs/dashboard/emails/introduction" target="_blank">
            https://resend.com/docs/dashboard/emails/introduction
        </a>
    </i18n-t>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    mounted() {
        if (typeof this.notificationForm.notification.resendSubject === "undefined") {
            this.notificationForm.notification.resendSubject = "Notification from Your Status Board";
        }
        if (typeof this.notificationForm.notification.resendFromName === "undefined") {
            this.notificationForm.notification.resendFromName = "Status Board";
        }
    },
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
