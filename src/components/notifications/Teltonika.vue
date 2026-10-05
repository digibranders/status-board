<template>
    <div class="mb-3">
        <i18n-t keypath="teltonikaVersionWarning" tag="div" class="form-text"></i18n-t>
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.teltonikaUrl"
            type="url"
            :label="$t('teltonikaUrl')"
            placeholder="192.168.100.1"
            :required="true"
        />
        <i18n-t keypath="teltonikaUrlHelptext" tag="div" class="form-text">
            <code>https://192.168.100.1</code>
            <code>http://teltonika.domain.com:8080</code>
        </i18n-t>
    </div>
    <div class="mb-3">
        <AppSwitch v-model="notificationForm.notification.teltonikaUnsafeTls">
            {{ $t("teltonikaUnsafeTls") }}
        </AppSwitch>
        <i18n-t keypath="teltonikaUnsafeTlsDescription" tag="div" class="form-text"></i18n-t>
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.teltonikaUsername"
            :label="$t('teltonikaUsername')"
            :required="true"
        />
        <i18n-t keypath="teltonikaUsernameHelptext" tag="div" class="form-text"></i18n-t>
    </div>
    <div class="mb-3">
        <label for="teltonika-password" class="form-label">{{ $t("teltonikaPassword") }}</label>
        <HiddenInput
            id="teltonika-password"
            v-model="notificationForm.notification.teltonikaPassword"
            :required="true"
            autocomplete="new-password"
        ></HiddenInput>
        <i18n-t keypath="teltonikaPasswordHelptext" tag="div" class="form-text">
            <code>https://192.168.100.1/system/admin/multiusers/users_configuration</code>
        </i18n-t>
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.teltonikaModem"
            :label="$t('teltonikaModem')"
            :required="true"
        />
        <i18n-t keypath="teltonikaModemHelptext" tag="div" class="form-text">
            <code>1-1</code>
        </i18n-t>
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.teltonikaPhoneNumber"
            :label="$t('teltonikaPhoneNumber')"
            :required="true"
        />
        <i18n-t keypath="teltonikaPhoneNumberHelptext" tag="div" class="form-text">
            <code>+336xxxxxxxx</code>
            <code>+496xxxxxxxx</code>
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
