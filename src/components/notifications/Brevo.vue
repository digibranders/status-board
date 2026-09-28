<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.brevoApiKey"
            type="password"
            :label="$t('brevoApiKey')"
            required
            autocomplete="new-password"
        />
        <i18n-t tag="div" keypath="brevoApiHelp" class="ui-notif__help">
            <a href="https://app.brevo.com/settings/keys/api" target="_blank">
                https://app.brevo.com/settings/keys/api
            </a>
        </i18n-t>
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.brevoFromEmail"
            type="text"
            :label="$t('brevoFromEmail')"
            required
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.brevoFromName"
            type="text"
            :label="$t('brevoFromName')"
            :help="$t('brevoLeaveBlankForDefaultName')"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.brevoToEmail"
            type="text"
            :label="$t('brevoToEmail')"
            required
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.brevoCcEmail"
            type="text"
            :label="$t('brevoCcEmail')"
            :help="$t('brevoSeparateMultipleEmails')"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.brevoBccEmail"
            type="text"
            :label="$t('brevoBccEmail')"
            :help="$t('brevoSeparateMultipleEmails')"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.brevoSubject"
            type="text"
            :label="$t('brevoSubject')"
            :help="$t('brevoLeaveBlankForDefaultSubject')"
        />
    </div>
    <i18n-t tag="p" keypath="More info on:" class="ui-notif__help" style="margin-top: 8px">
        <a href="https://developers.brevo.com/reference/sendtransacemail" target="_blank">
            https://developers.brevo.com/reference/sendtransacemail
        </a>
    </i18n-t>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    mounted() {
        if (typeof this.notificationForm.notification.brevoSubject === "undefined") {
            this.notificationForm.notification.brevoSubject = "Notification from Your Status Board";
        }
        if (typeof this.notificationForm.notification.brevoFromName === "undefined") {
            this.notificationForm.notification.brevoFromName = "Status Board";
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
