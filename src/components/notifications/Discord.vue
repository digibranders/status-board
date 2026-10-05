<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.discordWebhookUrl"
            type="password"
            :label="$t('Discord Webhook URL')"
            required
            autocomplete="false"
            :help="$t('wayToGetDiscordURL')"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.discordUsername"
            type="text"
            :label="$t('Bot Display Name')"
            autocomplete="false"
            :placeholder="$root.appName"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.discordPrefixMessage"
            type="text"
            :label="$t('Prefix Custom Message')"
            autocomplete="false"
            :placeholder="$t('Hello @everyone is...')"
        />
    </div>

    <div class="mb-3">
        <AppSelect
            v-model="notificationForm.notification.discordMessageFormat"
            :label="$t('discordMessageFormat')"
            :options="[
                { value: 'normal', label: $t('discordMessageFormatNormal') },
                { value: 'minimalist', label: $t('discordMessageFormatMinimalist') },
                { value: 'custom', label: $t('discordMessageFormatCustom') },
            ]"
        />
    </div>

    <div v-show="notificationForm.notification.discordMessageFormat === 'custom'">
        <div class="mb-3">
            <label for="discord-message-template" class="ui-notif__label">{{ $t("discordMessageTemplate") }}</label>
            <TemplatedTextarea
                id="discord-message-template"
                v-model="notificationForm.notification.discordMessageTemplate"
                :required="false"
                placeholder=""
            ></TemplatedTextarea>
            <div class="ui-notif__hint">{{ $t("discordUseMessageTemplateDescription") }}</div>
        </div>
    </div>

    <div class="mb-3">
        <AppSelect
            v-model="notificationForm.notification.discordChannelType"
            :label="$t('Select message type')"
            :options="[
                { value: 'channel', label: $t('Send to channel') },
                { value: 'createNewForumPost', label: $t('Create new forum post') },
                { value: 'postToThread', label: $t('postToExistingThread') },
            ]"
        />
    </div>

    <div v-if="notificationForm.notification.discordChannelType === 'createNewForumPost'">
        <div class="mb-3">
            <AppInput
                v-model="notificationForm.notification.postName"
                type="text"
                :label="$t('forumPostName')"
                autocomplete="false"
                :help="$t('whatHappensAtForumPost', { option: $t('postToExistingThread') })"
            />
        </div>
    </div>
    <div v-if="notificationForm.notification.discordChannelType === 'postToThread'">
        <div class="mb-3">
            <AppInput
                v-model="notificationForm.notification.threadId"
                type="text"
                :label="$t('threadForumPostID')"
                autocomplete="false"
                :placeholder="$t('e.g. {discordThreadID}', { discordThreadID: 1177566663751782411 })"
            />
            <div class="ui-notif__hint">
                <i18n-t keypath="wayToGetDiscordThreadId">
                    <a
                        href="https://support.discord.com/hc/en-us/articles/206346498-Where-can-I-find-my-User-Server-Message-ID-"
                        target="_blank"
                    >
                        {{ $t("here") }}
                    </a>
                </i18n-t>
            </div>
        </div>
    </div>

    <div class="mb-3">
        <AppSwitch v-model="notificationForm.notification.disableUrl">
            {{ $t("Disable URL in Notification") }}
        </AppSwitch>
    </div>

    <div class="mb-3">
        <AppSwitch v-model="notificationForm.notification.discordSuppressNotifications">
            {{ $t("Suppress Notifications") }}
        </AppSwitch>
        <div class="ui-notif__hint">
            {{ $t("discordSuppressNotificationsHelptext") }}
        </div>
    </div>
</template>
<script>
import TemplatedTextarea from "../TemplatedTextarea.vue";

export default {
    components: {
        TemplatedTextarea,
    },
    inject: [ "notificationForm" ],
    mounted() {
        if (!this.notificationForm.notification.discordChannelType) {
            this.notificationForm.notification.discordChannelType = "channel";
        }
        if (this.notificationForm.notification.disableUrl === undefined) {
            this.notificationForm.notification.disableUrl = false;
        }
        if (this.notificationForm.notification.discordSuppressNotifications === undefined) {
            this.notificationForm.notification.discordSuppressNotifications = false;
        }
        // Message format: default "normal"; migrate from old checkbox
        if (typeof this.notificationForm.notification.discordMessageFormat === "undefined") {
            const hadCustom =
                this.notificationForm.notification.discordUseMessageTemplate === true ||
                !!this.notificationForm.notification.discordMessageTemplate?.trim();
            this.notificationForm.notification.discordMessageFormat = hadCustom ? "custom" : "normal";
        }
    },
};
</script>

<style scoped>
.ui-notif__label {
    display: block;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    margin-bottom: 0.375rem;
}

.ui-notif__hint {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
