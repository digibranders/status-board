<template>
    <div class="mb-3">
        <label for="push-api-key" class="form-label">{{ $t("API Key") }}</label>
        <HiddenInput
            id="push-api-key"
            v-model="notificationForm.notification.pushAPIKey"
            :required="true"
            autocomplete="new-password"
        ></HiddenInput>
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.pushTitle"
            :label="$t('Title')"
        />
    </div>

    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.pushChannel"
            :label="$t('Notification Channel')"
            :help="$t('Alphanumerical string and hyphens only')"
        />
    </div>

    <div class="mb-3">
        <AppSelect
            v-model="notificationForm.notification.pushSound"
            :label="$t('Sound')"
            :options="[
                { value: 'default', label: $t('Default') },
                { value: 'arcade', label: $t('Arcade') },
                { value: 'correct', label: $t('Correct') },
                { value: 'fail', label: $t('Fail') },
                { value: 'harp', label: $t('Harp') },
                { value: 'reveal', label: $t('Reveal') },
                { value: 'bubble', label: $t('Bubble') },
                { value: 'doorbell', label: $t('Doorbell') },
                { value: 'flute', label: $t('Flute') },
                { value: 'money', label: $t('Money') },
                { value: 'scifi', label: $t('Scifi') },
                { value: 'clear', label: $t('Clear') },
                { value: 'elevator', label: $t('Elevator') },
                { value: 'guitar', label: $t('Guitar') },
                { value: 'pop', label: $t('Pop') },
            ]"
        />
        <div class="form-text">
            {{ $t("Custom sound to override default notification sound") }}
        </div>
    </div>

    <div class="mb-3">
        <AppSwitch v-model="notificationForm.notification.pushTimeSensitive">
            {{ $t("Time Sensitive (iOS Only)") }}
        </AppSwitch>
        <div class="form-text">
            {{
                $t(
                    "Time sensitive notifications will be delivered immediately, even if the device is in do not disturb mode."
                )
            }}
        </div>
    </div>

    <i18n-t tag="p" keypath="More info on:" style="margin-top: 8px">
        <a href="https://docs.push.techulus.com" target="_blank">https://docs.push.techulus.com</a>
    </i18n-t>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        HiddenInput,
    },
    mounted() {
        if (typeof this.notificationForm.notification.pushTitle === "undefined") {
            this.notificationForm.notification.pushTitle = "Status Board";
        }
        if (typeof this.notificationForm.notification.pushChannel === "undefined") {
            this.notificationForm.notification.pushChannel = "status-board";
        }
        if (typeof this.notificationForm.notification.pushSound === "undefined") {
            this.notificationForm.notification.pushSound = "default";
        }
        if (typeof this.notificationForm.notification.pushTimeSensitive === "undefined") {
            this.notificationForm.notification.pushTimeSensitive = true;
        }
    },
};
</script>
