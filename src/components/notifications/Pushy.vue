<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.pushyAPIKey"
            type="password"
            :label="$t('pushyAPIKey')"
            required
            autocomplete="new-password"
        />
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.pushyToken"
            type="password"
            :label="$t('pushyToken')"
            required
            autocomplete="new-password"
        />
    </div>
    <i18n-t tag="p" keypath="More info on:" style="margin-top: 8px">
        <a href="https://pushy.me/docs/api/send-notifications" target="_blank">
            https://pushy.me/docs/api/send-notifications
        </a>
    </i18n-t>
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
