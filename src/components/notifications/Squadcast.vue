<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.squadcastWebhookURL"
            :label="$t('Post URL')"
            type="url"
            :required="true"
        />
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
};
</script>
