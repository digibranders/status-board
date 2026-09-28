<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.evolutionInstanceName"
            type="text"
            :label="$t('evolutionInstanceName')"
            required
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.evolutionApiUrl"
            type="text"
            :label="$t('API URL')"
            placeholder="https://evoapicloud.com/"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.evolutionAuthToken"
            type="password"
            :label="$t('Token')"
            required
            autocomplete="new-password"
        />
        <i18n-t tag="div" keypath="wayToGetEvolutionUrlAndToken" class="ui-notif__hint">
            <a href="https://evoapicloud.com" target="_blank">https://evoapicloud.com</a>
        </i18n-t>
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.evolutionRecipient"
            type="text"
            :label="$t('evolutionRecipient')"
            required
            :help="
                $t('wayToWriteEvolutionRecipient', [
                    '00117612345678',
                    '00117612345678@s.whatsapp.net',
                    '123456789012345678@g.us',
                ])
            "
        />
    </div>

    <div class="mb-3">
        <AppSwitch v-model="notificationForm.notification.evolutionUseCustomMessage">
            {{ $t("evolutionCustomMessageTitle") }}
        </AppSwitch>
        <div class="ui-notif__hint">{{ $t("evolutionCustomMessageDesc") }}</div>
    </div>

    <template v-if="notificationForm.notification.evolutionUseCustomMessage">
        <div class="mb-3">
            <TemplatedTextarea
                id="evolution-custom-message"
                v-model="notificationForm.notification.evolutionCustomMessage"
                :required="true"
                :placeholder="customMessagePlaceholder"
            ></TemplatedTextarea>
        </div>
    </template>

    <i18n-t tag="div" keypath="More info on:" class="mb-3 ui-notif__hint">
        <a href="https://evoapicloud.com/" target="_blank">https://evoapicloud.com/</a>
    </i18n-t>
</template>

<script>
import TemplatedTextarea from "../TemplatedTextarea.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        TemplatedTextarea,
    },
    computed: {
        customMessagePlaceholder() {
            return this.$t("Example:", [`[{{ name }}] [{{ status }}]\n{{ msg }}`]);
        },
    },
};
</script>

<style scoped>
.ui-notif__hint {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
