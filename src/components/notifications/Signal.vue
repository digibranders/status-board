<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.signalURL"
            type="url"
            pattern="https?://.+"
            :label="$t('Post URL')"
            required
        />
    </div>

    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.signalNumber" type="text" :label="$t('Number')" required />
    </div>

    <div class="ui-notif__field">
        <AppInput v-model="notificationForm.notification.signalRecipients" type="text" :label="$t('Recipients')" required />

        <div class="ui-notif__help">
            <p style="margin-top: 8px">
                {{ $t("needSignalAPI") }}
            </p>

            <p style="margin-top: 8px">
                {{ $t("wayToCheckSignalURL") }}
            </p>

            <p style="margin-top: 8px">
                <a href="https://github.com/bbernhard/signal-cli-rest-api" target="_blank">
                    https://github.com/bbernhard/signal-cli-rest-api
                </a>
            </p>

            <p style="margin-top: 8px">
                {{ $t("signalImportant") }}
            </p>
        </div>
    </div>

    <div class="ui-notif__field">
        <AppSwitch v-model="notificationForm.notification.signalUseTemplate">
            {{ $t("signalUseTemplate") }}
        </AppSwitch>

        <div class="ui-notif__help">
            {{ $t("signalUseTemplateDescription") }}
        </div>
    </div>

    <template v-if="notificationForm.notification.signalUseTemplate">
        <div class="ui-notif__field">
            <label class="ui-notif__label" for="signal-template">{{ $t("Message Template") }}</label>
            <TemplatedTextarea
                id="signal-template"
                v-model="notificationForm.notification.signalTemplate"
                :required="true"
                :placeholder="signalTemplatedTextareaPlaceholder"
            ></TemplatedTextarea>
        </div>
    </template>
</template>

<script>
import TemplatedTextarea from "../TemplatedTextarea.vue";

export default {
    inject: [ "notificationForm" ],
    components: {
        TemplatedTextarea,
    },
    computed: {
        signalTemplatedTextareaPlaceholder() {
            return this.$t("Example:", [
                `
Signal Alert{% if monitorJSON %} - {{ monitorJSON['name'] }}{% endif %}

{{ msg }}
            `,
            ]);
        },
    },
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__label {
    display: block;
    margin-bottom: 0.375rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-notif__help {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    color: var(--text-tertiary);
}
</style>
