<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.accessKeyId"
            type="password"
            :label="$t('AccessKeyId')"
            :required="true"
            autocomplete="new-password"
        />

        <AppInput
            v-model="notificationForm.notification.secretAccessKey"
            type="password"
            :label="$t('SecretAccessKey')"
            :required="true"
            autocomplete="new-password"
        />

        <AppInput
            v-model="notificationForm.notification.phonenumber"
            type="password"
            :label="$t('PhoneNumbers')"
            :required="true"
            autocomplete="new-password"
        />

        <AppInput v-model="notificationForm.notification.templateCode" type="text" :label="$t('TemplateCode')" required />

        <AppInput v-model="notificationForm.notification.signName" type="text" :label="$t('SignName')" required />

        <div class="ui-notif__switch-row">
            <AppSwitch v-model="notificationForm.notification.optionalParameters">
                {{ $t("OptionalParameters") }}
            </AppSwitch>
            <div class="ui-notif__hint">{{ $t("aliyun_enable_optional_variables_at_the_risk_of_non_delivery") }}</div>
        </div>

        <div class="ui-notif__hint">
            <i18n-t tag="p" keypath="aliyun-template-requirements-and-parameters">
                <template #parameters>
                    <code>${name} ${time} ${status}</code>
                </template>
            </i18n-t>
            <i18n-t tag="p" keypath="aliyun-template-optional-parameters">
                <template #parameters>
                    <code>${msg}</code>
                </template>
            </i18n-t>
            <i18n-t tag="p" keypath="Read more:">
                <a href="https://help.aliyun.com/document_detail/101414.html" target="_blank">
                    https://help.aliyun.com/document_detail/101414.html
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
.ui-notif__hint {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}

.ui-notif__switch-row {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    margin: 0.75rem 0;
}
</style>
