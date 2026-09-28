<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smsplanetApiToken"
            type="password"
            :label="$t('smsplanetApiToken')"
            required
        />
        <i18n-t tag="div" keypath="smsplanetApiDocs" class="ui-notif__help">
            <template #the_smsplanet_documentation>
                <a href="https://smsplanet.pl/doc/slate/index.html#introduction" target="_blank">
                    {{ $t("the smsplanet documentation") }}
                </a>
            </template>
        </i18n-t>
    </div>
    <div class="ui-notif__field">
        <AppTextarea
            id="smsplanet-phone-numbers"
            v-model="notificationForm.notification.smsplanetPhoneNumbers"
            :label="$t('Phone numbers')"
            :placeholder="smsplanetPhoneNumbers"
            required
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smsplanetSenderName"
            type="text"
            minlength="3"
            maxlength="11"
            :label="$t('Sender name')"
            :help="$t('smsplanetNeedToApproveName')"
        />
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    computed: {
        smsplanetPhoneNumbers() {
            return this.$t("Example:", ["+48123456789,+48111222333"]);
        },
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
