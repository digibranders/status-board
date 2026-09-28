<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.serwersmsUsername"
            type="text"
            :label="$t('serwersmsAPIUser')"
            required
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.serwersmsPassword"
            type="password"
            :label="$t('serwersmsAPIPassword')"
            required
            autocomplete="new-password"
        />
    </div>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.serwersmsRecipientType"
            :label="$t('serwersmsRecipientType')"
            :options="[
                { value: 'phone', label: $t('serwersmsRecipientTypePhone') },
                { value: 'group', label: $t('serwersmsRecipientTypeGroup') },
            ]"
        />
    </div>
    <div v-if="notificationForm.notification.serwersmsRecipientType !== 'group'" class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.serwersmsPhoneNumber"
            type="text"
            :label="$t('serwersmsPhoneNumber')"
            required
        />
    </div>
    <div v-if="notificationForm.notification.serwersmsRecipientType === 'group'" class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.serwersmsGroupId"
            type="text"
            :label="$t('serwersmsGroupId')"
            required
            :help="$t('serwersmsGroupIdHelptext')"
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.serwersmsSenderName"
            type="text"
            minlength="3"
            maxlength="11"
            :label="$t('serwersmsSenderName')"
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
