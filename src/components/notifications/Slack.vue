<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.slackwebhookURL"
            :label="$t('Webhook URL')"
            type="text"
            :required="true"
        />
        <AppInput v-model="notificationForm.notification.slackusername" :label="$t('Username')" type="text" :help="$t('aboutSlackUsername')" />
        <AppInput v-model="notificationForm.notification.slackiconemo" :label="$t('Icon Emoji')" type="text" />
        <AppInput v-model="notificationForm.notification.slackchannel" :label="$t('Channel Name')" type="text" />

        <div class="mb-3">
            <p class="ui-notif__label">{{ $t("Message format") }}</p>
            <AppSwitch v-model="notificationForm.notification.slackrichmessage">
                {{ $t("Send rich messages") }}
            </AppSwitch>
        </div>

        <div class="mb-3">
            <AppSwitch v-model="notificationForm.notification.slackIncludeGroupName">
                {{ $t("slackIncludeGroupName") }}
            </AppSwitch>
            <div class="form-text">
                {{ $t("slackIncludeGroupNameDescription") }}
            </div>
        </div>

        <div class="mb-3">
            <AppSwitch v-model="notificationForm.notification.slackUseTemplate">
                {{ $t("slackUseTemplate") }}
            </AppSwitch>
            <div class="form-text">
                {{ $t("slackUseTemplateDescription") }}
            </div>
        </div>

        <template v-if="notificationForm.notification.slackUseTemplate">
            <div class="mb-3">
                <label class="form-label" for="slack-message-template">{{ $t("Message Template") }}</label>
                <TemplatedTextarea
                    id="slack-message-template"
                    v-model="notificationForm.notification.slackTemplate"
                    :required="true"
                    :placeholder="slackTemplatedTextareaPlaceholder"
                ></TemplatedTextarea>
            </div>
        </template>

        <div class="form-text">
            <span style="color: red"><sup>*</sup></span>
            {{ $t("Required") }}
            <i18n-t tag="p" keypath="aboutWebhooks" style="margin-top: 8px">
                <a href="https://api.slack.com/messaging/webhooks" target="_blank">
                    https://api.slack.com/messaging/webhooks
                </a>
            </i18n-t>
            <p style="margin-top: 8px">
                {{ $t("aboutChannelName", ["slack"]) }}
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

        <AppSwitch v-model="notificationForm.notification.slackchannelnotify">
            {{ $t("Notify Channel") }}
        </AppSwitch>
        <div class="form-text">
            {{ $t("aboutNotifyChannel") }}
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
    computed: {
        slackTemplatedTextareaPlaceholder() {
            return this.$t("Example:", [
                `
Status Board Alert{% if monitorJSON %} - {{ monitorJSON['name'] }}{% endif %}
{% if monitorJSON and monitorJSON.path and monitorJSON.path.length > 1 %}_{{ monitorJSON.path.slice(0, -1).join(' / ') }}_\n{% endif %}
{{ msg }}
                `,
            ]);
        },
    },
    mounted() {
        if (typeof this.notificationForm.notification.slackIncludeGroupName === "undefined") {
            this.notificationForm.notification.slackIncludeGroupName = true;
        }
    },
};
</script>

<style scoped>
.ui-notif__label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    margin-bottom: 0.375rem;
}
</style>
