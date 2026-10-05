<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.host" type="text" :label="`${$t('Nextcloud host')} *`" />
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.conversationToken"
                type="text"
                :label="`${$t('Conversation token')} *`"
            />
        </div>

        <div class="ui-notif__field">
            <label for="nextcloud-bot-secret" class="ui-notif__label">
                {{ $t("Bot secret") }}
                <span class="ui-notif__required">*</span>
            </label>
            <HiddenInput
                id="nextcloud-bot-secret"
                v-model="notificationForm.notification.botSecret"
                :required="true"
                autocomplete="new-password"
            ></HiddenInput>
        </div>

        <div class="ui-notif__field">
            <AppSwitch v-model="notificationForm.notification.sendSilentUp">
                {{ $t("Send UP silently") }}
            </AppSwitch>
        </div>

        <div class="ui-notif__field">
            <AppSwitch v-model="notificationForm.notification.sendSilentDown">
                {{ $t("Send DOWN silently") }}
            </AppSwitch>
        </div>

        <div class="ui-notif__field">
            <div class="ui-notif__hint">
                <p class="ui-notif__paragraph">{{ $t("Installing a Nextcloud Talk bot requires administrative access to the server.") }}</p>
                <p class="ui-notif__paragraph">{{ $t("Example:") }}</p>
                <pre class="ui-notif__pre">
# Setup bot
occ talk:bot:install \
    --feature response --no-setup \
    "Uptime Bot" "Secret" \
    https://uptime.domain.invalid

# Obtain BotId
occ talk:bot:list

# Add bot to a conversation
occ talk:bot:setup &lt;BotId&gt; &lt;ConversationToken&gt;
                </pre>

                <i18n-t tag="p" keypath="Read more:" class="ui-notif__paragraph">
                    <a class="ui-notif__link" href="https://nextcloud-talk.readthedocs.io/en/latest/bot-list/#status-board" target="_blank">
                        https://nextcloud-talk.readthedocs.io
                    </a>
                </i18n-t>
            </div>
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

.ui-notif__paragraph {
    margin: 0.5rem 0 0;
}

.ui-notif__pre {
    background-color: var(--surface-raised);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-control);
    padding: 0.75rem;
    font-family: var(--font-mono);
    font-size: 0.8125rem;
    color: var(--text-primary);
    overflow-x: auto;
}

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
