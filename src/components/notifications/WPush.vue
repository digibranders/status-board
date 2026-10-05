<template>
    <div class="ui-notif__field">
        <label for="wpush-apikey" class="form-label">WPush {{ $t("API Key") }}</label>
        <HiddenInput
            id="wpush-apikey"
            v-model="notificationForm.notification.wpushAPIkey"
            :required="true"
            autocomplete="new-password"
            placeholder="WPushxxxxx"
        ></HiddenInput>
    </div>

    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.wpushChannel"
            label="发送通道"
            :options="[
                { value: 'wechat', label: '微信' },
                { value: 'sms', label: '短信' },
                { value: 'mail', label: '邮件' },
                { value: 'feishu', label: '飞书' },
                { value: 'dingtalk', label: '钉钉' },
                { value: 'wechat_work', label: '企业微信' },
            ]"
        />
    </div>

    <i18n-t tag="p" keypath="More info on:">
        <a href="https://wpush.cn/" rel="noopener noreferrer" target="_blank">https://wpush.cn/</a>
    </i18n-t>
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

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}
</style>
