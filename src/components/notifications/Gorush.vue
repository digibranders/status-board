<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.gorushDeviceToken"
                type="text"
                :label="$t('Device Token')"
                required
            />
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.gorushServerURL"
                type="text"
                :label="$t('Server URL')"
                required
            />
        </div>

        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.gorushPlatform"
                :label="`${$t('Platform')} *`"
                :options="[
                    { value: 'ios', label: 'iOS' },
                    { value: 'android', label: 'Android' },
                    { value: 'huawei', label: $t('Huawei') },
                ]"
            />
        </div>

        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.gorushTitle" type="text" :label="$t('Title')" />
        </div>

        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.gorushPriority"
                :label="$t('Priority')"
                :options="[
                    { value: 'normal', label: $t('Normal') },
                    { value: 'high', label: $t('High') },
                ]"
            />
        </div>

        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.gorushRetry" type="number" :label="$t('Retry')" />
        </div>

        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.gorushTopic" type="text" :label="$t('Topic')" />
        </div>

        <p class="ui-notif__hint">
            <span class="ui-notif__required">*</span>
            {{ $t("Required") }}
        </p>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
};
</script>

<style scoped>
.ui-notif {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.ui-notif__field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
}

.ui-notif__hint {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}

.ui-notif__required {
    color: var(--color-down);
}
</style>
