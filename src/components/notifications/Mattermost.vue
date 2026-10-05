<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.mattermostWebhookUrl"
                type="text"
                :label="$t('Webhook URL')"
                required
            />
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.mattermostusername" type="text" :label="$t('Username')" />
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.mattermosticonurl" type="text" :label="$t('Icon URL')" />
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.mattermosticonemo" type="text" :label="$t('Icon Emoji')" />
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.mattermostchannel" type="text" :label="$t('Channel Name')" />
        </div>
        <div class="ui-notif__hint">
            <span class="ui-notif__required">*</span>
            {{ $t("Required") }}
            <i18n-t tag="p" keypath="aboutWebhooks" class="ui-notif__paragraph">
                <a class="ui-notif__link" href="https://developers.mattermost.com/integrate/webhooks/incoming/" target="_blank">
                    https://developers.mattermost.com/integrate/webhooks/incoming/
                </a>
            </i18n-t>
            <p class="ui-notif__paragraph">
                {{ $t("aboutMattermostChannelName") }}
            </p>
            <p class="ui-notif__paragraph">
                {{ $t("aboutStatusBoardURL") }}
            </p>
            <p class="ui-notif__paragraph">
                {{ $t("aboutIconURL") }}
            </p>
            <i18n-t tag="p" keypath="emojiCheatSheet" class="ui-notif__paragraph">
                <a class="ui-notif__link" href="https://www.webfx.com/tools/emoji-cheat-sheet/" target="_blank">
                    https://www.webfx.com/tools/emoji-cheat-sheet/
                </a>
            </i18n-t>
        </div>
    </div>
</template>

<script>
export default {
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

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
