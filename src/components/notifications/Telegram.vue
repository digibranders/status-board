<template>
    <div class="mb-3">
        <HiddenInput
            v-model="notificationForm.notification.telegramBotToken"
            :label="$t('Bot Token')"
            :required="true"
            autocomplete="new-password"
        ></HiddenInput>
        <i18n-t tag="div" keypath="wayToGetTelegramToken" class="form-text">
            <a href="https://t.me/BotFather" target="_blank">https://t.me/BotFather</a>
        </i18n-t>
    </div>

    <div class="mb-3">
        <AppInput v-model="notificationForm.notification.telegramChatID" type="text" :label="$t('Chat ID')" required>
            <template v-if="notificationForm.notification.telegramBotToken" #suffix>
                <AppButton variant="ghost" size="sm" type="button" @click="autoGetTelegramChatID">
                    {{ $t("Auto Get") }}
                </AppButton>
            </template>
        </AppInput>

        <div class="form-text">
            {{ $t("supportTelegramChatID") }}

            <p style="margin-top: 8px">
                {{ $t("wayToGetTelegramChatID") }}
            </p>

            <p style="margin-top: 8px">
                <a :href="telegramGetUpdatesURL('withToken')" target="_blank" style="word-break: break-word">
                    {{ telegramGetUpdatesURL("masked") }}
                </a>
            </p>
        </div>

        <AppInput
            v-model="notificationForm.notification.telegramMessageThreadID"
            :label="$t('telegramMessageThreadID')"
            :help="$t('telegramMessageThreadIDDescription')"
        />

        <AppInput
            v-model="notificationForm.notification.telegramServerUrl"
            :label="$t('telegramServerUrl')"
        />
        <div class="form-text">
            <i18n-t keypath="telegramServerUrlDescription">
                <a href="https://core.telegram.org/bots/api#using-a-local-bot-api-server" target="_blank">
                    {{ $t("here") }}
                </a>
                <a href="https://api.telegram.org" target="_blank">https://api.telegram.org</a>
            </i18n-t>
        </div>
    </div>

    <div class="mb-3">
        <AppSwitch v-model="notificationForm.notification.telegramUseTemplate">
            {{ $t("telegramUseTemplate") }}
        </AppSwitch>

        <div class="form-text">
            {{ $t("telegramUseTemplateDescription") }}
        </div>
    </div>

    <template v-if="notificationForm.notification.telegramUseTemplate">
        <div class="mb-3">
            <AppSelect
                v-model="notificationForm.notification.telegramTemplateParseMode"
                :label="$t('Message Format')"
                :options="[
                    { value: 'plain', label: $t('Plain Text') },
                    { value: 'HTML', label: 'HTML' },
                    { value: 'MarkdownV2', label: 'MarkdownV2' },
                ]"
            />
            <i18n-t tag="p" keypath="telegramTemplateFormatDescription" class="form-text">
                <a href="https://core.telegram.org/bots/api#formatting-options" target="_blank">
                    {{ $t("documentation") }}
                </a>
            </i18n-t>

            <label class="ui-field__label" for="message_template">{{ $t("Message Template") }}</label>
            <TemplatedTextarea
                id="message_template"
                v-model="notificationForm.notification.telegramTemplate"
                :required="true"
                :placeholder="telegramTemplatedTextareaPlaceholder"
            ></TemplatedTextarea>
        </div>
    </template>

    <div class="mb-3">
        <AppSwitch v-model="notificationForm.notification.telegramSendSilently">
            {{ $t("telegramSendSilently") }}
        </AppSwitch>

        <div class="form-text">
            {{ $t("telegramSendSilentlyDescription") }}
        </div>
    </div>

    <div class="mb-3">
        <AppSwitch v-model="notificationForm.notification.telegramProtectContent">
            {{ $t("telegramProtectContent") }}
        </AppSwitch>

        <div class="form-text">
            {{ $t("telegramProtectContentDescription") }}
        </div>
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";
import TemplatedTextarea from "../TemplatedTextarea.vue";
import axios from "axios";

export default {
    components: {
        HiddenInput,
        TemplatedTextarea,
    },
    inject: [ "notificationForm" ],
    computed: {
        telegramTemplatedTextareaPlaceholder() {
            return this.$t("Example:", [
                `
Status Board Alert{% if monitorJSON %} - {{ monitorJSON['name'] }}{% endif %}

{{ msg }}
                `,
            ]);
        },
    },
    mounted() {
        this.notificationForm.notification.telegramServerUrl ||= "https://api.telegram.org";
    },
    methods: {
        /**
         * Get the URL for telegram updates
         * @param {string} mode Should the token be masked?
         * @returns {string} formatted URL
         */
        telegramGetUpdatesURL(mode = "masked") {
            let token = `<${this.$t("YOUR BOT TOKEN HERE")}>`;

            if (this.notificationForm.notification.telegramBotToken) {
                if (mode === "withToken") {
                    token = this.notificationForm.notification.telegramBotToken;
                } else if (mode === "masked") {
                    token = "*".repeat(this.notificationForm.notification.telegramBotToken.length);
                }
            }

            return `${this.notificationForm.notification.telegramServerUrl}/bot${token}/getUpdates`;
        },

        /**
         * Get the telegram chat ID
         * @returns {Promise<void>}
         * @throws The chat ID could not be found
         */
        async autoGetTelegramChatID() {
            try {
                let res = await axios.get(this.telegramGetUpdatesURL("withToken"));

                if (res.data.result.length >= 1) {
                    let update = res.data.result[res.data.result.length - 1];

                    if (update.channel_post) {
                        this.notificationForm.notification.telegramChatID = update.channel_post.chat.id;
                    } else if (update.message) {
                        this.notificationForm.notification.telegramChatID = update.message.chat.id;
                    } else {
                        throw new Error(this.$t("chatIDNotFound"));
                    }
                } else {
                    throw new Error(this.$t("chatIDNotFound"));
                }
            } catch (error) {
                this.$root.toastError(error.message);
            }
        },
    },
};
</script>

<style lang="scss" scoped>
:deep(textarea) {
    min-height: 150px;
}
</style>
