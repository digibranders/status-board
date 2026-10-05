<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <label for="max-bot-token" class="ui-notif__label">{{ $t("Bot Token") }}</label>
            <HiddenInput
                id="max-bot-token"
                v-model="notificationForm.notification.maxBotToken"
                :required="true"
                autocomplete="new-password"
            ></HiddenInput>
            <i18n-t tag="div" keypath="wayToGetMaxToken" class="ui-notif__hint">
                <a class="ui-notif__link" href="https://dev.max.ru/docs" target="_blank">https://dev.max.ru/docs</a>
            </i18n-t>
        </div>

        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.maxApiUrl" type="text" :label="$t('API URL')" required />
            <div class="ui-notif__hint">
                {{ $t("maxApiUrlDescription") }}
            </div>
        </div>

        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.maxChatID" type="text" :label="$t('Chat ID')" required />
            <div class="ui-notif__hint">
                {{ $t("wayToGetMaxChatID") }}
            </div>
        </div>

        <div class="ui-notif__field">
            <AppSwitch v-model="notificationForm.notification.maxUseTemplate">
                {{ $t("maxUseTemplate") }}
            </AppSwitch>
            <div class="ui-notif__hint">
                {{ $t("maxUseTemplateDescription") }}
            </div>
        </div>

        <template v-if="notificationForm.notification.maxUseTemplate">
            <div class="ui-notif__field">
                <AppSelect
                    v-model="notificationForm.notification.maxTemplateFormat"
                    :label="$t('Message Format')"
                    :options="[
                        { value: 'plain', label: $t('Plain Text') },
                        { value: 'markdown', label: 'Markdown' },
                        { value: 'html', label: 'HTML' },
                    ]"
                />
                <p class="ui-notif__hint">
                    {{ $t("maxTemplateFormatDescription") }}
                </p>

                <label class="ui-notif__label" for="max-message-template">{{ $t("Message Template") }}</label>
                <TemplatedTextarea
                    id="max-message-template"
                    v-model="notificationForm.notification.maxTemplate"
                    :required="true"
                ></TemplatedTextarea>
            </div>
        </template>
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
    mounted() {
        this.notificationForm.notification.maxApiUrl ||= "https://platform-api.max.ru";
        this.notificationForm.notification.maxTemplateFormat ||= "plain";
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
