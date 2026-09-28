<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.sendgridApiKey"
            type="password"
            :label="$t('SendGrid API Key')"
            required
            autocomplete="new-password"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.sendgridFromEmail" type="text" :label="$t('From Email')" required />
    </div>
    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.sendgridToEmail" type="text" :label="$t('To Email')" required />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.sendgridCcEmail"
            type="text"
            :label="$t('smtpCC')"
            :help="$t('Separate multiple email addresses with commas')"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.sendgridBccEmail"
            type="text"
            :label="$t('smtpBCC')"
            :help="$t('Separate multiple email addresses with commas')"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.sendgridSubject"
            type="text"
            :label="$t('Subject:')"
            :help="$t('leave blank for default subject')"
        />
    </div>
    <i18n-t tag="p" keypath="More info on:" style="margin-top: 8px">
        <a href="https://docs.sendgrid.com/api-reference/mail-send/mail-send" target="_blank">
            https://docs.sendgrid.com/api-reference/mail-send/mail-send
        </a>
    </i18n-t>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    mounted() {
        if (typeof this.notificationForm.notification.sendgridSubject === "undefined") {
            this.notificationForm.notification.sendgridSubject = "Notification from Your Status Board";
        }
    },
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}
</style>
