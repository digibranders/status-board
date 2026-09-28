<template>
    <div class="mb-3">
        <AppInput v-model="notificationForm.notification.alertaApiEndpoint" type="text" :label="$t('alertaApiEndpoint')" required />
        <AppInput v-model="notificationForm.notification.alertaEnvironment" type="text" :label="$t('alertaEnvironment')" required />
        <AppInput v-model="notificationForm.notification.alertaApiKey" type="text" :label="$t('alertaApiKey')" required />
        <AppInput
            v-model="notificationForm.notification.alertaAlertState"
            type="text"
            :label="$t('alertaAlertState')"
            placeholder="critical"
            required
        />
        <AppInput
            v-model="notificationForm.notification.alertaRecoverState"
            type="text"
            :label="$t('alertaRecoverState')"
            placeholder="cleared"
            required
        />
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
};
</script>
