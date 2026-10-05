<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <label for="gtxmessaging-api-key" class="ui-notif__label">{{ $t("API Key") }}</label>
            <HiddenInput
                id="gtxmessaging-api-key"
                v-model="notificationForm.notification.gtxMessagingApiKey"
                :required="true"
            ></HiddenInput>
            <div class="ui-notif__hint">
                {{ $t("gtxMessagingApiKeyHint") }}
            </div>
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.gtxMessagingFrom"
                type="text"
                :label="$t('From Phone Number / Transmission Path Originating Address (TPOA)')"
                required
            />
            <i18n-t tag="div" keypath="gtxMessagingFromHint" class="ui-notif__hint">
                <template #e164>
                    <a class="ui-notif__link" href="https://wikipedia.org/wiki/E.164">E.164</a>
                </template>
                <template #e212>
                    <a class="ui-notif__link" href="https://wikipedia.org/wiki/E.212">E.212</a>
                </template>
                <template #e214>
                    <a class="ui-notif__link" href="https://wikipedia.org/wiki/E.214">E.214</a>
                </template>
            </i18n-t>
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.gtxMessagingTo"
                type="text"
                pattern="^\+\d+$"
                :label="$t('To Phone Number')"
                required
            />
            <i18n-t tag="div" keypath="gtxMessagingToHint" class="ui-notif__hint">
                <template #e164>
                    <a class="ui-notif__link" href="https://wikipedia.org/wiki/E.164">E.164</a>
                </template>
                <template #e212>
                    <a class="ui-notif__link" href="https://wikipedia.org/wiki/E.212">E.212</a>
                </template>
                <template #e214>
                    <a class="ui-notif__link" href="https://wikipedia.org/wiki/E.214">E.214</a>
                </template>
            </i18n-t>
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

.ui-notif__hint {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
