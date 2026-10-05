<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.fluxerWebhookUrl"
            type="password"
            :label="$t('Fluxer Webhook URL')"
            required
            autocomplete="false"
            :help="$t('wayToGetFluxerURL')"
        />
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.fluxerUsername"
            type="text"
            :label="$t('Bot Display Name')"
            autocomplete="false"
            :placeholder="$root.appName"
        />
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.fluxerPrefixMessage"
            type="text"
            :label="$t('Prefix Custom Message')"
            autocomplete="false"
            :placeholder="$t('Hello @everyone is...')"
        />
    </div>

    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.fluxerMessageFormat"
            :label="$t('fluxerMessageFormat')"
            :options="[
                { value: 'normal', label: $t('fluxerMessageFormatNormal') },
                { value: 'minimalist', label: $t('fluxerMessageFormatMinimalist') },
                { value: 'custom', label: $t('fluxerMessageFormatCustom') },
            ]"
        />
    </div>

    <div v-show="notificationForm.notification.fluxerMessageFormat === 'custom'">
        <div class="ui-notif__field">
            <label for="fluxer-message-template" class="ui-notif__label">{{ $t("fluxerMessageTemplate") }}</label>
            <TemplatedTextarea
                id="fluxer-message-template"
                v-model="notificationForm.notification.fluxerMessageTemplate"
                :required="false"
                placeholder=""
            ></TemplatedTextarea>
            <div class="ui-notif__help">{{ $t("fluxerUseMessageTemplateDescription") }}</div>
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
        if (!this.notificationForm.notification.fluxerChannelType) {
            this.notificationForm.notification.fluxerChannelType = "channel";
        }
        if (this.notificationForm.notification.disableUrl === undefined) {
            this.notificationForm.notification.disableUrl = false;
        }
        // Message format: default "normal"; migrate from old checkbox
        if (typeof this.notificationForm.notification.fluxerMessageFormat === "undefined") {
            const hadCustom =
                this.notificationForm.notification.fluxerUseMessageTemplate === true ||
                !!this.notificationForm.notification.fluxerMessageTemplate?.trim();
            this.notificationForm.notification.fluxerMessageFormat = hadCustom ? "custom" : "normal";
        }
    },
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__label {
    display: block;
    margin-bottom: 0.375rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-notif__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
