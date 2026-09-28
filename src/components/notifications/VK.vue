<template>
    <div class="ui-notif__field">
        <label for="vk-access-token" class="form-label">{{ $t("Access Token") }}</label>
        <HiddenInput
            id="vk-access-token"
            v-model="notificationForm.notification.vkAccessToken"
            :required="true"
            autocomplete="new-password"
        ></HiddenInput>
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.vkApiVersion"
            :label="$t('API Version')"
            :required="true"
            :help="$t('vkApiVersionDescription')"
        />
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.vkPeerId"
            :label="$t('Peer ID')"
            :required="true"
            :help="$t('vkPeerIdDescription')"
        />
    </div>

    <div class="ui-notif__field">
        <AppSwitch v-model="notificationForm.notification.vkDontParseLinks">{{ $t("vkDontParseLinks") }}</AppSwitch>
        <p class="ui-notif__help">
            {{ $t("vkDontParseLinksDescription") }}
        </p>
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        HiddenInput,
    },
    mounted() {
        this.notificationForm.notification.vkApiVersion ||= "5.199";
        this.notificationForm.notification.vkDontParseLinks ||= false;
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
