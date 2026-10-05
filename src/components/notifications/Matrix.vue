<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.homeserverUrl"
                type="text"
                :label="$t('matrixHomeserverURL')"
                :required="true"
            />
        </div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.internalRoomId"
                type="text"
                :label="$t('Internal Room Id')"
                required
            />
        </div>
        <div class="ui-notif__field">
            <label for="access-token" class="ui-notif__label">
                {{ $t("Access Token") }}
                <span class="ui-notif__required">*</span>
            </label>
            <HiddenInput
                id="access-token"
                v-model="notificationForm.notification.accessToken"
                :required="true"
                autocomplete="new-password"
                :maxlength="500"
            ></HiddenInput>
        </div>

        <div class="ui-notif__hint">
            <span class="ui-notif__required">*</span>
            {{ $t("Required") }}
            <p class="ui-notif__paragraph">
                {{ $t("matrixDesc1") }}
            </p>
            <i18n-t tag="p" keypath="matrixDesc2" class="ui-notif__paragraph">
                <code class="ui-notif__code">
                    curl -XPOST --json '{"type": "m.login.password", "identifier": {"user": "botusername", "type":
                    "m.id.user"}, "password": "passwordforuser"}' "https://home.server/_matrix/client/v3/login"
                </code>
                .
            </i18n-t>
        </div>

        <div class="ui-notif__field">
            <AppSwitch v-model="notificationForm.notification.matrixUseTemplate">
                {{ $t("matrixUseTemplate") }}
            </AppSwitch>

            <div class="ui-notif__hint">
                {{ $t("matrixUseTemplateDescription") }}
            </div>
        </div>

        <template v-if="notificationForm.notification.matrixUseTemplate">
            <div class="ui-notif__field">
                <label class="ui-notif__label" for="message_template">{{ $t("Message Template") }}</label>
                <TemplatedTextarea
                    id="message_template"
                    v-model="notificationForm.notification.matrixTemplate"
                    :required="true"
                    :placeholder="matrixTemplatedTextareaPlaceholder"
                ></TemplatedTextarea>
            </div>
        </template>
    </div>
</template>

<script>
import HiddenInput from "../HiddenInput.vue";
import TemplatedTextarea from "../TemplatedTextarea.vue";

export default {
    components: {
        HiddenInput,
        TemplatedTextarea,
    },
    inject: [ "notificationForm" ],
    computed: {
        matrixTemplatedTextareaPlaceholder() {
            return this.$t("Example:", [
                `
Status Board Alert{% if monitorJSON %} - {{ monitorJSON['name'] }}{% endif %}

{{ msg }}
                `,
            ]);
        },
    },
};
</script>

<style scoped>
.ui-notif {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.ui-notif__field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
}

.ui-notif__label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
}

.ui-notif__required {
    color: var(--color-down);
}

.ui-notif__hint {
    font-size: 0.8125rem;
    color: var(--text-tertiary);
}

.ui-notif__paragraph {
    margin: 0.5rem 0 0;
}

.ui-notif__code {
    font-family: var(--font-mono);
    color: var(--text-primary);
}
</style>
