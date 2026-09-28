<template>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.cellsyntLogin"
            type="text"
            :label="$t('Username')"
            required
        />
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.cellsyntPassword"
            type="password"
            :label="$t('Password')"
            required
            autocomplete="new-password"
        />
    </div>
    <div class="ui-notif__field">
        <AppSelect
            v-model="notificationForm.notification.cellsyntOriginatortype"
            :label="$t('Originator type')"
            required
            :options="[
                { value: 'alpha', label: $t('Alphanumeric (recommended)') },
                { value: 'numeric', label: $t('Telephone number') },
            ]"
        />
        <div class="ui-notif__help">
            <p>
                <b>{{ $t("Alphanumeric (recommended)") }}:</b>
                <br />
                {{ $t("cellsyntOriginatortypeAlphanumeric") }}
            </p>
            <p>
                <b>{{ $t("Telephone number") }}:</b>
                <br />
                {{ $t("cellsyntOriginatortypeNumeric") }}
            </p>
        </div>
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-if="notificationForm.notification.cellsyntOriginatortype === 'alpha'"
            v-model="notificationForm.notification.cellsyntOriginator"
            type="text"
            :label="`${$t('Originator')} (${$t('max 11 alphanumeric characters')})`"
            required
        />
        <AppInput
            v-else
            v-model="notificationForm.notification.cellsyntOriginator"
            type="number"
            :label="`${$t('Originator')} (${$t('max 15 digits')})`"
            required
        />
        <div class="ui-notif__help">
            <p>{{ $t("cellsyntOriginator") }}</p>
        </div>
    </div>
    <div class="ui-notif__field">
        <AppInput
            v-model="notificationForm.notification.cellsyntDestination"
            type="text"
            :label="$t('Destination')"
            required
        />
        <div class="ui-notif__help">
            <p>{{ $t("cellsyntDestination") }}</p>
        </div>
    </div>
    <div class="ui-notif__field">
        <AppSwitch v-model="notificationForm.notification.cellsyntAllowLongSMS">
            {{ $t("Allow Long SMS") }}
        </AppSwitch>
        <div class="ui-notif__help">{{ $t("cellsyntSplitLongMessages") }}</div>
    </div>
    <i18n-t tag="p" keypath="More info on:" class="ui-notif__help" style="margin-top: 8px">
        <a href="https://www.cellsynt.com/en/" target="_blank">https://www.cellsynt.com/en/</a>
    </i18n-t>
</template>

<script>
export default {
    inject: [ "notificationForm" ],
    mounted() {
        this.notificationForm.notification.cellsyntOriginatortype ||= "alpha";
        this.notificationForm.notification.cellsyntOriginator ||= "statusboard";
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
