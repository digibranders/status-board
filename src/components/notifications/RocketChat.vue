<template>
    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.rocketwebhookURL" type="text" :label="$t('Webhook URL')" required />
    </div>
    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.rocketusername" type="text" :label="$t('Username')" />
    </div>
    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.rocketiconemo" type="text" :label="$t('Icon Emoji')" />
    </div>
    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.rocketchannel" type="text" :label="$t('Channel Name')" />
    </div>
    <div class="ui-notif__help">
        <span class="ui-notif__required">*</span>
        {{ $t("Required") }}
        <i18n-t tag="p" keypath="aboutWebhooks" style="margin-top: 8px">
            <a href="https://docs.rocket.chat/guides/administration/administration/integrations" target="_blank">
                https://docs.rocket.chat/guides/administration/administration/integrations
            </a>
        </i18n-t>
        <p style="margin-top: 8px">
            {{ $t("aboutChannelName", ["rocket.chat"]) }}
        </p>
        <p style="margin-top: 8px">
            {{ $t("aboutStatusBoardURL") }}
        </p>
        <i18n-t tag="p" keypath="emojiCheatSheet" style="margin-top: 8px">
            <a href="https://www.webfx.com/tools/emoji-cheat-sheet/" target="_blank">
                https://www.webfx.com/tools/emoji-cheat-sheet/
            </a>
        </i18n-t>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__help {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}

.ui-notif__required {
    color: var(--color-down);
}
</style>
