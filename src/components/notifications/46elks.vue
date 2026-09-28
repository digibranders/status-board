<template>
    <div class="mb-3">
        <AppInput v-model="notificationForm.notification.elksUsername" type="text" :label="$t('Username')" required />
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.elksAuthToken"
            type="password"
            :label="$t('Password')"
            :required="true"
            autocomplete="new-password"
        />
        <i18n-t tag="p" keypath="Can be found on:" class="ui-notif__hint">
            <a href="https://46elks.com/account" target="_blank">https://46elks.com/account</a>
        </i18n-t>
    </div>
    <div class="mb-3">
        <AppInput v-model="notificationForm.notification.elksFromNumber" type="text" :label="$t('From')" required />
        <div class="ui-notif__hint">
            {{
                $t(
                    "Either a text sender ID or a phone number in E.164 format if you want to be able to receive replies."
                )
            }}
            <i18n-t tag="p" keypath="More info on:">
                <a href="https://46elks.se/kb/text-sender-id" target="_blank">https://46elks.se/kb/text-sender-id</a>
            </i18n-t>
        </div>
    </div>

    <div class="mb-3">
        <AppInput v-model="notificationForm.notification.elksToNumber" type="text" :label="$t('To Number')" required />
        <div class="ui-notif__hint">
            {{ $t("The phone number of the recipient in E.164 format.") }}
            <i18n-t tag="p" keypath="More info on:">
                <a href="https://46elks.se/kb/e164" target="_blank">https://46elks.se/kb/e164</a>
            </i18n-t>
        </div>
    </div>

    <i18n-t tag="p" keypath="More info on:" style="margin-top: 8px">
        <a href="https://46elks.com/docs/send-sms" target="_blank">https://46elks.com/docs/send-sms</a>
    </i18n-t>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
};
</script>

<style scoped>
.ui-notif__hint {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
