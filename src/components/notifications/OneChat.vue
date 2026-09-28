<template>
    <div class="ui-notif">
        <!-- Access Token Input -->
        <div class="ui-notif__field">
            <label for="onechat-access-token" class="ui-notif__label">
                OneChat Access Token
                <span class="ui-notif__required">*</span>
            </label>
            <HiddenInput
                id="onechat-access-token"
                v-model="notificationForm.notification.accessToken"
                :required="true"
            ></HiddenInput>
            <div class="ui-notif__hint">
                <p class="ui-notif__paragraph">{{ $t("OneChatAccessToken") }}</p>
            </div>
        </div>

        <!-- Receiver ID Input -->
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.recieverId"
                type="text"
                :label="$t('OneChatUserIdOrGroupId')"
                required
            />
        </div>

        <!-- Bot ID Input -->
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.botId" type="text" :label="$t('OneChatBotId')" required />
        </div>

        <!-- Document Link -->
        <div class="ui-notif__hint">
            <i18n-t tag="p" keypath="Read more:" class="ui-notif__paragraph">
                <a class="ui-notif__link" href="https://chat-develop.one.th/docs" target="_blank">https://chat-develop.one.th/docs</a>
            </i18n-t>
        </div>
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        HiddenInput,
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

.ui-notif__label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-notif__required {
    color: var(--color-down);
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
