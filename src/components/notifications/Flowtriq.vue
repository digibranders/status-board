<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.flowtriqWebhookUrl"
            type="url"
            :label="$t('Flowtriq Webhook URL')"
            required
            autocomplete="false"
            placeholder="https://app.flowtriq.com/api/webhooks/..."
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.flowtriqApiKey"
            type="password"
            :label="$t('Flowtriq API Key')"
            autocomplete="false"
            :placeholder="$t('Optional')"
            :help="$t('flowtriqApiKeyDescription')"
        />
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    mounted() {},
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}
</style>
