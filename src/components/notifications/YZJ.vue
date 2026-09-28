<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.yzjWebHookUrl"
            type="url"
            :label="$t('YZJ Webhook URL')"
            :required="true"
        />
        <i18n-t class="ui-notif__help" keypath="wayToGetTeamsURL">
            <a href="https://www.yunzhijia.com/opendocs/docs.html#/tutorial/index/robot" target="_blank">
                {{ $t("here") }}
            </a>
        </i18n-t>
    </div>
    <div class="ui-notif__field">
        <label for="yzjToken" class="form-label">
            {{ $t("YZJ Robot Token") }}
            <span style="color: red"><sup>*</sup></span>
        </label>
        <HiddenInput
            id="yzjToken"
            v-model="notificationForm.notification.yzjToken"
            :required="true"
            autocomplete="new-password"
        ></HiddenInput>
        <i18n-t class="ui-notif__help" keypath="wayToGetLineNotifyToken">
            <a
                href="https://www.yunzhijia.com/opendocs/docs.html#/server-api/im/index?id=%e6%8e%a5%e5%8f%a3%e5%9c%b0%e5%9d%80%e5%92%8c%e6%8e%88%e6%9d%83%e7%a0%81"
                target="_blank"
            >
                {{ $t("here") }}
            </a>
        </i18n-t>
    </div>
</template>
<script setup lang="ts">
import HiddenInput from "../HiddenInput.vue";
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
