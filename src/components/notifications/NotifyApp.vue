<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.notifyAppDeviceId"
                type="text"
                :label="$t('Device ID or Group ID')"
                required
                placeholder="ABC12345"
            />
            <div class="ui-notif__hint">
                {{ $t("notifyAppDeviceIdDescription") }}
            </div>
        </div>
        <div class="ui-notif__field">
            <label for="notifyapp-token" class="ui-notif__label">{{ $t("Token") }}</label>
            <HiddenInput
                id="notifyapp-token"
                v-model="notificationForm.notification.notifyAppToken"
                :required="true"
                autocomplete="new-password"
            ></HiddenInput>
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.notifyAppIconUrl" type="text" :label="$t('Icon URL')" />
        </div>
        <div class="ui-notif__field">
            <i18n-t tag="p" keypath="notifyAppSetup" class="ui-notif__hint">
                <a class="ui-notif__link" href="https://getnotifyapp.com" target="_blank" rel="noopener">getnotifyapp.com</a>
            </i18n-t>
        </div>
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        HiddenInput,
    },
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

.ui-notif__label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-notif__hint {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
