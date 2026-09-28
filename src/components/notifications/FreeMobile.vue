<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.freemobileUser"
            type="text"
            :label="$t('Free Mobile User Identifier')"
            required
        />
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.freemobilePass"
            type="text"
            :label="$t('Free Mobile API Key')"
            required
        />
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
