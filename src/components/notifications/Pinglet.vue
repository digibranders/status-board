<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.pingletPublishUrl"
            type="url"
            :label="$t('Pinglet Topic URL')"
            required
            autocomplete="false"
            placeholder="https://app.pinglet.co.uk/your-namespace/alerts"
            :help="$t('pingletTopicUrlDescription')"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.pingletApiKey"
            type="password"
            :label="$t('API Key')"
            required
            autocomplete="new-password"
        />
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
</style>
