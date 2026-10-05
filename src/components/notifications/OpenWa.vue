<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.openwaApiUrl"
                placeholder="http://localhost:2785/"
                type="url"
                :label="$t('API URL')"
                required
            />
            <div class="ui-notif__hint">{{ $t("wayToGetOpenwaApiUrl") }}</div>
        </div>

        <div class="ui-notif__field">
            <label for="openwa-api-key" class="ui-notif__label">{{ $t("API Key") }}</label>
            <HiddenInput
                id="openwa-api-key"
                v-model="notificationForm.notification.openwaApiKey"
                :required="true"
                autocomplete="new-password"
            ></HiddenInput>
            <div class="ui-notif__hint">{{ $t("wayToGetOpenwaApiKey") }}</div>
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.openwaSession"
                type="text"
                placeholder="default"
                :label="$t('openwaSession')"
                required
            />
            <div class="ui-notif__hint">{{ $t("wayToGetOpenwaSession") }}</div>
        </div>

        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.openwaChatId" type="text" :label="$t('openwaChatId')" required />
            <div class="ui-notif__hint">
                {{ $t("wayToWriteOpenwaChatId", ["00117612345678@c.us", "123456789012345678@g.us", "1234567890@lid"]) }}
            </div>
        </div>

        <div class="ui-notif__field">
            <AppSwitch v-model="notificationForm.notification.openwaUseCustomMessage">
                {{ $t("openwaCustomMessageTitle") }}
            </AppSwitch>
            <div class="ui-notif__hint">{{ $t("openwaCustomMessageDesc") }}</div>
        </div>

        <template v-if="notificationForm.notification.openwaUseCustomMessage">
            <div class="ui-notif__field">
                <TemplatedTextarea
                    id="openwa-custom-message"
                    v-model="notificationForm.notification.openwaCustomMessage"
                    :required="true"
                    :placeholder="customMessagePlaceholder"
                ></TemplatedTextarea>
            </div>
        </template>

        <i18n-t tag="div" keypath="More info on:" class="ui-notif__hint">
            <a class="ui-notif__link" href="https://www.open-wa.org/" target="_blank">https://www.open-wa.org/</a>
        </i18n-t>
    </div>
</template>
<script>
import HiddenInput from "../HiddenInput.vue";
import TemplatedTextarea from "../TemplatedTextarea.vue";

export default {
    components: {
        HiddenInput,
        TemplatedTextarea,
    },
    inject: [ "notificationForm" ],
    computed: {
        customMessagePlaceholder() {
            return this.$t("Example:", [`[{{ name }}] [{{ status }}]\n{{ msg }}`]);
        },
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
