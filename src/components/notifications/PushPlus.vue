<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.pushPlusSendKey"
            type="password"
            :label="$t('SendKey')"
            required
            autocomplete="new-password"
        />
    </div>
    <i18n-t tag="div" keypath="More info on:" class="ui-notif__field ui-notif__help">
        <a href="https://www.pushplus.plus/" target="_blank">https://www.pushplus.plus/</a>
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

.ui-notif__help {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
