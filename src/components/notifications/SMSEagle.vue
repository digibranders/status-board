<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smseagleUrl"
            type="text"
            minlength="7"
            :label="$t('smseagleUrl')"
            placeholder="http://127.0.0.1"
            required
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.smseagleToken"
            type="password"
            :label="$t('smseagleToken')"
            required
        />
    </div>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.smseagleApiType"
            :label="$t('smseagleApiType')"
            :options="[
                { value: 'smseagle-apiv1', label: $t('smseagleApiv1') },
                { value: 'smseagle-apiv2', label: $t('smseagleApiv2') },
            ]"
        />
        <i18n-t tag="div" keypath="smseagleDocs" class="ui-notif__help">
            <a href="https://www.smseagle.eu/api/" target="_blank">https://www.smseagle.eu/api/</a>
        </i18n-t>
    </div>
    <div v-if="notificationForm.notification.smseagleApiType === 'smseagle-apiv1'" class="ui-notif__field">
        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.smseagleRecipientType"
                :label="$t('smseagleRecipientType')"
                :options="[
                    { value: 'smseagle-to', label: $t('smseagleTo') },
                    { value: 'smseagle-group', label: $t('smseagleGroup') },
                    { value: 'smseagle-contact', label: $t('smseagleContact') },
                ]"
            />
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.smseagleRecipient" type="text" :label="$t('smseagleRecipient')" required />
        </div>
        <div
            v-if="
                notificationForm.notification.smseagleMsgType === 'smseagle-sms' ||
                notificationForm.notification.smseagleRecipientType !== 'smseagle-to'
            "
            class="ui-notif__field"
        >
            <AppInput
                v-model="notificationForm.notification.smseaglePriority"
                type="number"
                :label="$t('smseaglePriority')"
                min="0"
                max="9"
                step="1"
                placeholder="0"
                required
            />
        </div>
        <div
            v-if="
                notificationForm.notification.smseagleMsgType === 'smseagle-sms' ||
                notificationForm.notification.smseagleRecipientType !== 'smseagle-to'
            "
            class="ui-notif__field"
        >
            <AppSwitch v-model="notificationForm.notification.smseagleEncoding">
                {{ $t("smseagleEncoding") }}
            </AppSwitch>
        </div>
        <div v-if="notificationForm.notification.smseagleRecipientType === 'smseagle-to'" class="ui-notif__field">
            <div class="ui-notif__field">
                <AppSelect
                    v-model="notificationForm.notification.smseagleMsgType"
                    :label="$t('smseagleMsgType')"
                    :options="[
                        { value: 'smseagle-sms', label: $t('smseagleMsgSms') },
                        { value: 'smseagle-ring', label: $t('smseagleMsgRing') },
                        { value: 'smseagle-tts', label: $t('smseagleMsgTts') },
                        { value: 'smseagle-tts-advanced', label: $t('smseagleMsgTtsAdvanced') },
                    ]"
                />
            </div>
            <div
                v-if="
                    notificationForm.notification.smseagleMsgType === 'smseagle-ring' ||
                    notificationForm.notification.smseagleMsgType === 'smseagle-tts' ||
                    notificationForm.notification.smseagleMsgType === 'smseagle-tts-advanced'
                "
                class="ui-notif__field"
            >
                <AppInput
                    v-model="notificationForm.notification.smseagleDuration"
                    type="number"
                    :label="$t('smseagleDuration')"
                    min="0"
                    max="30"
                    step="1"
                    placeholder="10"
                />
            </div>
            <div v-if="notificationForm.notification.smseagleMsgType === 'smseagle-tts-advanced'" class="ui-notif__field">
                <AppInput
                    v-model="notificationForm.notification.smseagleTtsModel"
                    type="number"
                    :label="$t('smseagleTtsModel')"
                    placeholder="1"
                    required
                />
            </div>
        </div>
    </div>

    <div v-if="notificationForm.notification.smseagleApiType === 'smseagle-apiv2'" class="ui-notif__field">
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.smseagleRecipientTo"
                type="text"
                :label="$t('smseagleTo')"
            />
            <i18n-t tag="div" keypath="smseagleComma" class="ui-notif__help" />
        </div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.smseagleRecipientGroup"
                type="text"
                :label="$t('smseagleGroupV2')"
            />
            <i18n-t tag="div" keypath="smseagleComma" class="ui-notif__help" />
        </div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.smseagleRecipientContact"
                type="text"
                :label="$t('smseagleContactV2')"
            />
            <i18n-t tag="div" keypath="smseagleComma" class="ui-notif__help" />
        </div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.smseaglePriority"
                type="number"
                :label="$t('smseaglePriority')"
                min="0"
                max="9"
                step="1"
                placeholder="0"
            />
        </div>
        <div class="ui-notif__field">
            <AppSwitch v-model="notificationForm.notification.smseagleEncoding">
                {{ $t("smseagleEncoding") }}
            </AppSwitch>
        </div>
        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.smseagleMsgType"
                :label="$t('smseagleMsgType')"
                :options="[
                    { value: 'smseagle-sms', label: $t('smseagleMsgSms') },
                    { value: 'smseagle-ring', label: $t('smseagleMsgRing') },
                    { value: 'smseagle-tts', label: $t('smseagleMsgTts') },
                    { value: 'smseagle-tts-advanced', label: $t('smseagleMsgTtsAdvanced') },
                ]"
            />
        </div>
        <div
            v-if="notificationForm.notification.smseagleMsgType && notificationForm.notification.smseagleMsgType !== 'smseagle-sms'"
            class="ui-notif__field"
        >
            <AppInput
                v-model="notificationForm.notification.smseagleDuration"
                type="number"
                :label="$t('smseagleDuration')"
                min="0"
                max="30"
                step="1"
                placeholder="10"
            />
        </div>
        <div v-if="notificationForm.notification.smseagleMsgType === 'smseagle-tts-advanced'" class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.smseagleTtsModel"
                type="number"
                :label="$t('smseagleTtsModel')"
                placeholder="1"
                required
            />
        </div>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    mounted() {
        if (!this.notificationForm.notification.smseagleApiType) {
            this.notificationForm.notification.smseagleApiType = "smseagle-apiv1";
        }
        if (!this.notificationForm.notification.smseagleMsgType) {
            this.notificationForm.notification.smseagleMsgType = "smseagle-sms";
        }
        if (!this.notificationForm.notification.smseagleRecipientType) {
            this.notificationForm.notification.smseagleRecipientType = "smseagle-to";
        }
    },
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
