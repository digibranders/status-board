<template>
    <div class="mb-3">
        <AppInput v-model="notificationForm.notification.alertNowWebhookURL" type="text" :label="$t('Webhook URL')" required />

        <div class="ui-notif__hint">
            <span class="ui-notif__required-mark"><sup>*</sup></span>
            {{ $t("Required") }}
            <i18n-t tag="p" keypath="aboutWebhooks" style="margin-top: 8px">
                <a
                    href="https://service.opsnow.com/docs/alertnow/en/user-guide-alertnow-en.html#standard"
                    target="_blank"
                >
                    {{ $t("here") }}
                </a>
            </i18n-t>
        </div>
    </div>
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

.ui-notif__required-mark {
    color: var(--color-down);
}
</style>
