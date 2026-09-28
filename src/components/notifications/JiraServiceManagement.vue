<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.jsmCloudId" type="text" :label="$t('Cloud ID')" required />
            <i18n-t tag="p" keypath="aboutJiraCloudId" class="ui-notif__hint">
                <a class="ui-notif__link" href="https://support.atlassian.com/jira/kb/retrieve-my-atlassian-sites-cloud-id/" target="_blank">
                    {{ $t("see Jira Cloud Docs") }}
                </a>
            </i18n-t>
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.jsmEmail" type="email" :label="$t('Email')" required />
        </div>
        <div class="ui-notif__field">
            <label for="jsm-api-token" class="ui-notif__label">
                {{ $t("API Token") }}
                <span class="ui-notif__required">*</span>
            </label>
            <HiddenInput
                id="jsm-api-token"
                v-model="notificationForm.notification.jsmApiToken"
                required="true"
                autocomplete="false"
            ></HiddenInput>
        </div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.jsmPriority"
                type="number"
                :label="$t('Priority')"
                :min="1"
                :max="5"
                :step="1"
            />
        </div>
        <p class="ui-notif__hint">
            <span class="ui-notif__required">*</span>
            {{ $t("Required") }}
        </p>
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

.ui-notif__link {
    color: var(--color-accent-400);
}
</style>
