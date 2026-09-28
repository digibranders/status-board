<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.pushbulletAccessToken"
            type="password"
            :label="$t('Access Token')"
            required
            autocomplete="new-password"
        />
    </div>

    <i18n-t tag="p" keypath="More info on:" style="margin-top: 8px">
        <a href="https://docs.pushbullet.com" target="_blank">https://docs.pushbullet.com</a>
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
