<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.sevenioApiKey"
            type="password"
            :label="$t('apiKeySevenIO')"
            required
            autocomplete="new-password"
            :help="$t('wayToGetSevenIOApiKey')"
        />
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.sevenioSender"
            type="text"
            :label="$t('senderSevenIO')"
            autocomplete="false"
            placeholder="Status Board"
        />
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.sevenioReceiver"
            type="number"
            :label="$t('receiverSevenIO')"
            required
            autocomplete="false"
            placeholder="0123456789"
            :help="$t('receiverInfoSevenIO')"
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
