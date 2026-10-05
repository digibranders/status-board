<template>
    <div class="ui-notif">
        <div class="ui-notif__field">
            <label for="halopsa-webhook-url" class="ui-notif__label">
                {{ $t("Halo PSA Webhook URL") }}
                <span class="ui-notif__required">*</span>
            </label>
            <HiddenInput
                v-model="notificationForm.notification.halowebhookurl"
                :maxlength="500"
                placeholder="https://your-instance.halopsa.com/api/v1/webhook"
                autocomplete="off"
                required
            />
            <div class="ui-notif__hint">
                {{ $t("halopsa_webhook_url_desc") }}
            </div>
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.haloUsername"
                type="text"
                :label="$t('Username')"
                autocomplete="off"
                :placeholder="$t('Username')"
            />
            <div class="ui-notif__hint">
                {{ $t("halopsa_username_desc") }}
            </div>
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.haloPassword"
                type="text"
                :label="$t('Password')"
                :maxlength="500"
                autocomplete="off"
                :placeholder="$t('Password')"
            />
            <div class="ui-notif__hint">
                {{ $t("halopsa_password_desc") }}
            </div>
        </div>

        <div class="ui-notif__field">
            <div class="ui-notif__hint">
                <b>{{ $t("Webhook Payload Fields") }}:</b>
                <p class="ui-notif__paragraph">{{ $t("halopsa_payload_desc") }}</p>
                <ul class="ui-notif__list">
                    <li>
                        <b>title</b>
                        : {{ $t("halopsa_field_title") }}
                    </li>
                    <li>
                        <b>status</b>
                        : {{ $t("halopsa_field_status") }}
                    </li>
                    <li>
                        <b>monitor</b>
                        : {{ $t("halopsa_field_monitor") }}
                    </li>
                    <li>
                        <b>monitor_id</b>
                        : {{ $t("halopsa_field_monitor_id") }}
                    </li>
                    <li>
                        <b>message</b>
                        : {{ $t("halopsa_field_message") }}
                    </li>
                    <li>
                        <b>timestamp</b>
                        : {{ $t("halopsa_field_timestamp") }}
                    </li>
                    <li>
                        <b>status_board_version</b>
                        : {{ $t("halopsa_field_status_board_version") }}
                    </li>
                </ul>
                <p class="ui-notif__paragraph">
                    <small>{{ $t("halopsa_id_usage_hint") }}</small>
                </p>
            </div>
        </div>

        <div class="ui-notif__field">
            <div class="ui-notif__hint">
                <b>{{ $t("Setup Instructions") }}:</b>
                <ol class="ui-notif__list">
                    <li>{{ $t("halopsa_setup_step1") }}</li>
                    <li>{{ $t("halopsa_setup_step2") }}</li>
                    <li>{{ $t("halopsa_setup_step3") }}</li>
                    <li>{{ $t("halopsa_setup_step4") }}</li>
                    <li>{{ $t("halopsa_setup_step5") }}</li>
                </ol>
            </div>
        </div>
    </div>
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
    margin: 0.5rem 0;
}

.ui-notif__list {
    margin: 0.5rem 0;
    padding-left: 1.25rem;
}
</style>
