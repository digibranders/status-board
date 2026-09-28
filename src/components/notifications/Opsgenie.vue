<template>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.opsgenieRegion"
            :label="$t('Region')"
            required
            :options="[
                { value: 'us', label: 'US (Default)' },
                { value: 'eu', label: 'EU' },
            ]"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.opsgenieApiKey"
            type="password"
            :label="$t('API Key')"
            required
            autocomplete="false"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.opsgeniePriority"
            type="number"
            :label="$t('Priority')"
            min="1"
            max="5"
            step="1"
        />
    </div>
    <div class="ui-notif__help">
        <span class="ui-notif__required">*</span>
        {{ $t("Required") }}
        <i18n-t tag="p" keypath="aboutWebhooks" style="margin-top: 8px">
            <a href="https://docs.opsgenie.com/docs/alert-api" target="_blank">
                https://docs.opsgenie.com/docs/alert-api
            </a>
        </i18n-t>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],};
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

.ui-notif__required {
    color: var(--color-down);
}
</style>
