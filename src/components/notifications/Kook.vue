<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <label for="kook-bot-token" class="ui-notif__label">{{ $t("Bot Token") }}</label>
            <HiddenInput
                id="kook-bot-token"
                v-model="notificationForm.notification.kookBotToken"
                :required="true"
                autocomplete="new-password"
            ></HiddenInput>
            <i18n-t tag="div" keypath="wayToGetKookBotToken" class="ui-notif__hint">
                <a class="ui-notif__link" href="https://developer.kookapp.cn/bot" target="_blank">https://developer.kookapp.cn/bot</a>
            </i18n-t>
        </div>

        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.kookGuildID" type="text" :label="$t('Guild ID')" required />

            <div class="ui-notif__hint">
                <p class="ui-notif__paragraph">
                    {{ $t("wayToGetKookGuildID") }}
                </p>
            </div>
        </div>

        <i18n-t tag="p" keypath="More info on:" class="ui-notif__hint">
            <a class="ui-notif__link" href="https://developer.kookapp.cn" target="_blank">https://developer.kookapp.cn</a>
        </i18n-t>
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

.ui-notif__paragraph {
    margin: 0;
}

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
