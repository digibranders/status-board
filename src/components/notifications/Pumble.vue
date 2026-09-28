<template>
    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.webhookURL" type="url" :label="$t('Webhook URL')" required />
    </div>
    <div class="ui-notif__field">
        <a href="https://pumble.com/help/integrations/add-pumble-apps/incoming-webhooks-for-pumble/" target="_blank">
            {{ $t("documentationOf", ["Pumble Webbhook"]) }}
        </a>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}
</style>
