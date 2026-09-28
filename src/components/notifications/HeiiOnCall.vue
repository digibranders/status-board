<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <label for="heiioncall-apikey" class="ui-notif__label">
                {{ $t("API Key") }}
                <span class="ui-notif__required">*</span>
            </label>
            <HiddenInput
                id="heiioncall-apikey"
                v-model="notificationForm.notification.heiiOnCallApiKey"
                required="true"
                autocomplete="false"
            ></HiddenInput>
        </div>
        <div class="ui-notif__field">
            <label for="heiioncall-trigger-id" class="ui-notif__label">
                Trigger ID
                <span class="ui-notif__required">*</span>
            </label>
            <HiddenInput
                id="heiioncall-trigger-id"
                v-model="notificationForm.notification.heiiOnCallTriggerId"
                required="true"
                autocomplete="false"
            ></HiddenInput>
        </div>
        <i18n-t tag="p" keypath="wayToGetHeiiOnCallDetails" class="ui-notif__hint">
            <template #documentation>
                <a class="ui-notif__link" href="https://heiioncall.com/docs" target="_blank">
                    {{ $t("documentationOf", ["Heii On-Call"]) }}
                </a>
            </template>
        </i18n-t>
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

.ui-notif__required {
    color: var(--color-down);
}

.ui-notif__hint {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
