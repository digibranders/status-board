<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.lunaseaTarget"
                :label="`${$t('lunaseaTarget')} *`"
                :options="[
                    { value: 'device', label: $t('lunaseaDeviceID') },
                    { value: 'user', label: $t('lunaseaUserID') },
                ]"
            />
        </div>
        <div v-if="notificationForm.notification.lunaseaTarget === 'device'" class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.lunaseaDevice"
                type="text"
                :label="`${$t('lunaseaDeviceID')} *`"
            />
        </div>
        <div v-if="notificationForm.notification.lunaseaTarget === 'user'" class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.lunaseaUserID"
                type="text"
                :label="`${$t('lunaseaUserID')} *`"
            />
        </div>
    </div>
</template>

<script lang="ts">
export default {
    inject: [ "notificationForm" ],
    mounted() {
        if (typeof this.notificationForm.notification.lunaseaTarget === "undefined") {
            this.notificationForm.notification.lunaseaTarget = "device";
        }
    },
};
</script>

<style scoped>
.ui-notif {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.ui-notif__field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
}
</style>
