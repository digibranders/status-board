<template>
    <div class="mb-3">
        <AppSelect
            v-model="notificationForm.notification.threemaRecipientType"
            :label="$t('threemaRecipientType')"
            :options="[
                { value: 'identity', label: $t('threemaRecipientTypeIdentity') },
                { value: 'phone', label: $t('threemaRecipientTypePhone') },
                { value: 'email', label: $t('threemaRecipientTypeEmail') },
            ]"
        />
    </div>
    <div v-if="notificationForm.notification.threemaRecipientType === 'identity'" class="mb-3">
        <AppInput
            v-model="notificationForm.notification.threemaRecipient"
            :label="`${$t('threemaRecipient')} ${$t('threemaRecipientTypeIdentity')}`"
            :required="true"
        />
        <div class="form-text">
            <p>{{ $t("threemaRecipientTypeIdentityFormat") }}</p>
        </div>
    </div>
    <div v-else-if="notificationForm.notification.threemaRecipientType === 'phone'" class="mb-3">
        <AppInput
            v-model="notificationForm.notification.threemaRecipient"
            :label="`${$t('threemaRecipient')} ${$t('threemaRecipientTypePhone')}`"
            :required="true"
        />
        <div class="form-text">
            <p>{{ $t("threemaRecipientTypePhoneFormat") }}</p>
        </div>
    </div>
    <div v-else-if="notificationForm.notification.threemaRecipientType === 'email'" class="mb-3">
        <AppInput
            v-model="notificationForm.notification.threemaRecipient"
            type="email"
            :label="`${$t('threemaRecipient')} ${$t('threemaRecipientTypeEmail')}`"
            :required="true"
        />
    </div>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.threemaSenderIdentity"
            :label="$t('threemaSenderIdentity')"
            :required="true"
        />
        <div class="form-text">
            <p>{{ $t("threemaSenderIdentityFormat") }}</p>
        </div>
    </div>
    <div class="mb-3">
        <label class="form-label" for="threema-secret">{{ $t("threemaApiAuthenticationSecret") }}</label>
        <HiddenInput
            id="threema-secret"
            v-model="notificationForm.notification.threemaSecret"
            required
            autocomplete="false"
        ></HiddenInput>
    </div>
    <i18n-t class="form-text" keypath="wayToGetThreemaGateway" tag="div">
        <a href="https://threema.ch/en/gateway" target="_blank">{{ $t("here") }}</a>
    </i18n-t>
    <i18n-t class="form-text" keypath="threemaBasicModeInfo" tag="div">
        <a href="https://gateway.threema.ch/en/developer/api" target="_blank">{{ $t("here") }}</a>
    </i18n-t>
</template>
<script lang="ts" setup>
import HiddenInput from "../HiddenInput.vue";
</script>
