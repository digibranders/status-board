<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.webhookURL"
                type="url"
                pattern="https?://.+"
                :label="$t('Host URL')"
                required
            />
            <div class="ui-notif__hint">
                <i18n-t tag="p" keypath="Read more:" class="ui-notif__paragraph">
                    <a class="ui-notif__link" href="https://docs.keephq.dev/providers/documentation/statusboard-provider" target="_blank">
                        https://docs.keephq.dev/providers/documentation/statusboard-provider
                    </a>
                </i18n-t>
            </div>
        </div>

        <div class="ui-notif__field">
            <label for="webhook-apikey" class="ui-notif__label">{{ $t("API Key") }}</label>
            <HiddenInput id="webhook-apikey" v-model="notificationForm.notification.webhookAPIKey" :required="true"></HiddenInput>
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
    mounted() {
        this.notificationForm.notification.webhookURL ||= "";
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

.ui-notif__paragraph {
    margin: 0;
}

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
