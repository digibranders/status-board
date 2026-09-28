<template>
    <div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.pushoveruserkey"
                type="password"
                :label="$t('User Key')"
                required
                autocomplete="new-password"
            />
        </div>
        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.pushoverapptoken"
                type="password"
                :label="$t('Application Token')"
                required
                autocomplete="new-password"
            />
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.pushoverdevice" type="text" :label="$t('Device')" />
        </div>
        <div class="ui-notif__field">
            <AppInput v-model="notificationForm.notification.pushovertitle" type="text" :label="$t('Message Title')" />
        </div>
        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.pushoverpriority"
                :label="$t('Priority')"
                :options="[ '-2', '-1', '0', '1', '2' ]"
            />
        </div>

        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.pushoversounds"
                :label="`${$t('Notification Sound')} - Down`"
                :options="soundOptions.map((sound) => ({ value: sound, label: $t(`pushoversounds ${sound}`) }))"
            />
        </div>

        <div class="ui-notif__field">
            <AppSelect
                v-model="notificationForm.notification.pushoversounds_up"
                :label="`${$t('Notification Sound')} - Up`"
                :options="soundOptions.map((sound) => ({ value: sound, label: $t(`pushoversounds ${sound}`) }))"
            />
        </div>

        <div class="ui-notif__field">
            <AppInput
                v-model="notificationForm.notification.pushoverttl"
                type="number"
                min="0"
                step="1"
                :label="$t('pushoverMessageTtl')"
            />
        </div>

        <div class="ui-notif__help">
            <span class="ui-notif__required">*</span>
            {{ $t("Required") }}
            <i18n-t tag="p" keypath="More info on:" style="margin-top: 8px">
                <a href="https://pushover.net/api" target="_blank">https://pushover.net/api</a>
            </i18n-t>
            <p style="margin-top: 8px">
                {{ $t("pushoverDesc1") }}
            </p>
            <p style="margin-top: 8px">
                {{ $t("pushoverDesc2") }}
            </p>
        </div>
    </div>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    data() {
        return {
            soundOptions: [
                "pushover",
                "bike",
                "bugle",
                "cashregister",
                "classical",
                "cosmic",
                "falling",
                "gamelan",
                "incoming",
                "intermission",
                "magic",
                "mechanical",
                "pianobar",
                "siren",
                "spacealarm",
                "tugboat",
                "alien",
                "climb",
                "persistent",
                "echo",
                "updown",
                "vibrate",
                "none",
            ],
        };
    },
};
</script>

<style scoped>
.ui-notif__field {
    margin-bottom: 1rem;
}

.ui-notif__help {
    font-size: 0.75rem;
    color: var(--text-tertiary);
}

.ui-notif__required {
    color: var(--color-down);
}
</style>
