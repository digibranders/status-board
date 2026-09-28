<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.webhookUrl"
            :label="$t('Webhook URL')"
            type="text"
            :required="true"
        />
        <i18n-t tag="div" keypath="wayToGetTeamsURL" class="form-text">
            <a
                href="https://docs.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-incoming-webhook"
                target="_blank"
            >
                {{ $t("here") }}
            </a>
        </i18n-t>
    </div>

    <div class="mb-3">
        <AppSwitch v-model="notificationForm.notification.teamsEnableTags">
            {{ $t("teamsEnableTags") }}
        </AppSwitch>

        <div class="form-text">
            {{ $t("teamsEnableTagsDescription") }}
        </div>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
};
</script>
