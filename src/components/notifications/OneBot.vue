<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.httpAddr" type="text" :label="$t('onebotHttpAddress')" required />
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.accessToken" type="text" label="AccessToken" required />
            <div class="ui-notif__hint">
                <p class="ui-notif__paragraph">{{ $t("onebotSafetyTips") }}</p>
            </div>
        </div>

        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.msgType"
                :label="$t('onebotMessageType')"
                :options="[
                    { value: 'group', label: $t('onebotGroupMessage') },
                    { value: 'private', label: $t('onebotPrivateMessage') },
                ]"
            />
        </div>

        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.recieverId" type="text" :label="$t('onebotUserOrGroupId')" required />
        </div>

        <div class="ui-notif__hint">
            <i18n-t tag="p" keypath="Read more:" class="ui-notif__paragraph">
                <a class="ui-notif__link" href="https://github.com/botuniverse/onebot-11" target="_blank">
                    https://github.com/botuniverse/onebot-11
                </a>
            </i18n-t>
        </div>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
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

.ui-notif__hint {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}

.ui-notif__paragraph {
    margin: 0;
}

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
