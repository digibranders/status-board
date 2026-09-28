<template>
    <div class="ui-notif__field">
        <label for="vkteams-bot-token" class="form-label">{{ $t("Bot Token") }}</label>
        <HiddenInput
            id="vkteams-bot-token"
            v-model="notificationForm.notification.vkteamsBotToken"
            :required="true"
            autocomplete="new-password"
        ></HiddenInput>
        <i18n-t tag="div" keypath="VKTeams Bot Token Description" class="ui-notif__help">
            <a href="https://teams.vk.com/botapi/" target="_blank">https://teams.vk.com/botapi/</a>
        </i18n-t>
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.vkteamsChatId"
            :label="$t('Chat ID')"
            placeholder="*****@chat.agent"
            :required="true"
            :help="$t('VKTeams Chat Id Description')"
        />
    </div>

    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.vkteamsBaseUrl"
            :label="$t('API URL')"
            :required="true"
            :help="$t('VKTeams Base Url Description')"
        />
    </div>

    <div class="ui-notif__field">
        <AppSwitch v-model="notificationForm.notification.vkteamsUseTemplate">{{ $t("VKTeams Use Template") }}</AppSwitch>
        <p class="ui-notif__help">
            {{ $t("VKTeams Use Template Description") }}
        </p>
    </div>

    <template v-if="notificationForm.notification.vkteamsUseTemplate">
        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.vkteamsTemplateFormat"
                :label="$t('Message Format')"
                :options="[
                    { value: 'plain', label: $t('Plain Text') },
                    { value: 'MarkdownV2', label: 'MarkdownV2' },
                    { value: 'HTML', label: 'HTML' },
                ]"
            />
            <p class="ui-notif__help">
                {{ $t("VKTeams Template Format Description") }}
            </p>

            <label class="form-label" for="vkteams-message-template">{{ $t("Message Template") }}</label>
            <TemplatedTextarea
                id="vkteams-message-template"
                v-model="notificationForm.notification.vkteamsTemplate"
                :required="true"
            ></TemplatedTextarea>
        </div>
    </template>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";
import TemplatedTextarea from "../TemplatedTextarea.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        TemplatedTextarea,
        HiddenInput,
    },
    mounted() {
        this.notificationForm.notification.vkteamsBaseUrl ||= "https://myteam.mail.ru";
        this.notificationForm.notification.vkteamsTemplateFormat ||= "plain";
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
