<template>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.apiVersion"
            :label="$t('Bark API Version')"
            required
            :options="[
                { value: 'v1', label: 'v1' },
                { value: 'v2', label: 'v2' },
            ]"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.barkEndpoint"
            type="text"
            :label="$t('Bark Endpoint')"
            required
        />
        <i18n-t tag="div" keypath="wayToGetTeamsURL" class="ui-notif__help">
            <a href="https://github.com/Finb/Bark" target="_blank">{{ $t("here") }}</a>
        </i18n-t>
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.barkGroup"
            type="text"
            :label="$t('Bark Group')"
            required
        />
    </div>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.barkSound"
            :label="$t('Bark Sound')"
            required
            :options="[
                'alarm', 'anticipate', 'bell', 'birdsong', 'bloom', 'calypso', 'chime', 'choo',
                'descent', 'electronic', 'fanfare', 'glass', 'gotosleep', 'healthnotification',
                'horn', 'ladder', 'mailsent', 'minuet', 'multiwayinvitation', 'newmail', 'newsflash',
                'noir', 'paymentsuccess', 'shake', 'sherwoodforest', 'silence', 'spell', 'suspense',
                'telegraph', 'tiptoes', 'typewriters', 'update',
            ]"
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

.ui-notif__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
