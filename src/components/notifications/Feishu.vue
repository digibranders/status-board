<template>
    <div class="mb-3">
        <AppInput
            v-model="notificationForm.notification.feishuWebHookUrl"
            type="text"
            :label="$t('Feishu WebHookUrl')"
            required
        />
        <div class="ui-notif__hint">
            <span style="color: red"><sup>*</sup></span>
            {{ $t("Required") }}
        </div>
        <i18n-t tag="div" keypath="wayToGetTeamsURL" class="ui-notif__hint">
            <a href="https://www.feishu.cn/hc/zh-CN/articles/360024984973" target="_blank">{{ $t("here") }}</a>
        </i18n-t>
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
</style>
