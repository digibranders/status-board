<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <label for="gotify-application-token" class="ui-notif__label">{{ $t("Application Token") }}</label>
            <HiddenInput
                id="gotify-application-token"
                v-model="notificationForm.notification.gotifyapplicationToken"
                :required="true"
                autocomplete="new-password"
            ></HiddenInput>
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.gotifyserverurl"
                type="text"
                :label="$t('Server URL')"
                required
            />
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.gotifyPriority"
                type="number"
                :label="$t('Priority')"
                required
                :min="0"
                :max="10"
                :step="1"
            />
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
    mounted() {
        if (typeof this.notificationForm.notification.gotifyPriority === "undefined") {
            this.notificationForm.notification.gotifyPriority = 8;
        }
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
</style>
