<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.callMeBotEndpoint"
            type="text"
            :label="$t('Endpoint')"
            required
        />
        <i18n-t tag="div" keypath="callMeBotGet" class="ui-notif__help">
            <a href="https://www.callmebot.com/blog/free-api-facebook-messenger/" target="_blank">Facebook Messenger</a>
            <a href="https://www.callmebot.com/blog/test-whatsapp-api/" target="_blank">WhatsApp</a>
            <a href="https://www.callmebot.com/blog/telegram-phone-call-using-your-browser/" target="_blank">
                Telegram Call
            </a>
            1 message / 10 sec; 1 call / 65 sec
            <!--There is no public documentation available. This data is based on testing!-->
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
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
