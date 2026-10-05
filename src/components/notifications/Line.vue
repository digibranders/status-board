<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <label for="line-channel-access-token" class="ui-notif__label">
                {{ $t("Channel access token (Long-lived)") }}
            </label>
            <HiddenInput
                id="line-channel-access-token"
                v-model="notificationForm.notification.lineChannelAccessToken"
                :required="true"
                autocomplete="new-password"
            ></HiddenInput>
        </div>
        <i18n-t tag="div" keypath="lineDevConsoleTo" class="ui-notif__hint">
            <b>{{ $t("Messaging API") }}</b>
        </i18n-t>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.lineUserID" type="text" :label="$t('Your User ID')" required />
        </div>
        <i18n-t tag="div" keypath="lineDevConsoleTo" class="ui-notif__hint">
            <b>{{ $t("Basic Settings") }}</b>
        </i18n-t>
        <i18n-t tag="div" keypath="wayToGetLineChannelToken" class="ui-notif__hint">
            <a class="ui-notif__link" href="https://developers.line.biz/console/" target="_blank">
                {{ $t("Line Developers Console") }}
            </a>
        </i18n-t>
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    components: {
        HiddenInput,
    },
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

.ui-notif__label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-notif__hint {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
