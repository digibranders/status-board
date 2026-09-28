<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <label for="notifery-api-key" class="ui-notif__label">{{ $t("API Key") }}</label>
            <HiddenInput
                id="notifery-api-key"
                v-model="notificationForm.notification.notiferyApiKey"
                :required="true"
                autocomplete="new-password"
            ></HiddenInput>
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.notiferyTitle"
                type="text"
                :label="$t('Title')"
                placeholder="Status Board Alert"
            />
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.notiferyGroup"
                type="text"
                :label="$t('Group')"
                :placeholder="$t('Optional')"
            />
        </div>

        <i18n-t tag="p" keypath="More info on:" class="ui-notif__hint">
            <a class="ui-notif__link" href="https://docs.notifery.com/api/event/" target="_blank">https://docs.notifery.com/api/event/</a>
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

.ui-notif__hint {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
