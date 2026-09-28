<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.serverChanSendKey"
            type="password"
            :label="$t('SendKey')"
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
