<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.stackfieldwebhookURL"
            :label="$t('Webhook URL')"
            type="text"
            :required="true"
        />

        <div class="form-text">
            <span style="color: red"><sup>*</sup></span>
            {{ $t("Required") }}
            <i18n-t tag="p" keypath="aboutWebhooks" style="margin-top: 8px">
                <a href="https://www.stackfield.com/developer-api#AnchorAPI2" target="_blank">
                    https://www.stackfield.com/developer-api#AnchorAPI2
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
