<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.pagertreeIntegrationUrl"
            type="text"
            :label="$t('pagertreeIntegrationUrl')"
            required
            autocomplete="false"
        />
        <i18n-t tag="div" keypath="wayToGetPagerTreeIntegrationURL" class="ui-notif__help">
            <a href="https://pagertree.com/docs/integration-guides/introduction#copy-the-endpoint-url" target="_blank">
                {{ $t("here") }}
            </a>
        </i18n-t>
    </div>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.pagertreeUrgency"
            :label="$t('pagertreeUrgency')"
            :options="[
                { value: 'silent', label: $t('pagertreeSilent') },
                { value: 'low', label: $t('pagertreeLow') },
                { value: 'medium', label: $t('pagertreeMedium') },
                { value: 'high', label: $t('pagertreeHigh') },
                { value: 'critical', label: $t('pagertreeCritical') },
            ]"
        />
    </div>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.pagertreeAutoResolve"
            :label="$t('pagertreeResolve')"
            :options="[
                { value: 'resolve', label: $t('pagertreeResolve') },
                { value: '0', label: $t('pagertreeDoNothing') },
            ]"
        />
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
</style>
