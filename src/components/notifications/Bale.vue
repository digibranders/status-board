<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.baleBotToken"
            type="password"
            :label="$t('Bot Token')"
            required
            autocomplete="new-password"
        />
        <i18n-t tag="div" keypath="wayToGetBaleToken" class="ui-notif__help">
            <a href="https://ble.ir/BotFather" target="_blank">https://ble.ir/BotFather</a>
        </i18n-t>
    </div>

    <div class="ui-notif__field">
        <div class="ui-notif__input-row">
            <div class="ui-notif__input-grow">
                <AppInput
                    v-model="notificationForm.notification.baleChatID"
                    type="text"
                    :label="$t('Chat ID')"
                    required
                />
            </div>
            <AppButton
                v-if="notificationForm.notification.baleBotToken"
                variant="secondary"
                type="button"
                @click="autoGetBaleChatID"
            >
                {{ $t("Auto Get") }}
            </AppButton>
        </div>

        <div class="ui-notif__help">
            {{ $t("supportBaleChatID") }}

            <p style="margin-top: 8px">
                {{ $t("wayToGetBaleChatID") }}
            </p>

            <p style="margin-top: 8px">
                <a :href="baleGetUpdatesURL('withToken')" target="_blank" style="word-break: break-word">
                    {{ baleGetUpdatesURL("masked") }}
                </a>
            </p>
        </div>
    </div>
</template>

<script>
import axios from "axios";

export default {
    inject: [ "notificationForm" ],
    methods: {
        /**
         * Get the URL for bale updates
         * @param {string} mode Should the token be masked?
         * @returns {string} formatted URL
         */
        baleGetUpdatesURL(mode = "masked") {
            let token = `<${this.$t("YOUR BOT TOKEN HERE")}>`;

            if (this.notificationForm.notification.baleBotToken) {
                if (mode === "withToken") {
                    token = this.notificationForm.notification.baleBotToken;
                } else if (mode === "masked") {
                    token = "*".repeat(this.notificationForm.notification.baleBotToken.length);
                }
            }

            return `https://tapi.bale.ai/bot${token}/getUpdates`;
        },

        /**
         * Get the bale chat ID
         * @returns {Promise<void>}
         * @throws The chat ID could not be found
         */
        async autoGetBaleChatID() {
            try {
                let res = await axios.get(this.baleGetUpdatesURL("withToken"));

                if (res.data.result.length >= 1) {
                    let update = res.data.result[res.data.result.length - 1];

                    if (update.channel_post) {
                        this.notificationForm.notification.baleChatID = update.channel_post.chat.id;
                    } else if (update.message) {
                        this.notificationForm.notification.baleChatID = update.message.chat.id;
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

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__input-row {
    display: flex;
    align-items: flex-end;
    gap: 0.5rem;
}

.ui-notif__input-grow {
    flex: 1;
    min-width: 0;
}

.ui-notif__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
