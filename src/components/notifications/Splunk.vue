<template>
    <div class="mb-3">
        <label for="splunk-rest-url" class="form-label">{{ $t("Splunk Rest URL") }}</label>
        <HiddenInput
            id="splunk-rest-url"
            v-model="notificationForm.notification.splunkRestURL"
            :required="true"
            autocomplete="false"
        ></HiddenInput>
    </div>
    <div class="mb-3">
        <AppSelect
            v-model="notificationForm.notification.splunkSeverity"
            :label="$t('Severity')"
            :options="[
                { value: 'INFO', label: $t('info') },
                { value: 'WARNING', label: $t('warning') },
                { value: 'CRITICAL', label: $t('critical') },
            ]"
        />
    </div>
    <div class="mb-3">
        <AppSelect
            v-model="notificationForm.notification.splunkAutoResolve"
            :label="$t('Auto resolve or acknowledged')"
            :options="[
                { value: '0', label: $t('do nothing') },
                { value: 'ACKNOWLEDGEMENT', label: $t('auto acknowledged') },
                { value: 'RECOVERY', label: $t('auto resolve') },
            ]"
        />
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
