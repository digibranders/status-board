<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.indigoUrl"
                type="url"
                :label="$t('Indigo URL')"
                placeholder="https://your-reflector.indigodomo.net"
                required
            />
            <div class="ui-notif__hint">{{ $t("indigoUrlHelptext") }}</div>
        </div>

        <div class="ui-notif__field">
            <AppCheckbox v-model="notificationForm.notification.indigoIgnoreTlsError">
                {{ $t("Ignore TLS Error") }}
            </AppCheckbox>
            <div class="ui-notif__hint">{{ $t("indigoIgnoreTlsErrorHelptext") }}</div>
        </div>

        <div class="ui-notif__field">
            <label for="indigo-api-key" class="ui-notif__label">
                {{ $t("API Key") }}
                <span class="ui-notif__required">*</span>
            </label>
            <HiddenInput
                id="indigo-api-key"
                v-model="notificationForm.notification.indigoApiKey"
                :required="true"
                autocomplete="new-password"
            ></HiddenInput>
            <div class="ui-notif__hint">{{ $t("indigoApiKeyHelptext") }}</div>
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.indigoVariableId"
                type="number"
                :label="$t('Variable ID')"
                :min="1"
            />
            <div class="ui-notif__hint">{{ $t("indigoVariableIdHelptext") }}</div>
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.indigoActionGroupId"
                type="number"
                :label="$t('Action Group ID')"
                :min="1"
            />
            <div class="ui-notif__hint">{{ $t("indigoActionGroupIdHelptext") }}</div>
        </div>
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    components: {
        HiddenInput,
    },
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

.ui-notif__label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-notif__required {
    color: var(--color-down);
}

.ui-notif__hint {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}
</style>
