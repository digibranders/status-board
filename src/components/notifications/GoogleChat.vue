<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.googleChatWebhookURL"
            type="text"
            :label="$t('Webhook URL')"
            required
        />
        <i18n-t tag="p" keypath="aboutWebhooks" class="ui-notif__help">
            <a href="https://developers.google.com/chat/how-tos/webhooks" target="_blank">
                https://developers.google.com/chat/how-tos/webhooks
            </a>
        </i18n-t>
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model.number="notificationForm.notification.googleChatMaxRetries"
            type="number"
            :label="$t('Maximum Retries')"
            min="1"
            max="10"
            step="1"
            required
            :help="$t('Number of retry attempts if webhook fails')"
        />
    </div>

    <div class="ui-notif__field">
        <AppSwitch v-model="notificationForm.notification.googleChatUseTemplate">
            {{ $t("Template plain text instead of using cards") }}
        </AppSwitch>
        <i18n-t tag="p" class="ui-notif__help" keypath="issueWithGoogleChatOnAndroidHelptext">
            <template #issuetackerURL>
                <a href="https://issuetracker.google.com/issues/283746283" target="_blank">
                    issuetracker.google.com/issues/283746283
                </a>
            </template>
        </i18n-t>
    </div>

    <template v-if="notificationForm.notification.googleChatUseTemplate">
        <div class="ui-notif__field">
            <TemplatedTextarea
                id="google-chat-template"
                v-model="notificationForm.notification.googleChatTemplate"
                :required="true"
                :placeholder="googleChatTemplatePlaceholder"
            />
        </div>
    </template>
</template>

<script>
import TemplatedTextarea from "../TemplatedTextarea.vue";

export default {
    inject: [ "notificationForm" ],
    name: "GoogleChat",
    components: {
        TemplatedTextarea,
    },
    computed: {
        googleChatTemplatePlaceholder() {
            return this.$t("Example:", [
                "{{ name }} - {{ msg }}{% if hostnameOrURL %} ({{ hostnameOrURL }}){% endif %}",
            ]);
        },
    },
    mounted() {
        // Initialize default if needed
        if (!this.notificationForm.notification.googleChatMaxRetries) {
            this.notificationForm.notification.googleChatMaxRetries ||= 1;
        }
    },
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
