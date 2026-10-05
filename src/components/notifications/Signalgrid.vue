<template>
    <div class="mb-3">
        <label for="signalgrid-client-key" class="form-label">{{ $t("Client Key") }}</label>
        <HiddenInput
            id="signalgrid-client-key"
            v-model="notificationForm.notification.signalgridClientKey"
            :required="true"
            autocomplete="new-password"
        ></HiddenInput>
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.signalgridChannel"
            :label="$t('Channel')"
            type="text"
            :required="true"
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
