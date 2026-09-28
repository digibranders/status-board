<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.clickupToken"
            type="password"
            :label="$t('ClickUp API Token')"
            required
            autocomplete="new-password"
            :help="$t('ClickUp API Token Description')"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.clickupWorkspaceId"
            type="text"
            :label="$t('ClickUp Workspace ID')"
            required
            autocomplete="off"
            :help="$t('ClickUp Workspace ID Description')"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.clickupChannelId"
            type="text"
            :label="$t('ClickUp Channel ID')"
            required
            autocomplete="off"
            :help="$t('ClickUp Channel ID Description')"
        />
    </div>

    <div class="mb-3">
        <AppSwitch v-model="notificationForm.notification.clickupDisableUrl">
            {{ $t("Disable URL in Notification") }}
        </AppSwitch>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    mounted() {},
};
</script>
