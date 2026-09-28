<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.pushdeerServer"
            type="text"
            :label="$t('PushDeer Server URL')"
            placeholder="https://api2.pushdeer.com"
            :help="$t('pushDeerServerDescription')"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.pushdeerKey"
            type="password"
            :label="$t('PushDeer Key')"
            required
            autocomplete="new-password"
            placeholder="PDUxxxx"
        />
    </div>

    <i18n-t tag="p" keypath="More info on:" style="margin-top: 8px">
        <a href="http://www.pushdeer.com/" rel="noopener noreferrer" target="_blank">http://www.pushdeer.com/</a>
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
