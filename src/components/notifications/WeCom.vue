<template>
    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.weComBotKey" :label="$t('WeCom Bot Key')" :required="true" />
        <div class="ui-notif__help">
            <p>
                <span style="color: red"><sup>*</sup></span>
                {{ $t("Required") }}
            </p>
        </div>
        <i18n-t tag="p" keypath="Read more:" class="ui-notif__help">
            <a href="https://work.weixin.qq.com/api/doc/90000/90136/91770" target="_blank">
                https://work.weixin.qq.com/api/doc/90000/90136/91770
            </a>
        </i18n-t>
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.weComMentionedMobileList"
            :label="$t('WeCom Mentioned Mobile List')"
            placeholder="13800001111,13900002222,@all"
            :help="$t('WeCom Mentioned Mobile List Description')"
        />
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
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
