<template>
    <div class="mb-3">
        <AppInput v-model="notificationForm.notification.appriseURL" type="text" :label="$t('Apprise URL')" required />
        <div class="ui-notif__hint">
            <p>{{ $t("Example:", ["twilio://AccountSid:AuthToken@FromPhoneNo"]) }}</p>
            <i18n-t tag="p" keypath="Read more:">
                <a href="https://github.com/caronc/apprise/wiki#notification-services" target="_blank">
                    https://github.com/caronc/apprise/wiki#notification-services
                </a>
            </i18n-t>
        </div>

        <AppInput v-model="notificationForm.notification.title" type="text" :label="$t('Title')" />
    </div>
    <div class="mb-3">
        <i18n-t tag="p" keypath="Status:">
            <span v-if="appriseInstalled" class="text-primary">{{ $t("appriseInstalled") }}</span>
            <i18n-t v-else tag="span" keypath="appriseNotInstalled" class="text-danger">
                <a href="https://github.com/caronc/apprise" target="_blank">{{ $t("Read more") }}</a>
            </i18n-t>
        </i18n-t>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    data() {
        return {
            appriseInstalled: false,
        };
    },
    mounted() {
        this.$root.getSocket().emit("checkApprise", (installed) => {
            this.appriseInstalled = installed;
        });
    },
};
</script>

<style scoped>
.ui-notif__hint {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
